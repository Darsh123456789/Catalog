package com.catabooklog.catalogs;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * Where the shortcuts on the app's icon go first. Android closes whatever is open in the place
 * a shortcut leads to, which would cut off a call. This has nothing to close, and passes it on.
 */
public class ShortcutDoor extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        startActivity(
            new Intent(Intent.ACTION_VIEW, getIntent().getData(), this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        );
        finish();
    }
}
