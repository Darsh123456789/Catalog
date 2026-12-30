package com.catabooklog.catalogs;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;

/** The whole-screen version of an incoming call, which also shows on a locked phone. */
public class CallScreen extends Activity {

    static final String RING = "com.catabooklog.catalogs.RING";
    static final String ANSWER = "com.catabooklog.catalogs.ANSWER";

    private final Runnable tooLate = this::finish;
    private Call call;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        overLock(this, true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) setTurnScreenOn(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        look(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        look(intent);
    }

    private void look(Intent intent) {
        call = Calls.toShow(this, intent);
        Main.LATER.removeCallbacks(tooLate);
        if (call == null) {
            finish();
            return;
        }
        if (ANSWER.equals(intent.getAction())) {
            // Only once, even if Android brings this screen back.
            intent.setAction(RING);
            answer(call.video);
            if (isFinishing()) return;
        }
        Main.LATER.postDelayed(tooLate, call.until - System.currentTimeMillis());
        CallView view = new CallView(this);
        view.show(call);
        view.say(call.video ? R.string.call_video : R.string.call_voice);
        int accent = getColor(R.color.call_accent);
        int ink = getColor(R.color.call_ink);
        view.button(R.drawable.call_phone, R.string.call_decline, getColor(R.color.call_red), Color.WHITE, 135, () -> Calls.decline(this, call));
        view.button(R.drawable.call_phone, R.string.call_answer, accent, ink, 0, () -> answer(false));
        if (call.video) view.button(R.drawable.call_video, R.string.call_answer_video, accent, ink, 0, () -> answer(true));
        setContentView(view);
    }

    private void answer(boolean video) {
        KeyguardManager lock = getSystemService(KeyguardManager.class);
        boolean mayTalk = Calls.allowed(this, Manifest.permission.RECORD_AUDIO);
        boolean maySee = !video || Calls.allowed(this, Manifest.permission.CAMERA);
        if (!lock.isKeyguardLocked() || (mayTalk && maySee)) {
            Calls.answer(this, call, video);
            finish();
            return;
        }
        // Android has to ask about the microphone first, and it only does that on an unlocked phone.
        lock.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override
            public void onDismissSucceeded() {
                if (isFinishing()) return;
                Calls.answer(CallScreen.this, call, video);
                finish();
            }
        });
    }

    @Override
    public boolean onKeyDown(int key, KeyEvent event) {
        if (key != KeyEvent.KEYCODE_VOLUME_DOWN && key != KeyEvent.KEYCODE_VOLUME_UP) return super.onKeyDown(key, event);
        if (event.getRepeatCount() == 0) Calls.quiet(this);
        return true;
    }

    @Override
    protected void onDestroy() {
        Main.LATER.removeCallbacks(tooLate);
        Calls.closed(this);
        super.onDestroy();
    }

    /** Lets a screen show on top of the lock screen, or stops it. */
    static void overLock(Activity activity, boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) activity.setShowWhenLocked(on);
        else if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
    }
}
