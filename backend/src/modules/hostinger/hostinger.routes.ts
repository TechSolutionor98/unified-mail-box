import { Router } from 'express';
import { HostingerController } from './hostinger.controller';
import { authenticate } from '../rbac/guards';
import { requireRole } from '../rbac/guards';
import { Role } from '../../db';

const router = Router();

// Client Accessible DNS endpoints (with auth)
router.get('/dns/:domain', authenticate, HostingerController.getDomainDns);
router.post('/dns/:domain/records', authenticate, HostingerController.addDnsRecord);
router.post('/sync-dns', authenticate, HostingerController.syncDns);

// Admin-only endpoints for Hostinger integration management
router.get('/domains', authenticate, requireRole(Role.ADMIN), HostingerController.listDomains);
router.get('/domains/detailed', authenticate, requireRole(Role.ADMIN), HostingerController.listDetailedDomains);
router.post('/sync-mailboxes', authenticate, requireRole(Role.ADMIN), HostingerController.syncMailboxes);
router.get('/config', authenticate, requireRole(Role.ADMIN), HostingerController.getConfig);
router.put('/config', authenticate, requireRole(Role.ADMIN), HostingerController.updateConfig);
router.post('/test-connection', authenticate, requireRole(Role.ADMIN), HostingerController.testConnection);

export const hostingerRoutes = router;
