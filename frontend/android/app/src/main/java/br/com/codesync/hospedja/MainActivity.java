package br.com.codesync.hospedja;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.content.res.Configuration;
import android.os.Build;
import android.graphics.Color;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;

public class MainActivity extends BridgeActivity {
    // Modo escuro: a WebView do Android 12 com targetSdk 35 não repassa o modo noturno ao
    // prefers-color-scheme. O app informa a página (window.__hospedjaSystemDark) antes do
    // theme-init-v1.js e avisa cada mudança com o evento hospedja:system-theme.
    private ScriptHandler themeScript;

    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void registerThemeScript(WebView view) {
        if (view == null || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        if (themeScript != null) themeScript.remove();
        themeScript = WebViewCompat.addDocumentStartJavaScript(view, "window.__hospedjaSystemDark=" + systemDark() + ";", Collections.singleton("https://localhost"));
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        WebView view = getBridge() == null ? null : getBridge().getWebView();
        if (view == null) return;
        registerThemeScript(view);
        view.evaluateJavascript("window.__hospedjaSystemDark=" + systemDark() + ";window.dispatchEvent(new Event('hospedja:system-theme'));", null);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerThemeScript(getBridge() == null ? null : getBridge().getWebView());
        // Android 15 aplica edge-to-edge para target 35. Reserva a área real
        // das barras e do recorte no contêiner, sem depender de flags legadas.
        if (Build.VERSION.SDK_INT >= 35) {
            View content = findViewById(android.R.id.content);
            int left = content.getPaddingLeft(), top = content.getPaddingTop();
            int right = content.getPaddingRight(), bottom = content.getPaddingBottom();
            content.setBackgroundColor(Color.rgb(68, 32, 121));
            WindowCompat.getInsetsController(getWindow(), content).setAppearanceLightNavigationBars(false);
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                view.setPadding(left + bars.left, top + bars.top, right + bars.right, bottom + bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                WebView view = getBridge() == null ? null : getBridge().getWebView();
                if (view == null) { finish();return; }
                // Cancel e navegação usam somente o documento local do próprio aplicativo.
                view.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(!d)return false;if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true;})()", modalClosed -> {
                    if ("true".equals(modalClosed)) return;
                    if (view.canGoBack()) view.goBack();
                    else {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                });
            }
        });
    }
}
