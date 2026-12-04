import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma, AccountStatus } from '../db';
import { app } from '../app';
import { env } from '../config/env';
import { HostingerService } from '../modules/hostinger/hostinger.service';

describe('New-domain requests (user → admin → Hostinger)', () => {
  const stamp = Date.now();
  const domain = `newbiz-${stamp}.com`;
  const rejectedDomain = `nope-${stamp}.com`;
  let userToken = '';
  let userId = '';
  let adminToken = '';

  // Fake Hostinger: the domain only "exists" on Hostinger once the admin has added it in hPanel
  let domainOnHostinger = false;
  const created: Array<{ orderId: string; localPart: string; password: string }> = [];
  const order = () => ({ id: `order-${stamp}`, status: 'active', domain: { id: 'd', name: domain } });
  const fakeClient = {
    listOrders: async () => (domainOnHostinger ? [order()] : []),
    findOrderForDomain: async (d: string) => (domainOnHostinger && d === domain ? order() : null),
    listMailboxes: async () => [],
    createMailbox: async (orderId: string, localPart: string, password: string) => {
      created.push({ orderId, localPart, password });
      return { id: `mb-${localPart}-${stamp}`, address: `${localPart}@${domain}` };
    }
  };

  before(async () => {
    mock.method(HostingerService, 'getMailClient', async () => fakeClient as any);
    // syncDomainDns talks to Hostinger's DNS API directly — never from tests
    mock.method(HostingerService, 'syncDomainDns', async (d: string) => ({
      success: true,
      domain: d,
      nameservers: [],
      mxRecords: [],
      spfRecord: '',
      isLiveApi: false,
      message: 'mocked'
    }));

    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email: `req_user_${stamp}@example.com`, password: 'Password123!', name: 'Request User' });
    assert.equal(reg.status, 201);
    userToken = reg.body.data.token;
    userId = reg.body.data.user.id;

    const login = await request(app).post('/api/auth/login').send({ email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD });
    adminToken = login.body.data.token;
  });

  after(() => mock.restoreAll());

  it('rejects public email domains', async () => {
    const res = await request(app)
      .post('/api/accounts/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ email: `me@gmail.com`, password: 'Str0ng!Passw0rd' });
    assert.equal(res.status, 400);
  });

  it('a mailbox on a new domain creates a request for the admin and nothing on Hostinger', async () => {
    const res = await request(app)
      .post('/api/accounts/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ email: `info@${domain}`, password: 'Str0ng!Passw0rd', displayName: 'Info' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.status, AccountStatus.PENDING_SETUP);
    assert.equal(res.body.data.domainRequest.domain, domain);
    assert.match(res.body.message, /Request sent/);
    assert.equal(created.length, 0);
  });

  it('admin sees the request with the domain, requester and requested mailbox', async () => {
    const res = await request(app).get('/api/admin/domain-requests?status=PENDING').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.ok(res.body.meta.pending >= 1);
    const row = res.body.data.find((r: any) => r.domain === domain);
    assert.ok(row);
    assert.equal(row.user.email, `req_user_${stamp}@example.com`);
    assert.deepEqual(row.requestedMailboxes.map((m: any) => m.email), [`info@${domain}`]);
    assert.equal(row.status, 'PENDING');

    const notifRes = await request(app).get('/api/admin/notifications').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(notifRes.status, 200);
    const notif = notifRes.body.data.notifications.find((n: any) => n.domain === domain);
    assert.ok(notif);
    assert.equal(notif.requestedEmail, `info@${domain}`);
    assert.equal(notif.isRead, false);

    // Empty payload without records or verificationTxt should return 400
    const emptyDnsRes = await request(app)
      .post(`/api/admin/domain-requests/${row.id}/send-dns`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        records: [],
        adminNote: 'Empty test'
      });
    assert.equal(emptyDnsRes.status, 400);

    // Admin sends custom dynamic DNS records (ONLY what Admin chooses: TXT + MX)
    const customRecords = [
      { type: 'TXT', name: '@', value: `hpanel_txt_${stamp}`, ttl: 3600 },
      { type: 'MX', name: '@', value: 'mail.custom.com', priority: 10, ttl: 3600 }
    ];
    const dnsSendRes = await request(app)
      .post(`/api/admin/domain-requests/${row.id}/send-dns`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        records: customRecords,
        adminNote: 'Add TXT and MX records at GoDaddy'
      });
    assert.equal(dnsSendRes.status, 200);
    assert.equal(dnsSendRes.body.data.verificationTxt, `hpanel_txt_${stamp}`);
    assert.equal(dnsSendRes.body.data.records.length, 2);
    assert.equal(dnsSendRes.body.data.records[1].value, 'mail.custom.com');

    // Client DNS modal endpoint returns ONLY Admin's exact TXT + MX records (no static defaults injected)
    const clientDnsRes = await request(app)
      .get(`/api/hostinger/dns/${domain}`)
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(clientDnsRes.status, 200);
    assert.equal(clientDnsRes.body.data.isConfigured, false);
    assert.equal(clientDnsRes.body.data.isExternalDomain, true);
    assert.equal(clientDnsRes.body.data.records.length, 2);
    assert.equal(clientDnsRes.body.data.records[0].status, 'PENDING');
    assert.equal(clientDnsRes.body.data.verificationToken, `hpanel_txt_${stamp}`);
    assert.equal(clientDnsRes.body.data.adminProvidedDns.adminNote, 'Add TXT and MX records at GoDaddy');
    assert.equal(clientDnsRes.body.data.adminProvidedDns.records.length, 2);
    assert.equal(clientDnsRes.body.data.adminProvidedDns.records[0].type, 'TXT');
    assert.equal(clientDnsRes.body.data.adminProvidedDns.records[1].type, 'MX');
    assert.equal(clientDnsRes.body.data.adminProvidedDns.records[1].value, 'mail.custom.com');

    // Client receives an in-app website notification & pending domain DNS indicator
    const userNotifRes = await request(app)
      .get('/api/accounts/notifications')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(userNotifRes.status, 200);
    assert.equal(userNotifRes.body.data.unreadCount, 1);
    assert.equal(userNotifRes.body.data.notifications[0].type, 'DNS_RECORDS_SENT');
    assert.equal(userNotifRes.body.data.notifications[0].domain, domain);
    assert.equal(userNotifRes.body.data.notifications[0].recordCount, 2);

    const myReqRes = await request(app)
      .get('/api/accounts/my-domain-requests')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(myReqRes.status, 200);
    const matchingReq = myReqRes.body.data.find((r: any) => r.domain === domain);
    assert.ok(matchingReq);
    assert.equal(matchingReq.dnsReady, true);
    assert.equal(matchingReq.dnsRecordCount, 2);

    // User can mark the notification read
    const notifId = userNotifRes.body.data.notifications[0].id;
    const readRes = await request(app)
      .post(`/api/accounts/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(readRes.status, 200);
    assert.equal(readRes.body.data.unreadCount, 0);

    // Check status MUST return verified: false when Admin-sent DNS records are NOT in public DNS yet
    const verifyRes = await request(app)
      .post('/api/hostinger/verify-and-onboard')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ domain });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.data.verified, false);
    assert.match(verifyRes.body.data.message, /not detected yet/i);
  });

  it('regular users cannot see or approve requests', async () => {
    const list = await request(app).get('/api/admin/domain-requests').set('Authorization', `Bearer ${userToken}`);
    assert.equal(list.status, 403);
  });

  it('after the admin adds the domain on Hostinger, approving assigns it and creates the mailbox', async () => {
    domainOnHostinger = true; // admin added it in hPanel
    const row = await prisma.domainRequest.findUnique({ where: { userId_domain: { userId, domain } } });

    const res = await request(app).post(`/api/admin/domain-requests/${row!.id}/approve`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.onHostinger, true);
    assert.equal(res.body.data.createdMailboxes, 1);
    assert.equal(res.body.data.stillPending, 0);

    // Mailbox created on Hostinger with the password the user chose
    assert.deepEqual(created, [{ orderId: `order-${stamp}`, localPart: 'info', password: 'Str0ng!Passw0rd' }]);

    const acc = await prisma.emailAccount.findUnique({ where: { userId_email: { userId, email: `info@${domain}` } } });
    assert.equal(acc?.status, AccountStatus.ACTIVE);
    assert.equal((acc?.serverConfig as any).hostingerMailboxId, `mb-info-${stamp}`);
    assert.equal(await prisma.folder.count({ where: { accountId: acc!.id } }), 5);

    const assignment = await prisma.domainAssignment.findUnique({ where: { userId_domain: { userId, domain } } });
    assert.ok(assignment);

    const again = await request(app).post(`/api/admin/domain-requests/${row!.id}/approve`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(again.status, 409);
  });

  it('once approved, further mailboxes on that domain are created immediately', async () => {
    const res = await request(app)
      .post('/api/accounts/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ email: `sales@${domain}`, password: 'An0ther!Passw0rd' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.domainRequest, null);
    assert.equal(res.body.data.status, AccountStatus.ACTIVE);
    assert.equal(created.length, 2);
  });

  it('rejecting a request marks the requested mailboxes as rejected', async () => {
    const res = await request(app)
      .post('/api/accounts/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ email: `hello@${rejectedDomain}`, password: 'Str0ng!Passw0rd' });
    assert.equal(res.status, 201);

    const row = await prisma.domainRequest.findUnique({ where: { userId_domain: { userId, domain: rejectedDomain } } });
    const rej = await request(app)
      .post(`/api/admin/domain-requests/${row!.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Please verify ownership first' });
    assert.equal(rej.status, 200);

    const acc = await prisma.emailAccount.findUnique({ where: { userId_email: { userId, email: `hello@${rejectedDomain}` } } });
    assert.equal(acc?.status, AccountStatus.REJECTED);
    const updated = await prisma.domainRequest.findUnique({ where: { id: row!.id } });
    assert.equal(updated?.status, 'REJECTED');
    assert.equal(updated?.adminNote, 'Please verify ownership first');
  });

  it('domain settings & cancel plan endpoints enforce ownership and clean up user domain state', async () => {
    const unauthSettings = await request(app)
      .get('/api/hostinger/domain-settings/notassigned-9999.com')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(unauthSettings.status, 403);

    const unauthCancel = await request(app)
      .post('/api/hostinger/domain-settings/notassigned-9999.com/cancel-plan')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ deleteMailboxesOnHostinger: false });
    assert.equal(unauthCancel.status, 403);

    const settingsRes = await request(app)
      .get(`/api/hostinger/domain-settings/${domain}`)
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(settingsRes.status, 200);
    assert.equal(settingsRes.body.data.domain, domain);
    assert.equal(settingsRes.body.data.localMailboxCount, 2);

    const cancelRes = await request(app)
      .post(`/api/hostinger/domain-settings/${domain}/cancel-plan`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ deleteMailboxesOnHostinger: false });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.removedFromPortal, true);
    assert.equal(cancelRes.body.data.status, 'DELETED');
    assert.equal(cancelRes.body.data.removedLocalAccounts, 2);

    const remainingMailboxes = await prisma.emailAccount.count({ where: { userId, email: { endsWith: `@${domain}` } } });
    assert.equal(remainingMailboxes, 0);
    const remainingAssign = await prisma.domainAssignment.findUnique({ where: { userId_domain: { userId, domain } } });
    assert.equal(remainingAssign, null);

    // Hidden from user's /my-domain-requests & /my-domains after deletion
    const myReqAfter = await request(app).get('/api/accounts/my-domain-requests').set('Authorization', `Bearer ${userToken}`);
    assert.equal(myReqAfter.status, 200);
    assert.equal(myReqAfter.body.data.some((r: any) => r.domain === domain), false);

    // Visible on Admin side under DELETED status
    const adminDeleted = await request(app).get('/api/admin/domain-requests?status=DELETED').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminDeleted.status, 200);
    assert.equal(adminDeleted.body.data.some((r: any) => r.domain === domain && r.status === 'DELETED'), true);

    // Re-creating a mailbox on the deleted domain makes it reappear for the user (PENDING -> APPROVED)
    const recreate = await request(app)
      .post('/api/accounts/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ email: `again@${domain}`, password: 'Str0ng!Passw0rd' });
    assert.equal(recreate.status, 201);
    assert.equal(recreate.body.data.domainRequest.status, 'PENDING');

    const myReqReopened = await request(app).get('/api/accounts/my-domain-requests').set('Authorization', `Bearer ${userToken}`);
    assert.equal(myReqReopened.body.data.some((r: any) => r.domain === domain && r.status === 'PENDING'), true);
  });

  it('POST /api/accounts/domain-request submits domain-only request without creating a mailbox', async () => {
    const domOnly = `onlydom-${stamp}.com`;
    const pubRes = await request(app)
      .post('/api/accounts/domain-request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ domain: 'gmail.com' });
    assert.equal(pubRes.status, 400);

    const reqRes = await request(app)
      .post('/api/accounts/domain-request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ domain: domOnly });
    assert.equal(reqRes.status, 201);
    assert.equal(reqRes.body.data.domainRequest.domain, domOnly);
    assert.equal(reqRes.body.data.domainRequest.status, 'PENDING');
    assert.equal(await prisma.emailAccount.count({ where: { userId, email: { endsWith: `@${domOnly}` } } }), 0);

    const myReqs = await request(app).get('/api/accounts/my-domain-requests').set('Authorization', `Bearer ${userToken}`);
    assert.equal(myReqs.body.data.some((r: any) => r.domain === domOnly && r.status === 'PENDING'), true);
  });
});
