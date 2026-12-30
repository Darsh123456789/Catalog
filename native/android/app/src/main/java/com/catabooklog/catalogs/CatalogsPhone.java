package com.catabooklog.catalogs;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.ArrayList;
import java.util.List;

/**
 * Notifications and calls, between the site and the phone. The site says when a call begins
 * and ends (see app/components/Phone.tsx) and hears about taps and the phone's own buttons.
 */
@CapacitorPlugin(
    name = "CatalogsPhone",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class CatalogsPhone extends Plugin {

    /** An event for the page, and when it happened. */
    private static final class Event {

        final String name;
        final JSObject data;
        final long at = System.currentTimeMillis();

        Event(String name, JSObject data) {
            this.name = name;
            this.data = data;
        }
    }

    /** The page that's open, if there is one. */
    private static CatalogsPhone live;
    /** What happened while no page was listening. */
    private static final List<Event> early = new ArrayList<>();
    /** The page's questions that wait for Google to answer. */
    private static final List<PluginCall> asking = new ArrayList<>();
    /** After this long, nobody is still waiting for an answer to a call. */
    private static final long STALE = 60_000;
    private static final long PATIENCE = 20_000;

    private boolean inFront = false;
    private CallCover cover;

    @Override
    public void load() {
        // A call can't outlive its page, so one that's still marked as going is left over.
        Call call = Calls.talking();
        if (call != null && call.started) Calls.end(getContext().getApplicationContext());
        live = this;
        cover = new CallCover(getActivity(), getBridge().getWebView());
        cover.refresh();
    }

    // What the page can ask for

    @PluginMethod
    public void state(PluginCall call) {
        JSObject state = new JSObject();
        state.put("allowed", allowed());
        call.resolve(state);
    }

    @PluginMethod
    public void register(PluginCall call) {
        if (allowed().equals("ask")) requestPermissionForAlias("notifications", call, "asked");
        else findToken(call);
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        if (call != null) findToken(call);
    }

    private void findToken(PluginCall call) {
        if (!allowed().equals("yes")) {
            call.resolve(answer(null));
            return;
        }
        Context context = getContext().getApplicationContext();
        kept(context).edit().putBoolean("wanted", true).apply();
        News.channels(context);
        synchronized (asking) {
            asking.add(call);
        }
        FirebaseMessaging google = FirebaseMessaging.getInstance();
        google.setAutoInitEnabled(true);
        // The token itself comes to registered(), below.
        google.register().addOnFailureListener((wrong) -> giveUp(call));
        Main.LATER.postDelayed(() -> giveUp(call), PATIENCE);
    }

    private static void giveUp(PluginCall call) {
        synchronized (asking) {
            if (!asking.remove(call)) return;
        }
        call.reject("Your phone couldn't reach Google to turn notifications on. Try again.");
    }

    static void registered(Context context, String token) {
        if (!isWanted(context)) return;
        List<PluginCall> waiting;
        synchronized (asking) {
            waiting = new ArrayList<>(asking);
            asking.clear();
        }
        for (PluginCall call : waiting) call.resolve(answer(token));
        if (waiting.isEmpty()) tell("token", answer(token));
    }

    private static JSObject answer(String token) {
        JSObject answer = new JSObject();
        CatalogsPhone page = live;
        answer.put("allowed", token != null ? "yes" : page == null ? "no" : page.allowed());
        answer.put("platform", "android");
        if (token != null) answer.put("token", token);
        return answer;
    }

    /** Also for signing out, so the next person on this phone gets nothing of yours. */
    @PluginMethod
    public void unregister(PluginCall call) {
        Context context = getContext().getApplicationContext();
        kept(context).edit().putBoolean("wanted", false).apply();
        forget("token", null, null);
        News.clear(context, null);
        Main.run(() -> Calls.stopRinging(context));
        if (hasFirebase()) {
            FirebaseMessaging.getInstance().setAutoInitEnabled(false);
            FirebaseMessaging.getInstance().unregister();
        }
        // From here on this phone ignores what arrives, so the page needn't wait for Google.
        call.resolve();
    }

    /** Android has no number to set. Notifications put the dot on the icon, so old ones go. */
    @PluginMethod
    public void badge(PluginCall call) {
        Integer count = call.getInt("count", 0);
        Context context = getContext().getApplicationContext();
        if (count == null || count <= 0) News.clear(context, null);
        else Main.run(() -> {
            if (inFront) News.clear(context, page());
        });
        call.resolve();
    }

    @PluginMethod
    public void callStarted(PluginCall call) {
        Call started = new Call(
            call.getString("id"),
            call.getString("boothId"),
            call.getString("name"),
            Boolean.TRUE.equals(call.getBoolean("video", false)),
            Boolean.TRUE.equals(call.getBoolean("outgoing", false))
        );
        if (started.id.isEmpty()) {
            call.reject("A call needs its id.");
            return;
        }
        Context context = getContext().getApplicationContext();
        String address = call.getString("photo");
        Boolean muted = call.getBoolean("muted");
        Main.run(() -> Calls.started(context, started, muted));
        call.resolve();
        if (started.photo != null || address == null) return;
        new Thread(() -> {
            Bitmap photo = Photos.load(address, 10_000);
            Main.run(() -> Calls.photo(context, started, photo));
        }).start();
    }

    @PluginMethod
    public void callConnected(PluginCall call) {
        Main.run(() -> Calls.connected(getContext().getApplicationContext(), call.getString("id")));
        call.resolve();
    }

    @PluginMethod
    public void callEnded(PluginCall call) {
        Main.run(() -> Calls.ended(getContext().getApplicationContext(), call.getString("id")));
        call.resolve();
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        call.resolve();
    }

    private String allowed() {
        // Without google-services.json there's nothing to turn on yet.
        if (!hasFirebase()) return "no";
        if (NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) return "yes";
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return "no";
        PermissionState state = getPermissionState("notifications");
        return state == PermissionState.PROMPT || state == PermissionState.PROMPT_WITH_RATIONALE ? "ask" : "no";
    }

    private boolean hasFirebase() {
        return !FirebaseApp.getApps(getContext()).isEmpty();
    }

    static boolean isWanted(Context context) {
        return kept(context).getBoolean("wanted", false);
    }

    private static SharedPreferences kept(Context context) {
        return context.getSharedPreferences("CatalogsPhone", Context.MODE_PRIVATE);
    }

    // What the page hears about

    /** Kept until the page listens, even if it hasn't loaded or isn't open. */
    static void tell(String name, JSObject data) {
        synchronized (early) {
            // Only the newest token is any use.
            if (name.equals("token")) early.removeIf((event) -> event.name.equals("token"));
            early.add(new Event(name, data));
        }
        CatalogsPhone page = live;
        if (page != null) page.deliver();
    }

    /** Takes back something the page hasn't heard yet. True if there was anything. */
    static boolean forget(String name, String action, String id) {
        synchronized (early) {
            return early.removeIf((event) ->
                event.name.equals(name) &&
                (action == null || (action.equals(event.data.getString("action")) && id.equals(event.data.getString("id"))))
            );
        }
    }

    private void deliver() {
        execute(() -> {
            List<Event> ready = new ArrayList<>();
            synchronized (early) {
                long now = System.currentTimeMillis();
                early.removeIf((event) -> event.name.equals("call") && now - event.at > STALE);
                for (Event event : early) if (hasListeners(event.name)) ready.add(event);
                early.removeAll(ready);
            }
            for (Event event : ready) notifyListeners(event.name, event.data);
        });
    }

    @Override
    @PluginMethod(returnType = PluginMethod.RETURN_NONE)
    public void addListener(PluginCall call) {
        super.addListener(call);
        deliver();
    }

    /** Capacitor calls this when the page loads again from nothing, which also ends a call. */
    @Override
    public void removeAllListeners() {
        super.removeAllListeners();
        Context context = getContext().getApplicationContext();
        Main.LATER.post(() -> {
            Call call = Calls.talking();
            if (live == this && call != null && call.started) Calls.end(context);
        });
    }

    /** A link, a shortcut or a notification: they all arrive as an address. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            String path = Links.path(intent.getDataString());
            if (path != null) {
                JSObject open = new JSObject();
                open.put("url", path);
                tell("open", open);
            }
        }
        cover.refresh();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        inFront = true;
        Calls.refresh(getContext().getApplicationContext());
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        inFront = false;
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        cover.remove();
        if (live != this) return;
        live = null;
        Call call = Calls.talking();
        if (call != null && call.started) Calls.end(getContext().getApplicationContext());
    }

    // What the rest of the app wants to know about the page

    static void refresh() {
        if (live != null) live.cover.refresh();
    }

    static boolean inFront() {
        return live != null && live.inFront;
    }

    /** Whether the page is on the screen and would ring by itself. */
    static boolean hasCallsInFront() {
        return inFront() && live.hasListeners("call");
    }

    static boolean isLookingAt(String path) {
        return inFront() && live.page().equals(Links.page(path));
    }

    private String page() {
        String address = getBridge().getWebView().getUrl();
        String path = address == null ? null : Uri.parse(address).getPath();
        return Links.page(path);
    }
}
