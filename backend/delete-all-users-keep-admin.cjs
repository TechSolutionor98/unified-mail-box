/**
 * Delete ALL users except admins (SUPER_ADMIN + ADMIN stay).
 *
 * Run from the backend folder (where .env has DATABASE_URL):
 *   node delete-all-users-keep-admin.cjs
 *
 * It first shows who will be deleted and asks you to type DELETE.
 * Cascade deletes their sub-users, mailboxes, synced mails, domain
 * assignments/requests, package subscriptions and sessions.
 * Domains on Hostinger are NOT touched.
 */
const readline = require('readline');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const keep = await prisma.user.findMany({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
    select: { email: true, role: true },
  });
  const victims = await prisma.user.findMany({
    where: { role: 'USER' },
    select: { email: true, businessName: true, parentId: true },
    orderBy: { createdAt: 'asc' },
  });

  console.log('\nKEEP (admins):');
  keep.forEach((u) => console.log(`  ${u.role}  ${u.email}`));
  console.log(`\nDELETE (${victims.length} users/businesses/sub-users):`);
  victims.forEach((u) =>
    console.log(`  ${u.email}${u.businessName ? `  (${u.businessName})` : ''}${u.parentId ? '  [sub-user]' : ''}`)
  );

  if (victims.length === 0) {
    console.log('\nNothing to delete.');
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) =>
    rl.question('\nType DELETE to permanently delete these users: ', resolve)
  );
  rl.close();

  if (answer.trim() !== 'DELETE') {
    console.log('Cancelled. Nothing deleted.');
    return;
  }

  const ids = (await prisma.user.findMany({ where: { role: 'USER' }, select: { id: true } })).map((u) => u.id);

  // Audit logs / impersonation sessions have no cascade — remove rows
  // that point at the users being deleted first.
  const audit = await prisma.auditLog.deleteMany({
    where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] },
  });
  const imp = await prisma.impersonationSession.deleteMany({
    where: { OR: [{ adminId: { in: ids } }, { targetUserId: { in: ids } }] },
  });
  console.log(`Removed ${audit.count} audit log rows, ${imp.count} impersonation rows.`);

  const result = await prisma.user.deleteMany({ where: { role: 'USER' } });
  console.log(`\nDone. Deleted ${result.count} users. Admins kept: ${keep.length}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
