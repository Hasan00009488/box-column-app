package com.boxcolumn.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Locale;

/**
 * Native mirror of the web offline queues (operations + column photos).
 *
 * The page keeps the authoritative queues in IndexedDB. Whenever they change,
 * the page also pushes a copy of the current user's queues here through the
 * RasinNative bridge, and NativeSyncJob replays that copy with the exact same
 * payloads and Idempotency-Key values after the app process has been killed.
 *
 * Security rules for this store:
 * - It lives in app-private internal storage (files/native_sync/) and is
 *   excluded from Android Auto Backup / device transfer (see manifest).
 * - No session cookie is ever stored here: the job reads the existing
 *   WebView CookieManager cookie at replay time, like NotificationPoller.
 * - No credential-like fields are kept: anything named like a password,
 *   hash, salt, token, secret, cookie or authorization header is stripped
 *   recursively before writing, even though the web queues should not
 *   contain them in the first place.
 *
 * Outcomes produced by a native replay (sent keys, parked failures, the
 * local-id -> real-id map) are recorded in the same file. The page reads
 * them through nativeSyncOutcomes() on its next load, applies them to its
 * IndexedDB queues idempotently, and only then clears them, so an item the
 * native job already sent is never sent a second time by the page (and a
 * support ticket, which has no server idempotency key, is not duplicated).
 *
 * Every mutation is a synchronized load-modify-write of one small JSON file
 * in this process, so the bridge thread and the job thread cannot interleave
 * half-updated state. Offline queues are small (a handful of operations and
 * photos per day), so whole-file rewrites are fine here.
 */
final class NativeSyncStore {

    private static final String DIR_NAME = "native_sync";
    private static final String FILE_NAME = "mirror.json";
    private static final String PREFS = "rasin_native_sync";
    private static final String KEY_PAGE_SEEN_AT = "page_seen_at";
    private static final String KEY_PENDING_COUNT = "pending_count";
    private static final long PAGE_ALIVE_MS = 120000L;

    private NativeSyncStore() {
    }

    // ---------- page liveness (so the job lets a live page own replay) ----------

    static void touchPage(Context context) {
        prefs(context).edit()
                .putLong(KEY_PAGE_SEEN_AT, System.currentTimeMillis())
                .apply();
    }

    static boolean pageAliveRecently(Context context) {
        long seen = prefs(context).getLong(KEY_PAGE_SEEN_AT, 0L);
        return seen > 0 && (System.currentTimeMillis() - seen)  < PAGE_ALIVE_MS;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Pending mirror count kept in prefs so boot/resume checks stay cheap. */
    static int pendingCount(Context context) {
        return prefs(context).getInt(KEY_PENDING_COUNT, 0);
    }

    // ---------- mirror replacement (called from the page bridge) ----------

    /**
     * Replaces the mirrored queues with the page's current queues for the
     * signed-in owner. The outcome log (sent/failed/idMap additions from a
     * native replay) is intentionally preserved: the page clears it explicitly
     * after applying it, and re-applying outcomes is idempotent on the page.
     */
    static synchronized void replaceMirror(Context context, JSONObject snapshot)
            throws Exception {
        JSONObject state = loadState(context);
        state.put("owner", snapshot.optString("owner", state.optString("owner", "")));
        JSONArray ops = snapshot.optJSONArray("ops");
        state.put("ops", ops == null ? new JSONArray() : sanitizeArray(ops));
        JSONArray photos = snapshot.optJSONArray("photos");
        state.put("photos", photos == null ? new JSONArray() : sanitizeArray(photos));
        JSONObject merged = state.optJSONObject("idMap");
        if (merged == null) merged = new JSONObject();
        JSONObject incoming = snapshot.optJSONObject("idMap");
        if (incoming != null) {
            Iterator<String> keys = incoming.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                merged.put(key, incoming.opt(key));
            }
        }
        state.put("idMap", merged);
        saveState(context, state);
    }

    static synchronized String getOwner(Context context) {
        return loadState(context).optString("owner", "");
    }

    static synchronized JSONArray getOps(Context context) {
        JSONArray ops = loadState(context).optJSONArray("ops");
        return ops == null ? new JSONArray() : copyArray(ops);
    }

    static synchronized JSONArray getPhotos(Context context) {
        JSONArray photos = loadState(context).optJSONArray("photos");
        return photos == null ? new JSONArray() : copyArray(photos);
    }

