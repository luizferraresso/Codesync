package br.com.codesync.hospedja;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
