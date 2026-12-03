import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { themeController } from './components/ThemeToggle'

// Liga o tema antes de renderizar: segue o sistema ao vivo quando a escolha for "Sistema".
themeController()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// App nativo: barra de status e splash alinhadas à identidade roxa.
import('@capacitor/core').then(async ({ Capacitor }) => {
  if (!Capacitor.isNativePlatform()) return;
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  const { SplashScreen } = await import('@capacitor/splash-screen');
  await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  await StatusBar.setBackgroundColor({ color: '#442079' }).catch(() => {});
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  await SplashScreen.hide().catch(() => {});
});
