import Capacitor
import Photos
import UIKit

/**
 * Reads the device's own recent photos so the story composer can show them
 * as a real inline grid (see src/lib/nativeRecentMedia.ts) instead of only
 * ever handing off to the OS's own picker. There's no stock Capacitor
 * plugin for this — it's custom, specific to this app's story composer.
 *
 * Photos only, not video: PhotoKit can fetch video thumbnails/data too, but
 * the composer still goes through the plain OS picker for video (see
 * StoriesBar's own "Choose a video instead" fallback) — no need to
 * duplicate that here.
 */
@objc(RecentMediaPlugin)
public class RecentMediaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RecentMediaPlugin"
    public let jsName = "RecentMedia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOriginal", returnType: CAPPluginReturnPromise)
    ]

    @objc func list(_ call: CAPPluginCall) {
        let limit = call.getInt("limit") ?? 30

        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            guard status == .authorized || status == .limited else {
                call.resolve(["items": [], "authorized": false])
                return
            }

            let fetchOptions = PHFetchOptions()
            fetchOptions.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
            fetchOptions.predicate = NSPredicate(format: "mediaType = %d", PHAssetMediaType.image.rawValue)
            fetchOptions.fetchLimit = limit
            let assets = PHAsset.fetchAssets(with: fetchOptions)

            let imageManager = PHImageManager.default()
            // Synchronous + fastFormat: a quick, already-cached-where-possible
            // thumbnail per photo is exactly what a picker grid needs — the
            // full-quality version is only ever fetched once, for whichever
            // one photo gets chosen (see getOriginal below).
            let thumbOptions = PHImageRequestOptions()
            thumbOptions.isSynchronous = true
            thumbOptions.deliveryMode = .fastFormat
            thumbOptions.resizeMode = .fast
            thumbOptions.isNetworkAccessAllowed = false

            var items: [[String: Any]] = []
            assets.enumerateObjects { asset, _, _ in
                imageManager.requestImage(
                    for: asset,
                    targetSize: CGSize(width: 300, height: 300),
                    contentMode: .aspectFill,
                    options: thumbOptions
                ) { image, _ in
                    guard let image = image, let data = image.jpegData(compressionQuality: 0.6) else { return }
                    items.append([
                        "id": asset.localIdentifier,
                        "thumbnailDataUrl": "data:image/jpeg;base64,\(data.base64EncodedString())"
                    ])
                }
            }

            call.resolve(["items": items, "authorized": true])
        }
    }

    @objc func getOriginal(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing id")
            return
        }
        let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil)
        guard let asset = fetchResult.firstObject else {
            call.reject("That photo is no longer available")
            return
        }

        let options = PHImageRequestOptions()
        options.isSynchronous = false
        options.deliveryMode = .highQualityFormat
        options.isNetworkAccessAllowed = true // iCloud-only photos need downloading first

        // A story only ever gets flattened down to 1080x1920 (see
        // StoryEditor.tsx's OUTPUT_W/OUTPUT_H) — asking PhotoKit for the
        // asset's full original resolution (often 4000px+ on a modern
        // iPhone) wastes time and, as a base64 string handed back through
        // the plugin bridge, was large enough (several MB) to fail
        // silently. 2160 on the long edge is twice the output resolution,
        // comfortably more than this ever needs.
        let targetSize = CGSize(width: 2160, height: 2160)

        var didRespond = false
        let respondOnce: (Bool, () -> Void) -> Void = { shouldRun, body in
            guard shouldRun, !didRespond else { return }
            didRespond = true
            body()
        }

        // iCloud-only photos can take a while to download — rather than hang
        // indefinitely with no feedback, give up after a while with a clear
        // error instead of leaving the caller waiting forever.
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
            respondOnce(true) { call.reject("That photo is taking too long to download") }
        }

        // requestImage (not the raw asset data) deliberately — PhotoKit hands
        // back an already-upright UIImage regardless of the original's own
        // EXIF orientation, so there's no separate rotation-correction step
        // needed before re-encoding it as a plain JPEG every browser can
        // decode (some originals are HEIC, which the export pipeline doesn't
        // need to deal with).
        PHImageManager.default().requestImage(
            for: asset,
            targetSize: targetSize,
            contentMode: .aspectFit,
            options: options
        ) { image, info in
            respondOnce(true) {
                guard let image = image, let data = image.jpegData(compressionQuality: 0.9) else {
                    let reason = (info?[PHImageErrorKey] as? NSError)?.localizedDescription
                    call.reject(reason ?? "Could not load that photo")
                    return
                }
                call.resolve([
                    "dataUrl": "data:image/jpeg;base64,\(data.base64EncodedString())",
                    "mimeType": "image/jpeg"
                ])
            }
        }
    }
}
