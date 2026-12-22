import { prisma } from '../../db';

/**
 * Package limit helpers. A user's current package = latest ACTIVE
 * UserPackage (not past expiry). No package = platform defaults
 * (100 mailboxes/domain, no domain/sub-user limit, all modules on).
 */
export async function getCurrentPackage(userId: string) {
  const sub = await prisma.userPackage.findFirst({
    where: { userId, status: 'ACTIVE' },
    orderBy: { startedAt: 'desc' },
    include: { package: true }
  });
  if (!sub) return null;
  if (sub.expiresAt && sub.expiresAt < new Date()) return null;
  return sub.package;
}

export type PackageModule = 'dnsManager' | 'subUsers' | 'forwarders' | 'communicator';

/** Modules default ON; only an explicit false in the package turns one off. */
export function moduleEnabled(pkg: { modules?: unknown } | null, mod: PackageModule): boolean {
  if (!pkg || !pkg.modules || typeof pkg.modules !== 'object') return true;
  return (pkg.modules as Record<string, unknown>)[mod] !== false;
}

export function packageHttpError(message: string, statusCode = 403) {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  return error;
}
