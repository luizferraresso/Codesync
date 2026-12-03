package br.com.codesync.hospedja;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.security.NetworkSecurityPolicy;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** APK/rede/WebView reais. Navegacao por botao fisico: docs/mobile/test-authenticated-phone.cjs. */
@RunWith(AndroidJUnit4.class)
public class MobileIntegrationTest {
    private Context context() { return InstrumentationRegistry.getInstrumentation().getTargetContext(); }
    private String asset(String file) throws Exception {
        try (InputStream input = context().getAssets().open(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int size;
            while ((size = input.read(buffer)) != -1) out.write(buffer, 0, size);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
    private String api() throws Exception {
        // O bundle do app é o script type="module"; o theme-init-v1.js (tema antes da primeira pintura) vem antes dele.
        Matcher entry = Pattern.compile("<script type=\"module\"[^>]*src=\"(/assets/[^\"]+\\.js)\"").matcher(asset("public/index.html"));
        assertTrue("Bundle principal ausente no APK", entry.find());
        Matcher endpoint = Pattern.compile("https://[^\"'\\s]+/api/v1").matcher(asset("public" + entry.group(1)));
        assertTrue("API HTTPS nao incorporada ao APK", endpoint.find());
        return endpoint.group();
    }
    private HttpsURLConnection connect(String url) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20000); connection.setReadTimeout(20000); connection.setInstanceFollowRedirects(false);
        return connection;
    }
    @Test public void apkHasNativeOriginAndProtectedStorage() throws Exception {
        JSONObject config = new JSONObject(asset("capacitor.config.json"));
        assertEquals("https", config.getJSONObject("server").getString("androidScheme"));
        assertEquals("localhost", config.getJSONObject("server").getString("hostname"));
        assertFalse("Nao carregar frontend remoto dentro do APK", config.getJSONObject("server").has("url"));
        assertFalse(NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted());
        assertEquals(0, context().getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        assertTrue(api().startsWith("https://"));
    }
    @Test public void awsHttpsAndNativePreflightWorkWithoutBypassingCertificates() throws Exception {
        String base = api();
        HttpsURLConnection health = connect(base.replace("/api/v1", "/health"));
        try { assertEquals(200, health.getResponseCode()); } finally { health.disconnect(); }
        HttpsURLConnection cors = connect(base + "/auth/login");
        cors.setRequestMethod("OPTIONS");cors.setRequestProperty("Origin", "https://localhost");
        cors.setRequestProperty("Access-Control-Request-Method", "POST");cors.setRequestProperty("Access-Control-Request-Headers", "authorization,content-type");
        try { assertEquals(204, cors.getResponseCode());assertEquals("https://localhost", cors.getHeaderField("Access-Control-Allow-Origin")); }
        finally { cors.disconnect(); }
    }
    private String evaluate(WebView view, String source) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);AtomicReference<String> result = new AtomicReference<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> view.evaluateJavascript(source, value -> { result.set(value);latch.countDown(); }));
        assertTrue("WebView sem resposta", latch.await(10, TimeUnit.SECONDS));return result.get();
    }
    @Test public void installedWebViewReadsCatalogAndEnforcesAuthentication() throws Exception {
        MainActivity activity = (MainActivity) InstrumentationRegistry.getInstrumentation().startActivitySync(
            new Intent(context(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try {
            WebView view = activity.getBridge().getWebView();
            // Exige o app visível e o React montado. O foco da janela não é exigido: no emulador do CI um aviso
            // do sistema pode ficar com o foco sem esconder o app (visto em 03/12: renderizado=true, foco=false).
            boolean ready = false, focused = false, rendered = false, shown = false;
            for (int i = 0; i < 180; i++) {
                AtomicReference<boolean[]> state = new AtomicReference<>();
                InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> state.set(new boolean[] {
                    activity.hasWindowFocus(), view.isShown() && activity.getWindow().getDecorView().isShown() }));
                focused = state.get()[0]; shown = state.get()[1];
                rendered = "true".equals(evaluate(view, "Boolean(document.getElementById('root') && document.getElementById('root').children.length)"));
                if (shown && rendered && (focused || i >= 20)) { ready = true;break; }
                Thread.sleep(500);
            }
            assertTrue("Frontend nao inicializou no WebView (visivel=" + shown + ", foco=" + focused + ", renderizado=" + rendered + ")", ready);
            AtomicReference<int[]> topPlacement = new AtomicReference<>();
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
                int[] location = new int[2];
                view.getLocationOnScreen(location);
                WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
                int statusBarTop = insets == null ? 0 : insets.getInsets(WindowInsetsCompat.Type.statusBars()).top;
                topPlacement.set(new int[] { location[1], statusBarTop });
            });
            assertTrue("Barra de status sobrepoe o topo do aplicativo: WebView=" + topPlacement.get()[0]
                + ", barra=" + topPlacement.get()[1], topPlacement.get()[0] >= topPlacement.get()[1]);
            assertEquals("\"https://localhost\"", evaluate(view, "location.origin"));
            String base = JSONObject.quote(api());
            evaluate(view, "location.hash='/app/home';window.__mobileProbe=null;(async()=>{try{const base=" + base + ";const h=await fetch(base+'/hoteis');const g=await fetch(base+'/guias');const q=await fetch(base+'/quartos');const denied=await fetch(base+'/usuarios/me');const body=await h.json();window.__mobileProbe={ok:h.status===200&&g.status===200&&q.status===200&&Array.isArray(body.data)&&denied.status===401};}catch{window.__mobileProbe={ok:false};}})();");
            String result = "null";
            for (int i = 0; i < 90; i++) {
                result = evaluate(view, "JSON.stringify(window.__mobileProbe)");
                if (result != null && !result.equals("\"null\"") && !result.equals("null")) break;
                Thread.sleep(500);
            }
            assertTrue("WebView nao conseguiu ler a API AWS com CORS e autenticacao corretos", result != null && result.contains("true"));
        } finally { InstrumentationRegistry.getInstrumentation().runOnMainSync(activity::finish); }
    }
}
