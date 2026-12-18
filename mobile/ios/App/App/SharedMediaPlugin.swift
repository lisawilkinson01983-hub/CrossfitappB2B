import Capacitor
import Foundation
import UniformTypeIdentifiers

/**
 * Receives a video or photo opened in Box 2 Box from another app — CapCut,
 * Edits, Files — through the share sheet's "Open in…" (the document types
 * declared in Info.plist; see SceneDelegate), and hands it to the web app
 * (src/lib/nativeSharedMedia.ts), which opens the Clips composer with it.
 * Same API as the Android SharedMediaPlugin.java: the file is copied into
 * the app's own temp folder, then read across the bridge in chunks.
 */
final class SharedMediaStore {
    static let shared = SharedMediaStore()
    static let didReceive = Notification.Name("Box2BoxSharedMediaReceived")

    private let lock = NSLock()
    private(set) var fileURL: URL?
    private(set) var mimeType: String?
    private(set) var name: String?

    func receive(_ url: URL) {
        guard url.isFileURL else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }

        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("shared", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dest = dir.appendingPathComponent(url.lastPathComponent)
        do {
            try FileManager.default.copyItem(at: url, to: dest)
        } catch {
            return
        }
        let type = UTType(filenameExtension: url.pathExtension)
        lock.lock()
        fileURL = dest
        mimeType = type?.preferredMIMEType ?? (type?.conforms(to: .image) == true ? "image/jpeg" : "video/mp4")
        name = url.lastPathComponent
        lock.unlock()
        NotificationCenter.default.post(name: SharedMediaStore.didReceive, object: nil)
    }

    static let appGroup = "group.social.box2box.app"

    /// Takes a file the Share Extension left in the App Group (see
    /// ShareExtension/ShareViewController.swift), if there is one. Called
    /// when the extension opens box2box://shared, whenever the app becomes
    /// active (in case that open didn't happen) and before getPending.
    @discardableResult
    func receiveFromAppGroup() -> Bool {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)
        else { return false }
        let groupDir = container.appendingPathComponent("Shared", isDirectory: true)
        let manifestURL = groupDir.appendingPathComponent("pending.json")
        guard let data = try? Data(contentsOf: manifestURL),
              let manifest = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let name = manifest["name"] as? String
        else { return false }
        // Ignore a share left more than a day ago.
        if let created = manifest["createdAt"] as? Double, Date().timeIntervalSince1970 - created > 86_400 {
            try? FileManager.default.removeItem(at: groupDir)
            return false
        }
        let source = groupDir.appendingPathComponent(name)
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("shared", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dest = dir.appendingPathComponent(name)
        do {
            try FileManager.default.moveItem(at: source, to: dest)
        } catch {
            return false
        }
        try? FileManager.default.removeItem(at: groupDir)
        lock.lock()
        fileURL = dest
        mimeType = (manifest["mimeType"] as? String) ?? "video/quicktime"
        self.name = name
        lock.unlock()
        NotificationCenter.default.post(name: SharedMediaStore.didReceive, object: nil)
        return true
    }

    func info() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        guard let url = fileURL,
              let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              let size = attrs[.size] as? NSNumber
        else { return ["pending": false] }
        return ["pending": true, "name": name ?? url.lastPathComponent, "mimeType": mimeType ?? "video/mp4", "size": size.intValue]
    }

    func currentURL() -> URL? {
        lock.lock()
        defer { lock.unlock() }
        return fileURL
    }

    func clear() {
        lock.lock()
        if let url = fileURL { try? FileManager.default.removeItem(at: url) }
        fileURL = nil
        mimeType = nil
        name = nil
        lock.unlock()
    }
}

@objc(SharedMediaPlugin)
public class SharedMediaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharedMediaPlugin"
    public let jsName = "SharedMedia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getPending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(onReceived), name: SharedMediaStore.didReceive, object: nil
        )
    }

    @objc private func onReceived() {
        notifyListeners("sharedMedia", data: SharedMediaStore.shared.info(), retainUntilConsumed: true)
    }

    @objc func getPending(_ call: CAPPluginCall) {
        SharedMediaStore.shared.receiveFromAppGroup()
        call.resolve(SharedMediaStore.shared.info())
    }

    /// Base64 of up to `length` bytes from `offset` of the pending file.
    @objc func read(_ call: CAPPluginCall) {
        guard let url = SharedMediaStore.shared.currentURL(), let handle = try? FileHandle(forReadingFrom: url) else {
            call.reject("Nothing shared")
            return
        }
        defer { try? handle.close() }
        let offset = UInt64(max(0, call.getInt("offset") ?? 0))
        let length = max(0, call.getInt("length") ?? (1 << 20))
        do {
            try handle.seek(toOffset: offset)
            let data = try handle.read(upToCount: length) ?? Data()
            call.resolve(["data": data.base64EncodedString(), "bytesRead": data.count])
        } catch {
            call.reject("Couldn't read the shared file")
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        SharedMediaStore.shared.clear()
        call.resolve()
    }
}
