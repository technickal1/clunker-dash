package app.rusttorocket.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Plays the game's pages from the app's assets, full screen. The pages are the website's own files, copied in by
 * install.sh. Remotes and game controllers reach the page as window.onRemoteKey(player, key, down); phones connect to
 * the page itself (link.js), so the app only has to tell it the TV's address and name.
 */
public class MainActivity extends Activity {
    private static final String TAG = "ClunkerDash";
    // Never change this: saved coins and upgrades belong to this origin. Nothing is fetched from it.
    // From the game's first name, Rust to Rocket. Kept on purpose: the save lives under this origin and package.
    private static final String ORIGIN = "https://rust-to-rocket.invalid/";
    private static final int PAGE_WIDTH = 1280;
    private static final int SHORTEST_TAP_MS = 80;
    private static final int BACK_TWICE_MS = 3000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Long> pressedAt = new HashMap<>();
    private final Map<String, Runnable> releases = new HashMap<>();
    private final Map<String, Integer> remotes = new HashMap<>();
    private final Map<Integer, Integer> sticks = new HashMap<>();
    private final RemoteLinks links = new RemoteLinks(this);
    private WebView web;
    private WifiManager.WifiLock wifi;
    private long lastBack;
    /** The page says it is on its first screen, where Back twice leaves the app. Elsewhere Back is only the page's. */
    private volatile boolean atTop = true;
    private static int restarts;
    private static long firstRestart;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebView.setWebContentsDebuggingEnabled(true);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.deep));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        web.setInitialScale(getResources().getDisplayMetrics().widthPixels * 100 / PAGE_WIDTH);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!url.startsWith(ORIGIN)) return null;
                String path = request.getUrl().getPath();
                String name = path == null || path.length() < 2 ? "index.html" : path.substring(1);
                try {
                    if (name.endsWith(".html")) {
                        return new WebResourceResponse("text/html", "utf-8",
                                new ByteArrayInputStream(page(name).getBytes(StandardCharsets.UTF_8)));
                    }
                    String type = name.endsWith(".woff2") ? "font/woff2" : name.endsWith(".js") ? "text/javascript"
                            : name.endsWith(".webmanifest") ? "application/manifest+json" : URLConnection.guessContentTypeFromName(name);
                    return new WebResourceResponse(type, null, getAssets().open(name));
                } catch (IOException | RuntimeException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }

            /** A low-memory TV can stop the page's renderer. Start again rather than crash; saves are in storage. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.w(TAG, "Renderer gone, crashed=" + detail.didCrash());
                // The dead WebView may not be used again, not even to release keys.
                if (web == view) {
                    ((android.view.ViewGroup) view.getParent()).removeView(view);
                    view.destroy();
                    web = null;
                }
                long now = SystemClock.uptimeMillis();
                restarts = now - firstRestart > 60_000 ? 1 : restarts + 1;
                if (restarts == 1) firstRestart = now;
                // A page that dies as it loads would loop; three times in a minute and the app closes instead.
                main.post(restarts > 3 ? MainActivity.this::finish : MainActivity.this::recreate);
                return true;
            }
        });
        // The page's console goes to the log, which is how frame rates are read: adb logcat -s ClunkerDash
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i(TAG, m.message());
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "rrApp");
        setContentView(web);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        web.requestFocus();
        // Without this the TV's Wi-Fi naps between messages, and steering from a phone lags.
        wifi = getApplicationContext().getSystemService(WifiManager.class).createWifiLock(
                Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "clunker-dash");
        wifi.setReferenceCounted(false);
        open(getIntent());
    }

    /** install.sh can open another page: am start ... --es page 'bench.html?auto' */
    private void open(Intent intent) {
        String page = intent == null ? null : intent.getStringExtra("page");
        if (page == null || !page.matches("[a-z0-9-]+\\.html(\\?[A-Za-z0-9=&.,_-]*)?")) page = "index.html";
        if (web != null) web.loadUrl(ORIGIN + page);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // install.sh, just before installing a new version: show the update screen with its top changes ("a|b|c")
        if (intent.hasExtra("updating") && web != null) {
            String notes = intent.getStringExtra("updating");
            web.evaluateJavascript("window.rrUpdating&&rrUpdating(" + org.json.JSONObject.quote(notes == null ? "" : notes) + ")", null);
            return;
        }
        if (intent.hasExtra("page")) open(intent);
    }

    /** A page laid out at 1280 wide, drawn at the screen's own resolution, told that it is on the TV. */
    private String page(String name) {
        // The TV reports a pixel ratio of 2, which would have the game paint 2560x1440 only to be shrunk to 1080p.
        float ratio = getResources().getDisplayMetrics().widthPixels / (float) PAGE_WIDTH;
        return asset(name)
                .replace("<head>", "<head><script>Object.defineProperty(window,'devicePixelRatio',{value:" + ratio + "});window.rrTV=true</script>")
                .replaceFirst("content=\"width=device-width[^\"]*\"", "content=\"width=" + PAGE_WIDTH + "\"");
    }

    private String asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Missing asset " + name, e);
        }
    }

    /** What the page may ask the app. */
    private final class Bridge {
        /** This TV's address on the home network, or "". Phones reach it directly (see link.js). */
        @JavascriptInterface
        public String address() {
            try {
                for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!net.isUp() || !net.getName().matches("(wlan|eth)\\d+")) continue;
                    for (InetAddress a : Collections.list(net.getInetAddresses())) {
                        if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                    }
                }
            } catch (Exception e) {
                return "";
            }
            return "";
        }

        /** Such as "Family room TV". */
        @JavascriptInterface
        public String name() {
            String name = Settings.Global.getString(getContentResolver(), "device_name");
            return name == null || name.isEmpty() ? "TV" : name;
        }

        /** The page is on its first screen (true) or deeper in (false). */
        @JavascriptInterface
        public void top(boolean yes) {
            atTop = yes;
        }

        @JavascriptInterface
        public void quit() {
            main.post(MainActivity.this::finish);
        }
    }

    /**
     * Each remote or game controller gets its own number, in the order they are first used. The page decides who
     * plays (press OK to join), so an extra input from the same remote never takes a seat by itself.
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) return back(e);
        String key = pageKey(e.getKeyCode());
        if (key == null) return super.dispatchKeyEvent(e);
        if (e.getRepeatCount() == 0) press(e, key, e.getAction() == KeyEvent.ACTION_DOWN);
        return true;
    }

    /**
     * Back goes to the page (it closes a card or pauses). Only on the page's first screen do two Backs in a row leave
     * the app, so a child pressing Back during a run can't quit by accident.
     */
    private boolean back(KeyEvent e) {
        if (e.getAction() != KeyEvent.ACTION_DOWN || e.getRepeatCount() > 0) return true;
        if (atTop && e.getEventTime() - lastBack < BACK_TWICE_MS) {
            finish();
            return true;
        }
        lastBack = atTop ? e.getEventTime() : 0;
        press(e, "Back", true);
        press(e, "Back", false);
        if (atTop) Toast.makeText(this, R.string.back_again, Toast.LENGTH_SHORT).show();
        return true;
    }

    /** A game controller's stick or d-pad arrives as axes; treat it as holding the arrow keys. */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK)) return super.dispatchGenericMotionEvent(e);
        stick(e, 0, MotionEvent.AXIS_HAT_X, MotionEvent.AXIS_X, "ArrowLeft", "ArrowRight");
        stick(e, 1, MotionEvent.AXIS_HAT_Y, MotionEvent.AXIS_Y, "ArrowUp", "ArrowDown");
        return true;
    }

    private void stick(MotionEvent e, int axis, int hat, int analog, String minus, String plus) {
        float v = e.getAxisValue(hat);
        if (v == 0) v = e.getAxisValue(analog);
        int now = v < -0.4f ? -1 : v > 0.4f ? 1 : 0;
        Integer before = sticks.put(e.getDeviceId() * 2 + axis, now);
        int was = before == null ? 0 : before;
        if (now == was) return;
        if (was != 0) press(e, was < 0 ? minus : plus, false);
        if (now != 0) press(e, now < 0 ? minus : plus, true);
    }

    private void press(InputEvent e, String key, boolean down) {
        // The descriptor stays the same when a remote sleeps and reconnects; the device id doesn't.
        InputDevice device = e.getDevice();
        String remote = device == null ? "id" + e.getDeviceId() : device.getDescriptor();
        Integer player = remotes.get(remote);
        if (player == null) {
            player = remotes.size() + 1;
            remotes.put(remote, player);
            Log.i(TAG, "Remote " + player + ": " + (device == null ? "" : device.getName()));
        }
        final int p = player;
        // A press that Bluetooth delivered late can arrive together with its release. Hold it for a tap's length anyway.
        String button = p + key;
        Runnable early = releases.remove(button);
        if (early != null) {
            main.removeCallbacks(early);
            early.run();
        }
        if (down) {
            pressedAt.put(button, SystemClock.uptimeMillis());
            send(p, key, true);
            return;
        }
        Long since = pressedAt.remove(button);
        long left = since == null ? 0 : since + SHORTEST_TAP_MS - SystemClock.uptimeMillis();
        if (left <= 0) {
            send(p, key, false);
            return;
        }
        Runnable release = () -> {
            releases.remove(button);
            send(p, key, false);
        };
        releases.put(button, release);
        main.postDelayed(release, left);
    }

    private static String pageKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_UP: return "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "ArrowDown";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return "Enter";
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_BUTTON_B:
            case KeyEvent.KEYCODE_MENU: return "Back";
            case KeyEvent.KEYCODE_BUTTON_SELECT:
            case KeyEvent.KEYCODE_BUTTON_MODE:
            case KeyEvent.KEYCODE_BUTTON_THUMBL:
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return null;
            default: return KeyEvent.isGamepadButton(keyCode) ? "Enter" : null;
        }
    }

    private void send(int player, String key, boolean down) {
        if (web == null) return;
        web.evaluateJavascript("window.onRemoteKey&&onRemoteKey(" + player + ",'" + key + "'," + down + ")", null);
    }

    @Override
    protected void onStart() {
        super.onStart();
        links.start();
        wifi.acquire();
    }

    @Override
    protected void onStop() {
        wifi.release();
        links.stop();
        super.onStop();
    }

    @Override
    protected void onPause() {
        // The release of a held button won't arrive once another app has the screen.
        for (int player : remotes.values()) {
            send(player, "ArrowLeft", false);
            send(player, "ArrowRight", false);
            send(player, "ArrowUp", false);
            send(player, "ArrowDown", false);
            send(player, "Enter", false);
        }
        sticks.clear();
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
