import { Router } from 'express';
import { AuthController } from './auth.controller';
import { authenticate, blockWhileImpersonating } from '../rbac/guards';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.post('/webmail/login', AuthController.webmailLogin);
// Sub-user invitation accept flow (public, token-authenticated)
router.get('/invite', AuthController.validateInvite);
router.post('/invite/accept', AuthController.acceptInvite);
router.post('/invite/decline', AuthController.declineInvite);
router.get('/me', authenticate, AuthController.getMe);
router.post('/reauth', authenticate, blockWhileImpersonating, AuthController.reauthenticate);
router.post('/change-email', authenticate, blockWhileImpersonating, AuthController.changeEmail);
router.post('/change-email/request', authenticate, blockWhileImpersonating, AuthController.requestEmailChangeOtp);
router.post('/change-email/verify', authenticate, blockWhileImpersonating, AuthController.verifyEmailChangeOtp);
router.patch('/profile', authenticate, AuthController.updateProfile);
router.post('/change-password', authenticate, blockWhileImpersonating, AuthController.changePassword);
// Cross-domain Login-as handoff (60s single-use code, no session needed)
router.post('/impersonation/exchange', AuthController.exchangeImpersonationHandoff);
router.post('/impersonation/stop', authenticate, AuthController.stopImpersonation);
router.post('/logout', authenticate, AuthController.logout);

export const authRoutes = router;
