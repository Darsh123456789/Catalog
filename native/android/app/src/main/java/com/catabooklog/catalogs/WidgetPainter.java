package com.catabooklog.catalogs;

import android.content.Context;
import android.graphics.Bitmap;
import android.text.format.DateFormat;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Draws the widgets. All measurements are in dp and match designs.html. */
final class WidgetPainter {

    private static final int[] TEXTS = { R.id.widget_words, R.id.widget_count, R.id.widget_unit, R.id.widget_unit_below };

    private final Context context;
    private final float density;
    private final float scale;
    /** Set when the person chose Light or Dark. Null follows the phone, with the colors in the layouts. */
    private final Boolean dark;

    WidgetPainter(Context context, WidgetStore store) {
        this.context = context;
        density = context.getResources().getDisplayMetrics().density;
        scale = context.getResources().getConfiguration().fontScale;
        boolean chosen = store != null && ("light".equals(store.theme) || "dark".equals(store.theme));
        dark = chosen ? (Boolean) "dark".equals(store.theme) : null;
    }

    /** One line of words behind a Catalogs tab: signed out, or nothing to show. */
    RemoteViews note(int words, boolean dividers) {
        RemoteViews view = view(dividers ? R.layout.widget_note_large : R.layout.widget_note);
        view.setTextViewText(R.id.widget_words, context.getString(words));
        paper(view);
        if (dark != null && dividers) {
            int track = dark ? 0xff28312c : 0xffebefe7;
            int rule = dark ? 0xff2c3530 : 0xffdde3da;
            for (int id : new int[] { R.id.widget_back_1, R.id.widget_back_2, R.id.widget_back_3 }) view.setInt(id, "setColorFilter", track);
            for (int id : new int[] { R.id.widget_rule_1, R.id.widget_rule_2, R.id.widget_rule_3 }) view.setInt(id, "setBackgroundColor", rule);
        }
        view.setOnClickPendingIntent(R.id.widget_card, CatalogsWidget.open(context, null));
        return view;
    }

    RemoteViews latest(WidgetStore.Card card, float width, float height) {
        boolean wide = width >= 250;
        Bitmap picture = card.picture(false);
        float room = height - 38 - 23;
        if (picture != null && !wide) {
            RemoteViews view = card(R.layout.widget_card_photo, card, picture, first(card.name), width >= 150, 0);
            view.setViewVisibility(R.id.widget_words, View.GONE);
            return view;
        }
        RemoteViews view = card(R.layout.widget_card, card, picture, wide ? card.name : first(card.name), width >= 150, 0);
        boolean longer = card.words.length() > 70;
        float size = picture != null ? (longer ? 15 : 19) : wide ? (longer ? 16 : 23) : (longer ? 14 : 18);
        words(view, card, size, room);
        return view;
    }

    RemoteViews drawer(List<WidgetStore.Card> cards, float width, float height) {
        RemoteViews drawer = view(R.layout.widget_drawer);
        paper(drawer);
        drawer.removeAllViews(R.id.widget_card);
        int count = cards.size();
        float free = height - 38 - (count - 1) * 32;
        for (int i = 0; i < count; i++) {
            WidgetStore.Card card = cards.get(i);
            Bitmap picture = card.picture(i > 0);
            boolean longer = card.words.length() > 70;
            RemoteViews row;
            if (count == 1 && picture != null) {
                row = card(R.layout.widget_card_photo, card, picture, card.name, true, 0);
                row.setViewVisibility(R.id.widget_words, card.words.isEmpty() ? View.GONE : View.VISIBLE);
                if (!card.words.isEmpty()) words(row, card, 17, 41);
            } else {
                row = card(i == 0 ? R.layout.widget_row_first : R.layout.widget_row, card, picture, card.name, true, i * width * 0.14f);
                float share = count == 1 ? free : free * (i == 0 ? 2f : 1f) / (count + 1);
                words(row, card, i > 0 ? 15 : longer ? 16 : count == 1 ? 27 : 21, share - (i == 0 ? 17 : 12));
            }
            drawer.addView(R.id.widget_card, row);
        }
        return drawer;
    }

