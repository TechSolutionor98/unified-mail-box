import { Router } from 'express';
import { AuthController } from './auth.controller';
import { authenticate } from '../rbac/guards';

const router = Router();

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.post('/webmail/login', AuthController.webmailLogin);
router.get('/me', authenticate, AuthController.getMe);
router.post('/reauth', authenticate, AuthController.reauthenticate);
router.post('/change-email', authenticate, AuthController.changeEmail);
router.post('/change-email/request', authenticate, AuthController.requestEmailChangeOtp);
router.post('/change-email/verify', authenticate, AuthController.verifyEmailChangeOtp);
router.patch('/profile', authenticate, AuthController.updateProfile);
router.post('/change-password', authenticate, AuthController.changePassword);
router.post('/logout', authenticate, AuthController.logout);

export const authRoutes = router;
