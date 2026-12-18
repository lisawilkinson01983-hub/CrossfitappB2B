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

    func sceneDidBecomeActive(_ scene: UIScene) {
        // Pick up anything the Share Extension left, even if its
        // box2box://shared hand-off didn't open the app.
        SharedMediaStore.shared.receiveFromAppGroup()
    }

    /// A video/photo opened in Box 2 Box from another app (see the document
    /// types in Info.plist and SharedMediaPlugin.swift). True if one was taken.
    @discardableResult
    private func receiveSharedFiles(_ contexts: Set<UIOpenURLContext>) -> Bool {
        // From the Share Extension: the file is waiting in the App Group.
        if contexts.contains(where: { $0.url.scheme == "box2box" && $0.url.host == "shared" }) {
            SharedMediaStore.shared.receiveFromAppGroup()
            return true
        }
        guard let url = contexts.first(where: { $0.url.isFileURL })?.url else { return false }
        SharedMediaStore.shared.receive(url)
        return true
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
