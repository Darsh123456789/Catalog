package com.catabooklog.catalogs;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Chronometer;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

/** A person, a line about the call, and a row of round buttons, like the call bar on the site. */
final class CallView extends LinearLayout {

    private final TextView initial;
    private final ImageView photo;
    private final TextView name;
    private final Chronometer status;
    private final LinearLayout buttons;

    CallView(Context context) {
        super(context);
        setOrientation(VERTICAL);
        setGravity(Gravity.CENTER_HORIZONTAL);
        setBackgroundColor(context.getColor(R.color.call_ink));
        ViewCompat.setOnApplyWindowInsetsListener(this, (view, insets) -> {
            Insets edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(edges.left + dp(24), edges.top + dp(24), edges.right + dp(24), edges.bottom + dp(32));
            return insets;
        });

        addView(new View(context), new LayoutParams(0, 0, 2));
        int size = dp(getResources().getConfiguration().screenHeightDp < 480 ? 72 : 128);
        FrameLayout face = new FrameLayout(context);
        initial = words(48);
        initial.setGravity(Gravity.CENTER);
        initial.setBackground(circle(context.getColor(R.color.call_seal)));
        initial.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        photo = new ImageView(context);
        face.addView(initial, new FrameLayout.LayoutParams(size, size));
        face.addView(photo, new FrameLayout.LayoutParams(size, size));
        addView(face, new LayoutParams(size, size));

        name = words(30);
        name.setGravity(Gravity.CENTER);
        name.setMaxLines(2);
        name.setEllipsize(TextUtils.TruncateAt.END);
        LayoutParams below = new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        below.topMargin = dp(20);
        addView(name, below);

        status = new Chronometer(context);
        status.setTextColor(0xbfffffff);
        status.setTextSize(17);
        LayoutParams line = new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        line.topMargin = dp(6);
        addView(status, line);
        addView(new View(context), new LayoutParams(0, 0, 3));

        buttons = new LinearLayout(context);
        buttons.setGravity(Gravity.CENTER);
        addView(buttons, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    }

    /** Nothing underneath should feel a tap that misses the buttons. */
    @Override
    @SuppressLint("ClickableViewAccessibility")
    public boolean onTouchEvent(MotionEvent event) {
        return true;
    }

    void show(Call call) {
        name.setText(call.name);
        initial.setText(call.name.substring(0, call.name.offsetByCodePoints(0, 1)).toUpperCase());
        photo.setImageBitmap(call.photo);
    }

    void say(int words) {
        status.stop();
        status.setText(words);
    }

    /** Counts up from when the two sides started talking. */
    void count(long since) {
        status.setBase(SystemClock.elapsedRealtime() - (System.currentTimeMillis() - since));
        status.start();
    }

    void clearButtons() {
        buttons.removeAllViews();
    }

    void button(int icon, int label, int back, int front, float turn, Runnable pressed) {
        Context context = getContext();
        ImageButton button = new ImageButton(context);
        button.setImageResource(icon);
        button.setImageTintList(ColorStateList.valueOf(front));
        button.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        button.setPadding(dp(20), dp(20), dp(20), dp(20));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf((front & 0xffffff) | 0x33000000), circle(back), null));
        button.setRotation(turn);
        button.setContentDescription(context.getString(label));
        button.setOnClickListener((view) -> pressed.run());

        TextView words = words(14);
        words.setText(label);
        words.setGravity(Gravity.CENTER);
        words.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);

        LinearLayout both = new LinearLayout(context);
        both.setOrientation(VERTICAL);
        both.setGravity(Gravity.CENTER_HORIZONTAL);
        both.addView(button, new LayoutParams(dp(72), dp(72)));
        LayoutParams under = new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        under.topMargin = dp(10);
        both.addView(words, under);
        buttons.addView(both, new LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
    }

    private TextView words(int size) {
        TextView words = new TextView(getContext());
        words.setTextColor(Color.WHITE);
        words.setTextSize(size);
        if (size > 20) words.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        return words;
    }

    private static GradientDrawable circle(int color) {
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(color);
        return circle;
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
