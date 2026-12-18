import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // Launched by "Open in Box 2 Box" from another app's share sheet.
        receiveSharedFiles(connectionOptions.urlContexts)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if receiveSharedFiles(URLContexts) { return }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    /// A video/photo opened in Box 2 Box from another app (see the document
    /// types in Info.plist and SharedMediaPlugin.swift). True if one was taken.
    @discardableResult
    private func receiveSharedFiles(_ contexts: Set<UIOpenURLContext>) -> Bool {
        guard let url = contexts.first(where: { $0.url.isFileURL })?.url else { return false }
        SharedMediaStore.shared.receive(url)
        return true
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