    RemoteViews streak(WidgetStore.Streak streak, int accent, float width, float height) {
        boolean row = height < 80;
        boolean small = height < 140;
        RemoteViews view = view(row ? R.layout.widget_streak_row : small ? R.layout.widget_streak_short : R.layout.widget_streak);
        paper(view);
        if (!row) view.setInt(R.id.widget_line, "setBackgroundColor", accent);

        float most = row ? 22 : small ? 30 : streak.target == 1 ? 52 : 40;
        float room = (width - 28) * (row ? 0.45f : 1);
        int size = Math.round(Math.min(most, room / streak.target - 4) * density);
        view.removeAllViews(R.id.widget_tabs);
        for (int i = 0; i < streak.target; i++) {
            RemoteViews tab = view(R.layout.widget_tab);
            tab.setInt(R.id.widget_tab_fill, "setMaxWidth", size);
            tab.setInt(R.id.widget_tab_line, "setMaxWidth", size);
            tab.setImageViewResource(R.id.widget_tab_line, size < 24 * density ? R.drawable.widget_tab_line_small : R.drawable.widget_tab_line);
            tab.setViewVisibility(R.id.widget_tab_fill, i < streak.today ? View.VISIBLE : View.INVISIBLE);
            tab.setInt(R.id.widget_tab_fill, "setColorFilter", accent);
            if (dark != null) tab.setInt(R.id.widget_tab_line, "setColorFilter", ink());
            view.addView(R.id.widget_tabs, tab);
        }

        String today = context.getString(R.string.widget_today, Math.min(streak.today, streak.target), streak.target);
        String days = streak.days > 0
            ? context.getString(R.string.widget_days, streak.days)
            : context.getString(R.string.widget_no_streak);
        if (small) {
            view.setTextViewText(R.id.widget_words, days);
            size(view, R.id.widget_words, 14, 1.3f);
        } else {
            boolean any = streak.days > 0;
            boolean below = width < 150;
            view.setViewVisibility(R.id.widget_words, any ? View.GONE : View.VISIBLE);
            view.setTextViewText(R.id.widget_words, days);
            size(view, R.id.widget_words, below ? 17 : 21, 1.3f);
            view.setViewVisibility(R.id.widget_count, any ? View.VISIBLE : View.GONE);
            view.setTextViewText(R.id.widget_count, String.format(Locale.getDefault(), "%d", streak.days));
            size(view, R.id.widget_count, streak.days > 99 ? 38 : 44, 1.2f);
            view.setViewVisibility(R.id.widget_unit, any && !below ? View.VISIBLE : View.GONE);
            view.setViewVisibility(R.id.widget_unit_below, any && below ? View.VISIBLE : View.GONE);
            size(view, R.id.widget_unit, 14, 1.3f);
            size(view, R.id.widget_unit_below, 14, 1.3f);
        }
        if (!row) {
            view.setTextViewText(R.id.widget_today, today);
            size(view, R.id.widget_today, 13, 1.3f);
        }
        view.setContentDescription(R.id.widget_card, days + ". " + today);
        view.setOnClickPendingIntent(R.id.widget_card, CatalogsWidget.open(context, "/create"));
        return view;
    }

