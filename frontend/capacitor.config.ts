import type { CapacitorConfig } from '@capacitor/cli';
import { androidOrigin } from './config/mobile.ts';

// App Android do HospedJá. O WebView serve o build do Vite localmente
// (https://localhost) e consome a API REST (que usa o MySQL/RDS) via HTTPS.
const config: CapacitorConfig = {
  appId: 'br.com.codesync.hospedja',
  appName: 'HospedJá',
  webDir: 'dist',
  android: { allowMixedContent: false },
  server: { androidScheme: 'https', hostname: new URL(androidOrigin).hostname },
  plugins: {
    SplashScreen: { launchShowDuration: 1200, backgroundColor: '#7C3AED' },
    StatusBar: { style: 'DARK', backgroundColor: '#442079', overlaysWebView: false },
  },
};

export default config;
