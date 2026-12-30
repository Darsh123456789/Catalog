package com.catabooklog.catalogs;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** What all three widgets share: finding their size, and drawing themselves again. */
abstract class CatalogsWidget extends AppWidgetProvider {

    static final String OPEN = "com.catabooklog.catalogs.OPEN";
    private static final String MIDNIGHT = "com.catabooklog.catalogs.MIDNIGHT";
    private static final Class<?>[] ALL = { LatestWidget.class, StreakWidget.class, DrawerWidget.class };

    /** Draws this widget at one size, in dp. The store is null when nobody is signed in. */
    abstract RemoteViews draw(WidgetPainter painter, WidgetStore store, float width, float height);

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetStore store = WidgetStore.read(context);
        for (int id : ids) put(context, manager, id, store);
        wakeAtMidnight(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        put(context, manager, id, WidgetStore.read(context));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (MIDNIGHT.equals(intent.getAction())) refresh(context);
        else super.onReceive(context, intent);
    }

    /** Draws every widget there is again. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // Some phones have no widgets at all.
        WidgetStore store = WidgetStore.read(context);
        boolean any = false;
        for (Class<?> kind : ALL) {
            CatalogsWidget widget = kind == LatestWidget.class
                ? new LatestWidget()
                : kind == StreakWidget.class ? new StreakWidget() : new DrawerWidget();
            for (int id : manager.getAppWidgetIds(new ComponentName(context, kind))) {
                widget.put(context, manager, id, store);
                any = true;
            }
        }
        if (any) wakeAtMidnight(context);
    }

    private void put(Context context, AppWidgetManager manager, int id, WidgetStore store) {
        Bundle options = manager.getAppWidgetOptions(id);
        WidgetPainter painter = new WidgetPainter(context, store);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            List<SizeF> sizes = options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty()) {
                Map<SizeF, RemoteViews> views = new LinkedHashMap<>();
                // Android takes 16 at most. Phones ask for two, folding ones for four.
                for (SizeF size : new ArrayList<>(sizes).subList(0, Math.min(8, sizes.size()))) {
                    views.put(size, framed(context, draw(painter, store, size.getWidth(), size.getHeight())));
                }
                manager.updateAppWidget(id, new RemoteViews(views));
                return;
            }
        }
        // Upright, a widget is as narrow and as tall as it gets. On its side it's the other way round.
        int narrow = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int wide = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH);
        int low = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
        int tall = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (narrow <= 0 || low <= 0) {
            boolean big = this instanceof DrawerWidget;
            narrow = wide = low = tall = big ? 300 : 150;
        }
        RemoteViews upright = framed(context, draw(painter, store, narrow, Math.max(low, tall)));
        RemoteViews sideways = framed(context, draw(painter, store, Math.max(narrow, wide), low));
        manager.updateAppWidget(id, new RemoteViews(sideways, upright));
    }

    /**
     * Put in as a child, so the phone builds it from new every time. Otherwise a color set
     * for Dark would stay behind when someone goes back to following their phone.
     */
    private static RemoteViews framed(Context context, RemoteViews inside) {
        RemoteViews frame = new RemoteViews(context.getPackageName(), R.layout.widget_frame);
        frame.removeAllViews(R.id.widget_frame);
        frame.addView(R.id.widget_frame, inside);
        return frame;
    }

    /** Opens the app, on a page if there is one. The path goes to the site through CatalogsWidgets. */
    static PendingIntent open(Context context, String path) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (WidgetStore.isPath(path)) intent.setAction(OPEN).setData(Uri.parse("catalogs://open" + path));
        else intent.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** A new day empties today's tabs and turns a time into "Yesterday". */
    private static void wakeAtMidnight(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        long when = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 5000;
        Intent wake = new Intent(context, StreakWidget.class).setAction(MIDNIGHT);
        alarms.set(
            AlarmManager.RTC,
            when,
            PendingIntent.getBroadcast(context, 0, wake, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );
    }

    static boolean isNight(Context context) {
        int mode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }
}
