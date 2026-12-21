import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Unit tests never load the application's configured database or mail credentials.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'mysql://unit:unit@127.0.0.1:1/email_hub_unit';
process.env.JWT_SECRET = 'unit-test-session-secret-with-at-least-32-characters';
process.env.ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);
process.env.HOSTINGER_API_TOKEN = '';

const db = require('../db');
const { Role, AccountStatus, AccountProvider } = db;
const prisma = Object.fromEntries(
  ['session', 'user', 'emailAccount', 'email', 'domainAssignment', 'domainRequest'].map((model) => [
    model,
    Object.fromEntries(['findUnique', 'findFirst', 'findMany', 'create', 'update', 'updateMany', 'count'].map((method) => [
      method, async () => { throw new Error(`Unexpected database operation ${model}.${method}`); }
    ]))
  ])
);
require.cache[require.resolve('../db')]!.exports = { ...db, prisma };
const { app } = require('../app');
const { defaultVault } = require('../crypto/vault');
const { AuthService } = require('../modules/auth/auth.service');
const { AccountsService } = require('../modules/accounts/accounts.service');
const { EmailsService } = require('../modules/emails/emails.service');
const { EmailSenderService } = require('../modules/emails/email-sender.service');
const { HostingerService } = require('../modules/hostinger/hostinger.service');
const { AuditService } = require('../modules/audit/audit.service');
const { sendEmailSchema } = require('../types');
const { StorageService } = require('../modules/emails/storage.service');
const nodemailer = require('nodemailer');
const { GoogleOAuthService } = require('../modules/accounts/google-oauth');
const { createOAuthState, consumeOAuthState } = require('../modules/accounts/oauth-state');

const userId = '00000000-0000-4000-8000-000000000001';
const mailboxId = '00000000-0000-4000-8000-000000000002';
const otherMailboxId = '00000000-0000-4000-8000-000000000003';
const emailId = '00000000-0000-4000-8000-000000000004';
const sessionId = 'review-session';
const user = {
  id: userId, email: 'owner@example.com', name: 'Owner', role: Role.USER,
  status: 'ACTIVE', parentId: null, twoFactorEnabled: false, maxAccounts: 5,
  dailySendLimit: 500, storageQuotaBytes: BigInt(10737418240), forcePasswordReset: false
};
const account = {
  id: mailboxId, userId, email: 'mail@example.com', displayName: 'Mailbox',
  provider: AccountProvider.IMAP_SMTP, status: AccountStatus.ACTIVE,
  loginSuspended: false, initialPassword: defaultVault.encrypt('MailboxSecret1'),
  storageQuotaBytes: BigInt(1073741824), storageUsedBytes: BigInt(0),
  _count: { emails: 0, folders: 5 }, user
};
const token = (scoped = false) => jwt.sign({
  userId, email: user.email, role: user.role, sessionId,
  ...(scoped ? { mailboxId } : {})
}, process.env.JWT_SECRET!, { expiresIn: '5m' });

beforeEach(() => {
  mock.method(prisma.session, 'findUnique', async () => ({
    id: sessionId, userId, token: 'stored-session', isRevoked: false,
    expiresAt: new Date(Date.now() + 60000)
  }));
  mock.method(prisma.user, 'findUnique', async () => user);
  mock.method(prisma.emailAccount, 'findFirst', async (args: any) =>
    !args.where?.id || args.where.id === mailboxId ? account : null);
  mock.method(prisma.emailAccount, 'findMany', async (args: any) => {
    const all = [account, { ...account, id: otherMailboxId, email: 'private@example.com' }];
    return args.where?.id ? all.filter((a) => a.id === args.where.id) : all;
  });
  mock.method(prisma.email, 'findFirst', async () => null);
  mock.method(prisma.domainAssignment, 'findUnique', async () => null);
  mock.method(prisma.domainRequest, 'count', async () => 0);
  mock.method(prisma.emailAccount, 'count', async () => 0);
  mock.method(AccountsService, 'autoActivatePendingHostingerAccounts', async () => 0);
});
afterEach(() => mock.restoreAll());

