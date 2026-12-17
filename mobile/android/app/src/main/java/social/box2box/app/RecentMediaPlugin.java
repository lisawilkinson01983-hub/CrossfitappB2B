package social.box2box.app;

import android.content.ContentResolver;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

/**
 * Reads the device's own recent photos so the story composer can show them
 * as a real inline grid (see src/lib/nativeRecentMedia.ts) instead of only
 * ever handing off to the OS's own picker. There's no stock Capacitor
 * plugin for this — it's custom, specific to this app's story composer.
 *
 * Photos only, not video — the composer still goes through the plain OS
 * picker for video (see StoriesBar's own "Choose a video instead" fallback).
 */
@CapacitorPlugin(
    name = "RecentMedia",
    permissions = {
        @Permission(
            alias = "photos",
            strings = { android.Manifest.permission.READ_MEDIA_IMAGES, android.Manifest.permission.READ_EXTERNAL_STORAGE }
        )
    }
)
public class RecentMediaPlugin extends Plugin {

    @PluginMethod
    public void list(PluginCall call) {
        if (getPermissionState("photos") != PermissionState.GRANTED) {
            requestPermissionForAlias("photos", call, "listPermissionCallback");
            return;
        }
        listInternal(call);
    }

    @PermissionCallback
    private void listPermissionCallback(PluginCall call) {
        if (getPermissionState("photos") == PermissionState.GRANTED) {
            listInternal(call);
        } else {
            JSObject ret = new JSObject();
            ret.put("items", new JSArray());
            ret.put("authorized", false);
            call.resolve(ret);
        }
    }

    private void listInternal(PluginCall call) {
        int limit = call.getInt("limit", 30);
        ContentResolver resolver = getContext().getContentResolver();
        Uri collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        String[] projection = { MediaStore.Images.Media._ID };
        String sortOrder = MediaStore.Images.Media.DATE_ADDED + " DESC";

        JSArray items = new JSArray();

        try (Cursor cursor = resolver.query(collection, projection, null, null, sortOrder)) {
            if (cursor == null) {
                JSObject ret = new JSObject();
                ret.put("items", items);
                ret.put("authorized", true);
                call.resolve(ret);
                return;
            }

            int idColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID);
            int count = 0;
            while (cursor.moveToNext() && count < limit) {
                long id = cursor.getLong(idColumn);
                Uri itemUri = Uri.withAppendedPath(collection, String.valueOf(id));
                String thumbnailDataUrl = loadThumbnailDataUrl(resolver, itemUri);
                if (thumbnailDataUrl != null) {
                    JSObject item = new JSObject();
                    item.put("id", String.valueOf(id));
                    item.put("thumbnailDataUrl", thumbnailDataUrl);
                    items.put(item);
                    count++;
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("items", items);
        ret.put("authorized", true);
        call.resolve(ret);
    }

    /** Downsamples the image at `uri` to roughly 300x300 and returns it as a data: URL — a quick, small thumbnail for the picker grid, not the final posted quality (see getOriginal for that). */
    private String loadThumbnailDataUrl(ContentResolver resolver, Uri uri) {
        try {
            BitmapFactory.Options boundsOptions = new BitmapFactory.Options();
            boundsOptions.inJustDecodeBounds = true;
            try (InputStream boundsStream = resolver.openInputStream(uri)) {
                if (boundsStream == null) return null;
                BitmapFactory.decodeStream(boundsStream, null, boundsOptions);
            }

            BitmapFactory.Options decodeOptions = new BitmapFactory.Options();
            decodeOptions.inSampleSize = calculateInSampleSize(boundsOptions, 300, 300);

            Bitmap bitmap;
            try (InputStream dataStream = resolver.openInputStream(uri)) {
                if (dataStream == null) return null;
                bitmap = BitmapFactory.decodeStream(dataStream, null, decodeOptions);
            }
            if (bitmap == null) return null;

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 60, out);
            bitmap.recycle();
            String base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            return "data:image/jpeg;base64," + base64;
        } catch (IOException | SecurityException e) {
            return null;
        }
    }

    // Standard downsample-by-power-of-two calculation (Android's own
    // documented pattern for decoding a large image at a smaller size
    // without first loading the whole thing into memory).
    private static int calculateInSampleSize(BitmapFactory.Options options, int reqWidth, int reqHeight) {
        int height = options.outHeight;
        int width = options.outWidth;
        int inSampleSize = 1;
        if (height > reqHeight || width > reqWidth) {
            int halfHeight = height / 2;
            int halfWidth = width / 2;
            while ((halfHeight / inSampleSize) >= reqHeight && (halfWidth / inSampleSize) >= reqWidth) {
                inSampleSize *= 2;
            }
        }
        return inSampleSize;
    }

    @PluginMethod
    public void getOriginal(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("Missing id");
            return;
        }

        Uri uri = Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
        ContentResolver resolver = getContext().getContentResolver();

        // Raw original bytes, not a re-decoded/recompressed bitmap — full
        // quality, and whatever EXIF orientation tag the photo already has
        // comes along with it; the editor's own <img>/<canvas> pipeline
        // already renders that correctly, so there's nothing extra to do
        // with it here.
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) {
                call.reject("That photo is no longer available");
                return;
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16 * 1024];
            int read;
            while ((read = input.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
            }

            String mimeType = resolver.getType(uri);
            if (mimeType == null) mimeType = "image/jpeg";

            // A full-resolution photo's bytes can be several MB — too big to
            // hand back as a plain JSON/base64 string over the plugin bridge
            // reliably (that's what made this silently fail before). Write
            // it to a cache file instead and hand back its path; the JS side
            // turns that into a fetchable URL via Capacitor.convertFileSrc,
            // same as the stock Camera plugin's own "uri" result does.
            File outFile = new File(getContext().getCacheDir(), "recent-media-" + UUID.randomUUID() + ".jpg");
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(buffer.toByteArray());
            }

            JSObject ret = new JSObject();
            ret.put("path", outFile.getAbsolutePath());
            ret.put("mimeType", mimeType);
            call.resolve(ret);
        } catch (IOException | SecurityException e) {
            call.reject("Could not load that photo");
        }
    }
}
