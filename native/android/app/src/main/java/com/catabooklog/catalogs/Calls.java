package com.catabooklog.catalogs;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * The phone's side of a call: ringing, the notification while you talk, and its buttons.
 * The call itself is in the page (see lib/line.ts). Everything here runs on the main thread.
 */
final class Calls {

    static final int RINGING = 1;
    static final int TALKING = 2;
    /** A message this old is about a call that's nearly over. */
    private static final long FRESH = 40_000;
    /** The same as NO_ANSWER in app/components/Phone.tsx. */
    private static final long RINGS = 45_000;
    /** How long the page has to pick up after someone presses Answer. */
    private static final long PATIENCE = 30_000;

    private static Call ringing;
    private static Call talking;
    private static CallScreen screen;
    /** Calls that ended. News of a hang-up can overtake the call itself. */
    private static final List<String> over = new ArrayList<>();

    private Calls() {}

    static Call talking() {
        return talking;
    }

    // Ringing

    /** A call arrived from the server. Runs off the main thread, since it fetches a photo. */
    static void arrived(Context context, Map<String, String> data) {
        String id = data.get("id");
        if (id == null || id.isEmpty()) return;
        long now = System.currentTimeMillis();
        long age = Math.max(0, now - number(data.get("sent"), now));
        if (age > FRESH) return;
        Call call = new Call(id, data.get("booth"), data.get("name"), "1".equals(data.get("video")), false);
        call.until = now + RINGS - age;
        call.pass = data.get("pass") == null ? "" : data.get("pass");
        call.photo = Photos.load(data.get("photo"), 1500);
        Main.run(() -> {
            boolean busy = talking != null || (ringing != null && !ringing.late());
            // With Catalogs open in front of you, the page does the ringing.
            if (busy || over.contains(id) || CatalogsPhone.hasCallsInFront()) return;
            ringing = call;
            show(context, RINGING, ring(context, call, false));
        });
    }

    /** The other side hung up, or it was picked up somewhere else. */
    static void hungUp(Context context, String id) {
        if (id == null || id.isEmpty()) return;
        Main.run(() -> {
            finished(id);
            if (ringing == null || ringing.id.equals(id)) stopRinging(context);
        });
    }

    static void stopRinging(Context context) {
        ringing = null;
        notifications(context).cancel(RINGING);
        if (screen != null) screen.finish();
    }

    /** Pressing a volume button quiets the ringing, as it does for any call. */
    static void quiet(Context context) {
        if (ringing == null || ringing.late()) return;
        notifications(context).cancel(RINGING);
        show(context, RINGING, ring(context, ringing, true));
    }

    /** What the ringing screen should show. Null once it's over. */
    static Call toShow(CallScreen from, Intent intent) {
        Call call = ringing != null ? ringing : Call.from(intent);
        if (call == null || call.late() || over.contains(call.id)) return null;
        ringing = call;
        screen = from;
        return call;
    }

    static void closed(CallScreen from) {
        if (screen == from) screen = null;
    }

