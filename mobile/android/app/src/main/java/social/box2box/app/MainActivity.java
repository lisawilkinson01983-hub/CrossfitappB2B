package social.box2box.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Custom plugins written for this app (not installed from npm), so
        // Capacitor needs them listed explicitly before super.onCreate()
        // runs the bridge's own plugin discovery:
        //  - RecentMediaPlugin: src/lib/nativeRecentMedia.ts
        //  - SharedMediaPlugin: src/lib/nativeSharedMedia.ts
        registerPlugin(RecentMediaPlugin.class);
        registerPlugin(SharedMediaPlugin.class);
        super.onCreate(savedInstanceState);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShareIntent(intent);
    }

    /** A video/photo shared in from another app's share sheet (see AndroidManifest.xml). */
    private void handleShareIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String type = intent.getType();
        if (type == null || !(type.startsWith("video/") || type.startsWith("image/"))) return;
        Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) return;
        SharedMediaPlugin.receive(getApplicationContext(), uri, type);
        // Don't re-handle the same share if the activity is recreated.
        intent.setAction(Intent.ACTION_MAIN);
    }
}
