package com.catabooklog.catalogs;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Hears the buttons on a call's notification. Answer isn't here, since it has to open the app. */
public class CallButtons extends BroadcastReceiver {

    static final String DECLINE = "com.catabooklog.catalogs.DECLINE";
    static final String HANG_UP = "com.catabooklog.catalogs.HANG_UP";
    static final String MUTE = "com.catabooklog.catalogs.MUTE";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        Context app = context.getApplicationContext();
        if (HANG_UP.equals(action)) Calls.hangUp(app);
        else if (MUTE.equals(action)) Calls.mute(app);
        else if (DECLINE.equals(action)) {
            Call call = Call.from(intent);
            if (call != null) Calls.decline(app, call);
        }
    }
}
