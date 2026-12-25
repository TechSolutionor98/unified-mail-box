import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { prisma, Role, UserStatus, AccountStatus, FolderType, AccessLevel } from '../../db';
import { env } from '../../config/env';
import { AuditService } from '../audit/audit.service';
import { AdminNotificationService } from '../admin/admin-notification.service';
import { getCurrentPackage, moduleEnabled } from '../admin/package-limits';

const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
const hashInviteToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const escapeHtml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const ACCESS_LEVEL_LABELS: Record<string, string> = {
  READ_ONLY: 'Read-only (view only, cannot make changes)',
  EDIT: 'Edit (day-to-day work: mail, mailboxes and DNS)',
  ADMIN: 'Admin (full access, like the account owner)'
};

export function parseAccessLevel(value: unknown): AccessLevel {
  const level = String(value || '').trim().toUpperCase();
  if (level === AccessLevel.READ_ONLY || level === AccessLevel.EDIT || level === AccessLevel.ADMIN) {
    return level as AccessLevel;
  }
  throw httpError('Access level must be READ_ONLY, EDIT or ADMIN', 400);
}

function httpError(message: string, statusCode: number) {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Sub-users: a regular client-portal user creates sub-users under
 * themselves and shares access to their mailboxes. Sharing creates a
 * linked EmailAccount row for the sub-user (same mailbox, same stored
 * credentials, marked serverConfig.sharedBy = parent id), so inbox,
 * webmail and sync work for the sub-user unchanged. Unsharing deletes
 * only the sub-user's linked row — the mailbox itself stays untouched.
 */
export class SubUsersService {
  /**
   * Who may manage sub-users: the business owner, or an ADMIN-level
   * sub-user acting for the owner (siblings are managed under the
   * owner's account, so sharing/assignments stay owned by the parent).
   * READ_ONLY / EDIT sub-users are also blocked earlier in the auth
   * guard; this is the service-level backstop.
   */
  private static async requireParent(actorId: string) {
    const actor = await prisma.user.findUnique({
      where: { id: actorId },
      select: { id: true, email: true, name: true, businessName: true, role: true, parentId: true, accessLevel: true }
    });
    if (!actor) throw httpError('User not found', 404);
    if (!actor.parentId) return { ...actor, actorId, isOwner: true };
    if (actor.accessLevel !== AccessLevel.ADMIN) {
      throw httpError('Only the account owner or an admin-level sub-user can manage sub-users.', 403);
    }
    const parent = await prisma.user.findUnique({
      where: { id: actor.parentId },
      select: { id: true, email: true, name: true, businessName: true, role: true, parentId: true, accessLevel: true }
    });
    if (!parent) throw httpError('User not found', 404);
    return { ...parent, actorId, isOwner: false };
  }

  /** An admin sub-user may manage siblings, never themselves. */
  private static guardSelfManage(manager: { actorId: string; isOwner: boolean }, subUserId: string) {
    if (!manager.isOwner && manager.actorId === subUserId) {
      throw httpError('You cannot change your own access. Ask the account owner.', 403);
    }
  }

  private static async requireSubUser(parentId: string, subUserId: string) {
    const sub = await prisma.user.findUnique({
      where: { id: subUserId },
      select: { id: true, name: true, email: true, status: true, parentId: true, accessLevel: true, createdAt: true }
    });
    if (!sub || sub.parentId !== parentId) throw httpError('Sub-user not found', 404);
    return sub;
  }

  /** Mailboxes shared with a sub-user by this parent (linked rows only). */
  private static async sharedMailboxes(parentId: string, subUserId: string) {
    const accounts = await prisma.emailAccount.findMany({
      where: { userId: subUserId },
      select: { id: true, email: true, status: true, serverConfig: true },
      orderBy: { email: 'asc' }
    });
    return accounts.filter((a) => (a.serverConfig as any)?.sharedBy === parentId);
  }

  /** Domains the parent can share: assigned domains + domains of their mailboxes. */
  private static async parentDomains(parentId: string): Promise<string[]> {
    const [assignments, accounts] = await Promise.all([
      prisma.domainAssignment.findMany({ where: { userId: parentId }, select: { domain: true } }),
      prisma.emailAccount.findMany({ where: { userId: parentId }, select: { email: true } })
    ]);
    const domains = new Set<string>();
    for (const a of assignments) domains.add(a.domain.toLowerCase());
    for (const acc of accounts) {
      const domain = acc.email.split('@')[1]?.toLowerCase();
      if (domain) domains.add(domain);
    }
    return Array.from(domains).sort();
  }

  public static async listSubUsers(actorId: string) {
    const parentId = (await this.requireParent(actorId)).id;
    const subs = await prisma.user.findMany({
      where: { parentId },
      select: { id: true, name: true, email: true, status: true, accessLevel: true, createdAt: true, lastLoginAt: true, inviteExpiresAt: true, inviteAcceptedAt: true, inviteDeclinedAt: true },
      orderBy: { createdAt: 'desc' }
    });
    const result = [];
    for (const sub of subs) {
      const shared = await this.sharedMailboxes(parentId, sub.id);
      const assignments = await prisma.domainAssignment.findMany({
        where: { userId: sub.id, assignedById: parentId },
        select: { domain: true },
        orderBy: { domain: 'asc' }
      });
      result.push({
        ...sub,
        domains: assignments.map((a) => a.domain),
        mailboxes: shared.map((a) => ({ id: a.id, email: a.email, status: a.status }))
      });
    }
    return { subUsers: result, myDomains: await this.parentDomains(parentId) };
  }

  public static async createSubUser(
    actorId: string,
    input: { name?: string; email?: string; password?: string; domains?: string[]; accessLevel?: string }
  ) {
    const parent = await this.requireParent(actorId);
    const parentId = parent.id;
    const accessLevel = input.accessLevel ? parseAccessLevel(input.accessLevel) : AccessLevel.EDIT;
    const name = String(input.name || '').trim();
    const email = String(input.email || '').trim().toLowerCase();
    const password = String(input.password || '');

    if (!name) throw httpError('Name is required', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError('A valid email address is required', 400);
    const pkg = await getCurrentPackage(parentId);
    if (!moduleEnabled(pkg, 'subUsers')) {
      throw httpError('Sub-Users are not included in your current package. Please contact your administrator to upgrade.', 403);
    }
    if (pkg && pkg.maxSubUsers > 0) {
      const count = await prisma.user.count({ where: { parentId } });
      if (count >= pkg.maxSubUsers) {
        throw httpError(`Sub-user limit reached. Your package allows ${pkg.maxSubUsers} sub-user(s).`, 403);
      }
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) throw httpError('An account with this email address already exists', 409);

    const sub = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password.length >= 8 ? password : crypto.randomBytes(32).toString('hex'), 12),
        name,
        role: Role.USER,
        // Cannot sign in until they accept the emailed invitation.
        status: UserStatus.PENDING_INVITE,
        parentId,
        accessLevel,
        maxAccounts: 5,
        dailySendLimit: 500,
        storageQuotaBytes: BigInt(10737418240)
      },
      select: { id: true, name: true, email: true, status: true, accessLevel: true, createdAt: true }
    });

    let sharedDomains: string[] = [];
    let sharedMailboxes: string[] = [];
    if (Array.isArray(input.domains) && input.domains.length) {
      const result = await this.setSubUserDomains(actorId, sub.id, input.domains);
      sharedDomains = result.domains;
      sharedMailboxes = result.mailboxes;
    }

    const invitation = await this.sendInvitation(parent, sub);

    await AuditService.log({
      actorId,
      action: 'SUB_USER_CREATED',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: {
        email: sub.email,
        parentEmail: parent.email,
        sharedDomains,
        sharedMailboxes,
        accessLevel,
        invitationSent: invitation.sent,
        invitationError: invitation.error
      }
    });

    return {
      ...sub,
      domains: sharedDomains,
      mailboxes: sharedMailboxes,
      invitationSent: invitation.sent,
      invitationError: invitation.error
    };
  }

  /**
   * Domain-based sharing: selecting a domain assigns the domain itself
   * to the sub-user AND shares every mailbox the parent has on it.
   * Unselecting removes both. Only domains the parent actually has
   * (assigned or with mailboxes) can be shared.
   */
  public static async setSubUserDomains(actorId: string, subUserId: string, domains: unknown) {
    const parent = await this.requireParent(actorId);
    const parentId = parent.id;
    this.guardSelfManage(parent, subUserId);
    const sub = await this.requireSubUser(parentId, subUserId);
    if (!Array.isArray(domains)) throw httpError('domains must be an array', 400);

    const allowed = new Set(await this.parentDomains(parentId));
    const wanted = Array.from(new Set(domains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)))
      .filter((d) => allowed.has(d));

    const currentAssignments = await prisma.domainAssignment.findMany({
      where: { userId: subUserId, assignedById: parentId },
      select: { id: true, domain: true }
    });
    const currentDomains = new Set(currentAssignments.map((a) => a.domain.toLowerCase()));

    const toRemove = currentAssignments.filter((a) => !wanted.includes(a.domain.toLowerCase()));
    if (toRemove.length) {
      await prisma.domainAssignment.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } });
    }
    for (const domain of wanted) {
      if (currentDomains.has(domain)) continue;
      await prisma.domainAssignment.upsert({
        where: { userId_domain: { userId: subUserId, domain } },
        update: { assignedById: parentId },
        create: { userId: subUserId, domain, assignedById: parentId }
      });
    }

    // Share every active mailbox the parent has on the selected domains.
    const parentAccounts = await prisma.emailAccount.findMany({
      where: { userId: parentId, status: AccountStatus.ACTIVE }
    });
    const wantedAccounts = parentAccounts.filter((a) =>
      wanted.includes((a.email.split('@')[1] || '').toLowerCase())
    );
    const mailboxResult = await this.syncSharedMailboxes(parent, sub, wantedAccounts);

    await AuditService.log({
      actorId,
      action: 'SUB_USER_DOMAIN_ACCESS_UPDATED',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email, domains: wanted, mailboxes: mailboxResult.shared }
    });

    return { domains: wanted, mailboxes: mailboxResult.shared };
  }

  /** Owner (or admin sub-user) changes a sub-user's access level. */
  public static async setSubUserAccessLevel(actorId: string, subUserId: string, level: unknown) {
    const parent = await this.requireParent(actorId);
    this.guardSelfManage(parent, subUserId);
    const sub = await this.requireSubUser(parent.id, subUserId);
    const accessLevel = parseAccessLevel(level);
    await prisma.user.update({ where: { id: sub.id }, data: { accessLevel } });
    await AuditService.log({
      actorId,
      action: 'SUB_USER_ACCESS_LEVEL_UPDATED',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email, from: sub.accessLevel, to: accessLevel }
    });
    return { email: sub.email, accessLevel };
  }

  /**
   * Makes the sub-user's linked rows match exactly the wanted parent
   * mailboxes. Adds linked rows for new shares, deletes linked rows
   * for removed shares. The sub-user's own accounts are never touched.
   */
  private static async syncSharedMailboxes(
    parent: { id: string; email: string },
    sub: { id: string; email: string },
    wanted: Awaited<ReturnType<typeof prisma.emailAccount.findMany>>
  ) {
    const parentId = parent.id;
    const subUserId = sub.id;
    const wantedEmails = new Set(wanted.map((a) => a.email.toLowerCase()));
    const current = await this.sharedMailboxes(parentId, subUserId);
    const currentEmails = new Set(current.map((a) => a.email.toLowerCase()));

    // Remove shares that are no longer wanted.
    const toRemove = current.filter((a) => !wantedEmails.has(a.email.toLowerCase()));
    if (toRemove.length) {
      await prisma.emailAccount.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } });
    }

    // Add newly shared mailboxes as linked rows with the same credentials.
    const added: string[] = [];
    for (const acc of wanted) {
      const email = acc.email.toLowerCase();
      if (currentEmails.has(email)) continue;
      const existingRow = await prisma.emailAccount.findUnique({
        where: { userId_email: { userId: subUserId, email } },
        select: { id: true }
      });
      if (existingRow) continue; // sub-user already has this mailbox their own way
      const linked = await prisma.emailAccount.create({
        data: {
          userId: subUserId,
          email,
          displayName: acc.displayName || email,
          provider: acc.provider,
          encryptedCredentials: acc.encryptedCredentials,
          initialPassword: acc.initialPassword,
          status: AccountStatus.ACTIVE,
          storageQuotaBytes: acc.storageQuotaBytes,
          adminNotes: `Shared by ${parent.email}.`,
          serverConfig: {
            ...((acc.serverConfig as Record<string, any>) || {}),
            sharedBy: parentId,
            sharedMailbox: true
          }
        }
      });
      const folders = [
        { name: 'INBOX', type: FolderType.INBOX },
        { name: 'SENT', type: FolderType.SENT },
        { name: 'DRAFTS', type: FolderType.DRAFTS },
        { name: 'TRASH', type: FolderType.TRASH },
        { name: 'ARCHIVE', type: FolderType.ARCHIVE }
      ];
      await prisma.folder.createMany({
        data: folders.map((f) => ({ accountId: linked.id, name: f.name, type: f.type })),
        skipDuplicates: true
      });
      added.push(email);
    }

    const sharedNow = await this.sharedMailboxes(parentId, subUserId);
    return {
      shared: sharedNow.map((a) => a.email),
      added,
      removed: toRemove.map((a) => a.email)
    };
  }

  public static async resetSubUserPassword(actorId: string, subUserId: string, password: string) {
    const parent = await this.requireParent(actorId);
    this.guardSelfManage(parent, subUserId);
    const sub = await this.requireSubUser(parent.id, subUserId);
    if (!password || password.length < 8) throw httpError('Password must be at least 8 characters', 400);

    await prisma.user.update({
      where: { id: sub.id },
      data: { passwordHash: await bcrypt.hash(password, 12) }
    });
    await prisma.session.deleteMany({ where: { userId: sub.id } });

    await AuditService.log({
      actorId,
      action: 'SUB_USER_PASSWORD_RESET',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email }
    });

    return { email: sub.email };
  }

  public static async deleteSubUser(actorId: string, subUserId: string) {
    const parent = await this.requireParent(actorId);
    this.guardSelfManage(parent, subUserId);
    const sub = await this.requireSubUser(parent.id, subUserId);

    // Audit rows block user deletion (no cascade); they belong to the
    // sub-account being removed.
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: sub.id }, { targetUserId: sub.id }] }
    });
    // Sessions, email accounts, assignments and requests cascade.
    await prisma.user.delete({ where: { id: sub.id } });

    await AuditService.log({
      actorId,
      action: 'SUB_USER_DELETED',
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email }
    });

    return { email: sub.email };
  }

  /**
   * Generates a fresh invitation token (only its hash is stored, 7-day
   * expiry) and emails the accept link. Honest result: sent=false with
   * the SMTP error when no sender is configured — the sub-user stays
   * PENDING_INVITE and the owner can resend later.
   */
  private static async sendInvitation(
    parent: { email: string; name: string; businessName: string | null },
    sub: { id: string; name: string; email: string; accessLevel?: AccessLevel | null }
  ): Promise<{ sent: boolean; error: string | null }> {
    const token = crypto.randomBytes(32).toString('hex');
    await prisma.user.update({
      where: { id: sub.id },
      data: {
        inviteTokenHash: hashInviteToken(token),
        inviteExpiresAt: new Date(Date.now() + INVITE_EXPIRY_MS),
        inviteDeclinedAt: null
      }
    });

    const businessName = parent.businessName || parent.name;
    const acceptUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/accept-invite?token=${token}`;
    const cancelUrl = `${acceptUrl}&action=cancel`;
    const text = [
      `Hello ${sub.name},`,
      '',
      `${businessName} (${parent.email}) has invited you to join their Unified Mail account as a sub-user.`,
      `Your access level: ${ACCESS_LEVEL_LABELS[sub.accessLevel || AccessLevel.EDIT]}.`,
      '',
      'Accept the invitation to activate your login:',
      acceptUrl,
      '',
      'Do not want to join? Cancel this invitation:',
      cancelUrl,
      '',
      'This link expires in 7 days. Until you accept, you cannot sign in.',
      'If you cancel, this link will stop working and the account owner will have to send a new invitation.'
    ].join('\n');
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
        <h2 style="margin:0 0 12px">You are invited to Unified Mail</h2>
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6">Hello ${escapeHtml(sub.name)}, <strong>${escapeHtml(businessName)}</strong> (${escapeHtml(parent.email)}) has invited you to join their Unified Mail account as a sub-user.</p>
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6">Your access level: <strong>${escapeHtml(ACCESS_LEVEL_LABELS[sub.accessLevel || AccessLevel.EDIT])}</strong>.</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6">Accept the invitation to activate your login. Until you accept, you cannot sign in.</p>
        <p style="margin:0 0 20px"><a href="${acceptUrl}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px">Accept Invitation</a> <a href="${cancelUrl}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#ffffff;color:#dc2626;border:1px solid #fecaca;text-decoration:none;font-weight:bold;font-size:14px;margin-left:8px">Cancel Invitation</a></p>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.6">This link expires in 7 days. If the button does not work, open this address:<br>${acceptUrl}<br><br>If you cancel, this link will stop working and the account owner will have to send a new invitation.</p>
      </div>`;

    return AdminNotificationService.sendSystemEmail({
      to: sub.email,
      subject: `Invitation to join ${businessName} on Unified Mail`,
      text,
      html
    });
  }

  /** Owner-only: send a fresh invitation link to a pending sub-user. */
  public static async resendInvitation(actorId: string, subUserId: string) {
    const parent = await this.requireParent(actorId);
    this.guardSelfManage(parent, subUserId);
    const sub = await this.requireSubUser(parent.id, subUserId);
    if (sub.status !== UserStatus.PENDING_INVITE) {
      throw httpError('This sub-user has already accepted their invitation.', 409);
    }
    const invitation = await this.sendInvitation(parent, sub);
    await AuditService.log({
      actorId,
      action: 'SUB_USER_INVITE_RESENT',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email, invitationSent: invitation.sent, invitationError: invitation.error }
    });
    return { email: sub.email, invitationSent: invitation.sent, invitationError: invitation.error };
  }

  private static async findPendingInvite(token: string) {
    const clean = String(token || '').trim();
    if (!clean) throw httpError('Invitation link is invalid. Ask the account owner to resend the invitation.', 400);
    const user = await prisma.user.findUnique({
      where: { inviteTokenHash: hashInviteToken(clean) },
      select: {
        id: true, name: true, email: true, status: true,
        inviteExpiresAt: true, parentId: true, accessLevel: true,
        parent: { select: { name: true, email: true, businessName: true } }
      }
    });
    if (!user || user.status !== UserStatus.PENDING_INVITE) {
      throw httpError('Invitation link is invalid or has already been used. Ask the account owner to resend the invitation.', 400);
    }
    if (!user.inviteExpiresAt || user.inviteExpiresAt.getTime() < Date.now()) {
      throw httpError('This invitation link has expired. Ask the account owner to resend the invitation.', 410);
    }
    return user;
  }

  /** Public: what the accept page shows before the invitee confirms. */
  public static async validateInvitation(token: string) {
    const user = await this.findPendingInvite(token);
    return {
      name: user.name,
      email: user.email,
      businessName: user.parent?.businessName || user.parent?.name || null,
      invitedByEmail: user.parent?.email || null,
      accessLevel: user.accessLevel,
      expiresAt: user.inviteExpiresAt
    };
  }

  /**
   * Public: accept the invitation. Activates the account; the invitee
   * may set their own password here, otherwise the owner-set password
   * stays. The token is cleared so the link cannot be reused.
   */
  public static async acceptInvitation(token: string, password?: string) {
    const user = await this.findPendingInvite(token);
    const newPassword = String(password || '');
    if (newPassword.length < 8) {
      throw httpError('Password must be at least 8 characters', 400);
    }
    // Atomic claim: two parallel requests with the same link (or an
    // accept racing a decline) must not both succeed — only the one
    // that still finds the pending token hash stored wins.
    const claimed = await prisma.user.updateMany({
      where: {
        id: user.id,
        status: UserStatus.PENDING_INVITE,
        inviteTokenHash: hashInviteToken(String(token || '').trim())
      },
      data: {
        status: UserStatus.ACTIVE,
        inviteTokenHash: null,
        inviteExpiresAt: null,
        inviteAcceptedAt: new Date(),
        passwordHash: await bcrypt.hash(newPassword, 12)
      }
    });
    if (claimed.count !== 1) {
      throw httpError('Invitation link is invalid or has already been used. Ask the account owner to resend the invitation.', 400);
    }
    await AuditService.log({
      actorId: user.id,
      action: 'SUB_USER_INVITE_ACCEPTED',
      targetUserId: user.id,
      targetType: 'USER',
      targetId: user.id,
      metadata: { email: user.email, passwordSetByInvitee: Boolean(newPassword) }
    });
    return { email: user.email, name: user.name };
  }

  /**
   * Public: decline/cancel the invitation from the email link.
   * The token is cleared, so the same link can neither accept nor
   * decline again; the account stays PENDING_INVITE (login blocked)
   * until the owner resends a fresh invitation.
   */
  public static async declineInvitation(token: string) {
    const user = await this.findPendingInvite(token);
    const claimed = await prisma.user.updateMany({
      where: {
        id: user.id,
        status: UserStatus.PENDING_INVITE,
        inviteTokenHash: hashInviteToken(String(token || '').trim())
      },
      data: {
        inviteTokenHash: null,
        inviteExpiresAt: null,
        inviteDeclinedAt: new Date()
      }
    });
    if (claimed.count !== 1) {
      throw httpError('Invitation link is invalid or has already been used. Ask the account owner to resend the invitation.', 400);
    }
    await AuditService.log({
      actorId: user.id,
      action: 'SUB_USER_INVITE_DECLINED',
      targetUserId: user.id,
      targetType: 'USER',
      targetId: user.id,
      metadata: { email: user.email }
    });
    return { email: user.email, name: user.name };
  }
}
