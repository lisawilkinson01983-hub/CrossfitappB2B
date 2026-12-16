package social.box2box.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Registers RecentMediaPlugin (src/lib/nativeRecentMedia.ts) — a
        // custom plugin written for this app, not one installed from npm,
        // so Capacitor needs it listed explicitly before super.onCreate()
        // runs the bridge's own plugin discovery.
        registerPlugin(RecentMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
