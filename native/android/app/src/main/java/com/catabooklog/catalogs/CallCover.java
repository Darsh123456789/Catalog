package com.catabooklog.catalogs;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.view.View;
import android.view.ViewGroup;
import androidx.core.content.ContextCompat;

/**
 * Answering on a locked phone opens the page on top of the lock screen. This covers it, so
 * whoever holds the phone can talk and hang up, and sees nothing of your Drawer or your Booth.
 */
final class CallCover {

    private final Activity activity;
    private final View page;
    private CallView view;
    private final BroadcastReceiver unlocked = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refresh();
        }
    };

    CallCover(Activity activity, View page) {
        this.activity = activity;
        this.page = page;
    }

    void refresh() {
        Call call = Calls.talking();
        if (!lock().isKeyguardLocked()) {
            CallScreen.overLock(activity, false);
            remove();
        } else if (call == null) {
            // Back behind the lock. The cover stays on until the phone is unlocked.
            CallScreen.overLock(activity, false);
            if (view != null) activity.moveTaskToBack(true);
        } else if (view != null || !call.started) {
            add();
            draw(call);
            CallScreen.overLock(activity, true);
        }
    }

    private void add() {
        if (view != null) return;
        view = new CallView(activity);
        view.setElevation(1000);
        activity.addContentView(view, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // Screen readers shouldn't read out what's covered.
        page.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        ContextCompat.registerReceiver(activity, unlocked, new IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    void remove() {
        if (view == null) return;
        ((ViewGroup) view.getParent()).removeView(view);
        view = null;
        page.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        activity.unregisterReceiver(unlocked);
    }

    private void draw(Call call) {
        view.show(call);
        if (call.connected > 0) view.count(call.connected);
        else view.say(R.string.call_connecting);
        int soft = 0x26ffffff;
        view.clearButtons();
        view.button(
            call.muted ? R.drawable.call_quiet : R.drawable.call_mic,
            call.muted ? R.string.call_unmute : R.string.call_mute,
            call.muted ? Color.WHITE : soft,
            call.muted ? Color.BLACK : Color.WHITE,
            0,
            () -> Calls.mute(activity)
        );
        view.button(R.drawable.call_open, R.string.call_unlock, soft, Color.WHITE, 0, () -> lock().requestDismissKeyguard(activity, null));
        view.button(R.drawable.call_phone, R.string.call_hang_up, activity.getColor(R.color.call_red), Color.WHITE, 135, () -> Calls.hangUp(activity));
    }

    private KeyguardManager lock() {
        return activity.getSystemService(KeyguardManager.class);
    }
}
