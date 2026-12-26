package com.boxcolumn.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Native notifications without Firebase or any third-party service:
 * a periodic JobScheduler job (minimum period 15 minutes on Android)
 * polls /api/notifications with the user's own session cookie from the
 * WebView CookieManager and shows a native notification per new event.
 * The actor never gets their own event (filtered server-side) and the
 * last seen event id is stored locally, so nothing repeats.
 */
public class NotificationPoller extends JobService {

    static final String PREFS = "rasin_notifications";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_LAST_ID = "last_event_id";
    static final String KEY_CHECKING = "checking";
    private static final int JOB_ID = 7301;
    private static final String CHANNEL_ID = "rasin_events";
    private static final String EVENTS_URL =
            "https://boxcolumnapp.dpdns.org/api/notifications";

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isEnabled(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, false);
    }

    static void schedule(Context context) {
        JobScheduler scheduler =
                (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler == null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID,
                new ComponentName(context, NotificationPoller.class))
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build();
        scheduler.schedule(job);
    }

    static void cancel(Context context) {
        JobScheduler scheduler =
                (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler != null) scheduler.cancel(JOB_ID);
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "اعلان‌های رصین سازه",
                NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("ثبت ستون تازه و حضور و غیاب");
        manager.createNotificationChannel(channel);
    }

    static boolean hasPermission(Context context) {
        return Build.VERSION.SDK_INT < 33
                || context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                == PackageManager.PERMISSION_GRANTED;
    }

    static void showNotification(Context context, int id, String title,
                                 String body, String path) {
        if (!hasPermission(context)) return;
        ensureChannel(context);
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (path != null && path.startsWith("/")) {
            intent.putExtra("open_path", path);
        }
        PendingIntent pending = PendingIntent.getActivity(
                context, id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);
        Notification notification = builder
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pending)
                .setAutoCancel(true)
                .build();
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(id, notification);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        if (!isEnabled(this)) {
            jobFinished(params, false);
            return false;
        }
        prefs(this).edit().putBoolean(KEY_CHECKING, true).apply();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    pollOnce();
                } catch (Exception ignored) {
                    // Offline or session expired: try again next period.
                } finally {
                    prefs(NotificationPoller.this).edit()
                            .putBoolean(KEY_CHECKING, false).apply();
                    jobFinished(params, false);
                }
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        prefs(this).edit().putBoolean(KEY_CHECKING, false).apply();
        return true;
    }

    private void pollOnce() throws Exception {
        long lastId = prefs(this).getLong(KEY_LAST_ID, 0);
        String cookie = CookieManager.getInstance().getCookie(EVENTS_URL);
        if (cookie == null || cookie.isEmpty()) return;
        HttpURLConnection conn = (HttpURLConnection)
                new URL(EVENTS_URL + "?after=" + lastId).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Cookie", cookie);
        conn.setRequestProperty("x-box-app", "1");
        conn.setRequestProperty("User-Agent", "RasinSaze/3.3 Android");
        if (conn.getResponseCode() != 200) return;
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
        }
        JSONObject data = new JSONObject(sb.toString());
        long latestId = data.optLong("latestId", lastId);
        JSONArray events = data.optJSONArray("events");
        if (lastId > 0 && events != null) {
            for (int i = 0; i < events.length(); i++) {
                JSONObject event = events.optJSONObject(i);
                if (event == null) continue;
                showNotification(this, (int) event.optLong("id", i + 1),
                        event.optString("title", "رصین سازه"),
                        event.optString("body", ""),
                        event.optString("url", "/"));
            }
        }
        if (latestId > lastId) {
            prefs(this).edit().putLong(KEY_LAST_ID, latestId).apply();
        }
    }
}
