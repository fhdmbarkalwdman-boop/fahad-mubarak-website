package sa.alshanar01.fahadmubarak;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.core.graphics.ColorUtils;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * «فهد مبارك» — the site alshanar01.sa as an app.
 * Everything on the site (content, accounts, contests, the control panel) comes from the site
 * itself, so the app never needs an update when the content changes.
 */
public class MainActivity extends Activity {

    private static final String HOME = "https://alshanar01.sa/";
    private static final Set<String> SITE_HOSTS = new HashSet<>(Arrays.asList(
            "alshanar01.sa", "www.alshanar01.sa", "fahadmbark.netlify.app"));
    private static final String OFFLINE_PAGE = "file:///android_asset/offline.html";
    private static final String UA_MARK = " FahadMubarakApp/1.0";
    private static final int FILE_REQUEST = 41;
    private static final int BRAND = 0xFF0C8577;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private SwipeRefreshLayout swipe;
    private WebView web;
    private ProgressBar bar;
    private WindowInsetsControllerCompat bars;

    private boolean firstPageShown = false;
    private boolean inSignIn = false;      // GitHub sign-in round trip: its pages stay inside the app
    private String lastFailedUrl = HOME;
    private int pageColor = 0;
    private ValueCallback<Uri[]> fileCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        splash.setKeepOnScreenCondition(() -> !firstPageShown);
        handler.postDelayed(() -> firstPageShown = true, 2500); // never hold the splash longer

        // draw behind the system bars and pad the content by their size (Android 15 does this anyway)
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        root = new FrameLayout(this);
        swipe = new SwipeRefreshLayout(this);
        web = new WebView(this);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);

        swipe.addView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(swipe, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(bar, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP));
        setContentView(root);

        bars = WindowCompat.getInsetsController(getWindow(), root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        bar.setMax(100);
        bar.setIndeterminate(false);
        bar.setProgressTintList(ColorStateList.valueOf(BRAND));
        bar.setProgressBackgroundTintList(ColorStateList.valueOf(Color.TRANSPARENT));
        bar.setVisibility(View.GONE);

        swipe.setColorSchemeColors(BRAND, 0xFFF0A020);
        swipe.setDistanceToTriggerSync(dp(140));
        swipe.setOnRefreshListener(() -> {
            String url = web.getUrl();
            if (url != null && url.startsWith(OFFLINE_PAGE)) web.loadUrl(lastFailedUrl);
            else web.reload();
        });

        setUpWebView();
        applyPageColor(isNight() ? 0xFF0A0D0C : 0xFFF4F2EC);

        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) {
            firstPageShown = true;
        } else {
            web.loadUrl(startUrl(getIntent()));
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setUpWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setUserAgentString(s.getUserAgentString() + UA_MARK);

        CookieManager.getInstance().setAcceptCookie(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return handleLink(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                firstPageShown = true;
                swipe.setRefreshing(false);
                syncPageColor();
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                // pull-to-refresh everywhere except the control panel, where a stray pull could interrupt typing
                swipe.setEnabled(url == null || !url.contains("/admin"));
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                String failed = request.getUrl().toString();
                if (failed.startsWith("file:")) return;
                lastFailedUrl = failed;
                view.loadUrl(OFFLINE_PAGE + "#" + Uri.encode(failed));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int progress) {
                bar.setProgress(progress);
                bar.setVisibility(progress < 100 ? View.VISIBLE : View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent pick = params.createIntent();
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(pick, FILE_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    toast(R.string.no_app);
                    return false;
                }
            }
        });

        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) -> {
            if (url.startsWith("http")) openOutside(Uri.parse(url));
            else toast(R.string.download_in_browser);
        });
    }

    /** true = handled here (opened outside or refused); false = load it in the app */
    private boolean handleLink(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            if (SITE_HOSTS.contains(host)) {
                String path = uri.getPath() == null ? "" : uri.getPath();
                if (path.startsWith("/.netlify/identity/authorize")) {
                    if ("google".equals(uri.getQueryParameter("provider"))) {
                        // Google does not allow its sign-in inside apps' web views
                        toast(R.string.google_not_in_app);
                        return true;
                    }
                    inSignIn = true;
                } else {
                    inSignIn = false;
                }
                return false;
            }
            if (inSignIn) return false;
            openOutside(uri);
            return true;
        }
        if (scheme.equals("intent")) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
                startActivity(intent);
            } catch (Exception e) {
                String fallback = null;
                try {
                    fallback = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url");
                } catch (Exception ignored) { }
                if (fallback != null) openOutside(Uri.parse(fallback));
                else toast(R.string.no_app);
            }
            return true;
        }
        if (scheme.equals("file") || scheme.equals("about") || scheme.equals("javascript")) return false;
        openOutside(uri); // mailto:, tel:, whatsapp:, sms: …
        return true;
    }

    private void openOutside(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            toast(R.string.no_app);
        }
    }

    private String startUrl(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data != null && data.getHost() != null && SITE_HOSTS.contains(data.getHost().toLowerCase())
                && "https".equalsIgnoreCase(data.getScheme())) {
            return data.toString();
        }
        return HOME;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getData() != null) web.loadUrl(startUrl(intent));
    }

    /* ---------- the bars take the page's own colour (light / dark theme of the site) ---------- */

    private final Runnable colorTick = new Runnable() {
        @Override
        public void run() {
            syncPageColor();
            handler.postDelayed(this, 1200);
        }
    };

    private void syncPageColor() {
        web.evaluateJavascript(
                "(function(){var m=document.querySelector('meta[name=\"theme-color\"]');return m?m.content:'';})()",
                value -> {
                    if (value == null) return;
                    String c = value.replace("\"", "").trim();
                    if (!c.startsWith("#")) return;
                    try {
                        applyPageColor(Color.parseColor(c));
                    } catch (IllegalArgumentException ignored) { }
                });
    }

    private void applyPageColor(int color) {
        if (color == pageColor) return;
        pageColor = color;
        root.setBackgroundColor(color);
        boolean light = ColorUtils.calculateLuminance(color) > 0.5;
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
        swipe.setProgressBackgroundColorSchemeColor(light ? Color.WHITE : 0xFF1A2220);
    }

    private boolean isNight() {
        int mode = getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK;
        return mode == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }

    /* ---------- files chosen for an upload (images in the control panel, attachments) ---------- */

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != FILE_REQUEST || fileCallback == null) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                result = new Uri[n];
                for (int i = 0; i < n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    /* ---------- lifecycle ---------- */

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        handler.removeCallbacks(colorTick);
        handler.post(colorTick);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(colorTick);
        web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }

    private void toast(int text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
