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

        // requestImage (not the raw asset data) deliberately — PhotoKit hands
        // back an already-upright UIImage regardless of the original's own
        // EXIF orientation, so there's no separate rotation-correction step
        // needed before re-encoding it as a plain JPEG every browser can
        // decode (some originals are HEIC, which the export pipeline doesn't
        // need to deal with).
        PHImageManager.default().requestImage(
            for: asset,
            targetSize: PHImageManagerMaximumSize,
            contentMode: .aspectFit,
            options: options
        ) { image, _ in
            guard let image = image, let data = image.jpegData(compressionQuality: 0.9) else {
                call.reject("Could not load that photo")
                return
            }
            // A full-resolution photo as base64 can be several MB — too big
            // to hand back as a plain JSON string over the plugin bridge
            // reliably (that's what made this silently fail before). Write
            // it to a temp file instead and hand back its path; the JS side
            // turns that into a fetchable URL via Capacitor.convertFileSrc,
            // same as the stock Camera plugin's own "uri" result does.
            let tmpURL = FileManager.default.temporaryDirectory
                .appendingPathComponent("recent-media-\(UUID().uuidString).jpg")
            do {
                try data.write(to: tmpURL)
                call.resolve(["path": tmpURL.path, "mimeType": "image/jpeg"])
            } catch {
                call.reject("Could not save that photo")
            }
        }
    }
}
