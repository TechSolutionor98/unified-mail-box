import { Router } from 'express';
import { AccountsController } from './accounts.controller';
import { authenticate } from '../rbac/guards';

const router = Router();

// Public detection endpoint (or authenticated)
router.get('/detect', AccountsController.detect);

// User email request & storage management
router.post('/request', authenticate, AccountsController.requestMail);
router.get('/my-requests', authenticate, AccountsController.getMyRequests);
router.patch('/:id/quota', authenticate, AccountsController.updateQuota);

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
