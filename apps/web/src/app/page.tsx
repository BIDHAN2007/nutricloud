import Link from 'next/link';
import { SessionNav } from '@/components/session-nav';
import { ThemeToggle } from '@/components/theme-toggle';
import { MenuPreviewPanel } from '@/components/menu-preview-panel';
import { InstallApkPrompt } from '@/components/install-apk-prompt';
import { ApkHomeGate } from '@/components/apk-home-gate';

const features = [
  { icon: '🏥', title: 'Hospital operations', text: 'Admissions, discharges and bed-side diet planning in one shared workspace, updated in real time.' },
  { icon: '🍲', title: 'Cloud kitchen ordering', text: 'Diet-type menus (normal, liquid, bland, therapeutic, high-protein) with live order tracking from kitchen to bedside.' },
  { icon: '🥗', title: 'Clinical nutrition', text: 'ICMR/NIN-based requirement calculators, Indian food composition data and allergy-family safety checks built in.' },
  { icon: '⚡', title: 'Real-time by default', text: 'New patients, plan approvals, meal orders and ward activity stream to every open screen over live websockets — no refresh.' },
  { icon: '🤖', title: 'AI that drafts, humans decide', text: 'The assistant and MCP tools prepare diet plans and summaries; a clinician with the right role always approves.' },
  { icon: '🔐', title: 'Tenant-isolated by design', text: 'Your hospital sees only your hospital — and its own menu and orders. Cross-tenant reads and writes are blocked and audited.' },
];

const steps = [
  { n: '01', title: 'Sign in', text: 'Use the staff credentials issued by your hospital, or an OTP to your registered email or mobile.' },
  { n: '02', title: 'Work the ward', text: 'Register patients, manage admissions, order meals from the diet menu, and track approvals on the live dashboard.' },
  { n: '03', title: 'Plan, order & approve', text: 'Dietitians draft plans (AI-assisted or by hand), allergy checks run automatically, doctors approve — the kitchen takes it from there.' },
];

