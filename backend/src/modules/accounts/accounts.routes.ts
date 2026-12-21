import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { AccountsController } from './accounts.controller';
import { authenticate } from '../rbac/guards';
import { HostingerMailboxController } from '../hostinger/hostinger-mailbox.controller';
import { prisma } from '../../db';
import { getCurrentPackage, moduleEnabled } from '../admin/package-limits';

const router = Router();

/**
 * Forwarders & Autoresponder module gate: the owner's package can switch
 * it off (sub-users inherit the parent's package, admins are exempt).
 * Deleting an existing forwarder/autoreply stays allowed.
 */
const requireForwardersModule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as any).user?.id;
    if (!userId) return next();
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { parentId: true, role: true } });
    if (!user || user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return next();
    const pkg = await getCurrentPackage(user.parentId || userId);
    if (!moduleEnabled(pkg, 'forwarders')) {
      res.status(403).json({
        success: false,
        error: 'Forwarders & Autoresponder are not included in your current package. Please contact your administrator to upgrade.'
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
};


// Public detection endpoint (or authenticated)
router.get('/detect', AccountsController.detect);

// User email request & storage management
router.post('/request', authenticate, AccountsController.requestMail);
router.post('/domain-request', authenticate, AccountsController.requestDomainOnly);
router.get('/my-requests', authenticate, AccountsController.getMyRequests);
router.get('/my-domains', authenticate, AccountsController.getMyDomains);
router.get('/dns-records', authenticate, AccountsController.getDnsRecords);
router.post('/dns-records', authenticate, AccountsController.addDnsRecord);
router.patch('/dns-records', authenticate, AccountsController.updateDnsRecord);
router.delete('/dns-records', authenticate, AccountsController.deleteDnsRecord);
router.get('/my-domain-requests', authenticate, AccountsController.getMyDomainRequests);
router.post('/domain-search', authenticate, AccountsController.searchDomains);
router.post('/domain-buy-request', authenticate, AccountsController.requestDomainBuy);

// Sub-users: a regular user creates sub-users and shares mailbox access
router.get('/sub-users', authenticate, AccountsController.getSubUsers);
router.post('/sub-users', authenticate, AccountsController.createSubUser);
router.put('/sub-users/:id/domains', authenticate, AccountsController.setSubUserDomains);
router.post('/sub-users/:id/reset-password', authenticate, AccountsController.resetSubUserPassword);
router.delete('/sub-users/:id', authenticate, AccountsController.deleteSubUser);
router.get('/notifications', authenticate, AccountsController.getMyNotifications);
router.post('/notifications/read-all', authenticate, AccountsController.markAllNotificationsRead);
router.post('/notifications/:id/read', authenticate, AccountsController.markNotificationRead);
router.post('/sync-assigned-mailboxes', authenticate, AccountsController.syncAssignedMailboxes);
router.patch('/:id/quota', authenticate, AccountsController.updateQuota);
router.patch('/:id/restrictions', authenticate, AccountsController.updateRestrictions);

// Hostinger mailbox management (real mailbox on Hostinger mail server)
router.get('/:id/connection-info', authenticate, HostingerMailboxController.connectionInfo);
router.get('/:id/hostinger', authenticate, HostingerMailboxController.overview);
router.patch('/:id/password', authenticate, HostingerMailboxController.changePassword);
router.post('/:id/save-password', authenticate, HostingerMailboxController.savePassword);
router.post('/:id/aliases', authenticate, HostingerMailboxController.createAlias);
router.delete('/:id/aliases/:aliasId', authenticate, HostingerMailboxController.deleteAlias);
router.post('/:id/forwarders', authenticate, requireForwardersModule, HostingerMailboxController.createForwarder);
router.delete('/:id/forwarders/:forwarderId', authenticate, HostingerMailboxController.deleteForwarder);
router.patch('/:id/forwarders/:forwarderId/keep-copy', authenticate, requireForwardersModule, HostingerMailboxController.setForwarderKeepCopy);
router.post('/:id/forwarders/:forwarderId/resend', authenticate, requireForwardersModule, HostingerMailboxController.resendForwarderConfirmation);
router.post('/:id/autoreplies', authenticate, requireForwardersModule, HostingerMailboxController.createAutoreply);
router.put('/:id/autoreplies/:autoreplyId', authenticate, requireForwardersModule, HostingerMailboxController.updateAutoreply);
router.delete('/:id/autoreplies/:autoreplyId', authenticate, HostingerMailboxController.deleteAutoreply);

// Authenticated account management
router.post('/test-connection', authenticate, AccountsController.testConnection);
router.post('/connect-imap', authenticate, AccountsController.connectImap);
router.get('/', authenticate, AccountsController.listAccounts);
router.get('/:id', authenticate, AccountsController.getAccount);
router.patch('/:id/pause', authenticate, AccountsController.pauseSync);
router.patch('/:id/resume', authenticate, AccountsController.resumeSync);
router.delete('/:id', authenticate, AccountsController.disconnect);

// OAuth Endpoints
router.get('/oauth/google/url', authenticate, AccountsController.getGoogleUrl);
router.get('/oauth/google/callback', AccountsController.googleCallback);
router.get('/oauth/microsoft/url', authenticate, AccountsController.getMicrosoftUrl);
router.get('/oauth/microsoft/callback', AccountsController.microsoftCallback);

export const accountRoutes = router;
