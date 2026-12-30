package com.catabooklog.catalogs;

import android.widget.RemoteViews;

/** The three latest cards, stacked like dividers. */
public class DrawerWidget extends CatalogsWidget {

    @Override
    RemoteViews draw(WidgetPainter painter, WidgetStore store, float width, float height) {
        boolean dividers = height >= 260;
        if (store == null) return painter.note(R.string.widget_out_cards, dividers);
        if (store.cards.isEmpty()) return painter.note(R.string.widget_empty, dividers);
        int room = height >= 300 ? 3 : height >= 200 ? 2 : 1;
        return painter.drawer(store.cards.subList(0, Math.min(room, store.cards.size())), width, height);
    }
}
