import type { Metadata, Viewport } from 'next';
import { ServiceWorkerRegister } from '@/components/service-worker-register';
import { ConfirmToastProvider } from '@/components/confirm-toast';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'NutriCloud', template: '%s · NutriCloud' },
  description: 'Hospital management & clinical nutrition platform',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'NutriCloud' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0d9488' },
    { media: '(prefers-color-scheme: dark)', color: '#0f766e' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var ua=navigator.userAgent||'';var isApk=ua.indexOf('NutriCloudApp')!==-1||typeof window.NutriBridge!=='undefined';if(isApk){document.documentElement.classList.add('apk-mode');document.documentElement.classList.remove('dark');}else{var s=localStorage.getItem('nc_theme');var p=window.matchMedia('(prefers-color-scheme:dark)').matches;if(s==='dark'||(!s&&p)){document.documentElement.classList.add('dark');}}}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <ConfirmToastProvider>{children}</ConfirmToastProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
