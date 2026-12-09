import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  ENCRYPTION_KEY: z.string().min(16, 'ENCRYPTION_KEY must be at least 16 characters'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_SESSION_EXPIRES_IN: z.string().default('2h'),
  REAUTH_TOKEN_EXPIRES_IN: z.string().default('5m'),
  SUPER_ADMIN_EMAIL: z.string().email().default('superadmin@emailhub.local'),
  SUPER_ADMIN_PASSWORD: z.string().default('SuperAdmin@Secure2026!'),
  SUPER_ADMIN_NAME: z.string().default('System Super Admin'),
  CLIENT_URL: z.string().default('http://localhost:3000'),
  // Extra browser origins allowed by CORS (comma-separated), e.g. the
  // live subdomains: https://tpanel.techsolutionor.com,https://mail.techsolutionor.com,https://superadminpanel.techsolutionor.com
  ALLOWED_ORIGINS: z.string().optional().default(''),
  REDIS_HOST: z.string().default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().default(''),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z.string().optional().default(''),
  MICROSOFT_CLIENT_ID: z.string().optional().default(''),
  MICROSOFT_CLIENT_SECRET: z.string().optional().default(''),
  MICROSOFT_REDIRECT_URI: z.string().optional().default(''),
  HOSTINGER_API_TOKEN: z.string().optional().default(''),
  HOSTINGER_API_URL: z.string().optional().default('https://api.hostinger.com/v1'),
  HOSTINGER_HOSTING_ORDER_ID: z.string().optional().default(''),
  ADMIN_NOTIFICATION_EMAIL: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().optional().default(465),
  SMTP_SECURE: z.string().optional().default('true'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables configuration:', parsed.error.format());
  throw new Error('Environment configuration validation failed');
}

export const env = parsed.data;
