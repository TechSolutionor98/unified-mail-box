import { prisma, Role } from '../../db';
import { AuditService } from '../audit/audit.service';
import { AdminHostingerService } from './admin-hostinger.service';
import { getCurrentPackage } from './package-limits';

const DOMAIN_PATTERN = /^(?=.{3,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.[a-z]{2,63}$/;

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const normalizeDomain = (input: string): string => {
  const clean = String(input || '').trim().toLowerCase().replace(/^@/, '').replace(/\.$/, '');
  if (!DOMAIN_PATTERN.test(clean)) throw httpError(`"${input}" is not a valid domain name.`, 400);
  return clean;
};

/**
 * Admin-controlled mapping of business domains to users.
 * A domain may be assigned to any number of users.
 */
export class DomainAssignmentService {
  public static async listAll() {
    const rows = await prisma.domainAssignment.findMany({
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ domain: 'asc' }, { createdAt: 'asc' }]
    });
    return rows.map((r) => ({
      id: r.id,
      domain: r.domain,
      createdAt: r.createdAt,
      user: r.user
    }));
  }

  public static async listDomainsForUser(userId: string): Promise<string[]> {
    const rows = await prisma.domainAssignment.findMany({
      where: { userId },
      select: { domain: true },
      orderBy: { domain: 'asc' }
    });
    return rows.map((r) => r.domain);
  }

  public static async isAssigned(userId: string, domain: string): Promise<boolean> {
    const row = await prisma.domainAssignment.findUnique({
      where: { userId_domain: { userId, domain: domain.trim().toLowerCase() } }
    });
    return Boolean(row);
  }

  /** Admins can use every domain; regular users only their assigned ones. */
  public static async canUseDomain(userId: string, role: Role | string, domain: string): Promise<boolean> {
    if (role === Role.SUPER_ADMIN || role === Role.ADMIN) return true;
    return this.isAssigned(userId, domain);
  }

  public static async assign(adminId: string, userId: string, domainInput: string) {
    const domain = normalizeDomain(domainInput);

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, parentId: true } });
    if (!user) throw httpError('User not found', 404);
    if (user.role !== Role.USER || user.parentId) {
      throw httpError('Domains are assigned to the business, not individual users. Assign domains from All Businesses.', 400);
    }

    const existing = await prisma.domainAssignment.findUnique({ where: { userId_domain: { userId, domain } } });
    if (existing) throw httpError(`${domain} is already assigned to ${user.email}.`, 409);

    const pkg = await getCurrentPackage(userId);
    if (!pkg) {
      throw httpError(`Assign a package to ${user.email} first — there are no default limits, and domains can only be assigned within an active package.`, 409);
    }
    if (pkg.maxDomains > 0) {
      const count = await prisma.domainAssignment.count({ where: { userId } });
      if (count >= pkg.maxDomains) {
        throw httpError(`Domain limit reached for ${user.email}. Their package "${pkg.name}" allows ${pkg.maxDomains} domain(s).`, 409);
      }
    }

    const row = await prisma.domainAssignment.create({
      data: { userId, domain, assignedById: adminId }
    });

    // If this user previously deleted/cancelled this domain, mark it active/approved again so it shows back up cleanly.
    await prisma.domainRequest.updateMany({
      where: { userId, domain, status: 'DELETED' },
      data: { status: 'APPROVED', adminNote: 'Re-assigned by administrator', resolvedById: adminId, resolvedAt: new Date() }
    });

    // Bring all of this domain's Hostinger mailboxes into the user's dashboard
    const link = await AdminHostingerService.linkDomainMailboxes(userId, [domain]);

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_ASSIGNED',
      targetUserId: userId,
      targetType: 'DOMAIN_ASSIGNMENT',
      targetId: row.id,
      metadata: { domain, userEmail: user.email, linkedMailboxes: link.linkedEmails }
    });

    return { id: row.id, domain, createdAt: row.createdAt, user, linkedMailboxes: link.linked, linkErrors: link.errors };
  }

  /**
   * Replaces a user's assigned domains with exactly the given list
   * (adds the missing ones, removes the ones no longer selected).
   */
  public static async setUserDomains(adminId: string, userId: string, domainsInput: unknown) {
    if (!Array.isArray(domainsInput)) throw httpError('domains must be an array', 400);
    const wanted = Array.from(new Set(domainsInput.map((d) => normalizeDomain(String(d)))));
    if (wanted.length > 500) throw httpError('Too many domains', 400);

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, parentId: true } });
    if (!user) throw httpError('User not found', 404);
    if (user.role !== Role.USER || user.parentId) {
      throw httpError('Domains are assigned to the business, not individual users. Assign domains from All Businesses.', 400);
    }

    const pkg = await getCurrentPackage(userId);
    if (!pkg && wanted.length > 0) {
      throw httpError(`Assign a package to ${user.email} first — there are no default limits, and domains can only be assigned within an active package.`, 409);
    }
    if (pkg && pkg.maxDomains > 0 && wanted.length > pkg.maxDomains) {
      throw httpError(`Domain limit exceeded for ${user.email}. Their package "${pkg.name}" allows ${pkg.maxDomains} domain(s), ${wanted.length} selected.`, 409);
    }

    const current = await prisma.domainAssignment.findMany({ where: { userId }, select: { id: true, domain: true } });
    const currentSet = new Set(current.map((c) => c.domain));
    const wantedSet = new Set(wanted);

    const toAdd = wanted.filter((d) => !currentSet.has(d));
    const toRemove = current.filter((c) => !wantedSet.has(c.domain));

    await prisma.$transaction([
      prisma.domainAssignment.deleteMany({ where: { id: { in: toRemove.map((r) => r.id) } } }),
      prisma.domainAssignment.createMany({
        data: toAdd.map((domain) => ({ userId, domain, assignedById: adminId })),
        skipDuplicates: true
      }),
      ...(toAdd.length
        ? [
            prisma.domainRequest.updateMany({
              where: { userId, domain: { in: toAdd }, status: 'DELETED' },
              data: { status: 'APPROVED', adminNote: 'Re-assigned by administrator', resolvedById: adminId, resolvedAt: new Date() }
            })
          ]
        : [])
    ]);

    const removedDomains = toRemove.map((r) => r.domain);
    // Added domains → link their Hostinger mailboxes; removed domains → remove auto-linked mailboxes
    const link = await AdminHostingerService.linkDomainMailboxes(userId, toAdd);
    const unlinked = removedDomains.length ? await AdminHostingerService.unlinkDomainMailboxes(userId, removedDomains) : 0;

    if (toAdd.length || toRemove.length) {
      await AuditService.log({
        actorId: adminId,
        action: 'ADMIN_USER_DOMAINS_UPDATED',
        targetUserId: userId,
        targetType: 'USER',
        targetId: userId,
        metadata: {
          userEmail: user.email,
          added: toAdd,
          removed: removedDomains,
          linkedMailboxes: link.linkedEmails,
          unlinkedMailboxes: unlinked
        }
      });
    }

    return {
      domains: wanted.sort(),
      added: toAdd,
      removed: removedDomains,
      linkedMailboxes: link.linked,
      unlinkedMailboxes: unlinked,
      linkErrors: link.errors
    };
  }

  public static async unassign(adminId: string, assignmentId: string) {
    const row = await prisma.domainAssignment.findUnique({
      where: { id: assignmentId },
      include: { user: { select: { email: true } } }
    });
    if (!row) throw httpError('Domain assignment not found', 404);

    await prisma.domainAssignment.delete({ where: { id: assignmentId } });
    await AdminHostingerService.unlinkDomainMailboxes(row.userId, [row.domain]);

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_UNASSIGNED',
      targetUserId: row.userId,
      targetType: 'DOMAIN_ASSIGNMENT',
      targetId: row.id,
      metadata: { domain: row.domain, userEmail: row.user.email }
    });
  }
}
