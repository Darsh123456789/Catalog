package com.catabooklog.catalogs;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.util.AtomicFile;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the widgets show. One private file that never leaves the phone. No file means signed out. */
final class WidgetStore {

    static final int PISTACHIO = 0xffcfdd8b;
    private static final Object LOCK = new Object();

    final List<Card> cards = new ArrayList<>();
    Streak streak;
    int accent;
    String theme;

    static final class Card {

        String name;
        String words;
        String url;
        String photo;
        Instant at;
        int color;
        private Bitmap decoded;

        /** Made small on purpose, because a widget can only carry so much picture. */
        Bitmap picture(boolean thumb) {
            if (photo == null) return null;
            if (decoded != null) return decoded; // Shared by every size of the widget.
            try {
                byte[] bytes = Base64.decode(photo.substring(photo.indexOf(',') + 1), Base64.DEFAULT);
                BitmapFactory.Options how = new BitmapFactory.Options();
                how.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, how);
                int most = thumb ? 200 : 400;
                how.inSampleSize = 1;
                while (Math.max(how.outWidth, how.outHeight) / how.inSampleSize > most) how.inSampleSize *= 2;
                how.inJustDecodeBounds = false;
                decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, how);
                return decoded;
            } catch (IllegalArgumentException unreadable) {
                return null;
            }
        }
    }

    static final class Streak {

        final int days;
        final int today;
        final int target;

        Streak(int days, int today, int target) {
            this.days = Math.max(0, days);
            this.today = Math.max(0, today);
            this.target = Math.max(1, Math.min(5, target));
        }

        /**
         * The same streak on a later day. A streak lives until the end of the day after the
         * last finished one, the same rule as get_streak in the database.
         */
        Streak on(LocalDate saved, LocalDate now) {
            long passed = ChronoUnit.DAYS.between(saved, now);
            if (passed <= 0) return this;
            return new Streak(passed == 1 && today >= target ? days : 0, 0, target);
        }
    }

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "widgets.json"));
    }

    static void save(Context context, JSONObject data) throws IOException, JSONException {
        JSONObject kept = tidy(data);
        kept.put("saved", System.currentTimeMillis());
        synchronized (LOCK) {
            AtomicFile file = file(context);
            FileOutputStream out = file.startWrite();
            try {
                out.write(kept.toString().getBytes(StandardCharsets.UTF_8));
                file.finishWrite(out);
            } catch (IOException wrong) {
                file.failWrite(out);
                throw wrong;
            }
        }
    }

    static void clear(Context context) {
        synchronized (LOCK) {
            file(context).delete();
        }
    }

    /** Null when nobody is signed in. */
    static WidgetStore read(Context context) {
        synchronized (LOCK) {
            try {
                byte[] bytes = file(context).readFully();
                return parse(new JSONObject(new String(bytes, StandardCharsets.UTF_8)), ZoneId.systemDefault(), Instant.now());
            } catch (IOException | JSONException missing) {
                return null;
            }
        }
    }

    /** Only what the widgets use, so nothing else about anyone is kept. */
    static JSONObject tidy(JSONObject data) throws JSONException {
        JSONObject kept = new JSONObject();
        for (String key : new String[] { "streak", "accent", "theme" }) if (!data.isNull(key)) kept.put(key, data.get(key));
        JSONArray latest = new JSONArray();
        JSONArray given = data.optJSONArray("latest");
        for (int i = 0; given != null && i < given.length() && latest.length() < 3; i++) {
            JSONObject from = given.optJSONObject(i);
            if (from == null) continue;
            JSONObject card = new JSONObject();
            for (String key : new String[] { "name", "words", "photo", "at", "url", "color" }) {
                if (!from.isNull(key)) card.put(key, from.get(key));
            }
            latest.put(card);
        }
        kept.put("latest", latest);
        return kept;
    }

    static WidgetStore parse(JSONObject data, ZoneId zone, Instant now) {
        WidgetStore store = new WidgetStore();
        store.accent = color(data.optString("accent"), PISTACHIO);
        store.theme = data.optString("theme", "auto");
        JSONObject streak = data.optJSONObject("streak");
        if (streak == null) streak = new JSONObject();
        LocalDate saved = Instant.ofEpochMilli(data.optLong("saved", now.toEpochMilli())).atZone(zone).toLocalDate();
        store.streak = new Streak(streak.optInt("days"), streak.optInt("today"), streak.optInt("target", 1)).on(
            saved,
            now.atZone(zone).toLocalDate()
        );
        JSONArray latest = data.optJSONArray("latest");
        for (int i = 0; latest != null && i < latest.length(); i++) {
            JSONObject from = latest.optJSONObject(i);
            if (from == null) continue;
            Card card = new Card();
            card.name = from.optString("name").trim();
            card.words = from.optString("words").trim();
            if (card.words.length() > 280) card.words = card.words.substring(0, 280);
            card.photo = from.has("photo") ? from.optString("photo") : null;
            card.url = from.optString("url");
            card.at = when(from.opt("at"));
            card.color = color(from.optString("color"), store.accent);
            store.cards.add(card);
        }
        return store;
    }

    /** A page on the site. Never another address. */
    static boolean isPath(String path) {
        return path != null && path.startsWith("/") && !path.startsWith("//") && path.indexOf('\\') < 0;
    }

    private static Instant when(Object at) {
        if (at instanceof Number) return Instant.ofEpochMilli(((Number) at).longValue());
        try {
            return at == null ? null : OffsetDateTime.parse(at.toString()).toInstant();
        } catch (DateTimeException unreadable) {
            return null;
        }
    }

    private static int color(String hex, int otherwise) {
        return hex.matches("#[0-9a-fA-F]{6}") ? Color.parseColor(hex) : otherwise;
    }
}
