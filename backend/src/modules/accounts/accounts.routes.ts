import { Router } from 'express';
import { AccountsController } from './accounts.controller';
import { authenticate } from '../rbac/guards';
import { HostingerMailboxController } from '../hostinger/hostinger-mailbox.controller';

const router = Router();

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
router.post('/:id/forwarders', authenticate, HostingerMailboxController.createForwarder);
router.delete('/:id/forwarders/:forwarderId', authenticate, HostingerMailboxController.deleteForwarder);
router.patch('/:id/forwarders/:forwarderId/keep-copy', authenticate, HostingerMailboxController.setForwarderKeepCopy);
router.post('/:id/forwarders/:forwarderId/resend', authenticate, HostingerMailboxController.resendForwarderConfirmation);
router.post('/:id/autoreplies', authenticate, HostingerMailboxController.createAutoreply);
router.put('/:id/autoreplies/:autoreplyId', authenticate, HostingerMailboxController.updateAutoreply);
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