    static synchronized JSONObject getIdMap(Context context) {
        JSONObject map = loadState(context).optJSONObject("idMap");
        if (map == null) return new JSONObject();
        try {
            return new JSONObject(map.toString());
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    // ---------- queue mutations used by the native replay ----------

    static synchronized void removeOp(Context context, String key) {
        removeFromArray(context, "ops", key);
    }

    static synchronized void removePhoto(Context context, String key) {
        removeFromArray(context, "photos", key);
    }

    private static void removeFromArray(Context context, String field, String key) {
        if (key == null || key.isEmpty()) return;
        try {
            JSONObject state = loadState(context);
            JSONArray old = state.optJSONArray(field);
            if (old == null) return;
            JSONArray kept = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject item = old.optJSONObject(i);
                if (item == null) continue;
                if (key.equals(item.optString("key", ""))) continue;
                kept.put(item);
            }
            state.put(field, kept);
            saveState(context, state);
        } catch (Exception ignored) {
            // Next mirrorSync from the page rewrites the authoritative copy.
        }
    }

    static synchronized int bumpOpAttempts(Context context, String key) {
        return bumpAttempts(context, "ops", key);
    }

    static synchronized int bumpPhotoAttempts(Context context, String key) {
        return bumpAttempts(context, "photos", key);
    }

    private static int bumpAttempts(Context context, String field, String key) {
        try {
            JSONObject state = loadState(context);
            JSONArray items = state.optJSONArray(field);
            if (items == null) return 0;
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                if (key.equals(item.optString("key", ""))) {
                    int att = item.optInt("_attempts", 0) + 1;
                    item.put("_attempts", att);
                    saveState(context, state);
                    return att;
                }
            }
        } catch (Exception ignored) {
        }
        return 0;
    }

    /**
     * Persists a freshly generated photo idempotency key back into the mirror
     * before the first send, mirroring the service worker: later wakes replay
     * the exact same key, so the server returns the existing photo instead of
     * storing a duplicate.
     */
    static synchronized void setPhotoKey(Context context, String existingKey,
                                         String columnId, long queuedAt,
                                         String newKey) {
        try {
            JSONObject state = loadState(context);
            JSONArray photos = state.optJSONArray("photos");
            if (photos == null) return;
            for (int i = 0; i < photos.length(); i++) {
                JSONObject item = photos.optJSONObject(i);
                if (item == null) continue;
                boolean match = (existingKey != null && !existingKey.isEmpty()
                        && existingKey.equals(item.optString("key", "")))
                        || (queuedAt != 0
                        && queuedAt == item.optLong("queuedAt", 0)
                        && columnId != null
                        && columnId.equals(item.optString("columnId", "")));
                if (match) {
                    item.put("key", newKey);
                    item.put("idempotencyKey", newKey);
                    saveState(context, state);
                    return;
                }
            }
        } catch (Exception ignored) {
        }
    }

    // ---------- replay outcomes (read back by the page on next load) ----------

    static synchronized void recordSentOp(Context context, String key,
                                          String localId, String realId) {
        try {
            JSONObject state = loadState(context);
            appendUnique(state.optJSONArray("sentOpKeys"), key);
            if (localId != null && !localId.isEmpty()
                    && realId != null && !realId.isEmpty()) {
                JSONObject map = state.optJSONObject("idMap");
                if (map == null) map = new JSONObject();
                map.put(localId, realId);
                state.put("idMap", map);
            }
            saveState(context, state);
        } catch (Exception ignored) {
        }
    }

    static synchronized void recordSentPhoto(Context context, String key) {
        try {
            JSONObject state = loadState(context);
            appendUnique(state.optJSONArray("sentPhotoKeys"), key);
            saveState(context, state);
        } catch (Exception ignored) {
        }
    }

    static synchronized void recordFailedOp(Context context, JSONObject item,
                                            String error, int status) {
        recordFailed(context, "failedOps", item, error, status);
    }

    static synchronized void recordFailedPhoto(Context context, JSONObject item,
                                               String error, int status) {
        recordFailed(context, "failedPhotos", item, error, status);
    }

    private static void recordFailed(Context context, String field,
                                     JSONObject item, String error, int status) {
        try {
            JSONObject state = loadState(context);
            JSONArray failed = state.optJSONArray(field);
            if (failed == null) failed = new JSONArray();
            String key = item == null ? "" : item.optString("key", "");
            for (int i = 0; i < failed.length(); i++) {
                JSONObject entry = failed.optJSONObject(i);
                JSONObject oldItem = entry == null ? null : entry.optJSONObject("item");
                if (oldItem != null && key.equals(oldItem.optString("key", ""))
                        && !key.isEmpty()) {
                    return;
                }
            }
            JSONObject clean = item == null ? new JSONObject() : copyObject(item);
            clean.remove("_attempts");
            JSONObject entry = new JSONObject();
            entry.put("item", clean);
            entry.put("error", error == null ? "" : error);
            entry.put("status", status);
            failed.put(entry);
            state.put(field, failed);
            saveState(context, state);
        } catch (Exception ignored) {
        }
    }