    /** A card: its tab, the line it stands on, the words and the photo. */
    private RemoteViews card(int layout, WidgetStore.Card card, Bitmap picture, String name, boolean timed, float step) {
        RemoteViews view = view(layout);
        paper(view);
        view.setInt(R.id.widget_edge_start, "setColorFilter", card.color);
        view.setInt(R.id.widget_edge_end, "setColorFilter", card.color);
        view.setInt(R.id.widget_name, "setBackgroundColor", card.color);
        view.setInt(R.id.widget_line, "setBackgroundColor", card.color);
        view.setTextViewText(R.id.widget_name, name.isEmpty() ? context.getString(R.string.app_name) : name);
        size(view, R.id.widget_name, 13.5f, 1.2f);
        String time = time(card.at);
        view.setViewVisibility(R.id.widget_time, timed && !time.isEmpty() ? View.VISIBLE : View.GONE);
        view.setTextViewText(R.id.widget_time, time);
        size(view, R.id.widget_time, 12, 1.2f);
        // Tabs step across the drawer, like the cut tabs of real dividers.
        boolean rightToLeft = context.getResources().getConfiguration().getLayoutDirection() == View.LAYOUT_DIRECTION_RTL;
        int near = Math.round((10 + step) * density);
        int far = Math.round(12 * density);
        view.setViewPadding(R.id.widget_strip, rightToLeft ? far : near, 0, rightToLeft ? near : far, 0);
        view.setViewVisibility(R.id.widget_photo, picture == null ? View.GONE : View.VISIBLE);
        if (picture != null) view.setImageViewBitmap(R.id.widget_photo, picture);
        String said = card.words.isEmpty() ? context.getString(R.string.widget_new_card) : card.words;
        view.setContentDescription(R.id.widget_card, card.name + (time.isEmpty() ? "" : ", " + time) + ". " + said);
        view.setOnClickPendingIntent(R.id.widget_card, CatalogsWidget.open(context, card.url));
        return view;
    }

    /** As many whole lines as there's room for. */
    private void words(RemoteViews view, WidgetStore.Card card, float size, float room) {
        boolean none = card.words.isEmpty();
        view.setTextViewText(R.id.widget_words, none ? context.getString(R.string.widget_new_card) : card.words);
        float real = size(view, R.id.widget_words, none ? 15 : size, 1.5f);
        view.setInt(R.id.widget_words, "setMaxLines", Math.max(1, (int) (room / (real * 1.2f))));
        if (none) view.setTextColor(R.id.widget_words, pencil());
    }

    /** Follows the phone's text size, up to what the space can hold. */
    private float size(RemoteViews view, int id, float size, float most) {
        float real = size * Math.min(scale, most);
        view.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, real);
        return real;
    }

    private void paper(RemoteViews view) {
        if (dark == null) return;
        view.setInt(R.id.widget_card, "setBackgroundColor", dark ? 0xff121816 : 0xffffffff);
        // An id that isn't in this layout is skipped by the phone.
        for (int id : TEXTS) view.setTextColor(id, ink());
        view.setTextColor(R.id.widget_time, pencil());
        view.setTextColor(R.id.widget_today, pencil());
    }

    private int ink() {
        return dark ? 0xffedf1ea : 0xff1b2420;
    }

    private int pencil() {
        boolean night = dark == null ? CatalogsWidget.isNight(context) : dark;
        return night ? 0xff9da8a0 : 0xff5e6862;
    }

    /**
     * A clock time today, then "Yesterday", then a date. The site counts minutes, but a widget
     * is only drawn now and then, and "3 min" would be wrong most of the time.
     */
    private String time(Instant at) {
        if (at == null) return "";
        ZonedDateTime there = at.atZone(ZoneId.systemDefault());
        long days = ChronoUnit.DAYS.between(there.toLocalDate(), LocalDate.now());
        Date date = Date.from(at);
        if (days <= 0) return DateFormat.getTimeFormat(context).format(date);
        if (days == 1) return context.getString(R.string.widget_yesterday);
        String pattern = DateFormat.getBestDateTimePattern(Locale.getDefault(), "MMMd");
        return DateFormat.format(pattern, date).toString();
    }

    private static String first(String name) {
        return name.split("\\s+", 2)[0];
    }

    private RemoteViews view(int layout) {
        return new RemoteViews(context.getPackageName(), layout);
    }
}
