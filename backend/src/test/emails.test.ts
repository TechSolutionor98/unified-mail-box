import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma, AccountProvider, AccountStatus, FolderType, EmailDirection, EmailStatus } from '../db';
import { app } from '../app';
import { defaultVault } from '../crypto/vault';

describe('Phase 3 - Email Outbound Pipeline & Folder Query Tests', () => {
  let authToken = '';
  let userId = '';
  let testAccountId = '';
  let testEmailId = '';

  const testUser = {
    email: `phase3_sender_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Phase 3 Sender User'
  };

  before(async () => {
    // 1. Register test user
    const regRes = await request(app).post('/api/auth/register').send(testUser);
    assert.equal(regRes.status, 201);
    authToken = regRes.body.data.token;
    userId = regRes.body.data.user.id;

    // 2. Direct connect a test account in DB with encrypted credentials
    const credentials = {
      imapHost: 'imap.example.com',
      imapPort: 993,
      imapSecure: true,
      imapUser: 'sender@example.com',
      imapPassword: 'AppPassword123',
      smtpHost: 'smtp.example.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: 'sender@example.com',
      smtpPassword: 'AppPassword123'
    };

    const account = await prisma.emailAccount.create({
      data: {
        userId,
        email: 'sender@example.com',
        displayName: 'Test Sender',
        provider: AccountProvider.IMAP_SMTP,
        encryptedCredentials: defaultVault.encrypt(credentials),
        status: AccountStatus.ACTIVE
      }
    });

    testAccountId = account.id;

    // Seed an inbound email in INBOX
    await prisma.email.create({
      data: {
        accountId: testAccountId,
        messageId: `<inbound_${Date.now()}@test.local>`,
        from: 'client@company.com',
        to: ['sender@example.com'],
        subject: 'Contract Proposal Inquiry',
        bodyText: 'Hello, please review our proposal.',
        bodyHtml: '<p>Hello, please review our proposal.</p>',
        snippet: 'Hello, please review our proposal.',
        direction: EmailDirection.INBOUND,
        status: EmailStatus.RECEIVED,
        folder: FolderType.INBOX,
        isRead: false
      }
    });
  });

  after(async () => {
    // Cleanup
    await prisma.user.deleteMany({
      where: { email: testUser.email }
    });
  });

  it('1. POST /api/emails/send enqueues email and persists in MySQL database', async () => {
    const res = await request(app)
      .post('/api/emails/send')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        accountId: testAccountId,
        to: ['recipient@domain.com'],
        cc: ['manager@domain.com'],
        subject: 'Q3 Financial Overview',
        bodyText: 'Attached is the quarterly financial performance statement.',
        bodyHtml: '<p>Attached is the quarterly financial performance statement.</p>'
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.subject, 'Q3 Financial Overview');
    assert.equal(res.body.data.folder, 'SENT');
    assert.equal(res.body.data.direction, 'OUTBOUND');

    testEmailId = res.body.data.id;

    // Verify stored in DB
    const dbEmail = await prisma.email.findUnique({
      where: { id: testEmailId }
    });
    assert.ok(dbEmail);
    assert.equal(dbEmail.accountId, testAccountId);
    assert.equal(dbEmail.folder, FolderType.SENT);
  });

  it('2. GET /api/emails lists paginated emails for specific folder', async () => {
    const res = await request(app)
      .get(`/api/emails?accountId=${testAccountId}&folder=SENT`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.emails));
    assert.equal(res.body.data.total, 1);
    assert.equal(res.body.data.emails[0].subject, 'Q3 Financial Overview');
  });

  it('3. GET /api/emails/folder-counts returns accurate unread and total counts', async () => {
    const res = await request(app)
      .get(`/api/emails/folder-counts?accountId=${testAccountId}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.INBOX.total, 1);
    assert.equal(res.body.data.INBOX.unread, 1);
    assert.equal(res.body.data.SENT.total, 1);
  });

  it('4. GET /api/emails/:id retrieves full email and automatically marks as read', async () => {
    // Find the inbound unread email
    const inbound = await prisma.email.findFirst({
      where: { accountId: testAccountId, folder: FolderType.INBOX }
    });
    assert.ok(inbound);
    assert.equal(inbound.isRead, false);

    const res = await request(app)
      .get(`/api/emails/${inbound.id}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.isRead, true);

    // Verify in DB
    const updated = await prisma.email.findUnique({
      where: { id: inbound.id }
    });
    assert.equal(updated?.isRead, true);
  });

  it('5. PATCH /api/emails/:id/folder moves email to ARCHIVE and TRASH', async () => {
    // Move sent email to ARCHIVE
    const archiveRes = await request(app)
      .patch(`/api/emails/${testEmailId}/folder`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ folder: 'ARCHIVE' });

    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.body.data.folder, 'ARCHIVE');

    // Move to TRASH
    const trashRes = await request(app)
      .patch(`/api/emails/${testEmailId}/folder`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ folder: 'TRASH' });

    assert.equal(trashRes.status, 200);
    assert.equal(trashRes.body.data.folder, 'TRASH');
    assert.ok(trashRes.body.data.deletedAt !== null);
  });

  it('6. PATCH /api/emails/:id/star toggles star status', async () => {
    const inbound = await prisma.email.findFirst({
      where: { accountId: testAccountId, folder: FolderType.INBOX }
    });
    assert.ok(inbound);

    const res = await request(app)
      .patch(`/api/emails/${inbound.id}/star`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.isStarred, true);
  });

  it('7. DELETE /api/emails/:id permanently deletes email when already in Trash', async () => {
    const res = await request(app)
      .delete(`/api/emails/${testEmailId}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.message, 'Email permanently deleted');

    const deleted = await prisma.email.findUnique({
      where: { id: testEmailId }
    });
    assert.equal(deleted, null);
  });

  it('8. Allows assigning mailbox quota above total storage and blocks send/sync only when actual used storage reaches total', async () => {
    const { AccountsService } = await import('../modules/accounts/accounts.service');
    const { SyncService } = await import('../modules/emails/sync.service');

    // User total quota is 10 GB; assigning 25 GB to a single mailbox must NOT be blocked
    const updatedAcc = await AccountsService.updateMailStorageQuota(
      userId,
      testAccountId,
      25 * 1024 * 1024 * 1024
    );
    assert.ok(updatedAcc);

    // Simulate actual used storage reaching total account limit (set user total to 5000 bytes and used to 5000 bytes)
    await prisma.user.update({
      where: { id: userId },
      data: { storageQuotaBytes: BigInt(5000) }
    });
    await prisma.emailAccount.update({
      where: { id: testAccountId },
      data: { storageUsedBytes: BigInt(5000) }
    });

    // Sending must be rejected with 413
    const sendRes = await request(app)
      .post('/api/emails/send')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        accountId: testAccountId,
        to: ['blocked@domain.com'],
        subject: 'Should be blocked',
        bodyText: 'Storage full'
      });
    assert.equal(sendRes.status, 413);
    assert.match(sendRes.body.error || '', /Storage limit reached/i);

    // Syncing/receiving must be blocked without connecting or saving new emails
    const syncRes = await SyncService.syncAccount(userId, testAccountId);
    assert.equal(syncRes.quotaExceeded, true);
    assert.equal(syncRes.synced, 0);
  });
});
