package com.catabooklog.catalogs;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CatalogsBar.class);
        registerPlugin(CatalogsPhone.class);
        registerPlugin(CatalogsShare.class);
        registerPlugin(CatalogsWidgets.class);
        // Coming back to Catalogs later shouldn't open the same link or share the same photo again.
        boolean again = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (again) setIntent(new Intent(Intent.ACTION_MAIN));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
