import { expect, test, type Page } from '@playwright/test';

const user = {
  id: 'owner', email: 'owner@example.com', name: 'Review User', role: 'USER', status: 'ACTIVE',
  twoFactorEnabled: false, maxAccounts: 5, dailySendLimit: 500, storageQuotaBytes: '10737418240'
};
const mailbox = {
  id: 'mailbox', email: 'mail@example.com', status: 'ACTIVE', hasCredentials: true,
  storageQuotaBytes: '1073741824', storageUsedBytes: '1024'
};
const message = {
  id: 'message', messageId: '<message@example.com>', from: 'Sender <sender@example.com>',
  to: [mailbox.email], subject: 'Review message', snippet: 'Short preview',
  isRead: true, isStarred: false, folder: 'INBOX', direction: 'INBOUND', status: 'RECEIVED',
  receivedAt: '2026-12-21T12:00:00.000Z'
};

async function authenticated(page: Page, admin = false) {
  const profile = { ...user, ...(admin ? { role: 'SUPER_ADMIN' } : { mailboxId: mailbox.id }) };
  await page.addInitScript(({ profile, mailbox }) => {
    localStorage.setItem('token', 'fixture-token');
    localStorage.setItem('user', JSON.stringify(profile));
    localStorage.setItem('webmail_active_account_id', mailbox.id);
  }, { profile, mailbox });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = [];
    if (url.pathname.endsWith('/auth/me')) data = profile;
    if (url.pathname.endsWith('/accounts')) data = [mailbox];
    if (url.pathname.includes('/hostinger/dns/')) data = { records: [], isConfigured: true };
    if (url.pathname.endsWith('/emails/folder-counts')) data = { INBOX: { total: 1, unread: 0 } };
    if (url.pathname.endsWith('/emails')) data = { emails: [message], total: 1 };
    if (url.pathname.endsWith('/emails/message')) data = {
      ...message,
      bodyHtml: '<p>Full message content for the reader</p><img src="/invalid-image" onerror="window.__unsafeEmail=true"><a href="javascript:window.__unsafeEmail=true">Unsafe link</a><form><input name="token"></form>'
    };
    await route.fulfill({ json: { success: true, data } });
  });
}

test('client login shows server errors without leaving the form', async ({ page }) => {
  await page.route('**/api/auth/login', (route) => route.fulfill({
    status: 401, json: { success: false, error: 'Invalid email or password' }
  }));
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('WrongPassword1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Invalid email or password' })).toBeVisible();
  await expect(page).toHaveURL(/[/]login$/);
});

test('webmail login preserves mailbox and error after an incorrect password', async ({ page }) => {
  await page.route('**/api/auth/webmail/login', (route) => route.fulfill({
    status: 401, json: { success: false, error: 'Invalid mailbox password' }
  }));
  await page.goto('/webmail/login?email=mail%40example.com&accountId=mailbox');
  await expect(page.getByLabel('Email address', { exact: true })).toHaveValue(mailbox.email);
  await page.getByLabel('Mailbox password', { exact: true }).fill('WrongPassword1');
  await page.getByRole('button', { name: 'Open inbox' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Invalid mailbox password' })).toBeVisible();
  await expect(page).toHaveURL(/[/]webmail[/]login/);
});

test('webmail loads full message content and removes executable HTML', async ({ page }) => {
  await authenticated(page);
  await page.goto('/webmail');
  await expect(page.getByText('Full message content for the reader', { exact: true })).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator('img[onerror]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__unsafeEmail)).toBeUndefined();
});

test('webmail archives using the backend folder contract', async ({ page }) => {
  await authenticated(page);
  let payload: unknown;
  await page.route('**/api/emails/message/folder', async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: { ...message, folder: 'ARCHIVE' } } });
  });
  await page.goto('/webmail');
  await page.getByTitle('Archive', { exact: true }).click();
  await expect.poll(() => payload).toEqual({ folder: 'ARCHIVE' });
});

test('package editor renders its settings and save action', async ({ page }) => {
  await authenticated(page, true);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/admin/packages/new');
  await expect(page.getByText('DNS Manager Module', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Create Package|Save Package|Save Changes/i })).toBeVisible();
  expect(errors).toEqual([]);
});
