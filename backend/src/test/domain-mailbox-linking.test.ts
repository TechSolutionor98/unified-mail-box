import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma, AccountProvider, AccountStatus } from '../db';
import { app } from '../app';
import { HostingerService } from '../modules/hostinger/hostinger.service';
import { DomainAssignmentService } from '../modules/admin/domain-assignment.service';
import { AdminHostingerService } from '../modules/admin/admin-hostinger.service';

describe('Domain assignment links Hostinger mailboxes to users', () => {
  const stamp = Date.now();
  const domain = `linked-${stamp}.com`;
  const mailboxes = [
    { id: `mb1-${stamp}`, address: `info@${domain}`, status: 'active', usage: { storage_quota: 1048576, storage_used: 0 } },
    { id: `mb2-${stamp}`, address: `sales@${domain}`, status: 'active', usage: { storage_quota: 0, storage_used: 0 } }
  ];
  const fakeClient = {
    listOrders: async () => [{ id: `order-${stamp}`, status: 'active', domain: { id: 'd1', name: domain } }],
    listMailboxes: async () => mailboxes
  };
  const userIds: string[] = [];
  const tokens: string[] = [];

  before(async () => {
    // Never call the real Hostinger API from tests
    mock.method(HostingerService, 'getMailClient', async () => fakeClient as any);

    for (const n of [1, 2]) {
      const reg = await request(app)
        .post('/api/auth/register')
        .send({ email: `link_u${n}_${stamp}@example.com`, password: 'Password123!', name: `Link User ${n}` });
      assert.equal(reg.status, 201);
      userIds.push(reg.body.data.user.id);
      tokens.push(reg.body.data.token);
    }
  });

  after(() => mock.restoreAll());

  it('assigning a domain links all of its mailboxes to the user', async () => {
    const res = await DomainAssignmentService.setUserDomains(userIds[0], userIds[0], [domain]);
    assert.equal(res.linkedMailboxes, 2);

    const accounts = await prisma.emailAccount.findMany({ where: { userId: userIds[0] }, orderBy: { email: 'asc' } });
    assert.deepEqual(accounts.map((a) => a.email), [`info@${domain}`, `sales@${domain}`]);
    const cfg = accounts[0].serverConfig as any;
    assert.equal(cfg.provider, 'HOSTINGER');
    assert.equal(cfg.hostingerMailboxId, `mb1-${stamp}`);
    assert.equal(cfg.linkedViaDomainAssignment, true);
    assert.equal(accounts[0].status, AccountStatus.ACTIVE);
    assert.equal(accounts[0].storageQuotaBytes, BigInt(1048576) * BigInt(1024));

    const folders = await prisma.folder.count({ where: { accountId: accounts[0].id } });
    assert.equal(folders, 5);
  });

  it('the same domain assigned to a second user links the mailboxes for them too', async () => {
    const res = await DomainAssignmentService.assign(userIds[0], userIds[1], domain);
    assert.equal(res.linkedMailboxes, 2);
    assert.equal(await prisma.emailAccount.count({ where: { userId: userIds[1] } }), 2);
  });

  it('linking is idempotent (no duplicates on re-sync)', async () => {
    const again = await AdminHostingerService.linkDomainMailboxes(userIds[0], [domain]);
    assert.equal(again.linked, 0);
    assert.equal(await prisma.emailAccount.count({ where: { userId: userIds[0] } }), 2);
  });

  it('user-side sync picks up a newly created Hostinger mailbox', async () => {
    mailboxes.push({ id: `mb3-${stamp}`, address: `new@${domain}`, status: 'active', usage: { storage_quota: 0, storage_used: 0 } });
    const res = await request(app).post('/api/accounts/sync-assigned-mailboxes').set('Authorization', `Bearer ${tokens[0]}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.linked, 1);
    assert.deepEqual(res.body.data.linkedEmails, [`new@${domain}`]);

    // Throttled on an immediate second call
    const again = await request(app).post('/api/accounts/sync-assigned-mailboxes').set('Authorization', `Bearer ${tokens[0]}`);
    assert.equal(again.body.data.throttled, true);
  });

  it('removing the domain unlinks auto-linked mailboxes but keeps ones the user created', async () => {
    await prisma.emailAccount.create({
      data: {
        userId: userIds[0],
        email: `own@${domain}`,
        provider: AccountProvider.IMAP_SMTP,
        status: AccountStatus.ACTIVE,
        serverConfig: { provider: 'HOSTINGER', isLiveHostinger: true }
      }
    });

    const res = await DomainAssignmentService.setUserDomains(userIds[0], userIds[0], []);
    assert.equal(res.unlinkedMailboxes, 3);

    const left = await prisma.emailAccount.findMany({ where: { userId: userIds[0] } });
    assert.deepEqual(left.map((a) => a.email), [`own@${domain}`]);

    // The other user still has their links
    assert.equal(await prisma.emailAccount.count({ where: { userId: userIds[1] } }), 2);
  });

  it('removes domain and its Hostinger mailboxes on sync when domain plan is cancelled in hPanel', async () => {
    // User 2 still has `domain` assigned & 2 linked Hostinger mailboxes, and `domain` was known on Hostinger
    fakeClient.listOrders = async () => [];

    const syncRes = await request(app)
      .post('/api/accounts/sync-assigned-mailboxes')
      .set('Authorization', `Bearer ${tokens[1]}`)
      .send({ force: true });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.body.data.throttled, false);
    assert.deepEqual(syncRes.body.data.removedDomains, [domain]);
    assert.equal(syncRes.body.data.removed, 2);

    assert.equal(await prisma.domainAssignment.findUnique({ where: { userId_domain: { userId: userIds[1], domain } } }), null);
    assert.equal(await prisma.emailAccount.count({ where: { userId: userIds[1], email: { endsWith: `@${domain}` } } }), 0);

    const reqRow = await prisma.domainRequest.findUnique({ where: { userId_domain: { userId: userIds[1], domain } } });
    assert.equal(reqRow?.status, 'DELETED');
  });
});
