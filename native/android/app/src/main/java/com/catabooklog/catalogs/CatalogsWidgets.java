package com.catabooklog.catalogs;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import org.json.JSONException;

/**
 * Hands the site's latest cards and streak to the Home Screen widgets, and tells the site
 * which page a tap on a widget should open.
 */
@CapacitorPlugin(name = "CatalogsWidgets")
public class CatalogsWidgets extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        try {
            WidgetStore.save(getContext(), call.getData());
            CatalogsWidget.refresh(getContext());
            call.resolve();
        } catch (IOException | JSONException wrong) {
            call.reject(wrong.getMessage());
        }
    }

    /** Signing out. Everything goes before the site hears back. */
    @PluginMethod
    public void clear(PluginCall call) {
        WidgetStore.clear(getContext());
        CatalogsWidget.refresh(getContext());
        call.resolve();
    }

    /** Also called with the tap that started the app. The site hears it once it's listening. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!CatalogsWidget.OPEN.equals(intent.getAction()) || intent.getData() == null) return;
        String path = intent.getData().getEncodedPath();
        // Coming back from the list of recent apps isn't another tap.
        boolean again = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        intent.setAction(Intent.ACTION_MAIN);
        intent.setData(null);
        if (again || !WidgetStore.isPath(path)) return;
        JSObject opened = new JSObject();
        opened.put("path", path);
        notifyListeners("open", opened, true);
    }
}