    static synchronized String outcomesJson(Context context) {
        try {
            JSONObject state = loadState(context);
            JSONObject out = new JSONObject();
            JSONObject map = state.optJSONObject("idMap");
            out.put("idMap", map == null ? new JSONObject() : map);
            out.put("sentOpKeys", state.optJSONArray("sentOpKeys"));
            out.put("sentPhotoKeys", state.optJSONArray("sentPhotoKeys"));
            out.put("failedOps", state.optJSONArray("failedOps"));
            out.put("failedPhotos", state.optJSONArray("failedPhotos"));
            return out.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    static synchronized void clearOutcomes(Context context) {
        try {
            JSONObject state = loadState(context);
            state.put("sentOpKeys", new JSONArray());
            state.put("sentPhotoKeys", new JSONArray());
            state.put("failedOps", new JSONArray());
            state.put("failedPhotos", new JSONArray());
            saveState(context, state);
        } catch (Exception ignored) {
        }
    }

    // ---------- file persistence ----------

    private static JSONObject defaultState() {
        JSONObject state = new JSONObject();
        try {
            state.put("owner", "");
            state.put("ops", new JSONArray());
            state.put("photos", new JSONArray());
            state.put("idMap", new JSONObject());
            state.put("sentOpKeys", new JSONArray());
            state.put("sentPhotoKeys", new JSONArray());
            state.put("failedOps", new JSONArray());
            state.put("failedPhotos", new JSONArray());
        } catch (Exception ignored) {
        }
        return state;
    }

    private static File stateFile(Context context) {
        return new File(new File(context.getFilesDir(), DIR_NAME), FILE_NAME);
    }

    private static JSONObject loadState(Context context) {
        File file = stateFile(context);
        try {
            if (!file.exists() || file.length() == 0) return defaultState();
            FileInputStream in = new FileInputStream(file);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int read;
            while ((read = in.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
            }
            in.close();
            String text = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
            if (text.trim().isEmpty()) return defaultState();
            JSONObject parsed = new JSONObject(text);
            JSONObject state = defaultState();
            Iterator<String> keys = parsed.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                state.put(key, parsed.opt(key));
            }
            return state;
        } catch (Exception e) {
            return defaultState();
        }
    }

    private static void saveState(Context context, JSONObject state) throws Exception {
        File dir = new File(context.getFilesDir(), DIR_NAME);
        if (!dir.exists()) dir.mkdirs();
        File tmp = new File(dir, FILE_NAME + ".tmp");
        File dest = new File(dir, FILE_NAME);
        FileOutputStream out = new FileOutputStream(tmp);
        out.write(state.toString().getBytes(StandardCharsets.UTF_8));
        out.flush();
        out.close();
        if (!tmp.renameTo(dest)) {
            dest.delete();
            tmp.renameTo(dest);
        }
        JSONArray ops = state.optJSONArray("ops");
        JSONArray photos = state.optJSONArray("photos");
        int pending = (ops == null ? 0 : ops.length())
                + (photos == null ? 0 : photos.length());
        prefs(context).edit().putInt(KEY_PENDING_COUNT, pending).commit();
    }

    private static void appendUnique(JSONArray array, String value) throws Exception {
        if (array == null || value == null || value.isEmpty()) return;
        for (int i = 0; i < array.length(); i++) {
            if (value.equals(array.optString(i, ""))) return;
        }
        array.put(value);
    }

    private static JSONArray copyArray(JSONArray array) {
        try {
            return new JSONArray(array.toString());
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static JSONObject copyObject(JSONObject object) {
        try {
            return new JSONObject(object.toString());
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    // ---------- credential stripping (defence in depth) ----------

    private static boolean isSensitiveKey(String key) {
        String lower = key.toLowerCase(Locale.US);
        return lower.contains("password")
                || lower.contains("passwd")
                || lower.contains("secret")
                || lower.contains("token")
                || lower.contains("credential")
                || lower.contains("cookie")
                || lower.contains("authorization")
                || lower.contains("hash")
                || lower.contains("salt")
                || lower.equals("pin");
    }

    private static JSONArray sanitizeArray(JSONArray array) throws Exception {
        JSONArray out = new JSONArray();
        for (int i = 0; i < array.length(); i++) {
            Object value = array.opt(i);
            if (value instanceof JSONObject) {
                out.put(sanitizeObject((JSONObject) value));
            } else if (value instanceof JSONArray) {
                out.put(sanitizeArray((JSONArray) value));
            } else {
                out.put(value);
            }
        }
        return out;
    }

    private static JSONObject sanitizeObject(JSONObject object) throws Exception {
        JSONObject out = new JSONObject();
        Iterator<String> keys = object.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (isSensitiveKey(key)) continue;
            Object value = object.opt(key);
            if (value instanceof JSONObject) {
                out.put(key, sanitizeObject((JSONObject) value));
            } else if (value instanceof JSONArray) {
                out.put(key, sanitizeArray((JSONArray) value));
            } else {
                out.put(key, value);
            }
        }
        return out;
    }
}
