import { expect, test } from '@playwright/test';

test.describe('signup flow', () => {
  test('signup page renders reference design elements', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: 'Eat Healthy, Heal Better' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Account' })).toBeVisible();
    await expect(page.locator('#fullName')).toBeVisible();
    await expect(page.locator('#mobile')).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#pw')).toBeVisible();
    await expect(page.locator('#address')).toBeVisible();
    await expect(page.getByText('Already have an account?')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login');
  });

  test('registering redirects new identities to onboarding', async ({ page }) => {
    await page.goto('/signup');
    const mobile = '9' + String(Date.now()).slice(-9); // unique per run
    await page.fill('#fullName', 'E2e Signup User');
    await page.fill('#mobile', mobile);
    await page.fill('#email', `e2e.signup.${Date.now()}@example.in`);
    await page.fill('#pw', 'ChangeMe#2024');
    await page.fill('#address', 'Ward 7, Apollo Nagpur Multispeciality');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.waitForURL('**/onboarding', { timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Almost there' })).toBeVisible();
  });

  test('duplicate email shows inline conflict error', async ({ page }) => {
    const email = `e2e.dup.${Date.now()}@example.in`;
    // create once
    await page.goto('/signup');
    const mobile = '9' + String(Date.now()).slice(-9); // unique per run
    await page.fill('#fullName', 'Dup Probe');
    await page.fill('#mobile', mobile);
    await page.fill('#email', email);
    await page.fill('#pw', 'ChangeMe#2024');
    await page.fill('#address', 'Ward 1, Apollo Nagpur');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.waitForURL('**/onboarding', { timeout: 15000 });
    // register same email again from the public page
    await page.goto('/signup');
    await page.fill('#fullName', 'Dup Probe');
    await page.fill('#mobile', '8' + String(Date.now()).slice(-9)); // a second unique number
    await page.fill('#email', email);
    await page.fill('#pw', 'ChangeMe#2024');
    await page.fill('#address', 'Ward 1, Apollo Nagpur');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.locator('p[role=alert]')).toContainText(/already exists/i, { timeout: 10000 });
  });
});
