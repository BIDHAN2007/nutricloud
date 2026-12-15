'use client';
import { useEffect, useState } from 'react';
import { useIsApk } from '@/lib/use-apk';

const APK_DOWNLOAD_URL = 'https://github.com/BIDHAN2007/nutricloud/releases/download/apk-latest/NutriCloud.apk';

/**
 * Rendered ONLY on normal web browsers (never inside the Android APK WebView).
 * Shows an opening install modal once per session + a clean button on the landing hero.
 */
export function InstallApkPrompt() {
  const isApk = useIsApk();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isApk !== false) return;
    try {
      if (!sessionStorage.getItem('nc_apk_prompt_seen')) {
        sessionStorage.setItem('nc_apk_prompt_seen', '1');
        setOpen(true);
      }
    } catch {
      setOpen(true);
    }
  }, [isApk]);

  // Never show inside the installed Android APK or prior to client detection
  if (isApk !== false) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-ghost px-6 py-3 text-base bg-card"
      >
        Install APK
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Install NutriCloud Android App"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="card w-full max-w-md p-6 text-center space-y-4 shadow-2xl">
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/img/nutricloud-logo.png"
                alt="NutriCloud Hospital Nutrition"
                className="h-24 w-24 rounded-2xl bg-white p-1.5 border border-slate-200 shadow-sm object-contain"
              />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Install NutriCloud App (APK)</h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Get the mobile app view built for hospital phones — with quick menu drawer, bedside patient add, ward messages, and floating AI assistant.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <a
                href={APK_DOWNLOAD_URL}
                className="btn-primary flex-1 justify-center py-3 text-sm"
              >
                Download &amp; Install APK
              </a>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn-ghost flex-1 justify-center py-3 text-sm"
              >
                Continue on website
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Android 7.0+ · Signed debug build · If prompted, allow Install from browser once.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
