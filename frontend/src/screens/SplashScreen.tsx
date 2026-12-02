import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import Logo from '../components/Logo';
import { initialDestination, ONBOARDING_KEY } from '../lib/onboarding';

export default function SplashScreen() {
  const native = Capacitor.isNativePlatform();
  const [destination, setDestination] = useState<string | null>(native ? null : '/app/home');
  useEffect(() => {
    if (!native) return;
    let current = true;
    Preferences.get({key: ONBOARDING_KEY}).then(result => {
      if (current) setDestination(initialDestination(true, result.value === 'done'));
    }).catch(() => { if (current) setDestination('/onboarding'); });
    return () => { current = false; };
  }, [native]);
  if (destination) return <Navigate to={destination} replace />;
  return <div className="min-h-screen flex items-center justify-center bg-violet-50" role="status" aria-label="Abrindo o HospedJá"><Logo size={48}/></div>;
}
