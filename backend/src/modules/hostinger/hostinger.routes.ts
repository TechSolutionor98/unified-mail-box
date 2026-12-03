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
router.post('/verify-and-onboard', authenticate, HostingerController.verifyAndOnboard);
router.get('/domain-settings/:domain', authenticate, HostingerController.getDomainSettings);
router.post('/domain-settings/:domain/catchall', authenticate, HostingerController.setCatchall);
router.delete('/domain-settings/:domain/catchall/:catchallId', authenticate, HostingerController.deleteCatchall);
router.post('/domain-settings/:domain/cancel-plan', authenticate, HostingerController.cancelDomainPlan);

// Admin-only endpoints for Hostinger integration management
const adminOnly = requireRole(Role.SUPER_ADMIN, Role.ADMIN);
router.get('/domains', authenticate, adminOnly, HostingerController.listDomains);
router.get('/domains/detailed', authenticate, adminOnly, HostingerController.listDetailedDomains);
router.get('/config', authenticate, adminOnly, HostingerController.getConfig);
router.put('/config', authenticate, adminOnly, HostingerController.updateConfig);
router.post('/test-connection', authenticate, adminOnly, HostingerController.testConnection);

export const hostingerRoutes = router;
