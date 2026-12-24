package com.samyfnails.app;

import android.Manifest;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Outline;
import android.os.Build;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.ViewOutlineProvider;
import android.view.animation.DecelerateInterpolator;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.provider.ContactsContract;
import android.database.Cursor;
import org.json.JSONObject;

import java.io.InputStream;

public class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 4102;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 4103;
    private static final int CONTACT_PICKER_REQUEST = 4104;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private static final String APP_URL = "https://josefrani.github.io/SamyFNails/";

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Hide the unused Android status-bar strip; the app starts at the top edge.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        // Keep the WebView content above Android's system navigation bar.
        // Android 15 enforces edge-to-edge for apps targeting SDK 35 unless opted out.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(true);
        }
        requestNotificationPermissionIfNeeded();
        // Show the official Samy FNails logo spinning like a coin for two seconds.
        showLogoSplash();
    }

    private void showLogoSplash() {
        FrameLayout splash = new FrameLayout(this);
        splash.setBackgroundColor(Color.rgb(240, 216, 233));

        ImageView logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        // Clip the splash artwork to a true circle while it spins like a coin.
        logo.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        logo.setClipToOutline(true);
        try (InputStream input = getAssets().open("samyfnails-original-logo.png")) {
            Bitmap bitmap = BitmapFactory.decodeStream(input);
            if (bitmap != null) logo.setImageBitmap(makeCircularLogo(bitmap));
        } catch (Exception ignored) {
            // Continue to the app even if the splash image cannot be loaded.
        }

        int logoSize = Math.round(260 * getResources().getDisplayMetrics().density);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                logoSize, logoSize, Gravity.CENTER);
        splash.addView(logo, params);
        setContentView(splash);

        // A vertical-axis spin gives the logo the look of a coin turning on a table.
        logo.setCameraDistance(getResources().getDisplayMetrics().density * 9000f);
        ValueAnimator spin = ValueAnimator.ofFloat(0f, 720f);
        spin.setDuration(2000L);
        spin.setInterpolator(new DecelerateInterpolator(1.4f));
        spin.addUpdateListener(animation ->
                logo.setRotationY((float) animation.getAnimatedValue()));
        spin.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator animation) {
                openMainApp();
            }
        });
        spin.start();
    }


    // Crop the supplied artwork to a true circle with antialiased transparent edges.
    // This removes the rectangular image corners without tinting or changing its colors.
    private Bitmap makeCircularLogo(Bitmap source) {
        int side = Math.min(source.getWidth(), source.getHeight());
        Bitmap output = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888);
        android.graphics.Canvas canvas = new android.graphics.Canvas(output);
        android.graphics.Paint paint = new android.graphics.Paint(
                android.graphics.Paint.ANTI_ALIAS_FLAG | android.graphics.Paint.FILTER_BITMAP_FLAG);
        android.graphics.BitmapShader shader = new android.graphics.BitmapShader(
                source, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP);
        float scale = (float) side / Math.min(source.getWidth(), source.getHeight());
        float dx = (side - source.getWidth() * scale) / 2f;
        float dy = (side - source.getHeight() * scale) / 2f;
        android.graphics.Matrix matrix = new android.graphics.Matrix();
        matrix.setScale(scale, scale);
        matrix.postTranslate(dx, dy);
        shader.setLocalMatrix(matrix);
        paint.setShader(shader);
        canvas.drawCircle(side / 2f, side / 2f, side / 2f, paint);
        return output;
    }

    private void openMainApp() {
        webView = new WebView(this);
        setContentView(webView);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public String getFcmToken() {
                return getSharedPreferences("samy_push", MODE_PRIVATE)
                        .getString("fcm_token", "");
            }

            @JavascriptInterface
            public void pickContact() {
                runOnUiThread(() -> {
                    Intent intent = new Intent(Intent.ACTION_PICK,
                            ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
                    try {
                        startActivityForResult(intent, CONTACT_PICKER_REQUEST);
                    } catch (Exception ignored) {
                        // No contacts app available.
                    }
                });
            }
        }, "SamyNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host != null && (host.equals("josefrani.github.io")
                        || host.endsWith(".josefrani.github.io"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // Keep the app usable if no external handler is installed.
                }
                return true;
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                String host = uri.getHost();
                if (host != null && (host.equals("josefrani.github.io")
                        || host.endsWith(".josefrani.github.io"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // Keep the app usable if no external handler is installed.
                }
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;

                Intent intent = params.createIntent();
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES,
                        new String[]{"image/jpeg", "image/png", "image/webp"});
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                        params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);

                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });
        // Always load the live app URL so the WebView does not restore a stale page snapshot.
        webView.clearCache(false);
        webView.loadUrl(APP_URL);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == CONTACT_PICKER_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                String name = "";
                String phone = "";
                try (Cursor cursor = getContentResolver().query(
                        data.getData(),
                        new String[]{
                                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                                ContactsContract.CommonDataKinds.Phone.NUMBER
                        }, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        name = cursor.getString(0);
                        phone = cursor.getString(1);
                    }
                } catch (Exception ignored) {
                    // Keep the form unchanged if the selected contact cannot be read.
                }
                if (webView != null) {
                    String script = "window.onSamyContactPicked && window.onSamyContactPicked("
                            + JSONObject.quote(name == null ? "" : name) + ","
                            + JSONObject.quote(phone == null ? "" : phone) + ");";
                    webView.evaluateJavascript(script, null);
                }
            }
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    NOTIFICATION_PERMISSION_REQUEST);
        }
    }
}
