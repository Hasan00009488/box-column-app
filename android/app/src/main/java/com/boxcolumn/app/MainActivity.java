package com.boxcolumn.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.JavascriptInterface;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

import org.json.JSONObject;

/**
 * Rasin Sazeh Android shell: opens the live site in a WebView.
 *
 * Camera fix (v3.0): the previous APK always ran ACTION_GET_CONTENT in
 * onShowFileChooser, so the web "take photo" button (capture="environment")
 * opened the gallery. Now FileChooserParams.isCaptureEnabled() is honoured:
 * capture inputs open the rear camera directly via
 * MediaStore.ACTION_IMAGE_CAPTURE with a FileProvider-style content URI,
 * while gallery inputs keep multi-select ACTION_GET_CONTENT.
 */
public class MainActivity extends Activity {

    private static final String HOME_URL = "https://boxcolumnapp.dpdns.org/";
    private static final String HOME_HOST = "boxcolumnapp.dpdns.org";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_CAMERA_CAPTURE = 1002;
    private static final int REQ_CAMERA_PERMISSION = 1003;
    private static final int REQ_NOTIFICATION_PERMISSION = 1004;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraPhotoUri;
    private File cameraPhotoFile;
    private PermissionRequest pendingWebPermission;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        // Drop the "; wv" marker so the web app no longer treats this shell
        // as the old gallery-only APK, and identify the new shell instead.
        String ua = settings.getUserAgentString();
        if (ua != null) {
            settings.setUserAgentString(ua.replace("; wv", "") + " RasinSaze/3.4");
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String scheme = url.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    if (HOME_HOST.equals(url.getHost())) {
                        return false; // stay inside the app
                    }
                    openExternal(url);
                    return true;
                }
                openExternal(url);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    showOfflinePage();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                if (params.isCaptureEnabled()) {
                    startCameraCapture();
                } else {
                    startGalleryPicker(params);
                }
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // getUserMedia (in-page camera) needs the CAMERA permission.
                boolean wantsVideo = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        wantsVideo = true;
                    }
                }
                if (wantsVideo && checkSelfPermission(Manifest.permission.CAMERA)
                        != PackageManager.PERMISSION_GRANTED) {
                    pendingWebPermission = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA},
                            REQ_CAMERA_PERMISSION);
                } else {
                    request.grant(request.getResources());
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent,
                                        String contentDisposition, String mimeType,
                                        long contentLength) {
                try {
                    DownloadManager.Request request =
                            new DownloadManager.Request(Uri.parse(url));
                    String cookie = CookieManager.getInstance().getCookie(url);
                    if (cookie != null) {
                        request.addRequestHeader("Cookie", cookie);
                    }
                    request.addRequestHeader("User-Agent", userAgent);
                    request.setMimeType(mimeType);
                    String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    request.setDestinationInExternalPublicDir(
                            Environment.DIRECTORY_DOWNLOADS, fileName);
                    request.setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    DownloadManager manager =
                            (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (manager != null) {
                        manager.enqueue(request);
                        Toast.makeText(MainActivity.this,
                                "دانلود شروع شد", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this,
                            "دانلود انجام نشد", Toast.LENGTH_SHORT).show();
                }
            }
        });


        // Native notification bridge for the web settings card.
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public String notificationState() {
                boolean granted = NotificationPoller.hasPermission(MainActivity.this);
                boolean asked = getSharedPreferences(NotificationPoller.PREFS, MODE_PRIVATE)
                        .getBoolean("asked", false);
                String permission = granted ? "granted" : (asked ? "denied" : "default");
                boolean enabled = NotificationPoller.isEnabled(MainActivity.this);
                boolean checking = getSharedPreferences(NotificationPoller.PREFS, MODE_PRIVATE)
                        .getBoolean(NotificationPoller.KEY_CHECKING, false);
                return "{\"enabled\":" + enabled
                        + ",\"permission\":\"" + permission + "\""
                        + ",\"checking\":" + checking + "}";
            }

            @JavascriptInterface
            public void enableNotifications() {
                runOnUiThread(new Runnable() {
                    @Override public void run() { enableNativeNotifications(); }
                });
            }

            @JavascriptInterface
            public void disableNotifications() {
                getSharedPreferences(NotificationPoller.PREFS, MODE_PRIVATE)
                        .edit().putBoolean(NotificationPoller.KEY_ENABLED, false).apply();
                NotificationPoller.cancel(MainActivity.this);
            }

            @JavascriptInterface
            public void haptic(final String kind) {
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        if (webView == null) return;
                        int code = android.view.HapticFeedbackConstants.CLOCK_TICK;
                        if ("medium".equals(kind)) code = android.view.HapticFeedbackConstants.VIRTUAL_KEY;
                        else if ("success".equals(kind)) code = android.os.Build.VERSION.SDK_INT >= 30 ? android.view.HapticFeedbackConstants.CONFIRM : android.view.HapticFeedbackConstants.VIRTUAL_KEY;
                        else if ("warning".equals(kind)) code = android.os.Build.VERSION.SDK_INT >= 30 ? android.view.HapticFeedbackConstants.REJECT : android.view.HapticFeedbackConstants.LONG_PRESS;
                        webView.performHapticFeedback(code, android.view.HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING);
                    }
                });
            }


            // Native offline replay mirror (APK 3.4): the page pushes its
            // current offline queues here (same payloads and idempotency
            // keys); NativeSyncJob replays them when the network returns,
            // even after this process was killed. Only the existing WebView
            // session cookie is used at replay time; no password or cookie
            // is stored in the native mirror.
            @JavascriptInterface
            public String mirrorSync(String json) {
                try {
                    JSONObject snapshot = new JSONObject(json);
                    NativeSyncStore.replaceMirror(MainActivity.this, snapshot);
                    NativeSyncStore.touchPage(MainActivity.this);
                    int pending = NativeSyncStore.pendingCount(MainActivity.this);
                    if (pending > 0) {
                        NativeSyncJob.schedule(MainActivity.this);
                    } else {
                        NativeSyncJob.cancel(MainActivity.this);
                    }
                    return "{\"ok\":true,\"pending\":" + pending + "}";
                } catch (Exception e) {
                    return "{\"ok\":false}";
                }
            }

            @JavascriptInterface
            public String nativeSyncOutcomes() {
                return NativeSyncStore.outcomesJson(MainActivity.this);
            }

            @JavascriptInterface
            public void clearNativeSyncOutcomes() {
                NativeSyncStore.clearOutcomes(MainActivity.this);
            }

            @JavascriptInterface
            public void nativeSyncPing() {
                NativeSyncStore.touchPage(MainActivity.this);
            }

            @JavascriptInterface
            public void testNotification() {
                NotificationPoller.showNotification(MainActivity.this, 990001,
                        "اعلان آزمایشی رصین سازه",
                        "اعلان روی این گوشی فعال است؛ حتی وقتی برنامه بسته باشد پیام می‌رسد.",
                        "/#settings");
            }
        }, "RasinNative");

        if (NotificationPoller.isEnabled(this)) {
            NotificationPoller.schedule(this);
        }

        if (NativeSyncStore.pendingCount(this) > 0) {
            NativeSyncJob.schedule(this);
        }

        if (savedInstanceState == null) {
            String openPath = getIntent() != null
                    ? getIntent().getStringExtra("open_path") : null;
            webView.loadUrl(openPath != null && openPath.startsWith("/")
                    ? "https://boxcolumnapp.dpdns.org" + openPath : HOME_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    private void enableNativeNotifications() {
        getSharedPreferences(NotificationPoller.PREFS, MODE_PRIVATE)
                .edit().putBoolean("asked", true).apply();
        if (Build.VERSION.SDK_INT >= 33 && !NotificationPoller.hasPermission(this)) {
            requestPermissions(
                    new String[]{"android.permission.POST_NOTIFICATIONS"},
                    REQ_NOTIFICATION_PERMISSION);
            return;
        }
        startNativeNotifications();
    }

    private void startNativeNotifications() {
        NotificationPoller.ensureChannel(this);
        getSharedPreferences(NotificationPoller.PREFS, MODE_PRIVATE)
                .edit().putBoolean(NotificationPoller.KEY_ENABLED, true).apply();
        NotificationPoller.schedule(this);
        NotificationPoller.showNotification(this, 990001,
                "اعلان آزمایشی رصین سازه",
                "اعلان روی این گوشی فعال است؛ حتی وقتی برنامه بسته باشد پیام می‌رسد.",
                "/#settings");
        notifyWebNotificationState();
    }

    private void notifyWebNotificationState() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "window.onNativeNotificationState&&window.onNativeNotificationState()",
                    null);
        }
    }

    private void openExternal(Uri url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "برنامه‌ای برای باز کردن این لینک نیست",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void showOfflinePage() {
        String html = "<html dir='rtl' lang='fa'><meta charset='utf-8'>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<body style='font-family:sans-serif;text-align:center;padding:48px 24px'>"
                + "<h2>اتصال اینترنت برقرار نیست</h2>"
                + "<p>اینترنت گوشی را بررسی کنید و دوباره تلاش کنید.</p>"
                + "<button style='font-size:18px;padding:12px 32px' "
                + "onclick='location.href=\"" + HOME_URL + "\"'>تلاش دوباره</button>"
                + "</body></html>";
        webView.loadDataWithBaseURL(HOME_URL, html, "text/html", "utf-8", null);
    }

    // --- Camera capture (capture="environment") ---

    private void startCameraCapture() {
        if (checkSelfPermission(Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA},
                    REQ_CAMERA_PERMISSION);
            return;
        }
        launchCameraIntent();
    }

    private void launchCameraIntent() {
        try {
            File dir = new File(getCacheDir(), "camera");
            if (!dir.exists() && !dir.mkdirs()) {
                deliverFileResult(null);
                return;
            }
            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US)
                    .format(new Date());
            cameraPhotoFile = new File(dir, "rasin_" + stamp + ".jpg");
            cameraPhotoUri = CameraFileProvider.uriForFile(cameraPhotoFile);

            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, cameraPhotoUri);
            // Rear camera hint where supported.
            intent.putExtra("android.intent.extras.CAMERA_FACING", 0);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            grantUriPermission("com.android.camera", cameraPhotoUri,
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, REQ_CAMERA_CAPTURE);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "برنامه دوربین روی گوشی پیدا نشد",
                    Toast.LENGTH_LONG).show();
            deliverFileResult(null);
        } catch (Exception e) {
            Toast.makeText(this, "دوربین باز نشد", Toast.LENGTH_LONG).show();
            deliverFileResult(null);
        }
    }

    // --- Gallery picker (no capture attribute) ---

    private void startGalleryPicker(WebChromeClient.FileChooserParams params) {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        String[] types = params.getAcceptTypes();
        String mime = "image/*";
        if (types != null && types.length == 1 && types[0] != null
                && types[0].contains("/")) {
            mime = types[0];
        }
        intent.setType(mime);
        if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        try {
            startActivityForResult(
                    Intent.createChooser(intent, "انتخاب عکس"), REQ_FILE_CHOOSER);
        } catch (ActivityNotFoundException e) {
            deliverFileResult(null);
        }
    }

    private void deliverFileResult(Uri[] result) {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions,
                                           int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIFICATION_PERMISSION) {
            boolean granted = grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                startNativeNotifications();
            } else {
                Toast.makeText(this,
                        "اجازه اعلان داده نشد؛ از تنظیمات گوشی می‌توانی فعالش کنی",
                        Toast.LENGTH_LONG).show();
                notifyWebNotificationState();
            }
            return;
        }
        if (requestCode != REQ_CAMERA_PERMISSION) {
            return;
        }
        boolean granted = grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (pendingWebPermission != null) {
            if (granted) {
                pendingWebPermission.grant(pendingWebPermission.getResources());
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
            return;
        }
        if (granted) {
            launchCameraIntent();
        } else {
            Toast.makeText(this,
                    "برای عکس گرفتن، اجازه دوربین لازم است",
                    Toast.LENGTH_LONG).show();
            deliverFileResult(null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CAMERA_CAPTURE) {
            if (resultCode == RESULT_OK && cameraPhotoFile != null
                    && cameraPhotoFile.exists() && cameraPhotoFile.length() > 0) {
                deliverFileResult(new Uri[]{cameraPhotoUri});
            } else {
                // User cancelled the shot.
                if (cameraPhotoFile != null && cameraPhotoFile.exists()
                        && cameraPhotoFile.length() == 0) {
                    //noinspection ResultOfMethodCallIgnored
                    cameraPhotoFile.delete();
                }
                deliverFileResult(null);
            }
            cameraPhotoUri = null;
            cameraPhotoFile = null;
            return;
        }
        if (requestCode == REQ_FILE_CHOOSER) {
            if (resultCode != RESULT_OK || data == null) {
                deliverFileResult(null);
                return;
            }
            List<Uri> uris = new ArrayList<>();
            ClipData clipData = data.getClipData();
            if (clipData != null) {
                for (int i = 0; i < clipData.getItemCount(); i++) {
                    Uri uri = clipData.getItemAt(i).getUri();
                    if (uri != null) {
                        uris.add(uri);
                    }
                }
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
            deliverFileResult(uris.isEmpty()
                    ? null
                    : uris.toArray(new Uri[0]));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String openPath = intent != null ? intent.getStringExtra("open_path") : null;
        if (webView != null && openPath != null && openPath.startsWith("/")) {
            webView.loadUrl("https://boxcolumnapp.dpdns.org" + openPath);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null) {
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        NativeSyncStore.touchPage(this);
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
