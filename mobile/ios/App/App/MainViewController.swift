import Capacitor
import UIKit

/**
 * The app's bridge view controller. Capacitor only auto-registers plugins
 * installed from npm, so this app's own native plugins are registered here:
 *  - RecentMediaPlugin: src/lib/nativeRecentMedia.ts
 *  - SharedMediaPlugin: src/lib/nativeSharedMedia.ts
 */
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(RecentMediaPlugin())
        bridge?.registerPluginInstance(SharedMediaPlugin())
    }
}
