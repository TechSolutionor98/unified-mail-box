import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma, AccountProvider, AccountStatus } from '../db';
import { app } from '../app';
import { ProviderDetector } from '../modules/accounts/provider-detector';
import { AccountsService } from '../modules/accounts/accounts.service';
import { defaultVault } from '../crypto/vault';

describe('Phase 2 - Account Connection, Auto-Detection & Security Tests', () => {
  let authToken = '';
  let userId = '';
  let testAccountId = '';

  const testUser = {
    email: `phase2_user_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Phase 2 Test User'
  };

  it('1. Provider Auto-Detector correctly identifies major mail providers', () => {
    // Gmail
    const gmail = ProviderDetector.detect('test@gmail.com');
    assert.equal(gmail.detected, true);
    assert.equal(gmail.preset?.provider, 'GMAIL');
    assert.equal(gmail.preset?.imap.host, 'imap.gmail.com');
    assert.equal(gmail.preset?.supportsOAuth, true);

    // Yahoo
    const yahoo = ProviderDetector.detect('work@yahoo.com');
    assert.equal(yahoo.detected, true);
    assert.equal(yahoo.preset?.imap.host, 'imap.mail.yahoo.com');
    assert.equal(yahoo.preset?.supportsOAuth, false);

    // Outlook
    const outlook = ProviderDetector.detect('person@outlook.com');
    assert.equal(outlook.detected, true);
    assert.equal(outlook.preset?.provider, 'OUTLOOK');

    // Custom domain heuristic
    const custom = ProviderDetector.detect('admin@mycustomdomain.org');
    assert.equal(custom.detected, false);
    assert.equal(custom.fallbackSettings.imap.host, 'imap.mycustomdomain.org');
    assert.equal(custom.fallbackSettings.smtp.host, 'smtp.mycustomdomain.org');
  });

  it('2. GET /api/accounts/detect endpoint works via HTTP', async () => {
    const res = await request(app).get('/api/accounts/detect?email=someone@zoho.com');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.detected, true);
    assert.equal(res.body.data.preset.name, 'Zoho Mail');
  });

  it('3. Setup test user and obtain auth token', async () => {
    const regRes = await request(app).post('/api/auth/register').send(testUser);
    assert.equal(regRes.status, 201);
    authToken = regRes.body.data.token;
    userId = regRes.body.data.user.id;
  });

  it('4. Connection probe fails gracefully on invalid/unreachable server', async () => {
    const res = await request(app)
      .post('/api/accounts/test-connection')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        email: 'test@invalid-nonexistent-server-domain-1234.com',
        imapHost: '127.0.0.1',
        imapPort: 54999, // Unused port
        imapSecure: false,
        imapUser: 'dummy',
        imapPassword: 'wrong_password',
        smtpHost: '127.0.0.1',
        smtpPort: 54998,
        smtpSecure: false,
        smtpUser: 'dummy',
        smtpPassword: 'wrong_password'
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, false);
    assert.equal(res.body.data.imap.success, false);
    assert.ok(res.body.data.message);
  });

  it('5. Secure Account Creation: Connects OAuth account with AES-256-GCM encryption', async () => {
    const connected = await AccountsService.connectOAuth(userId, AccountProvider.GMAIL, {
      email: 'oauth_user@gmail.com',
      displayName: 'Google Connected Account',
      accessToken: 'ya29.mock_access_token_super_secret',
      refreshToken: '1//mock_refresh_token_super_secret',
      expiresIn: 3600
    });

    testAccountId = connected.id;
    assert.equal(connected.email, 'oauth_user@gmail.com');
    assert.equal(connected.provider, AccountProvider.GMAIL);
    assert.equal(connected.status, AccountStatus.ACTIVE);

    // Verify secret is NOT exposed in the returned model
    assert.equal((connected as any).encryptedCredentials, undefined);

    // Check direct DB record: verify credentials are encrypted with AES-256-GCM
    const dbRecord = await prisma.emailAccount.findUnique({
      where: { id: testAccountId }
    });
    assert.ok(dbRecord);
    assert.ok(defaultVault.isEncryptedFormat(dbRecord.encryptedCredentials));

    // Verify decryption works internally for worker engine
    const decrypted = await AccountsService.getDecryptedCredentials(testAccountId);
    assert.equal(decrypted.accessToken, 'ya29.mock_access_token_super_secret');
    assert.equal(decrypted.refreshToken, '1//mock_refresh_token_super_secret');
  });

  it('6. GET /api/accounts lists accounts without exposing secrets', async () => {
    const res = await request(app)
      .get('/api/accounts')
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data));
    assert.equal(res.body.data.length, 1);

    const acc = res.body.data[0];
    assert.equal(acc.email, 'oauth_user@gmail.com');
    assert.equal(acc.encryptedCredentials, undefined);
    assert.equal(acc.emailCount, 0);
  });

  it('7. Quota enforcement: Prevents exceeding user maxAccounts quota', async () => {
    // Set user quota to 1
    await prisma.user.update({
      where: { id: userId },
      data: { maxAccounts: 1 }
    });

    // Try connecting a 2nd account
    await assert.rejects(
      async () => {
        await AccountsService.connectOAuth(userId, AccountProvider.OUTLOOK, {
          email: 'second_account@outlook.com',
          accessToken: 'token',
          refreshToken: 'refresh',
          expiresIn: 3600
        });
      },
      (err: any) => {
        assert.equal(err.statusCode, 403);
        assert.ok(err.message.includes('Account connection limit reached'));
        return true;
      }
    );
  });

  it('8. Duplicate account prevention: Rejects connecting duplicate email for same user', async () => {
    // Allow more accounts
    await prisma.user.update({
      where: { id: userId },
      data: { maxAccounts: 5 }
    });

    await assert.rejects(
      async () => {
        await AccountsService.connectImap(userId, {
          email: 'oauth_user@gmail.com', // Duplicate of existing account
          imapHost: 'imap.gmail.com',
          imapPort: 993,
          imapSecure: true,
          imapUser: 'user',
          imapPassword: 'password',
          smtpHost: 'smtp.gmail.com',
          smtpPort: 465,
          smtpSecure: true,
          smtpUser: 'user',
          smtpPassword: 'password'
        });
      },
      (err: any) => {
        assert.equal(err.statusCode, 409);
        assert.ok(err.message.includes('already connected'));
        return true;
      }
    );
  });

  it('9. PATCH /api/accounts/:id/pause and /resume toggles sync state', async () => {
    const pauseRes = await request(app)
      .patch(`/api/accounts/${testAccountId}/pause`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.body.data.status, AccountStatus.PAUSED);

    const resumeRes = await request(app)
      .patch(`/api/accounts/${testAccountId}/resume`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.body.data.status, AccountStatus.ACTIVE);
  });

  it('9b. Hostinger mailbox endpoints enforce ownership and reject non-Hostinger mailboxes', async () => {
    const notHostinger = await request(app)
      .get(`/api/accounts/${testAccountId}/hostinger`)
      .set('Authorization', `Bearer ${authToken}`);
    assert.equal(notHostinger.status, 400);
    assert.ok(notHostinger.body.error.includes('not managed as a cloud business mailbox'));

    const notOwned = await request(app)
      .patch('/api/accounts/00000000-0000-0000-0000-000000000000/password')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ password: 'NewPassword123!' });
    assert.equal(notOwned.status, 404);

    const weak = await request(app)
      .patch(`/api/accounts/${testAccountId}/password`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ password: 'short' });
    assert.equal(weak.status, 400);

    // Connect apps & devices configuration endpoint enforces ownership and returns server ports
    const connInfo = await request(app)
      .get(`/api/accounts/${testAccountId}/connection-info`)
      .set('Authorization', `Bearer ${authToken}`);
    assert.equal(connInfo.status, 200);
    assert.equal(connInfo.body.data.username, 'oauth_user@gmail.com');
    assert.ok(connInfo.body.data.imap.host);
    assert.ok(connInfo.body.data.smtp.host);
    assert.ok(connInfo.body.data.pop3.port === 995);

    const connInfoOther = await request(app)
      .get('/api/accounts/00000000-0000-0000-0000-000000000000/connection-info')
      .set('Authorization', `Bearer ${authToken}`);
    assert.equal(connInfoOther.status, 404);
  });

  it('10. DELETE /api/accounts/:id disconnects account and writes AuditLog', async () => {
    const delRes = await request(app)
      .delete(`/api/accounts/${testAccountId}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.success, true);

    // Verify account is removed from DB
    const checkAcc = await prisma.emailAccount.findUnique({
      where: { id: testAccountId }
    });
    assert.equal(checkAcc, null);

    // Verify AuditLog entry was written
    const audit = await prisma.auditLog.findFirst({
      where: {
        actorId: userId,
        action: 'EMAIL_ACCOUNT_DISCONNECTED'
      }
    });
    assert.ok(audit);
    assert.equal(audit.targetId, testAccountId);
  });
});
