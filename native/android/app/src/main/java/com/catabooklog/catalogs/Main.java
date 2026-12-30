package com.catabooklog.catalogs;

import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** The phone's main thread. Everything about calls happens there, so nothing gets out of step. */
final class Main {

    static final Handler LATER = new Handler(Looper.getMainLooper());

    private Main() {}

    /** Runs it there, and waits a moment for it to finish. */
    static void run(Runnable job) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            job.run();
            return;
        }
        FutureTask<Void> task = new FutureTask<>(job, null);
        LATER.post(task);
        try {
            task.get(3, TimeUnit.SECONDS);
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        } catch (TimeoutException busy) {
            // It still runs, only later.
        } catch (ExecutionException wrong) {
            throw new IllegalStateException(wrong.getCause());
        }
    }
}
