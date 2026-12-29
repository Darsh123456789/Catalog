package com.catabooklog.catalogs;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CatalogsBar.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
