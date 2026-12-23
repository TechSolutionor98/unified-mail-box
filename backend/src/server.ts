import { app } from './app';
import { env } from './config/env';
import { EmailQueueService } from './modules/emails/email-queue.service';
import { StorageService } from './modules/emails/storage.service';
import { CronService } from './modules/admin/cron.service';

const PORT = env.PORT || 5000;

EmailQueueService.initialize().catch((err) => {
  console.warn('[Server] Email queue init notice:', err.message);
});

// Calculate accurate local storage for all active accounts on startup
StorageService.recalculateAllAccounts().catch((err) => {
  console.warn('[Server] Storage recalculation notice:', err.message);
});

CronService.start();

const server = app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(` Unified Email Hub Backend running on port ${PORT}`);
  console.log(` Environment: ${env.NODE_ENV}`);
  console.log(` Health check: http://localhost:${PORT}/health`);
  console.log(`=======================================================`);
});

const shutdown = () => {
  console.log('\nShutting down backend server...');
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
