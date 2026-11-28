import { Queue, Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env';
import { EmailSenderService } from './email-sender.service';

export interface SendJobData {
  emailId: string;
}

export class EmailQueueService {
  private static redisClient: Redis | null = null;
  private static sendQueue: Queue<SendJobData> | null = null;
  private static sendWorker: Worker<SendJobData> | null = null;
  private static isRedisAvailable = false;
  private static inMemoryQueue: SendJobData[] = [];
  private static isProcessingInMemory = false;

  public static async initialize(): Promise<void> {
    try {
      this.redisClient = new Redis({
        host: env.REDIS_HOST || '127.0.0.1',
        port: env.REDIS_PORT || 6379,
        password: env.REDIS_PASSWORD || undefined,
        maxRetriesPerRequest: null,
        connectTimeout: 2000,
        retryStrategy: () => null // don't hang retrying if redis is down
      });

      this.redisClient.on('error', (err) => {
        if (this.isRedisAvailable) {
          console.warn('[EmailQueue] Redis error encountered. Falling back to in-memory processor:', err.message);
        }
        this.isRedisAvailable = false;
      });

      this.redisClient.on('connect', () => {
        this.isRedisAvailable = true;
        console.log('[EmailQueue] Redis connected successfully. BullMQ active.');
      });

      // Quick test ping with short timeout
      await Promise.race([
        this.redisClient.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500))
      ]);

      this.isRedisAvailable = true;

      this.sendQueue = new Queue<SendJobData>('email-send-queue', {
        connection: this.redisClient
      });

      this.sendWorker = new Worker<SendJobData>(
        'email-send-queue',
        async (job: Job<SendJobData>) => {
          await EmailSenderService.processSendJob(job.data.emailId);
        },
        {
          connection: this.redisClient,
          concurrency: 5
        }
      );

      this.sendWorker.on('completed', (job) => {
        console.log(`[EmailQueue] Send job ${job.id} (Email ${job.data.emailId}) completed successfully.`);
      });

      this.sendWorker.on('failed', (job, err) => {
        console.error(`[EmailQueue] Send job ${job?.id} failed:`, err.message);
      });
    } catch (err: any) {
      this.isRedisAvailable = false;
      console.log('[EmailQueue] Redis is not running locally. Utilizing resilient embedded queue worker.');
    }
  }

  /**
   * Enqueue email for transmission.
   */
  public static async enqueueSend(data: SendJobData): Promise<void> {
    if (this.isRedisAvailable && this.sendQueue) {
      try {
        await this.sendQueue.add('send-email', data, {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000
          },
          removeOnComplete: 100,
          removeOnFail: 500
        });
        return;
      } catch (err) {
        console.warn('[EmailQueue] Failed to enqueue to BullMQ, falling back to embedded runner:', err);
      }
    }

    // Fallback: embedded asynchronous background runner
    this.inMemoryQueue.push(data);
    this.processInMemoryQueue();
  }

  private static async processInMemoryQueue(): Promise<void> {
    if (this.isProcessingInMemory || this.inMemoryQueue.length === 0) return;
    this.isProcessingInMemory = true;

    setImmediate(async () => {
      while (this.inMemoryQueue.length > 0) {
        const item = this.inMemoryQueue.shift();
        if (item) {
          try {
            await EmailSenderService.processSendJob(item.emailId);
          } catch (err: any) {
            console.error(`[EmailQueue Embedded] Failed processing email ${item.emailId}:`, err.message);
          }
        }
      }
      this.isProcessingInMemory = false;
    });
  }
}
