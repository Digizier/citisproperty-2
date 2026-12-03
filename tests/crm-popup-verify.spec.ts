import { test, expect } from '@playwright/test';

test.describe('Lead Popup Daily Reset & Admin CRM Suite Verification', () => {
  test('Popup appears after 25s delay on homepage and resets on a new day even after prior submission', async ({ page }) => {
    await page.clock.install();

    // Simulate a previous visitor who submitted yesterday
    await page.addInitScript(() => {
      localStorage.setItem(
        'citis_popup_lead_v1',
        JSON.stringify({
          submitted: true,
          date: '2020-01-01',
          count: 2,
        })
      );
    });

    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/');

    const dialog = page.locator('[role="dialog"]');
    // Should NOT appear immediately on page load
    await expect(dialog).toHaveCount(0);

    // Fast-forward 25 seconds
    await page.clock.fastForward(25000);
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(dialog).toContainText('Whatsapp Now');
    await expect(dialog).toContainText('Citi property Real Estate');

    // Close popup and verify subpage does NOT show popup
    await dialog.getByRole('button', { name: 'Close popup' }).click();
    await expect(dialog).toBeHidden();

    await page.goto('/citi-housing-faisalabad/');
    await page.clock.fastForward(25000);
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  });

  test('Clicking Whatsapp Now submits inquiry, triggers email API, and opens universal wa.me link', async ({ page }) => {
    await page.clock.install();
    let emailPayload: any = null;
    let dbPayload: any = null;

    await page.route('**/rest/v1/inquiries*', async (route) => {
      if (route.request().method() === 'POST') {
        dbPayload = route.request().postDataJSON();
        await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(dbPayload) });
      } else {
        await route.continue();
      }
    });

    await page.route('**/api/send-lead-email', async (route) => {
      emailPayload = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.addInitScript(() => {
      (window as any).__openedWaUrl = '';
      window.open = ((url?: string | URL) => {
        (window as any).__openedWaUrl = String(url || '');
        return { closed: false } as Window;
      }) as typeof window.open;
    });

    await page.goto('/');
    const dialog = page.locator('[role="dialog"]');
    await page.clock.fastForward(25000);
    await expect(dialog).toBeVisible({ timeout: 5000 });

    await dialog.getByPlaceholder('Apna poora naam likhein').fill('Ali Raza');
    await dialog.getByPlaceholder('0321 8653500').fill('03001234567');
    await dialog.getByPlaceholder(/Citi Housing Phase 1/i).fill('Block A Samundri Road');
    await dialog.getByRole('button', { name: /Whatsapp Now/i }).click();

    await expect(dialog.getByText(/Shukriya, Ali Raza!/i)).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByRole('link', { name: /Open WhatsApp Chat/i })).toHaveAttribute(
      'href',
      /https:\/\/wa\.me\/923218653500\?text=/
    );

    const openedUrl = await page.evaluate(() => (window as any).__openedWaUrl);
    expect(openedUrl).toMatch(/^https:\/\/wa\.me\/923218653500\?text=/);
    expect(openedUrl).toContain('Ali%20Raza');
    expect(openedUrl).toContain('03001234567');

    expect(dbPayload).toBeTruthy();
    expect(dbPayload.name).toBe('Ali Raza');
    expect(emailPayload).toBeTruthy();
    expect(emailPayload.name).toBe('Ali Raza');
  });

  test('Admin CRM Suite submenus, Excel-style Plot Search, and Supabase CRUD', async ({ page }) => {
    await page.goto('/admin/');

    // Unlock Admin Panel
    const pinInput = page.locator('input[type="password"]');
    await expect(pinInput).toBeVisible({ timeout: 10000 });
    await pinInput.fill('asif@ciitisproperty.com_123@#');
    await page.getByRole('button', { name: /Unlock Control Center|Access Admin/i }).click();

    // Verify CRM Suite menu and submenus exist in sidebar
    await expect(page.getByRole('button', { name: /CRM Suite/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: 'CRM Dashboard' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Plot Inventory \(Excel\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Leads Pipeline' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Deals & Follow-ups/i })).toBeVisible();

    // Navigate to Plot Inventory (Excel)
    await page.getByRole('button', { name: /Plot Inventory \(Excel\)/i }).click();
    await expect(page.getByText('Plot & Property Inventory (Excel View)')).toBeVisible();

    // Add a temporary test plot #59 in A Block via Quick Add bar
    await page.getByPlaceholder('Plot # (e.g. 59) *').fill('59-TEST');
    await page.getByPlaceholder('Demand PKR').fill('11500000');
    await page.getByRole('button', { name: '+ Quick Add' }).click();

    // Wait for plot #59-TEST to appear in table
    await expect(page.getByText('#59-TEST')).toBeVisible({ timeout: 10000 });

    // Test instant Excel search for "59-TEST" and "A Block"
    const searchInput = page.getByPlaceholder(/Instant search: 59, 60/i);
    await searchInput.fill('59-TEST');
    await expect(page.getByText('#59-TEST')).toBeVisible();
    await searchInput.fill('NONEXISTENT_PLOT_9999');
    await expect(page.getByText('#59-TEST')).toHaveCount(0);
    await searchInput.fill('A Block');
    await expect(page.getByText('#59-TEST')).toBeVisible();

    // Clean up test plot via Delete button + Confirm modal
    const row = page.locator('tr', { hasText: '#59-TEST' });
    await row.getByTitle('Delete Plot').click();
    await page.getByRole('button', { name: 'Yes, Delete' }).click();
    await expect(page.getByText('#59-TEST')).toHaveCount(0, { timeout: 10000 });

    // Check Leads Pipeline & Deals submenus open cleanly
    await page.getByRole('button', { name: 'Leads Pipeline', exact: true }).click();
    await expect(page.getByText('Client Leads Pipeline')).toBeVisible();
    await page.getByRole('button', { name: 'Deals & Follow-ups', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Scheduled Follow-ups/i })).toBeVisible();
  });
});