/** Organic mint hero blobs — reference image 1. */
function Blobs() {
  return (
    <svg className="absolute inset-0 h-full w-full opacity-85 dark:opacity-10 pointer-events-none" viewBox="0 0 500 500" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <path d="M-30 90 C 70 -10, 190 30, 220 130 C 250 230, 170 310, 90 300 C 10 290, -70 190, -30 90 Z" fill="#d8ece3" />
      <path d="M320 420 C 400 340, 490 390, 480 480 C 470 570, 350 600, 290 560 C 230 520, 240 500, 320 420 Z" fill="#aed9c8" opacity="0.8" />
      <path d="M120 330 C 190 280, 260 330, 250 400 C 240 470, 150 510, 100 470 C 50 430, 50 380, 120 330 Z" fill="#7fc0a8" opacity="0.45" />
      <circle cx="400" cy="90" r="70" fill="#eaf4ee" />
      <circle cx="60" cy="440" r="36" fill="#d8ece3" />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <ApkHomeGate />
      <div className="apk-hide-web min-h-dvh bg-surface text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-card/90 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-bold text-lg">
            <span aria-hidden className="grid place-items-center w-8 h-8 rounded-xl bg-brand-700 text-white">N</span>
            <span className="text-brand-800 dark:text-brand-300">NutriCloud</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-300">
            <a href="#features" className="hover:text-brand-700 dark:hover:text-brand-300 transition">Features</a>
            <a href="#how" className="hover:text-brand-700 dark:hover:text-brand-300 transition">How it works</a>
            <a href="#security" className="hover:text-brand-700 dark:hover:text-brand-300 transition">Security</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <SessionNav />
          </div>
        </div>
      </header>

      <main>
        {/* Hero — mint panel in light mode, balanced slate in dark mode */}
        <section className="relative overflow-hidden bg-brand-100/70 dark:bg-slate-900/90">
          <Blobs />
          <div className="relative mx-auto max-w-6xl px-4 pt-14 pb-16 md:pt-20 md:pb-24 grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <p className="inline-flex chip chip-on !cursor-default">Hospital cloud kitchen &amp; clinical nutrition</p>
              <h1 className="mt-4 text-4xl md:text-5xl font-extrabold leading-tight text-brand-900 dark:text-brand-100">
                Eat Healthy,<br />Heal Better.
              </h1>
              <p className="mt-4 text-lg text-slate-700 dark:text-slate-300 max-w-xl">
                NutriCloud brings admissions, diet plans, approvals <strong>and bedside meal ordering</strong> into one
                real-time workspace — dietitian-approved menus from our cloud kitchen, tracked live to the ward.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/choose-role" className="btn-primary px-6 py-3 text-base">Choose Role</Link>
                <a href="#menu-preview" className="btn-ghost px-6 py-3 text-base bg-card">See the menu</a>
                <InstallApkPrompt />
              </div>
              <dl className="mt-9 grid grid-cols-3 gap-4 max-w-md">
                <div className="card p-3 !shadow-none bg-card/90"><dt className="text-xl font-bold text-brand-800 dark:text-brand-200">5</dt><dd className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">diet types with filtered menus</dd></div>
                <div className="card p-3 !shadow-none bg-card/90"><dt className="text-xl font-bold text-brand-800 dark:text-brand-200">18</dt><dd className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">dishes per hospital kitchen</dd></div>
                <div className="card p-3 !shadow-none bg-card/90"><dt className="text-xl font-bold text-brand-800 dark:text-brand-200">100%</dt><dd className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">human-approved clinical plans</dd></div>
              </dl>
            </div>

            {/* Mini dashboard preview — interactive diet-type filter (bug fix: pills were static) */}
            <MenuPreviewPanel />
          </div>
        </section>

        <section id="features" className="border-t border-slate-200/80 dark:border-slate-800 bg-card/70 dark:bg-slate-950/40">
          <div className="mx-auto max-w-6xl px-4 py-16 md:py-24">
            <h2 className="text-3xl font-bold tracking-tight">Built for the whole nutrition team</h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300 max-w-2xl">Everything a multi-tenant hospital SaaS needs on day one — the boring parts done properly, the clinical parts done carefully.</p>
            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {features.map((f) => (
                <div key={f.title} className="card p-6">
                  <span aria-hidden className="text-2xl">{f.icon}</span>
                  <h3 className="mt-3 font-semibold text-lg">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-4 py-16 md:py-24">
          <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
          <ol className="mt-10 grid md:grid-cols-3 gap-6">
            {steps.map((s) => (
              <li key={s.n} className="card p-6">
                <p className="text-sm font-bold text-brand-700 dark:text-brand-300">{s.n}</p>
                <h3 className="mt-2 font-semibold text-lg">{s.title}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="security" className="border-t border-slate-200/80 dark:border-slate-800 bg-card/70 dark:bg-slate-950/40">
          <div className="mx-auto max-w-6xl px-4 py-16 md:py-24 grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Security you can audit, not just trust</h2>
              <ul className="mt-6 space-y-4 text-slate-600 dark:text-slate-300">
                <li className="flex gap-3"><span aria-hidden>✔</span><span><strong className="text-slate-900 dark:text-slate-100">Tenant isolation enforced in code.</strong> Cross-hospital reads and writes return errors and land in the audit trail — verified by an automated test suite, not promises.</span></li>
                <li className="flex gap-3"><span aria-hidden>✔</span><span><strong className="text-slate-900 dark:text-slate-100">No plaintext secrets anywhere.</strong> Argon2id passwords, hashed OTPs with attempt caps, rotated refresh sessions.</span></li>
                <li className="flex gap-3"><span aria-hidden>✔</span><span><strong className="text-slate-900 dark:text-slate-100">Every consequential action is audited</strong> — who, what, from where, before/after — across the API, websockets, AI and MCP tools. Meal orders and status changes included.</span></li>
                <li className="flex gap-3"><span aria-hidden>✔</span><span><strong className="text-slate-900 dark:text-slate-100">Providers are honest.</strong> If SMS or email isn&apos;t configured, the system says so — it never pretends a message was sent.</span></li>
              </ul>
            </div>
            <div className="card p-6 md:p-8">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Alignment, not legal advice</p>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                NutriCloud is engineered with HIPAA-aware and DPDP-aligned practices: minimum-necessary data, per-role field exposure, Indian-region deployment options, and audit trails that support investigations. Hospitals should still run their own compliance review — see the SECURITY doc in the source.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 md:py-24 text-center">
          <h2 className="text-3xl font-bold tracking-tight">Ready when your ward is</h2>
          <p className="mt-3 text-slate-600 dark:text-slate-300">Sign in with your hospital credentials, or ask your administrator to onboard your team.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/choose-role" className="btn-primary px-6 py-3 text-base">Choose Role</Link>
            <a href="#menu-preview" className="btn-ghost px-6 py-3 text-base">Explore the menu</a>
          </div>
          <p className="mt-8 text-xs text-slate-400">© 2026 NutriCloud · HIPAA-aware engineering · DPDP-aligned</p>
        </section>
      </main>
    </div>
    </>
  );
}
