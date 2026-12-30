package com.catabooklog.catalogs;

import android.widget.RemoteViews;

/** The newest card from a friend. */
public class LatestWidget extends CatalogsWidget {

    @Override
    RemoteViews draw(WidgetPainter painter, WidgetStore store, float width, float height) {
        if (store == null) return painter.note(R.string.widget_out_cards, false);
        if (store.cards.isEmpty()) return painter.note(R.string.widget_empty, false);
        return painter.latest(store.cards.get(0), width, height);
    }
}
