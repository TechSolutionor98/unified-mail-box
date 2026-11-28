import { PrismaClient, Role, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const prisma = new PrismaClient();

const PERMISSIONS_TO_SEED = [
  // USERS
  { name: 'users:read', description: 'View user accounts, statuses, and profiles', module: 'USERS' },
  { name: 'users:create', description: 'Create new users manually', module: 'USERS' },
  { name: 'users:update', description: 'Edit user details, roles, and quotas', module: 'USERS' },
  { name: 'users:delete', description: 'Permanently or soft-delete user accounts', module: 'USERS' },
  { name: 'users:suspend', description: 'Suspend or ban users', module: 'USERS' },
  { name: 'users:impersonate', description: 'Login as user for support/diagnostics', module: 'USERS' },
  { name: 'users:force_logout', description: 'Revoke user sessions forcefully', module: 'USERS' },

  // ACCOUNTS
  { name: 'accounts:read_all', description: 'View all connected email accounts across users', module: 'ACCOUNTS' },
  { name: 'accounts:manage', description: 'Pause, restart listeners, or edit account state', module: 'ACCOUNTS' },
  { name: 'accounts:sync_trigger', description: 'Force re-sync on any account', module: 'ACCOUNTS' },
  { name: 'accounts:disconnect_any', description: 'Disconnect any user email account', module: 'ACCOUNTS' },

  // EMAILS
  { name: 'emails:read_any', description: 'Search and read any email (audited)', module: 'EMAILS' },
  { name: 'emails:delete_any', description: 'Delete or restore emails from any mailbox', module: 'EMAILS' },
  { name: 'emails:queue_manage', description: 'Retry, release or purge queued emails', module: 'EMAILS' },
  { name: 'emails:export_user', description: 'Export full mailbox data (GDPR)', module: 'EMAILS' },

  // SYSTEM
  { name: 'system:settings_read', description: 'View platform configuration and limits', module: 'SYSTEM' },
  { name: 'system:settings_update', description: 'Update platform-wide settings and presets', module: 'SYSTEM' },
  { name: 'announcements:manage', description: 'Create and broadcast announcements', module: 'SYSTEM' },
  { name: 'audit:logs_read', description: 'Access immutable audit logs', module: 'SYSTEM' },
  { name: 'admins:manage', description: 'Create, promote, demote or configure admins', module: 'SYSTEM' },

  // MAILBOX
  { name: 'mailbox:own_access', description: 'Access own connected accounts and emails', module: 'MAILBOX' },
  { name: 'mailbox:own_send', description: 'Send emails via own connected accounts', module: 'MAILBOX' }
];

async function main() {
  console.log('--- STARTING DATABASE SEEDING ---');

  // 1. Seed Granular Permissions
  console.log('Seeding system permissions...');
  const seededPermissions: { id: string; name: string }[] = [];
  for (const perm of PERMISSIONS_TO_SEED) {
    const record = await prisma.permission.upsert({
      where: { name: perm.name },
      update: { description: perm.description, module: perm.module },
      create: { name: perm.name, description: perm.description, module: perm.module }
    });
    seededPermissions.push({ id: record.id, name: record.name });
  }
  console.log(`Seeded ${seededPermissions.length} permissions successfully.`);

  // 2. Map Permissions to Roles
  console.log('Mapping permissions to roles...');
  for (const perm of seededPermissions) {
    // SUPER_ADMIN gets ALL permissions
    await prisma.rolePermission.upsert({
      where: {
        role_permissionId: {
          role: Role.SUPER_ADMIN,
          permissionId: perm.id
        }
      },
      update: {},
      create: {
        role: Role.SUPER_ADMIN,
        permissionId: perm.id
      }
    });

    // ADMIN gets administrative & monitoring permissions
    if (
      perm.name.startsWith('users:read') ||
      perm.name.startsWith('users:suspend') ||
      perm.name.startsWith('accounts:') ||
      perm.name === 'emails:queue_manage' ||
      perm.name === 'audit:logs_read' ||
      perm.name === 'announcements:manage' ||
      perm.name === 'system:settings_read' ||
      perm.name.startsWith('mailbox:')
    ) {
      await prisma.rolePermission.upsert({
        where: {
          role_permissionId: {
            role: Role.ADMIN,
            permissionId: perm.id
          }
        },
        update: {},
        create: {
          role: Role.ADMIN,
          permissionId: perm.id
        }
      });
    }

    // USER gets mailbox permissions
    if (perm.name.startsWith('mailbox:')) {
      await prisma.rolePermission.upsert({
        where: {
          role_permissionId: {
            role: Role.USER,
            permissionId: perm.id
          }
        },
        update: {},
        create: {
          role: Role.USER,
          permissionId: perm.id
        }
      });
    }
  }
  console.log('Role permissions successfully mapped.');

  // 3. Seed Initial Super Admin
  const adminEmail = process.env.SUPER_ADMIN_EMAIL || 'superadmin@emailhub.local';
  const adminPassword = process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin@Secure2026!';
  const adminName = process.env.SUPER_ADMIN_NAME || 'System Super Admin';

  console.log(`Checking Super Admin user (${adminEmail})...`);
  const existingSuperAdmin = await prisma.user.findUnique({
    where: { email: adminEmail }
  });

  const saltRounds = 12;
  const passwordHash = await bcrypt.hash(adminPassword, saltRounds);

  if (!existingSuperAdmin) {
    const createdAdmin = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        name: adminName,
        role: Role.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        maxAccounts: 100,
        dailySendLimit: 50000,
        storageQuotaBytes: BigInt(107374182400) // 100 GB for Super Admin
      }
    });

    // Create initial AuditLog for Super Admin provisioning
    await prisma.auditLog.create({
      data: {
        actorId: createdAdmin.id,
        action: 'SUPER_ADMIN_PROVISIONED_VIA_SEED',
        targetUserId: createdAdmin.id,
        targetType: 'USER',
        targetId: createdAdmin.id,
        metadata: {
          provisionedAt: new Date().toISOString(),
          email: adminEmail,
          role: Role.SUPER_ADMIN
        }
      }
    });

    console.log(`Super Admin user created successfully [ID: ${createdAdmin.id}].`);
  } else {
    await prisma.user.update({
      where: { id: existingSuperAdmin.id },
      data: {
        role: Role.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        passwordHash
      }
    });
    console.log(`Existing Super Admin updated and verified [ID: ${existingSuperAdmin.id}].`);
  }

  // 4. Seed Default System Settings
  const defaultSettings = [
    { key: 'allow_public_signup', value: { enabled: true } },
    { key: 'maintenance_mode', value: { enabled: false } },
    { key: 'default_max_accounts', value: { count: 5 } },
    { key: 'default_daily_send_limit', value: { count: 500 } },
    { key: 'global_rate_limit_per_minute', value: { limit: 120 } }
  ];

  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        key: setting.key,
        value: setting.value
      }
    });
  }
  console.log('Default system settings seeded.');

  console.log('--- SEEDING COMPLETED SUCCESSFULLY ---');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
