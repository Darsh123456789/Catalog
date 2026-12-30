package com.catabooklog.catalogs;

import android.widget.RemoteViews;

/** Today's tabs, and the days so far. */
public class StreakWidget extends CatalogsWidget {

    @Override
    RemoteViews draw(WidgetPainter painter, WidgetStore store, float width, float height) {
        if (store == null) return painter.note(R.string.widget_out_streak, false);
        return painter.streak(store.streak, store.accent, width, height);
    }
}
