import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { prisma, Role } from '../db';
import { app } from '../app';
import { env } from '../config/env';

describe('Backend Auth, RBAC & Security Integration Tests', () => {
  const testUser = {
    email: `backend_user_${Date.now()}@example.com`,
    password: 'Password123!',
    name: 'Backend Test User'
  };

  let userToken = '';
  let superAdminToken = '';

  it('1. GET /health should return 200 and healthy status', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'healthy');
  });

  it('2. POST /api/auth/register should create a USER account', async () => {
    const res = await request(app).post('/api/auth/register').send(testUser);
    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.user.role, Role.USER);
    assert.ok(res.body.data.token);
  });

  it('3. POST /api/auth/login should authenticate the user', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: testUser.email,
      password: testUser.password
    });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.token);
    userToken = res.body.data.token;
  });

  it('4. GET /api/auth/me should return authenticated profile', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.email, testUser.email.toLowerCase());
  });

  it('5. RBAC: Regular user is forbidden from /api/admin/health', async () => {
    const res = await request(app)
      .get('/api/admin/health')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(res.status, 403);
  });

  it('6. Super Admin logs in and accesses admin routes', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: env.SUPER_ADMIN_EMAIL,
      password: env.SUPER_ADMIN_PASSWORD
    });
    assert.equal(loginRes.status, 200);
    superAdminToken = loginRes.body.data.token;

    const adminRes = await request(app)
      .get('/api/admin/health')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.adminRole, Role.SUPER_ADMIN);
  });

  it('7. Re-Auth Guard: Destructive action requires password confirmation', async () => {
    // Attempt without re-auth token
    const blockedRes = await request(app)
      .post('/api/admin/users/test-destructive-action')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(blockedRes.status, 401);
    assert.equal(blockedRes.body.reauthRequired, true);

    // Get reauth token
    const reauthRes = await request(app)
      .post('/api/auth/reauth')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ password: env.SUPER_ADMIN_PASSWORD });
    assert.equal(reauthRes.status, 200);
    const reauthToken = reauthRes.body.data.reauthToken;

    // Execute with reauth token
    const successRes = await request(app)
      .post('/api/admin/users/test-destructive-action')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Reauth-Token', reauthToken);
    assert.equal(successRes.status, 200);
    assert.equal(successRes.body.success, true);
  });

  it('8. POST /api/auth/logout should revoke session', async () => {
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(logoutRes.status, 200);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    assert.equal(meRes.status, 401);
  });
});
