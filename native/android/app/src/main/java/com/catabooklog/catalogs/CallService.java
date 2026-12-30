package com.catabooklog.catalogs;

import android.Manifest;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import androidx.core.app.ServiceCompat;

/**
 * Keeps a call going when Catalogs isn't on the screen. Without it Android turns off the
 * microphone and the sound. It does nothing else: the call is in the page.
 */
public class CallService extends Service {

    /** What it's allowed to use right now, or 0 when it isn't running. */
    private static int using = 0;

    static boolean isUp() {
        return using != 0;
    }

    /** Whether starting it, or starting it again, would add anything. */
    static boolean wants(Context context, Call call) {
        return (needs(context, call) & ~using) != 0;
    }

    private static int needs(Context context, Call call) {
        int needs = 0;
        if (Calls.allowed(context, Manifest.permission.RECORD_AUDIO)) needs |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
        if (call.video && Calls.allowed(context, Manifest.permission.CAMERA)) needs |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
        return needs;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Call call = Calls.talking();
        int needs = call == null ? 0 : using | needs(this, call);
        if (needs == 0) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            ServiceCompat.startForeground(this, Calls.TALKING, Calls.ongoing(this, call), needs);
            using = needs;
        } catch (RuntimeException refused) {
            // Android says no if Catalogs left the screen at just this moment. What was allowed before still is.
            if (using == 0) stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** Someone swiped Catalogs away. The page is gone, and the call with it. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        boolean page = rootIntent == null || rootIntent.getComponent() == null || MainActivity.class.getName().equals(rootIntent.getComponent().getClassName());
        if (page) Calls.end(this);
    }

    @Override
    public void onDestroy() {
        using = 0;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
