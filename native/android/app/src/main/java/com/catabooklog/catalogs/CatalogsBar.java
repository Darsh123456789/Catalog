package com.catabooklog.catalogs;

import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.StateListDrawable;
import android.util.Base64;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import androidx.appcompat.view.ContextThemeWrapper;
import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.material.badge.BadgeDrawable;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.navigation.NavigationBarView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The bar along the bottom. It's Google's own, with Catalogs' icons and colors inside.
 * The site says what to show (see app/components/NativeShell.tsx) and hears about taps.
 */
@CapacitorPlugin(name = "CatalogsBar")
public class CatalogsBar extends Plugin {

    private BottomNavigationView bar;
    private final List<String> ids = new ArrayList<>();
    private boolean shown = false;

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> {
            bar = new BottomNavigationView(
                new ContextThemeWrapper(getContext(), com.google.android.material.R.style.Theme_Material3_DayNight_NoActionBar)
            );
            bar.setLabelVisibilityMode(NavigationBarView.LABEL_VISIBILITY_LABELED);
            bar.setItemIconTintList(null);
            // The icon itself fills with your accent, so it needs no pill behind it.
            bar.setItemActiveIndicatorEnabled(false);
            bar.setElevation(0);
            bar.setVisibility(View.GONE);
            // Taps go to the site first. It answers with what to light up.
            bar.setOnItemSelectedListener((item) -> {
                JSObject tapped = new JSObject();
                tapped.put("id", ids.get(item.getItemId()));
                notifyListeners("tab", tapped);
                return false;
            });
            CoordinatorLayout.LayoutParams place = new CoordinatorLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            );
            place.gravity = Gravity.BOTTOM;
            ((ViewGroup) getBridge().getWebView().getParent()).addView(bar, place);
            ViewCompat.setOnApplyWindowInsetsListener(bar, (view, insets) -> {
                Insets edges = insets.getInsets(WindowInsetsCompat.Type.navigationBars() | WindowInsetsCompat.Type.displayCutout());
                view.setPadding(edges.left, 0, edges.right, edges.bottom);
                return insets;
            });
        });
    }

    /** The icons, drawn by the site in its current colors. */
    @PluginMethod
    public void icons(PluginCall call) {
        JSArray tabs = call.getArray("tabs");
        getActivity().runOnUiThread(() -> {
            try {
                Menu menu = bar.getMenu();
                int size = Math.round(25 * getContext().getResources().getDisplayMetrics().density);
                bar.setItemIconSize(size);
                for (int i = 0; i < tabs.length(); i++) {
                    JSONObject tab = tabs.getJSONObject(i);
                    if (i >= ids.size()) {
                        ids.add(tab.getString("id"));
                        menu.add(0, i, i, tab.getString("title"));
                    }
                    StateListDrawable icon = new StateListDrawable();
                    icon.addState(new int[] { android.R.attr.state_checked }, picture(tab.getString("selectedIcon")));
                    icon.addState(new int[] {}, picture(tab.getString("icon")));
                    menu.getItem(i).setIcon(icon);
                }
                call.resolve();
            } catch (JSONException wrong) {
                call.reject(wrong.getMessage());
            }
        });
    }

    @PluginMethod
    public void update(PluginCall call) {
        boolean hidden = Boolean.TRUE.equals(call.getBoolean("hidden", false));
        String selected = call.getString("selected");
        JSObject badges = call.getObject("badges", new JSObject());
        int ink = Color.parseColor(call.getString("ink", "#1b2420"));
        int paper = Color.parseColor(call.getString("paper", "#ffffff"));
        getActivity().runOnUiThread(() -> {
            bar.setBackgroundColor(paper);
            getBridge().getWebView().setBackgroundColor(paper);
            bar.setItemTextColor(ColorStateList.valueOf(ink));
            bar.setItemRippleColor(ColorStateList.valueOf((ink & 0xffffff) | 0x1f000000));
            Menu menu = bar.getMenu();
            // A page that isn't one of the tabs lights none of them up.
            menu.setGroupCheckable(0, true, false);
            for (int i = 0; i < ids.size(); i++) {
                MenuItem item = menu.getItem(i);
                item.setChecked(ids.get(i).equals(selected));
                int count = badges.optInt(ids.get(i), 0);
                if (count > 0) {
                    BadgeDrawable badge = bar.getOrCreateBadge(i);
                    badge.setNumber(count);
                    badge.setBackgroundColor(ink);
                    badge.setBadgeTextColor(paper);
                } else bar.removeBadge(i);
            }
            menu.setGroupCheckable(0, true, true);
            show(!hidden);
            call.resolve();
        });
    }

    @PluginMethod
    public void refreshed(PluginCall call) {
        call.resolve();
    }

    private void show(boolean on) {
        if (on == shown) return;
        shown = on;
        bar.animate().cancel();
        if (on) {
            bar.setVisibility(View.VISIBLE);
            ViewCompat.requestApplyInsets(bar);
            bar.setAlpha(0);
            bar.setTranslationY(bar.getHeight() / 3f);
            bar.animate().alpha(1).translationY(0).setDuration(200).withEndAction(null);
        } else {
            bar.animate().alpha(0).translationY(bar.getHeight() / 3f).setDuration(150).withEndAction(() -> bar.setVisibility(View.GONE));
        }
    }

    private BitmapDrawable picture(String base64) {
        byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
        Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        bitmap.setDensity(getContext().getResources().getDisplayMetrics().densityDpi);
        return new BitmapDrawable(getContext().getResources(), bitmap);
    }
}
