import { test, expect } from '@playwright/test';

test.setTimeout(45_000);

/**
 * E2E happy path against the LIVE stack (web :3000 + API :4000 on real PG/Redis).
 * Covers: login (real auth), session, dashboards, patients table, search,
 * wrong-password rejection, logout, mobile viewport, PWA manifest.
 */

const EMAIL = 'admin.apollo@nutricloud.example.in';
const PASSWORD = 'ChangeMe#2024';

async function login(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/dashboard/, { timeout: 20000 });
}


test('login page renders all auth modes responsively', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to NutriCloud' })).toBeVisible();
  await page.getByRole('button', { name: 'Use OTP instead' }).click();
  await expect(page.getByRole('radio', { name: /Email OTP/ })).toBeVisible({ timeout: 10000 });
});

test('full login -> dashboard -> patients flow', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Operations Dashboard' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Active admissions')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Pending approvals')).toBeVisible({ timeout: 20000 });

  await page.goto('/patients');
  await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible();
  const rowCount = await page.locator('tbody tr').count();
  expect(rowCount).toBeGreaterThan(0);
});

test('patients search filters live data', async ({ page }) => {
  await login(page);
  await page.goto('/patients');
  await page.getByLabel('Search patients').fill('Gupta');
  await expect(page.getByText('Ramesh Gupta')).toBeVisible({ timeout: 10000 });
});

test('wrong password is rejected with an inline error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill('WrongPass#99');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText(/Invalid email or password/)).toBeVisible({ timeout: 10000 });
});

test('session blocks protected pages after logout', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Exit' }).or(page.getByRole('button', { name: 'Sign out' })).first().click();
  await expect(page).toHaveURL(/login/, { timeout: 15000 });
  await page.goto('/dashboard');
  await page.waitForTimeout(2500); // client guard redirect
  await expect(page).toHaveURL(/login/);
});

test('no horizontal overflow at 375px viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto('/login');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('PWA manifest is served', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const manifest = (await res.json()) as { name: string; icons: { sizes: string }[] };
  expect(manifest.name).toBe('NutriCloud');
  expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
});

test('public landing page renders without a session', async ({ page }) => {
  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Heal Better');
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', '/login');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
