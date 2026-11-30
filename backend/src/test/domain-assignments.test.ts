import { describe, it, before, after, mock } from 'node:test';
import { HostingerService } from '../modules/hostinger/hostinger.service';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma } from '../db';
import { app } from '../app';
import { env } from '../config/env';
import { DomainAssignmentService, normalizeDomain } from '../modules/admin/domain-assignment.service';

describe('Admin domain assignments', () => {
  const stamp = Date.now();
  const domain = `assign-test-${stamp}.com`;
  let adminToken = '';
  const users: Array<{ id: string; token: string }> = [];

  before(() => {
    // Keep these tests offline: behave as if no Hostinger API token is configured
    mock.method(HostingerService, 'getMailClient', async () => null);
  });

  after(() => mock.restoreAll());

  it('setup: admin login and two regular users', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD });
    assert.equal(login.status, 200);
    adminToken = login.body.data.token;

    for (const n of [1, 2]) {
      const reg = await request(app)
        .post('/api/auth/register')
        .send({ email: `assign_u${n}_${stamp}@example.com`, password: 'Password123!', name: `Assign User ${n}` });
      assert.equal(reg.status, 201);
      users.push({ id: reg.body.data.user.id, token: reg.body.data.token });
    }
  });

  it('normalizes and validates domain names', () => {
    assert.equal(normalizeDomain('  @Example.COM. '), 'example.com');
    assert.throws(() => normalizeDomain('not a domain'), /not a valid domain/);
    assert.throws(() => normalizeDomain('-bad.com'), /not a valid domain/);
  });

  it('regular users cannot manage assignments', async () => {
    const res = await request(app)
      .post('/api/admin/domain-assignments')
      .set('Authorization', `Bearer ${users[0].token}`)
      .send({ userId: users[0].id, domain });
    assert.equal(res.status, 403);
  });

  it('admin can assign the same domain to multiple users, but not twice to one user', async () => {
    for (const u of users) {
      const res = await request(app)
        .post('/api/admin/domain-assignments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userId: u.id, domain: domain.toUpperCase() });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.domain, domain);
    }

    const dup = await request(app)
      .post('/api/admin/domain-assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userId: users[0].id, domain });
    assert.equal(dup.status, 409);

    const list = await request(app).get('/api/admin/domain-assignments').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.filter((a: any) => a.domain === domain).length, 2);
  });

  it('users see only their own assigned domains', async () => {
    const res = await request(app).get('/api/accounts/my-domains').set('Authorization', `Bearer ${users[1].token}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.map((d: any) => d.domain), [domain]);
    assert.equal(res.body.data[0].onHostinger, false);
    assert.equal(await DomainAssignmentService.canUseDomain(users[1].id, 'USER', domain), true);
    assert.equal(await DomainAssignmentService.canUseDomain(users[1].id, 'USER', 'other-domain.com'), false);
    assert.equal(await DomainAssignmentService.canUseDomain(users[1].id, 'ADMIN', 'other-domain.com'), true);
  });

  it('admin can remove an assignment', async () => {
    const row = await prisma.domainAssignment.findUnique({ where: { userId_domain: { userId: users[0].id, domain } } });
    assert.ok(row);
    const res = await request(app).delete(`/api/admin/domain-assignments/${row!.id}`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);

    const mine = await request(app).get('/api/accounts/my-domains').set('Authorization', `Bearer ${users[0].token}`);
    assert.deepEqual(mine.body.data, []);
  });

  it('admin can set a user\'s full domain list in one call (add + remove)', async () => {
    const other = `second-${stamp}.com`;
    const set1 = await request(app)
      .put(`/api/admin/users/${users[0].id}/domains`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ domains: [domain, other, other.toUpperCase()] });
    assert.equal(set1.status, 200);
    assert.deepEqual(set1.body.data.domains, [domain, other].sort());

    const set2 = await request(app)
      .put(`/api/admin/users/${users[0].id}/domains`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ domains: [other] });
    assert.equal(set2.status, 200);
    assert.deepEqual(set2.body.data.removed, [domain]);

    // The other user's assignment of the same domain is untouched
    const u2 = await request(app).get('/api/accounts/my-domains').set('Authorization', `Bearer ${users[1].token}`);
    assert.deepEqual(u2.body.data.map((d: any) => d.domain), [domain]);

    const list = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`);
    const row = list.body.data.find((u: any) => u.id === users[0].id);
    assert.deepEqual(row.domainAssignments.map((a: any) => a.domain), [other]);

    const bad = await request(app)
      .put(`/api/admin/users/${users[0].id}/domains`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ domains: ['not a domain'] });
    assert.equal(bad.status, 400);
  });

  it('cached Hostinger domains endpoint works without calling Hostinger', async () => {
    const res = await request(app).get('/api/admin/hostinger/domains').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.domains));
  });
});
