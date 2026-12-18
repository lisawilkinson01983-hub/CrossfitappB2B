package social.box2box.app;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;

/**
 * Receives a video or photo shared into Box 2 Box from another app — CapCut,
 * Edits, the gallery — via the share sheet (see the ACTION_SEND intent
 * filters in AndroidManifest.xml and MainActivity), and hands it to the web
 * app (src/lib/nativeSharedMedia.ts), which opens the Clips composer with it.
 *
 * The file is copied into the app's cache first (the sharing app's content://
 * grant doesn't outlive the intent), then read across the bridge in chunks
 * so a large video never has to be one giant base64 string.
 */
@CapacitorPlugin(name = "SharedMedia")
public class SharedMediaPlugin extends Plugin {

    private static final Object LOCK = new Object();
    private static File pendingFile;
    private static String pendingMime;
    private static String pendingName;
    private static SharedMediaPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    /** Called by MainActivity for an incoming share. Copies off the UI thread. */
    static void receive(final Context context, final Uri uri, final String mimeType) {
        new Thread(() -> {
            try {
                File dir = new File(context.getCacheDir(), "shared");
                if (!dir.exists()) dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();

                String name = displayName(context, uri);
                if (name == null || name.isEmpty()) {
                    name = mimeType != null && mimeType.startsWith("image/") ? "shared.jpg" : "shared.mp4";
                }
                File out = new File(dir, System.currentTimeMillis() + "-" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
                try (InputStream in = context.getContentResolver().openInputStream(uri);
                     OutputStream os = new FileOutputStream(out)) {
                    if (in == null) return;
                    byte[] buf = new byte[1 << 16];
                    int n;
                    while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                }
                String mime = mimeType;
                String resolved = context.getContentResolver().getType(uri);
                if (resolved != null && !resolved.endsWith("/*")) mime = resolved;

                synchronized (LOCK) {
                    pendingFile = out;
                    pendingMime = mime;
                    pendingName = name;
                }
                SharedMediaPlugin plugin = instance;
                if (plugin != null) plugin.notifyListeners("sharedMedia", plugin.pendingInfo(), true);
            } catch (Exception e) {
                // Nothing to hand over — the share just doesn't open anything.
            }
        }).start();
    }

    private static String displayName(Context context, Uri uri) {
        try (Cursor c = context.getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
        }
        return uri.getLastPathSegment();
    }

    private JSObject pendingInfo() {
        JSObject ret = new JSObject();
        synchronized (LOCK) {
            if (pendingFile == null || !pendingFile.exists()) {
                ret.put("pending", false);
                return ret;
            }
            ret.put("pending", true);
            ret.put("name", pendingName);
            ret.put("mimeType", pendingMime);
            ret.put("size", pendingFile.length());
        }
        return ret;
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        call.resolve(pendingInfo());
    }

    /** Base64 of up to `length` bytes from `offset` of the pending file. */
    @PluginMethod
    public void read(PluginCall call) {
        File file;
        synchronized (LOCK) {
            file = pendingFile;
        }
        if (file == null || !file.exists()) {
            call.reject("Nothing shared");
            return;
        }
        long offset = call.getLong("offset", 0L);
        int length = call.getInt("length", 1 << 20);
        try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
            long remaining = Math.max(0, raf.length() - offset);
            int toRead = (int) Math.min(length, remaining);
            byte[] buf = new byte[toRead];
            raf.seek(offset);
            raf.readFully(buf);
            JSObject ret = new JSObject();
            ret.put("data", Base64.encodeToString(buf, Base64.NO_WRAP));
            ret.put("bytesRead", toRead);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Couldn't read the shared file", e);
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        synchronized (LOCK) {
            if (pendingFile != null) pendingFile.delete();
            pendingFile = null;
            pendingMime = null;
            pendingName = null;
        }
        call.resolve();
    }
}
