package com.boxcolumn.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * One-shot JobScheduler replay of the mirrored offline queues.
 *
 * The page mirrors its IndexedDB queues (operations and column photos, with
 * the same payloads and Idempotency-Key values) into NativeSyncStore and
 * schedules this job. The job is persisted and requires a connected network,
 * so when connectivity returns it runs even if the user swiped the app away
 * or the WebView process was killed: it reads the existing WebView session
 * cookie from CookieManager (nothing credential-like is stored natively),
 * replays each queued item, and records the outcome for the page to apply
 * on its next load.
 *
 * Failure policy mirrors the page/service-worker queues:
 * - 401: stop without recording an outcome and without rescheduling a tight
 *   loop. Items stay mirrored; the page re-mirrors and re-schedules after
 *   the user signs in again.
 * - network errors, 408, 429 and 5xx: retry with JobScheduler exponential
 *   backoff (30s base). 5xx failures are counted per item and parked into
 *   the failed outcomes after 5 attempts instead of blocking the queue.
 * - 409 with the idempotency-pending code (an earlier attempt with the
 *   same key is still being processed): retry later via JobScheduler
 *   backoff, without parking the item or counting a 5xx attempt.
 * - other 4xx (permanent): park the item into the failed outcomes and move
 *   on to the next item.
 * - a live page owns replay while it is open (page-seen timestamp), so the
 *   job normally does nothing then; the page path and the existing PWA /
 *   service-worker path are unchanged fallbacks.
 *
 * Android stopped-state note: if the user explicitly force-stops the app
 * from Settings, Android blocks all jobs until the app is opened again.
 * No app-side code can bypass that OS rule; swipe/kill recovery is covered.
 */
public class NativeSyncJob extends JobService {

    private static final int JOB_ID = 7302;
    private static final String BASE_URL = "https://boxcolumnapp.dpdns.org";
    private static final int SERVER_FAIL_LIMIT = 5;
    private static final int RESULT_DONE = 0;
    private static final int RESULT_RETRY = 1;
    private static final int RESULT_STOP = 2;

