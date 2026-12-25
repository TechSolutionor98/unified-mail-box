import { prisma } from '../../db';

/**
 * Package limit helpers. A user's current package = latest ACTIVE
 * UserPackage (not past expiry). There are NO platform default limits:
 * no active package (never assigned, or expired) means the business
 * has no functionality at all — login still works, but every business
 * API route is blocked in the auth guard until a package is assigned
 * or renewed. The package is the only source of truth for limits.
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

export type PackageStatus = 'active' | 'expired' | 'none';

export interface PackageState {
  status: PackageStatus;
  /** Expiry of the current/last subscription, when there is one. */
  expiresAt: Date | null;
  packageName: string | null;
}

/**
 * Active = an ACTIVE subscription that has not passed its expiry.
 * Expired = a subscription existed but none is currently active
 * (past expiry, cancelled or superseded without replacement).
 * None = no package was ever assigned. Checked fresh on every
 * request, so assigning/renewing restores access immediately.
 */
export async function getPackageState(userId: string): Promise<PackageState> {
  const sub = await prisma.userPackage.findFirst({
    where: { userId },
    orderBy: { startedAt: 'desc' },
    include: { package: { select: { name: true } } }
  });
  if (!sub) return { status: 'none', expiresAt: null, packageName: null };
  const active = sub.status === 'ACTIVE' && (!sub.expiresAt || sub.expiresAt >= new Date());
  return {
    status: active ? 'active' : 'expired',
    expiresAt: sub.expiresAt ?? null,
    packageName: sub.package?.name ?? null
  };
}

export const PACKAGE_EXPIRED_MESSAGE =
  'Your package has expired. Please contact your administrator to renew.';
export const PACKAGE_NONE_MESSAGE =
  'No active package is assigned to your account. Please contact your administrator.';

export type PackageModule = 'dnsManager' | 'subUsers' | 'forwarders' | 'communicator';

/**
 * Modules come only from the package. No package = no modules
 * (there is no platform default that switches them on). Within a
 * package, only an explicit false turns a module off.
 */
export function moduleEnabled(pkg: { modules?: unknown } | null, mod: PackageModule): boolean {
  if (!pkg) return false;
  if (!pkg.modules || typeof pkg.modules !== 'object') return true;
  return (pkg.modules as Record<string, unknown>)[mod] !== false;
}

export function packageHttpError(message: string, statusCode = 403) {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  return error;
}
