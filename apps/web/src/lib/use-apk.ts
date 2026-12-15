'use client';
import { useEffect, useState } from 'react';

export function detectApkWebView(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator?.userAgent || '';
  return (
    ua.includes('NutriCloudApp') ||
    typeof (window as unknown as { NutriBridge?: unknown }).NutriBridge !== 'undefined' ||
    document.documentElement.classList.contains('apk-mode')
  );
}

/**
 * True strictly inside the Android NutriCloud WebView APK; false in regular browsers.
 * Returns null prior to mount to keep SSR/client hydration aligned.
 */
export function useIsApk(): boolean | null {
  const [isApk, setIsApk] = useState<boolean | null>(null);
  useEffect(() => {
    const detected = detectApkWebView();
    if (detected) {
      document.documentElement.classList.add('apk-mode');
      document.documentElement.classList.remove('dark');
    }
    setIsApk(detected);
  }, []);
  return isApk;
}