    static void schedule(Context context) {
        try {
            JobScheduler scheduler =
                    (JobScheduler) context.getSystemService(JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            JobInfo job = new JobInfo.Builder(JOB_ID,
                    new ComponentName(context, NativeSyncJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .setBackoffCriteria(30000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                    .build();
            scheduler.schedule(job);
        } catch (Exception ignored) {
        }
    }

    static void cancel(Context context) {
        try {
            JobScheduler scheduler =
                    (JobScheduler) context.getSystemService(JOB_SCHEDULER_SERVICE);
            if (scheduler != null) scheduler.cancel(JOB_ID);
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                int result = replay();
                jobFinished(params, result == RESULT_RETRY);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    private int replay() {
        if (NativeSyncStore.pageAliveRecently(this)) return RESULT_DONE;
        String cookie = null;
        try {
            cookie = CookieManager.getInstance().getCookie(BASE_URL + "/");
        } catch (Exception ignored) {
        }
        if (cookie == null || cookie.trim().isEmpty()) return RESULT_DONE;
        String owner = NativeSyncStore.getOwner(this);
        if (owner == null || owner.isEmpty()) return RESULT_DONE;
        int result = replayOps(cookie, owner);
        if (result != RESULT_DONE) return result;
        return replayPhotos(cookie, owner);
    }

    private boolean ownerMatches(JSONObject item, String owner) {
        String itemOwner = item.optString("owner", "");
        return itemOwner.isEmpty() || itemOwner.equals(owner);
    }

    private int replayOps(String cookie, String owner) {
        JSONArray ops = NativeSyncStore.getOps(this);
        for (int i = 0; i < ops.length(); i++) {
            JSONObject item = ops.optJSONObject(i);
            if (item == null || !ownerMatches(item, owner)) continue;
            String key = item.optString("key", "");
            if (key.isEmpty()) continue;
            String type = item.optString("type", "");
            JSONObject payload = item.optJSONObject("payload");
            if (payload == null) payload = new JSONObject();
            JSONObject resolved = resolvePayload(payload);
            if (hasLocalId(resolved)) {
                NativeSyncStore.recordFailedOp(this, item,
                        "به موردی وابسته است که سرور نپذیرفت", 409);
                NativeSyncStore.removeOp(this, key);
                continue;
            }
            boolean ticket = "ticket.create".equals(type);
            // Tickets have no server idempotency key: never race a live page
            // for them, the page owns ticket replay while it is open.
            if (ticket && NativeSyncStore.pageAliveRecently(this)) {
                return RESULT_DONE;
            }
            String url;
            String body;
            String idempotencyKey = null;
            if (ticket) {
                url = BASE_URL + "/api/support/tickets";
                try {
                    JSONObject ticketBody = new JSONObject(payload.toString());
                    if (!key.isEmpty()) ticketBody.put("idempotencyKey", key);
                    body = ticketBody.toString();
                } catch (Exception ignored) {
                    body = payload.toString();
                }
            } else {
                url = BASE_URL + "/api/action";
                JSONObject envelope = new JSONObject();
                try {
                    envelope.put("type", type);
                    envelope.put("payload", resolved);
                } catch (Exception ignored) {
                }
                body = envelope.toString();
                idempotencyKey = key;
            }
            Resp resp;
            try {
                resp = postJson(url, body, cookie, idempotencyKey, 30000);
            } catch (IOException e) {
                return RESULT_RETRY;
            }
            if (resp.status == 401) return RESULT_STOP;
            if (isIdempotencyPending(resp)) return RESULT_RETRY;
            if (isRetryable(resp.status)) {
                if (resp.status >= 500) {
                    int attempts = NativeSyncStore.bumpOpAttempts(this, key);
                    if (attempts >= SERVER_FAIL_LIMIT) {
                        NativeSyncStore.recordFailedOp(this, item,
                                errorMessage(resp), resp.status);
                        NativeSyncStore.removeOp(this, key);
                        continue;
                    }
                }
                return RESULT_RETRY;
            }
            if (resp.status >= 400) {
                NativeSyncStore.recordFailedOp(this, item,
                        errorMessage(resp), resp.status);
                NativeSyncStore.removeOp(this, key);
                continue;
            }
            String realId = "";
            try {
                JSONObject data = new JSONObject(resp.body);
                JSONObject result = data.optJSONObject("result");
                if (result != null) {
                    Object rid = result.opt("id");
                    realId = rid == null ? "" : String.valueOf(rid);
                }
            } catch (Exception ignored) {
            }
            NativeSyncStore.recordSentOp(this, key,
                    item.optString("localId", ""), realId);
            NativeSyncStore.removeOp(this, key);
        }
        return RESULT_DONE;
    }

    private int replayPhotos(String cookie, String owner) {
        JSONArray photos = NativeSyncStore.getPhotos(this);
        JSONObject idMap = NativeSyncStore.getIdMap(this);
        for (int i = 0; i < photos.length(); i++) {
            JSONObject item = photos.optJSONObject(i);
            if (item == null || !ownerMatches(item, owner)) continue;
            String rawColumnId = item.optString("columnId", "");
            String columnId = resolveId(rawColumnId, idMap);
            if (isLocal(columnId)) continue;
            String key = item.optString("idempotencyKey", "");
            if (key.isEmpty()) key = item.optString("key", "");
            if (key.isEmpty()
                    || !key.equals(item.optString("idempotencyKey", ""))) {
                String stableKey = key.isEmpty()
                        ? UUID.randomUUID().toString() : key;
                NativeSyncStore.setPhotoKey(this, item.optString("key", ""),
                        rawColumnId, item.optLong("queuedAt", 0), stableKey);
                key = stableKey;
            }
            JSONObject bodyJson = new JSONObject();
            try {
                bodyJson.put("mimeType", item.optString("mimeType", ""));
                bodyJson.put("dataBase64", item.optString("dataBase64", ""));
                bodyJson.put("idempotencyKey", key);
            } catch (Exception ignored) {
            }
            Resp resp;
            try {
                resp = postJson(BASE_URL + "/api/columns/"
                                + columnId + "/photos",
                        bodyJson.toString(), cookie, key, 45000);
            } catch (IOException e) {
                return RESULT_RETRY;
            }
            if (resp.status == 401) return RESULT_STOP;
            if (isIdempotencyPending(resp)) return RESULT_RETRY;
            if (isRetryable(resp.status)) {
                if (resp.status >= 500) {
                    int attempts = NativeSyncStore.bumpPhotoAttempts(this, key);
                    if (attempts >= SERVER_FAIL_LIMIT) {
                        NativeSyncStore.recordFailedPhoto(this, item,
                                errorMessage(resp), resp.status);
                        NativeSyncStore.removePhoto(this, key);
                        continue;
                    }
                }
                return RESULT_RETRY;
            }
            if (resp.status >= 400) {
                NativeSyncStore.recordFailedPhoto(this, item,
                        errorMessage(resp), resp.status);
                NativeSyncStore.removePhoto(this, key);
                continue;
            }
            String photoId = "";
            try {
                JSONObject data = new JSONObject(resp.body);
                JSONObject photo = data.optJSONObject("photo");
                if (photo != null) {
                    Object pid = photo.opt("id");
                    photoId = pid == null ? "" : String.valueOf(pid);
                }
            } catch (Exception ignored) {
            }
            if (photoId.isEmpty()) {
                int attempts = NativeSyncStore.bumpPhotoAttempts(this, key);
                if (attempts >= SERVER_FAIL_LIMIT) {
                    NativeSyncStore.recordFailedPhoto(this, item,
                            "سرور ذخیره عکس را تأیید نکرد", resp.status);
                    NativeSyncStore.removePhoto(this, key);
                    continue;
                }
                return RESULT_RETRY;
            }
            NativeSyncStore.recordSentPhoto(this, key);
            NativeSyncStore.removePhoto(this, key);
        }
        return RESULT_DONE;
    }

    private static boolean isLocal(String id) {
        return id != null && id.startsWith("local-");
    }

    private static String resolveId(String id, JSONObject idMap) {
        String current = id == null ? "" : id;
        for (int hops = 0; hops < 8 && isLocal(current); hops++) {
            String next = idMap == null ? "" : idMap.optString(current, "");
            if (next.isEmpty() || next.equals(current)) break;
            current = next;
        }
        return current;
    }

    private JSONObject resolvePayload(JSONObject payload) {
        JSONObject out;
        try {
            out = new JSONObject(payload.toString());
        } catch (Exception e) {
            out = new JSONObject();
        }
        JSONObject idMap = NativeSyncStore.getIdMap(this);
        String[] fields = {"id", "project_id", "phase_id", "priority_id", "invoice_id"};
        for (String field : fields) {
            Object value = out.opt(field);
            if (value instanceof String) {
                try {
                    out.put(field, resolveId((String) value, idMap));
                } catch (Exception ignored) {
                }
            }
        }
        return out;
    }

    private static boolean hasLocalId(JSONObject payload) {
        String[] fields = {"id", "project_id", "phase_id", "priority_id", "invoice_id"};
        for (String field : fields) {
            Object value = payload.opt(field);
            if (value instanceof String && isLocal((String) value)) return true;
        }
        return false;
    }

    private static boolean isRetryable(int status) {
        return status == 408 || status == 429 || status >= 500;
    }

    // Same idempotency key already being processed by an earlier attempt
    // (server pending window, 60s): keep the item queued and retry later.
    // Never park it as failed and never burn a 5xx attempt. The structured
    // code is preferred; the Persian text is the fallback for older servers.
    private static boolean isIdempotencyPending(Resp resp) {
        if (resp.status != 409 || resp.body == null) return false;
        return resp.body.contains("IDEMPOTENCY_PENDING")
                || resp.body.contains("در حال انجام");
    }

    private static String errorMessage(Resp resp) {
        try {
            JSONObject data = new JSONObject(resp.body);
            String error = data.optString("error", "");
            if (!error.isEmpty()) return error;
        } catch (Exception ignored) {
        }
        return "خطای درخواست (" + resp.status + ")";
    }

    private static final class Resp {
        int status;
        String body;
    }

    private static Resp postJson(String url, String body, String cookie,
                                 String idempotencyKey, int timeoutMs)
            throws IOException {
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(timeoutMs);
        conn.setReadTimeout(timeoutMs);
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        conn.setRequestProperty("Cookie", cookie);
        conn.setRequestProperty("x-box-app", "1");
        conn.setRequestProperty("User-Agent", "RasinSaze/3.4 Android");
        if (idempotencyKey != null && !idempotencyKey.isEmpty()) {
            conn.setRequestProperty("idempotency-key", idempotencyKey);
        }
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        conn.setFixedLengthStreamingMode(bytes.length);
        OutputStream out = conn.getOutputStream();
        out.write(bytes);
        out.close();
        int status = conn.getResponseCode();
        InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        Resp resp = new Resp();
        resp.status = status;
        resp.body = readAll(in);
        conn.disconnect();
        return resp;
    }

    private static String readAll(InputStream in) throws IOException {
        if (in == null) return "{}";
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int read;
        while ((read = in.read(chunk)) != -1) {
            buffer.write(chunk, 0, read);
        }
        in.close();
        return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
    }
}
