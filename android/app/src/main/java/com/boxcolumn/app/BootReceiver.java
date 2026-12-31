package com.boxcolumn.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Reschedules notification polling and any pending native offline sync after the phone restarts. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        if (NotificationPoller.isEnabled(context)) {
            NotificationPoller.schedule(context);
        }
        if (NativeSyncStore.pendingCount(context) > 0) {
            NativeSyncJob.schedule(context);
        }
    }
}
