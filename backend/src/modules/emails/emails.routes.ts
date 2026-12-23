import { Router } from 'express';
import { EmailsController } from './emails.controller';
import { authenticate } from '../rbac/guards';

const router = Router();

router.use(authenticate);

router.post('/send', EmailsController.send);
router.post('/draft', EmailsController.saveDraft);
router.get('/', EmailsController.list);
router.get('/folder-counts', EmailsController.folderCounts);
router.get('/check-recipient', EmailsController.checkRecipient);
router.get('/attachments/:attachmentId/download', EmailsController.downloadAttachment);
router.get('/:id', EmailsController.get);
router.patch('/:id/folder', EmailsController.moveToFolder);
router.patch('/:id/star', EmailsController.toggleStar);
router.patch('/:id/read', EmailsController.toggleRead);
router.delete('/:id', EmailsController.delete);
router.post('/sync', EmailsController.triggerSync);

export const emailRoutes = router;
