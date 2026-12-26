package com.boxcolumn.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Reschedules the notification polling job after the phone restarts. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())
                && NotificationPoller.isEnabled(context)) {
            NotificationPoller.schedule(context);
        }
    }
}
