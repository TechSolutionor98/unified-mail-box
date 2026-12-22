// Delivery and provisioning are replaced because integration fixtures are synthetic.
const { EmailQueueService } = require('../dist/modules/emails/email-queue.service');
const { HostingerService } = require('../dist/modules/hostinger/hostinger.service');
EmailQueueService.enqueueSend = async () => {};
HostingerService.getMailClient = async () => null;
