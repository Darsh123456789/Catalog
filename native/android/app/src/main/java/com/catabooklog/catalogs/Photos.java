package com.catabooklog.catalogs;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Shader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** Fetches a caller's photo and cuts it round, as it is everywhere else in Catalogs. */
final class Photos {

    private static final int SIZE = 256;
    private static final int MOST = 3_000_000;
    private static final ExecutorService fetching = Executors.newCachedThreadPool();

    private Photos() {}

    /** Null if there isn't one, or it takes too long. A ringing phone shouldn't wait for a picture. */
    static Bitmap load(String address, long patience) {
        if (address == null || !address.startsWith("https://")) return null;
        Future<Bitmap> photo = fetching.submit(() -> fetch(address));
        try {
            return photo.get(patience, TimeUnit.MILLISECONDS);
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        } catch (Exception slowOrBroken) {
            photo.cancel(true);
        }
        return null;
    }

    private static Bitmap fetch(String address) throws IOException {
        HttpURLConnection line = (HttpURLConnection) new URL(address).openConnection();
        line.setConnectTimeout(5000);
        line.setReadTimeout(5000);
        try (InputStream in = line.getInputStream()) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] piece = new byte[16_384];
            for (int read; (read = in.read(piece)) > 0; ) {
                all.write(piece, 0, read);
                if (all.size() > MOST) return null;
            }
            return round(all.toByteArray());
        } finally {
            line.disconnect();
        }
    }

    private static Bitmap round(byte[] bytes) {
        BitmapFactory.Options look = new BitmapFactory.Options();
        look.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, look);
        int side = Math.min(look.outWidth, look.outHeight);
        if (side <= 0) return null;
        BitmapFactory.Options small = new BitmapFactory.Options();
        small.inSampleSize = Math.max(1, Integer.highestOneBit(side / SIZE));
        Bitmap photo = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, small);
        if (photo == null) return null;
        float scale = SIZE / (float) Math.min(photo.getWidth(), photo.getHeight());
        Bitmap round = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(round);
        canvas.scale(scale, scale);
        float across = SIZE / scale;
        canvas.translate((across - photo.getWidth()) / 2, (across - photo.getHeight()) / 2);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(new BitmapShader(photo, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        canvas.drawCircle(photo.getWidth() / 2f, photo.getHeight() / 2f, across / 2, paint);
        return round;
    }
}
