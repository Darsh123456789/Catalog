package com.catabooklog.catalogs;

import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Tells the server that a ringing call was turned down. The page may not be there to pass it
 * on, and then the caller would go on ringing. Hearing it twice does no harm.
 */
final class Decline {

    private Decline() {}

    static void send(Call call) {
        // Both came from our own server, and neither may break out of the message below.
        if (!call.id.matches("[0-9a-fA-F-]{36}") || !call.pass.matches("[0-9a-fA-F-]{36}")) return;
        new Thread(() -> {
            HttpURLConnection line = null;
            try {
                line = (HttpURLConnection) new URL(Links.SITE + "/api/decline").openConnection();
                line.setRequestMethod("POST");
                line.setConnectTimeout(8000);
                line.setReadTimeout(8000);
                line.setDoOutput(true);
                line.setRequestProperty("Content-Type", "application/json");
                String words = "{\"id\":\"" + call.id + "\",\"pass\":\"" + call.pass + "\"}";
                try (OutputStream out = line.getOutputStream()) {
                    out.write(words.getBytes(StandardCharsets.UTF_8));
                }
                line.getResponseCode();
            } catch (IOException offline) {
                // It rings out by itself after 45 seconds.
            } finally {
                if (line != null) line.disconnect();
            }
        }).start();
    }
}
