import { expect, test } from '@playwright/test';

test.describe('landing menu preview panel', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('tablist', { name: 'Diet type preview filter' })).toBeVisible();
  });

  test('every diet pill filters the dish grid', async ({ page }) => {
    const cases: [string, string[]][] = [
      ['Bland', ['Moong Dal Khichdi', 'Plain Dalia Porridge', 'Curd Rice']],
      ['Liquid', ['Clear Vegetable Soup', 'Protein-Rich Dal Soup']],
      ['Normal', ['Veg Thali']],
      ['Therapeutic', ['Diabetic Oats Bowl']],
      ['All', ['Veg Thali', 'Clear Vegetable Soup', 'Moong Dal Khichdi', 'Diabetic Oats Bowl', 'Plain Dalia Porridge', 'Protein-Rich Dal Soup', 'Grilled Paneer Protein Bowl', 'Curd Rice']],
    ];
    for (const [pill, dishes] of cases) {
      await page.getByRole('tab', { name: pill, exact: true }).click();
      await expect(page.locator('#menu-preview .text-sm')).toHaveCount(Math.min(dishes.length, 4));
      for (const d of dishes.slice(0, 4)) {
        await expect(page.locator('#menu-preview').getByText(d, { exact: false })).toBeVisible();
      }
      const cap = await page.locator('#menu-preview ~ p').textContent();
      expect(cap).toContain(`of ${dishes.length}`); // total in catalogue for this pill
    }
  });

  test('selected pill is the only one marked active', async ({ page }) => {
    await page.getByRole('tab', { name: 'Bland', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Bland', exact: true })).toHaveAttribute('aria-selected', 'true');
    for (const other of ['All', 'Normal', 'Liquid', 'Therapeutic']) {
      await expect(page.getByRole('tab', { name: other, exact: true })).toHaveAttribute('aria-selected', 'false');
    }
  });
});
