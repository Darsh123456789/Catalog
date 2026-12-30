package com.catabooklog.catalogs;

import android.content.Intent;
import android.graphics.Bitmap;

/** One call, as the phone knows it. */
final class Call {

    final String id;
    final String booth;
    final String name;
    final boolean outgoing;
    boolean video;
    Bitmap photo;
    /** Turns this one call down, even with nobody signed in here. It came with the ring. */
    String pass = "";
    boolean muted = false;
    /** Whether the page has said it's on this call. */
    boolean started = false;
    /** When the two sides started talking, or 0. */
    long connected = 0;
    /** When it stops ringing. */
    long until = 0;

    Call(String id, String booth, String name, boolean video, boolean outgoing) {
        this.id = id == null ? "" : id;
        this.booth = booth == null ? "" : booth;
        this.name = name == null || name.trim().isEmpty() ? "Catalogs" : name.trim();
        this.video = video;
        this.outgoing = outgoing;
    }

    boolean late() {
        return System.currentTimeMillis() >= until;
    }

    /** Android may close the app while it rings, so its buttons carry the call with them. */
    Intent into(Intent intent) {
        return intent
            .putExtra("id", id)
            .putExtra("booth", booth)
            .putExtra("name", name)
            .putExtra("video", video)
            .putExtra("pass", pass)
            .putExtra("until", until);
    }

    static Call from(Intent intent) {
        if (intent == null || intent.getStringExtra("id") == null) return null;
        Call call = new Call(
            intent.getStringExtra("id"),
            intent.getStringExtra("booth"),
            intent.getStringExtra("name"),
            intent.getBooleanExtra("video", false),
            false
        );
        call.until = intent.getLongExtra("until", 0);
        String pass = intent.getStringExtra("pass");
        call.pass = pass == null ? "" : pass;
        return call;
    }
}
