package com.catabooklog.catalogs;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.Arrays;
import java.util.Map;

/** Everything Catalogs tells you about that isn't a call, and the three kinds of notification. */
final class News {

    static final String CALLS = "calls";
    private static final String BOOTH = "booth";
    private static final String REST = "rest";
    private static final int NUMBER = 10;
    private static final String PAGE = "catalogs.page";

    private News() {}

    /** People find these under Catalogs in their phone's settings. Making them again changes nothing. */
    static void channels(Context context) {
        NotificationChannel calls = new NotificationChannel(CALLS, context.getString(R.string.channel_calls), NotificationManager.IMPORTANCE_HIGH);
        // The phone's own ringtone, whichever one that is.
        calls.setSound(
            Settings.System.DEFAULT_RINGTONE_URI,
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        );
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[] { 0, 1000, 1000 });
        calls.setShowBadge(false);
        NotificationChannel booth = new NotificationChannel(BOOTH, context.getString(R.string.channel_booth), NotificationManager.IMPORTANCE_HIGH);
        NotificationChannel rest = new NotificationChannel(REST, context.getString(R.string.channel_rest), NotificationManager.IMPORTANCE_DEFAULT);
        notifications(context).createNotificationChannels(Arrays.asList(calls, booth, rest));
    }

    static void show(Context context, Map<String, String> data) {
        String title = data.get("title");
        String body = data.get("body");
        if (empty(title) && empty(body)) return;
        String found = Links.path(data.get("url"));
        String path = found == null ? "/notifications" : found;
        String tag = empty(data.get("tag")) ? path : data.get("tag");
        boolean booth = Links.isBooth(path);

        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(Links.SITE + path), context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Bundle extras = new Bundle();
        extras.putString(PAGE, Links.page(path));
        NotificationCompat.Builder news = new NotificationCompat.Builder(context, booth ? BOOTH : REST)
            .setSmallIcon(R.drawable.note_icon)
            .setColor(ContextCompat.getColor(context, R.color.call_ink))
            .setContentTitle(empty(title) ? context.getString(R.string.app_name) : title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(booth ? NotificationCompat.CATEGORY_MESSAGE : NotificationCompat.CATEGORY_SOCIAL)
            .setContentIntent(
                PendingIntent.getActivity(context, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
            )
            .addExtras(extras)
            .setAutoCancel(true);
        int count = (int) Calls.number(data.get("badge"), 0);
        if (count > 0) news.setNumber(count);
        Notification made = news.build();
        Main.run(() -> {
            // You're already looking at it.
            if (booth && CatalogsPhone.isLookingAt(path)) return;
            channels(context);
            notifications(context).notify(tag, NUMBER, made);
        });
    }

    /** Takes down what you've since seen. A null page means all of it. */
    static void clear(Context context, String page) {
        for (StatusBarNotification shown : notifications(context).getActiveNotifications()) {
            if (shown.getId() != NUMBER) continue;
            if (page == null || page.equals(shown.getNotification().extras.getString(PAGE))) {
                notifications(context).cancel(shown.getTag(), NUMBER);
            }
        }
    }

    private static boolean empty(String text) {
        return text == null || text.trim().isEmpty();
    }

    private static NotificationManager notifications(Context context) {
        return context.getSystemService(NotificationManager.class);
    }
}
