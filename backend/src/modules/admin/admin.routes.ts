import { Router } from 'express';
import { Role, prisma } from '../../db';
import { PermissionName } from '../../types';
import { authenticate, requireRole, requirePermission, requireReAuth } from '../rbac/guards';
import { AuditService } from '../audit/audit.service';
import { AccountsService } from '../accounts/accounts.service';

const router = Router();

// Health check
router.get('/health', authenticate, requireRole(Role.SUPER_ADMIN, Role.ADMIN), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Admin health status: OK',
    adminRole: req.user?.role
  });
});

// Email Provisioning & DNS Management Endpoints
router.get(
  '/mail-requests',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const statusFilter = req.query.status as string;
      const requests = await AccountsService.adminListRequests(statusFilter);
      res.status(200).json({ success: true, data: requests });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/mail-requests/:id/provision',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const account = await AccountsService.adminProvisionRequest(req.user!.id, req.params.id, req.body);
      res.status(200).json({
        success: true,
        message: `Email account ${account.email} provisioned, DNS verified, and activated successfully!`,
        data: account
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/mail-requests/:id/reject',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const { reason } = req.body;
      const account = await AccountsService.adminRejectRequest(req.user!.id, req.params.id, reason);
      res.status(200).json({
        success: true,
        message: 'Email request has been declined.',
        data: account
      });
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  '/users/:id/storage',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const { storageQuotaBytes } = req.body;
      if (!storageQuotaBytes) {
        res.status(400).json({ success: false, error: 'storageQuotaBytes is required' });
        return;
      }
      const updated = await AccountsService.adminUpdateUserStorage(req.user!.id, req.params.id, storageQuotaBytes);
      res.status(200).json({
        success: true,
        message: `User storage quota updated to ${(Number(storageQuotaBytes) / (1024 * 1024 * 1024)).toFixed(1)} GB`,
        data: updated
      });
    } catch (error) {
      next(error);
    }
  }
);

// List all registered users for admin management
router.get(
  '/users',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (_req, res, next) => {
    try {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          storageQuotaBytes: true,
          createdAt: true,
          _count: {
            select: { emailAccounts: true }
          }
        },
        orderBy: { createdAt: 'desc' }
      });

      res.status(200).json({
        success: true,
        data: users.map((u) => ({
          ...u,
          storageQuotaBytes: u.storageQuotaBytes.toString()
        }))
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get('/stats', authenticate, requirePermission(PermissionName.AUDIT_LOGS_READ), (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Audit logs permission verified'
  });
});

router.post(
  '/users/test-destructive-action',
  authenticate,
  requirePermission(PermissionName.USERS_DELETE),
  requireReAuth,
  async (req, res) => {
    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_DESTRUCTIVE_ACTION_EXECUTED',
      targetType: 'TEST',
      targetId: 'verification_target_123',
      metadata: { initiatedBy: req.user?.email },
      req
    });

    res.status(200).json({
      success: true,
      message: 'Destructive action verified and successfully authorized with re-authentication'
    });
  }
);

export const adminRoutes = router;
