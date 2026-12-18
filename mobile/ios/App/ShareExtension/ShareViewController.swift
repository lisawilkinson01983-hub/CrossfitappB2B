import UIKit
import UniformTypeIdentifiers

/**
 * "Box 2 Box" in the iPhone share sheet — from Photos, Edits, CapCut or any
 * app that shares a video or photo. Copies the file into the App Group
 * container shared with the main app, then opens Box 2 Box
 * (box2box://shared), where SharedMediaStore picks it up and the Clips
 * composer opens with it (see App/SharedMediaPlugin.swift and
 * src/lib/nativeSharedMedia.ts).
 */
class ShareViewController: UIViewController {
    static let appGroup = "group.social.box2box.app"

    private let label = UILabel()
    private let spinner = UIActivityIndicatorView(style: .large)
    private var handled = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.91, green: 0.90, blue: 0.87, alpha: 1)

        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.startAnimating()
        label.translatesAutoresizingMaskIntoConstraints = false
        label.text = "Opening in Box 2 Box…"
        label.textColor = UIColor(red: 0.14, green: 0.13, blue: 0.14, alpha: 1)
        label.font = .systemFont(ofSize: 17, weight: .semibold)
        label.textAlignment = .center
        label.numberOfLines = 0
        view.addSubview(spinner)
        view.addSubview(label)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor, constant: -20),
            label.topAnchor.constraint(equalTo: spinner.bottomAnchor, constant: 16),
            label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !handled else { return }
        handled = true
        receive()
    }

    private func receive() {
        let providers = (extensionContext?.inputItems as? [NSExtensionItem])?.flatMap { $0.attachments ?? [] } ?? []
        for type in [UTType.movie, UTType.image] {
            if let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(type.identifier) }) {
                load(provider, type: type)
                return
            }
        }
        finish(message: "Box 2 Box can only take a video or photo.")
    }

    private func load(_ provider: NSItemProvider, type: UTType) {
        provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { [weak self] url, _ in
            guard let self else { return }
            // `url` is only valid inside this callback, so copy it now.
            if let url, self.saveToAppGroup(fileAt: url, type: type) {
                DispatchQueue.main.async { self.openApp() }
                return
            }
            // Some apps (screenshots, edited images) only offer the bytes.
            provider.loadDataRepresentation(forTypeIdentifier: type.identifier) { data, _ in
                let ext = type == .movie ? "mov" : "jpg"
                if let data, self.saveToAppGroup(data: data, name: "shared.\(ext)", type: type) {
                    DispatchQueue.main.async { self.openApp() }
                } else {
                    DispatchQueue.main.async { self.finish(message: "Couldn't read that file — please try again.") }
                }
            }
        }
    }

    private func sharedDir() -> URL? {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup) else {
            return nil
        }
        let dir = container.appendingPathComponent("Shared", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func writeManifest(in dir: URL, name: String, type: UTType, fileExtension: String) {
        let ext = UTType(filenameExtension: fileExtension)
        let mime = ext?.preferredMIMEType ?? (type == .movie ? "video/quicktime" : "image/jpeg")
        let manifest: [String: Any] = ["name": name, "mimeType": mime, "createdAt": Date().timeIntervalSince1970]
        if let json = try? JSONSerialization.data(withJSONObject: manifest) {
            try? json.write(to: dir.appendingPathComponent("pending.json"), options: .atomic)
        }
    }

    private func saveToAppGroup(fileAt url: URL, type: UTType) -> Bool {
        guard let dir = sharedDir() else { return false }
        let name = url.lastPathComponent
        do {
            try FileManager.default.copyItem(at: url, to: dir.appendingPathComponent(name))
        } catch {
            return false
        }
        writeManifest(in: dir, name: name, type: type, fileExtension: url.pathExtension)
        return true
    }

    private func saveToAppGroup(data: Data, name: String, type: UTType) -> Bool {
        guard let dir = sharedDir() else { return false }
        do {
            try data.write(to: dir.appendingPathComponent(name), options: .atomic)
        } catch {
            return false
        }
        writeManifest(in: dir, name: name, type: type, fileExtension: (name as NSString).pathExtension)
        return true
    }

    /// Share extensions can't call UIApplication.open (extension-safe API
    /// only), so look up the app's own openURL:options:completionHandler:
    /// on the UIApplication up the responder chain and call it directly.
    /// If that ever stops working, the file is still waiting in the App
    /// Group and the app picks it up the next time it's opened.
    private func openApp() {
        guard let url = URL(string: "box2box://shared") else { return }
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            if current.isKind(of: UIApplication.self),
               current.responds(to: selector),
               let imp = current.method(for: selector) {
                typealias OpenURL = @convention(c) (
                    AnyObject, Selector, NSURL, NSDictionary, (@convention(block) (Bool) -> Void)?
                ) -> Void
                let open = unsafeBitCast(imp, to: OpenURL.self)
                let completion: @convention(block) (Bool) -> Void = { [weak self] opened in
                    DispatchQueue.main.async {
                        if opened {
                            self?.extensionContext?.completeRequest(returningItems: nil)
                        } else {
                            self?.finish(message: "Saved — open Box 2 Box to finish your clip.")
                        }
                    }
                }
                open(current, selector, url as NSURL, NSDictionary(), completion)
                return
            }
            responder = current.next
        }
        finish(message: "Saved — open Box 2 Box to finish your clip.")
    }

    private func finish(message: String) {
        spinner.stopAnimating()
        label.text = message
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
    }
}
