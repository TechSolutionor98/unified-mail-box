import { Router } from 'express';
import { HostingerController } from './hostinger.controller';
import { authenticate } from '../rbac/guards';
import { requireRole } from '../rbac/guards';
import { Role } from '../../db';

const router = Router();

// Public / Client Accessible endpoints (with auth)
router.get('/domains', authenticate, HostingerController.listDomains);
router.get('/domains/detailed', authenticate, HostingerController.listDetailedDomains);
router.post('/sync-mailboxes', authenticate, HostingerController.syncMailboxes);
router.get('/dns/:domain', authenticate, HostingerController.getDomainDns);
router.post('/dns/:domain/records', authenticate, HostingerController.addDnsRecord);
router.post('/sync-dns', authenticate, HostingerController.syncDns);

// Admin-only endpoints for Hostinger integration management
router.get('/config', authenticate, requireRole(Role.ADMIN), HostingerController.getConfig);
router.put('/config', authenticate, requireRole(Role.ADMIN), HostingerController.updateConfig);
router.post('/test-connection', authenticate, requireRole(Role.ADMIN), HostingerController.testConnection);

export const hostingerRoutes = router;
