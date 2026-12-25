import { Role, UserStatus, AccessLevel } from '@prisma/client';
import { z } from 'zod';

export { Role, UserStatus, AccessLevel };

// ==============================================================================
// AUTHENTICATION & USER TYPES
// ==============================================================================

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  twoFactorEnabled: boolean;
  maxAccounts: number;
  dailySendLimit: number;
  storageQuotaBytes: string;
  forcePasswordReset: boolean;
  parentId?: string | null;
  accessLevel?: AccessLevel | null;
  isBusiness?: boolean;
  businessName?: string | null;
  ownerPhone?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessCity?: string | null;
  businessCountry?: string | null;
  businessWebsite?: string | null;
  createdAt?: string;
  packageStatus?: 'active' | 'expired' | 'none';
  packageExpiresAt?: string | null;
  packageName?: string | null;
  mailboxId?: string;
  impersonatedBy?: {
    adminId: string;
    adminName?: string;
    adminEmail?: string;
    sessionId: string;
    expiresAt?: string;
  };
}

export interface JwtTokenPayload {
  userId: string;
  email: string;
  role: Role;
  sessionId: string;
  mailboxId?: string;
  impersonationId?: string;
  iat?: number;
  exp?: number;
}

// ==============================================================================
// GRANULAR PERMISSIONS
// ==============================================================================

export enum PermissionName {
  USERS_READ = 'users:read',
  USERS_CREATE = 'users:create',
  USERS_UPDATE = 'users:update',
  USERS_DELETE = 'users:delete',
  USERS_SUSPEND = 'users:suspend',
  USERS_IMPERSONATE = 'users:impersonate',
  USERS_FORCE_LOGOUT = 'users:force_logout',
  ACCOUNTS_READ_ALL = 'accounts:read_all',
  ACCOUNTS_MANAGE = 'accounts:manage',
  ACCOUNTS_SYNC_TRIGGER = 'accounts:sync_trigger',
  ACCOUNTS_DISCONNECT_ANY = 'accounts:disconnect_any',
  EMAILS_READ_ANY = 'emails:read_any',
  EMAILS_DELETE_ANY = 'emails:delete_any',
  EMAILS_QUEUE_MANAGE = 'emails:queue_manage',
  EMAILS_EXPORT_USER = 'emails:export_user',
  SYSTEM_SETTINGS_READ = 'system:settings_read',
  SYSTEM_SETTINGS_UPDATE = 'system:settings_update',
  ANNOUNCEMENTS_MANAGE = 'announcements:manage',
  AUDIT_LOGS_READ = 'audit:logs_read',
  ADMINS_MANAGE = 'admins:manage',
  MAILBOX_OWN_ACCESS = 'mailbox:own_access',
  MAILBOX_OWN_SEND = 'mailbox:own_send'
}

// ==============================================================================
// VALIDATION SCHEMAS (ZOD)
// ==============================================================================

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address format'),
  password: z.string().min(1, 'Password is required'),
  twoFactorCode: z.string().length(6, '2FA code must be exactly 6 digits').optional()
});

export const registerSchema = z.object({
  email: z.string().trim().email('Invalid email address format'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters long'),
  // Business registration: the register page requires businessName; kept
  // optional at the API layer so older clients/tests keep working (the
  // account is still created as a business, name used as fallback).
  businessName: z.string().trim().min(2, 'Business name must be at least 2 characters long').max(160).optional(),
  ownerPhone: z.string().trim().max(40).optional(),
  // Business contact numbers — may hold several, comma-separated.
  businessPhone: z.string().trim().max(120).optional(),
  businessAddress: z.string().trim().max(300).optional(),
  businessCity: z.string().trim().max(100).optional(),
  businessCountry: z.string().trim().max(100).optional(),
  businessWebsite: z.string().trim().max(300).optional()
});

export const reauthSchema = z.object({
  password: z.string().min(1, 'Current password is required to confirm this action')
});

export const connectImapSmtpSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  displayName: z.string().trim().optional(),
  imapHost: z.string().trim().optional(),
  imapPort: z.number().int().positive().default(993),
  imapSecure: z.boolean().default(true),
  imapUser: z.string().trim().optional(),
  imapPassword: z.string().min(1, 'Password is required'),
  smtpHost: z.string().trim().optional(),
  smtpPort: z.number().int().positive().default(465),
  smtpSecure: z.boolean().default(true),
  smtpUser: z.string().trim().optional(),
  smtpPassword: z.string().optional()
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ReauthInput = z.infer<typeof reauthSchema>;
export type ConnectImapSmtpInput = z.infer<typeof connectImapSmtpSchema>;

export const sendEmailSchema = z.object({
  accountId: z.string().uuid('Invalid account ID'),
  to: z.union([z.string().email(), z.array(z.string().email()).min(1, 'At least one recipient is required')]).transform((val) => Array.isArray(val) ? val : [val]),
  cc: z.union([z.string().email(), z.array(z.string().email())]).optional().transform((val) => val ? (Array.isArray(val) ? val : [val]) : []),
  bcc: z.union([z.string().email(), z.array(z.string().email())]).optional().transform((val) => val ? (Array.isArray(val) ? val : [val]) : []),
  subject: z.string().default('(No Subject)'),
  bodyText: z.string().optional().default(''),
  bodyHtml: z.string().optional().default(''),
  replyToMessageId: z.string().optional()
});
export type SendEmailInput = z.infer<typeof sendEmailSchema>;

// Drafts may be saved before the recipient is typed or finished, so
// recipient values are plain strings here (not validated as emails),
// unlike sendEmailSchema.
export const draftEmailSchema = z.object({
  accountId: z.string().uuid('Invalid account ID'),
  to: z.union([z.string(), z.array(z.string())]).optional().transform((val) =>
    (Array.isArray(val) ? val : val ? [val] : []).map((s) => s.trim()).filter(Boolean)),
  cc: z.union([z.string(), z.array(z.string())]).optional().transform((val) =>
    (Array.isArray(val) ? val : val ? [val] : []).map((s) => s.trim()).filter(Boolean)),
  bcc: z.union([z.string(), z.array(z.string())]).optional().transform((val) =>
    (Array.isArray(val) ? val : val ? [val] : []).map((s) => s.trim()).filter(Boolean)),
  subject: z.string().default('(No Subject)'),
  bodyText: z.string().optional().default(''),
  bodyHtml: z.string().optional().default('')
});
export type DraftEmailInput = z.infer<typeof draftEmailSchema>;

export const listEmailsQuerySchema = z.object({
  accountId: z.string().uuid(),
  folder: z.enum(['INBOX', 'SENT', 'DRAFTS', 'TRASH', 'ARCHIVE', 'SPAM']).default('INBOX'),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(500).default(100)
});
export type ListEmailsQuery = z.infer<typeof listEmailsQuerySchema>;