    static void answer(Activity from, Call call, boolean video) {
        if (over.contains(call.id)) {
            stopRinging(from);
            return;
        }
        Call mine = ringing != null && ringing.id.equals(call.id) ? ringing : call;
        mine.video = video;
        talking = mine;
        tell("answer", mine);
        // The cover has to be in place before the page can show on top of a locked phone.
        CatalogsPhone.refresh();
        from.startActivity(new Intent(from, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        stopRinging(from);
        Context app = from.getApplicationContext();
        Main.LATER.postDelayed(() -> {
            if (talking != mine || mine.started) return;
            end(app);
            Decline.send(mine);
        }, PATIENCE);
    }

    static void decline(Context context, Call call) {
        finished(call.id);
        stopRinging(context);
        tell("decline", call);
        Decline.send(call);
    }

    // Talking

    /** The page is on a call. It can say so again if the video or the mute changes. */
    static void started(Context context, Call call, Boolean muted) {
        if (ringing != null && ringing.id.equals(call.id)) stopRinging(context);
        if (talking != null && talking.id.equals(call.id)) {
            call.connected = talking.connected;
            call.muted = talking.muted;
            if (call.photo == null) call.photo = talking.photo;
        }
        if (muted != null) call.muted = muted;
        call.started = true;
        talking = call;
        refresh(context);
    }

    static void photo(Context context, Call call, Bitmap photo) {
        if (talking != call || photo == null) return;
        call.photo = photo;
        refresh(context);
    }

    static void connected(Context context, String id) {
        if (talking == null || !talking.id.equals(id)) return;
        talking.started = true;
        if (talking.connected == 0) talking.connected = System.currentTimeMillis();
        refresh(context);
    }

    /** The page says it's over. */
    static void ended(Context context, String id) {
        finished(id);
        if (ringing != null && ringing.id.equals(id)) stopRinging(context);
        if (talking != null && talking.id.equals(id)) end(context);
    }

    static void hangUp(Context context) {
        Call call = talking;
        if (call == null) return;
        finished(call.id);
        end(context);
        // If the page never heard you answer, there's nothing to hang up, only a call to turn down.
        if (!CatalogsPhone.forget("call", "answer", call.id)) {
            tell("hangup", call);
            return;
        }
        tell("decline", call);
        Decline.send(call);
    }

    static void mute(Context context) {
        if (talking == null) return;
        talking.muted = !talking.muted;
        tell("mute", talking);
        refresh(context);
    }

    static void end(Context context) {
        talking = null;
        context.stopService(new Intent(context, CallService.class));
        notifications(context).cancel(TALKING);
        CatalogsPhone.refresh();
    }

    /** Brings the notification and the cover up to date. */
    static void refresh(Context context) {
        CatalogsPhone.refresh();
        if (talking == null || !talking.started) return;
        boolean canStart = CatalogsPhone.inFront() && allowed(context, Manifest.permission.RECORD_AUDIO);
        // Android only lets this begin while Catalogs is on the screen.
        if (canStart && CallService.wants(context, talking)) {
            try {
                context.startService(new Intent(context, CallService.class));
            } catch (IllegalStateException inBackground) {
                // Tried again when Catalogs comes back to the front.
            }
        } else if (CallService.isUp()) show(context, TALKING, ongoing(context, talking));
    }

    // Notifications

    private static Notification ring(Context context, Call call, boolean quiet) {
        Intent screenIntent = call.into(new Intent(context, CallScreen.class).setAction(CallScreen.RING));
        Intent answerIntent = call.into(new Intent(context, CallScreen.class).setAction(CallScreen.ANSWER));
        Intent declineIntent = call.into(new Intent(context, CallButtons.class).setAction(CallButtons.DECLINE));
        PendingIntent open = PendingIntent.getActivity(context, 1, screenIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS);
        PendingIntent answer = PendingIntent.getActivity(context, 2, answerIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS);
        PendingIntent decline = PendingIntent.getBroadcast(context, 3, declineIntent, FLAGS);
        Notification notification = common(context, call)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(person(call), decline, answer).setIsVideo(call.video))
            .setFullScreenIntent(open, true)
            .setContentIntent(open)
            .setTimeoutAfter(Math.max(1, call.until - System.currentTimeMillis()))
            .setShowWhen(false)
            .setSilent(quiet)
            .build();
        // Repeats the ringtone until someone does something.
        if (!quiet) notification.flags |= Notification.FLAG_INSISTENT;
        return notification;
    }

    static Notification ongoing(Context context, Call call) {
        Intent page = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return common(context, call)
            .setStyle(NotificationCompat.CallStyle.forOngoingCall(person(call), button(context, 4, CallButtons.HANG_UP)))
            .setContentIntent(PendingIntent.getActivity(context, 6, page, FLAGS))
            .addAction(
                call.muted ? R.drawable.call_quiet : R.drawable.call_mic,
                context.getString(call.muted ? R.string.call_unmute : R.string.call_mute),
                button(context, 5, CallButtons.MUTE)
            )
            .setUsesChronometer(call.connected > 0)
            .setShowWhen(call.connected > 0)
            .setWhen(call.connected > 0 ? call.connected : System.currentTimeMillis())
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setSilent(true)
            .build();
    }

    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private static NotificationCompat.Builder common(Context context, Call call) {
        return new NotificationCompat.Builder(context, News.CALLS)
            .setSmallIcon(R.drawable.note_icon)
            .setColor(ContextCompat.getColor(context, R.color.call_ink))
            .setContentTitle(call.name)
            .setContentText(context.getString(call.video ? R.string.call_video : R.string.call_voice))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true);
    }

    private static PendingIntent button(Context context, int number, String action) {
        return PendingIntent.getBroadcast(context, number, new Intent(context, CallButtons.class).setAction(action), FLAGS);
    }

    private static Person person(Call call) {
        Person.Builder person = new Person.Builder().setName(call.name).setImportant(true);
        if (call.photo != null) person.setIcon(IconCompat.createWithBitmap(call.photo));
        return person.build();
    }

    private static void show(Context context, int id, Notification notification) {
        News.channels(context);
        notifications(context).notify(id, notification);
    }

    private static NotificationManager notifications(Context context) {
        return context.getSystemService(NotificationManager.class);
    }

    // Small things

    static boolean allowed(Context context, String permission) {
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private static void tell(String action, Call call) {
        JSObject event = new JSObject();
        event.put("action", action);
        event.put("id", call.id);
        event.put("boothId", call.booth);
        event.put("video", call.video);
        if (action.equals("mute")) event.put("muted", call.muted);
        CatalogsPhone.tell("call", event);
    }

    private static void finished(String id) {
        if (id == null || id.isEmpty() || over.contains(id)) return;
        over.add(id);
        if (over.size() > 30) over.remove(0);
    }

    static long number(String text, long otherwise) {
        try {
            return text == null ? otherwise : Long.parseLong(text.trim());
        } catch (NumberFormatException wrong) {
            return otherwise;
        }
    }
}