describe('Webmail session isolation', () => {
  it('binds mailbox login tokens to the authenticated mailbox', async () => {
    mock.method(prisma.session, 'create', async () => ({ id: sessionId }));
    const result = await AuthService.webmailLogin(account.email, 'MailboxSecret1');
    const payload = jwt.decode(result.token) as any;
    assert.equal(payload.mailboxId, mailboxId);
  });

  it('rejects mailbox sessions from admin endpoints even when the owner is an admin', async () => {
    mock.method(prisma.user, 'findUnique', async () => ({ ...user, role: Role.SUPER_ADMIN }));
    const res = await request(app).get('/api/admin/health').auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 403);
  });

  it('lists only the mailbox authenticated by a webmail session', async () => {
    const res = await request(app).get('/api/accounts').auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.map((a: any) => a.id), [mailboxId]);
  });

  it('blocks account-owner management from a mailbox session', async () => {
    const handler = mock.method(AccountsService, 'requestDomainOnly', async () => ({}));
    const res = await request(app).post('/api/accounts/domain-request')
      .auth(token(true), { type: 'bearer' }).send({ domain: 'another.example.com' });
    assert.equal(res.status, 403);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('blocks reading a different mailbox by account ID', async () => {
    const res = await request(app).get(`/api/emails?accountId=${otherMailboxId}`)
      .auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 403);
  });

  it('blocks reading another mailbox message by email ID', async () => {
    const handler = mock.method(EmailsService, 'getEmail', async () => ({ id: emailId, bodyText: 'private' }));
    const res = await request(app).get(`/api/emails/${emailId}`).auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 404);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('blocks sending through another mailbox', async () => {
    const handler = mock.method(EmailSenderService, 'sendEmail', async () => ({ id: emailId }));
    const res = await request(app).post('/api/emails/send').auth(token(true), { type: 'bearer' })
      .send({ accountId: otherMailboxId, to: ['recipient@example.com'] });
    assert.equal(res.status, 403);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('allows messages belonging to the authenticated mailbox', async () => {
    mock.method(prisma.email, 'findFirst', async () => ({ id: emailId }));
    mock.method(EmailsService, 'getEmail', async () => ({ id: emailId }));
    const res = await request(app).get(`/api/emails/${emailId}`).auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 200);
  });

  it('rechecks mailbox login suspension on existing sessions', async () => {
    mock.method(prisma.emailAccount, 'findFirst', async () => ({ ...account, loginSuspended: true }));
    const res = await request(app).get('/api/accounts').auth(token(true), { type: 'bearer' });
    assert.equal(res.status, 403);
  });

  it('rejects a session that belongs to a different user', async () => {
    mock.method(prisma.session, 'findUnique', async () => ({
      id: sessionId, userId: 'another-user', token: 'stored',
      isRevoked: false, expiresAt: new Date(Date.now() + 60000)
    }));
    const res = await request(app).get('/api/auth/me').auth(token(), { type: 'bearer' });
    assert.equal(res.status, 401);
  });
});

describe('Domain DNS authorization', () => {
  it('blocks DNS changes to an unassigned domain before contacting Hostinger', async () => {
    const handler = mock.method(HostingerService, 'addDnsRecord', async () => ({ success: true }));
    const res = await request(app).post('/api/hostinger/dns/other.example.com/records')
      .auth(token(), { type: 'bearer' }).send({ type: 'TXT', content: 'test' });
    assert.equal(res.status, 403);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('blocks DNS provisioning on an unassigned domain', async () => {
    const handler = mock.method(HostingerService, 'syncDomainDns', async () => ({ success: true }));
    const res = await request(app).post('/api/hostinger/sync-dns')
      .auth(token(), { type: 'bearer' }).send({ domain: 'other.example.com' });
    assert.equal(res.status, 403);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('allows a user to view DNS instructions for their pending request', async () => {
    mock.method(prisma.domainRequest, 'count', async () => 1);
    mock.method(HostingerService, 'getDomainDnsStatus', async () => ({ records: [] }));
    const res = await request(app).get('/api/hostinger/dns/pending.example.com')
      .auth(token(), { type: 'bearer' });
    assert.equal(res.status, 200);
  });
});

describe('OAuth callback binding', () => {
  function start(provider = 'google') {
    let cookie = '';
    const response = {
      cookie: (name: string, value: string) => { cookie = `${name}=${value}`; },
      clearCookie: mock.fn()
    };
    const state = createOAuthState({ user, sessionRecord: { id: sessionId } }, response, provider);
    return { state, response, request: { headers: { cookie } } };
  }

  for (const provider of ['google', 'microsoft']) {
    it(`accepts a cookie-bound ${provider} callback once and rejects replay`, async () => {
      const flow = start(provider);
      assert.equal(await consumeOAuthState(flow.request, flow.response, provider, flow.state), userId);
      assert.equal(flow.response.clearCookie.mock.callCount(), 1);
      await assert.rejects(consumeOAuthState(flow.request, flow.response, provider, flow.state), /Invalid or expired/);
    });
  }

  it('rejects a callback without the browser cookie', async () => {
    const flow = start();
    await assert.rejects(consumeOAuthState({ headers: {} }, flow.response, 'google', flow.state), /Invalid or expired/);
  });

  it('rejects a callback for a different provider', async () => {
    const flow = start();
    await assert.rejects(consumeOAuthState(flow.request, flow.response, 'microsoft', flow.state), /Invalid or expired/);
  });

  it('rejects expired callback state', async () => {
    const flow = start();
    const now = Date.now();
    mock.method(Date, 'now', () => now + 11 * 60 * 1000);
    await assert.rejects(consumeOAuthState(flow.request, flow.response, 'google', flow.state), /Invalid or expired/);
  });

  it('rejects a callback whose login session was revoked', async () => {
    const flow = start();
    mock.method(prisma.session, 'findUnique', async () => ({ userId, isRevoked: true, expiresAt: new Date(Date.now() + 60000) }));
    await assert.rejects(consumeOAuthState(flow.request, flow.response, 'google', flow.state), /session expired/);
  });

  it('rejects a plain user ID as OAuth state before exchanging an authorization code', async () => {
    const exchange = mock.method(GoogleOAuthService, 'exchangeCode', async () => ({
      email: 'victim@example.com', accessToken: 'fixture', refreshToken: 'fixture', expiresIn: 3600
    }));
    const connect = mock.method(AccountsService, 'connectOAuth', async () => ({}));
    const res = await request(app).get(`/api/accounts/oauth/google/callback?code=fixture&state=${userId}`);
    assert.equal(res.status, 302);
    assert.ok(res.headers.location.includes('oauth_error='));
    assert.equal(exchange.mock.callCount(), 0);
    assert.equal(connect.mock.callCount(), 0);
  });
});

describe('Email delivery and validation', () => {
  it('requires at least one recipient for delivery', () => {
    assert.equal(sendEmailSchema.safeParse({ accountId: mailboxId, to: [] }).success, false);
  });

  it('rejects unsupported folder values before database mutation', async () => {
    const handler = mock.method(EmailsService, 'moveToFolder', async () => ({}));
    const res = await request(app).patch(`/api/emails/${emailId}/folder`)
      .auth(token(), { type: 'bearer' }).send({ folder: 'INVALID' });
    assert.equal(res.status, 400);
    assert.equal(handler.mock.callCount(), 0);
  });

  it('does not transmit a message that was already sent when a queue job repeats', async () => {
    mock.method(prisma.email, 'findUnique', async () => ({
      id: emailId, accountId: mailboxId, status: 'SENT', folder: 'SENT',
      from: account.email, to: ['recipient@example.com'],
      account: { ...account, encryptedCredentials: defaultVault.encrypt({ smtpHost: 'smtp.gmail.com' }) }
    }));
    mock.method(prisma.email, 'update', async () => ({}));
    mock.method(prisma.email, 'updateMany', async () => ({ count: 0 }));
    mock.method(AuditService, 'log', async () => undefined);
    const transport = mock.method(nodemailer, 'createTransport', () => ({
      sendMail: async () => ({ messageId: 'sent' })
    }));
    await EmailSenderService.processSendJob(emailId);
    assert.equal(transport.mock.callCount(), 0);
  });
});

describe('Mailbox pruning preserves unarchived content', () => {
  const mime = (attachment: boolean) => Buffer.from(
    attachment
      ? 'Message-ID: <prune@example.com>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=parts\r\n\r\n--parts\r\nContent-Type: text/plain\r\n\r\nBody\r\n--parts\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename=invoice.txt\r\n\r\nInvoice contents\r\n--parts--'
      : 'Message-ID: <prune@example.com>\r\nContent-Type: text/plain\r\n\r\nBody'
  );

  function client(attachment: boolean) {
    let fetching = false;
    return {
      mailbox: { exists: 101 },
      getQuota: async () => ({ storage: { used: 80, limit: 100 } }),
      getMailboxLock: async () => ({ release() {} }),
      fetch: async function* () {
        fetching = true;
        try { yield { uid: 5, size: 250, envelope: { messageId: '<prune@example.com>' }, source: mime(attachment) }; }
        finally { fetching = false; }
      },
      messageDelete: mock.fn(async () => { assert.equal(fetching, false, 'IMAP commands must run after FETCH completes'); })
    };
  }

  beforeEach(() => {
    mock.method(HostingerService, 'getConfig', async () => ({ autoPruneHostinger: true, pruneThresholdPercent: 75 }));
    mock.method(prisma.email, 'findFirst', async () => ({ id: emailId }));
  });

  it('keeps messages whose attachments have not been archived locally', async () => {
    const imap = client(true);
    const result = await StorageService.checkAndPruneHostingerMailbox(imap, mailboxId);
    assert.equal(result.prunedCount, 0);
    assert.equal(imap.messageDelete.mock.callCount(), 0);
  });

  it('uses the complete message ID and finishes FETCH before deleting text-only copies', async () => {
    const imap = client(false);
    const result = await StorageService.checkAndPruneHostingerMailbox(imap, mailboxId);
    assert.equal(result.prunedCount, 1);
    assert.equal(imap.messageDelete.mock.callCount(), 1);
  });
});
