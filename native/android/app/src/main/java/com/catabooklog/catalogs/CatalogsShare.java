package com.catabooklog.catalogs;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Takes photos, videos and words that someone shares into Catalogs from another app. They're
 * copied here straight away, and the site reads them a piece at a time.
 */
@CapacitorPlugin(name = "CatalogsShare")
public class CatalogsShare extends Plugin {

    private static final int MOST_ITEMS = 10;
    private static final long MOST_BYTES = 200L * 1024 * 1024;
    private static final int MOST_WORDS = 20_000;
    /** The biggest piece the page gets at once, whatever it asks for. */
    private static final int PIECE = 2 * 1024 * 1024;
    private static final long KEEP = 24L * 60 * 60 * 1000;
    private static final String LIST = "list.json";
    /** One at a time, so two shares can't get mixed up. */
    private static final ExecutorService copying = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void waiting(PluginCall call) {
        try {
            JSArray items = new JSArray();
            JSONArray kept = list(latest());
            for (int i = 0; i < kept.length(); i++) items.put(kept.getJSONObject(i));
            JSObject waiting = new JSObject();
            waiting.put("items", items);
            call.resolve(waiting);
        } catch (IOException | JSONException wrong) {
            call.reject("What you shared couldn't be read.");
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        String id = call.getString("id", "");
        long offset = call.getData().optLong("offset", 0);
        int length = (int) Math.min(PIECE, call.getData().optLong("length", PIECE));
        if (offset < 0 || length <= 0) {
            call.reject("That isn't a piece of anything.");
            return;
        }
        try {
            File folder = latest();
            JSONArray kept = list(folder);
            for (int i = 0; i < kept.length(); i++) {
                // Only names from our own list, so a made-up id can't reach another file.
                if (!kept.getJSONObject(i).getString("id").equals(id)) continue;
                JSObject piece = new JSObject();
                piece.put("data", Base64.encodeToString(piece(new File(folder, id), offset, length), Base64.NO_WRAP));
                call.resolve(piece);
                return;
            }
            call.reject("That isn't here anymore.");
        } catch (IOException | JSONException wrong) {
            call.reject("What you shared couldn't be read.");
        }
    }

    @PluginMethod
    public void done(PluginCall call) {
        File folder = latest();
        if (folder != null) delete(folder);
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = intent.getAction();
        boolean many = Intent.ACTION_SEND_MULTIPLE.equals(action);
        if (!many && !Intent.ACTION_SEND.equals(action)) return;
        List<Uri> files = new ArrayList<>();
        String words = null;
        try {
            if (many) {
                List<Uri> all = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
                if (all != null) files.addAll(all);
            } else {
                Uri one = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
                if (one != null) files.add(one);
            }
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (text != null && !text.toString().trim().isEmpty()) words = text.toString().trim();
        } catch (RuntimeException brokenShare) {
            return;
        }
        if (files.isEmpty() && words == null) return;
        String said = words;
        copying.execute(() -> copy(files, said));
    }

    private void copy(List<Uri> files, String words) {
        Context context = getContext().getApplicationContext();
        String name = UUID.randomUUID().toString();
        File folder = new File(home(), name);
        JSONArray items = new JSONArray();
        long left = MOST_BYTES;
        boolean tooMuch = false;
        boolean broken = false;
        try {
            if (!folder.mkdirs()) throw new IOException();
            if (words != null) {
                String text = words;
                if (text.length() > MOST_WORDS) {
                    // Never through the middle of an emoji.
                    text = text.substring(0, Character.isHighSurrogate(text.charAt(MOST_WORDS - 1)) ? MOST_WORDS - 1 : MOST_WORDS);
                    tooMuch = true;
                }
                byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
                String id = name + "-text";
                Files.write(new File(folder, id).toPath(), bytes);
                items.put(item(id, "text", "", "text/plain", bytes.length).put("text", text));
                left -= bytes.length;
            }
            for (Uri file : files) {
                if (items.length() == MOST_ITEMS) {
                    tooMuch = true;
                    break;
                }
                String type = typeOf(context, file);
                if (type == null) {
                    broken = true;
                    continue;
                }
                String kind = type.startsWith("video/") ? "video" : "photo";
                String id = name + "-" + items.length();
                File copy = new File(folder, id);
                try {
                    long size = save(context.getContentResolver(), file, copy, left);
                    if (size < 0) tooMuch = true;
                    else if (size == 0) broken = true;
                    else {
                        items.put(item(id, kind, nameOf(context, file, kind), type, size));
                        left -= size;
                        continue;
                    }
                } catch (IOException | RuntimeException refused) {
                    broken = true;
                }
                copy.delete();
            }
            if (items.length() > 0) Files.write(new File(folder, LIST).toPath(), items.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException | JSONException wrong) {
            items = new JSONArray();
            broken = true;
        }
        if (items.length() == 0) delete(folder);
        else {
            // The newest share is the one they mean.
            clean(folder);
            execute(() -> notifyListeners("arrived", new JSObject(), true));
        }
        if (tooMuch) say(context, R.string.share_too_much);
        else if (broken) say(context, R.string.share_broken);
    }

    /** Only photos and videos another app handed over. Never a file of our own, or a bare path. */
    private static String typeOf(Context context, Uri file) {
        if (file == null || !ContentResolver.SCHEME_CONTENT.equals(file.getScheme())) return null;
        String owner = file.getAuthority();
        if (owner == null || owner.contains(context.getPackageName())) return null;
        try {
            String type = context.getContentResolver().getType(file);
            return type != null && (type.startsWith("image/") || type.startsWith("video/")) ? type : null;
        } catch (RuntimeException refused) {
            return null;
        }
    }

    private static String nameOf(Context context, Uri file, String otherwise) {
        String[] columns = { OpenableColumns.DISPLAY_NAME };
        try (Cursor row = context.getContentResolver().query(file, columns, null, null, null)) {
            if (row == null || !row.moveToFirst() || row.getString(0) == null) return otherwise;
            String name = row.getString(0).replaceAll("[/\\\\\\p{Cntrl}]", " ").trim();
            if (name.isEmpty()) return otherwise;
            return name.length() > 200 ? name.substring(name.length() - 200) : name;
        } catch (RuntimeException refused) {
            return otherwise;
        }
    }

    /** How many bytes it was, or -1 if it's more than there's room for. */
    private static long save(ContentResolver from, Uri file, File to, long room) throws IOException {
        long size = 0;
        try (InputStream in = from.openInputStream(file); OutputStream out = new FileOutputStream(to)) {
            if (in == null) return 0;
            byte[] piece = new byte[65_536];
            for (int read; (read = in.read(piece)) > 0; ) {
                size += read;
                if (size > room) return -1;
                out.write(piece, 0, read);
            }
        }
        return size;
    }

    static byte[] piece(File file, long offset, int length) throws IOException {
        try (RandomAccessFile open = new RandomAccessFile(file, "r")) {
            byte[] piece = new byte[(int) Math.max(0, Math.min(length, open.length() - offset))];
            open.seek(offset);
            open.readFully(piece);
            return piece;
        }
    }

    private static JSONObject item(String id, String kind, String name, String type, long size) throws JSONException {
        return new JSONObject().put("id", id).put("kind", kind).put("name", name).put("type", type).put("size", size);
    }

    private static JSONArray list(File folder) throws IOException, JSONException {
        if (folder == null) return new JSONArray();
        return new JSONArray(new String(Files.readAllBytes(new File(folder, LIST).toPath()), StandardCharsets.UTF_8));
    }

    private File home() {
        return new File(getContext().getNoBackupFilesDir(), "shared");
    }

    /** The share that's waiting, or null. A list is written last, so one without it isn't ready. */
    private File latest() {
        File[] folders = home().listFiles();
        File latest = null;
        if (folders == null) return null;
        for (File folder : folders) {
            long at = new File(folder, LIST).lastModified();
            if (at == 0) continue;
            if (System.currentTimeMillis() - at > KEEP) delete(folder);
            else if (latest == null || at > new File(latest, LIST).lastModified()) latest = folder;
        }
        return latest;
    }

    private void clean(File except) {
        File[] folders = home().listFiles();
        if (folders == null) return;
        for (File folder : folders) if (!folder.equals(except)) delete(folder);
    }

    private static void delete(File folder) {
        // The list goes first, so what's half gone never looks ready.
        new File(folder, LIST).delete();
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) file.delete();
        folder.delete();
    }

    private static void say(Context context, int words) {
        Main.LATER.post(() -> Toast.makeText(context, words, Toast.LENGTH_LONG).show());
    }
}
