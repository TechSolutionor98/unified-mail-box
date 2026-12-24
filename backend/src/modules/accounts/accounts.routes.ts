import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { AccountsController } from './accounts.controller';
import { authenticate } from '../rbac/guards';
import { HostingerMailboxController } from '../hostinger/hostinger-mailbox.controller';
import { HostingerMailboxService } from '../hostinger/hostinger-mailbox.service';
import { AdminNotificationService } from '../admin/admin-notification.service';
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
router.put('/sub-users/:id/access-level', authenticate, AccountsController.setSubUserAccessLevel);
router.post('/sub-users/:id/reset-password', authenticate, AccountsController.resetSubUserPassword);
router.post('/sub-users/:id/resend-invite', authenticate, AccountsController.resendSubUserInvite);
router.delete('/sub-users/:id', authenticate, AccountsController.deleteSubUser);
router.get('/notifications', authenticate, AccountsController.getMyNotifications);
router.post('/notifications/read-all', authenticate, AccountsController.markAllNotificationsRead);
router.post('/notifications/:id/read', authenticate, AccountsController.markNotificationRead);
router.post('/sync-assigned-mailboxes', authenticate, AccountsController.syncAssignedMailboxes);
router.patch('/:id/quota', authenticate, AccountsController.updateQuota);
router.patch('/:id/restrictions', authenticate, AccountsController.updateRestrictions);

// Hostinger mailbox management (real mailbox on Hostinger mail server)
router.get('/:id/connection-info', authenticate, HostingerMailboxController.connectionInfo);
// Send mail-client setup instructions (manual settings, no password) to an
// email address the user chooses - cPanel "Email Instructions" behaviour.
// Access is checked by getConnectionInfo (owner / shared-domain sub-user).
router.post('/:id/send-config-email', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const to = String(req.body?.to || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
      return;
    }
    const info: any = await HostingerMailboxService.getConnectionInfo((req as any).user.id, req.params.id);
    const lines = [
      `Set Up Mail Client for "${info.email}"`,
      '',
      'Secure SSL/TLS Settings (Recommended)',
      `Username: ${info.username}`,
      'Password: Use the email account\'s password.',
      `Incoming Server: ${info.imap.host}`,
      `  IMAP Port: ${info.imap.port}${info.protocols?.imap ? '' : ' (IMAP currently disabled)'}`,
      `  POP3 Port: ${info.pop3.port}${info.protocols?.pop3 ? '' : ' (POP3 currently disabled)'}`,
      `Outgoing Server: ${info.smtp.host}`,
      `  SMTP Port: ${info.smtp.port} (or ${info.smtp.altPort} STARTTLS)`,
      '',
      'IMAP, POP3, and SMTP require authentication.',
      '',
      'Notes:',
      '- IMAP email access coordinates between the server and your mail application. Messages that have been read/deleted/replied to will show up as such, both on the server and in the mail application.',
      '- POP3 does not coordinate with the server. Messages marked as read/deleted/replied to in the mail application will not show up as such on the server.',
      '- Outgoing mail is sent using SMTP.',
      '- We recommend using POP3 over SSL/TLS or IMAP over SSL/TLS since they provide increased security for your interactions with the remote mail server.'
    ];
    const text = lines.join('\n');
    const html = `<pre style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
    const result = await AdminNotificationService.sendSystemEmail({
      to,
      subject: `Mail client setup instructions for ${info.email}`,
      text,
      html
    });
    if (!result.sent) {
      res.status(409).json({ success: false, error: result.error || 'Could not send the setup instructions email.' });
      return;
    }
    res.status(200).json({ success: true, message: `Setup instructions sent to ${to}` });
  } catch (err) {
    next(err);
  }
});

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
