import crypto from 'node:crypto';
import { prisma } from '../../db';

const USER_NOTIFICATIONS_PREFIX = 'user_notifications:';
const MAX_USER_NOTIFICATIONS = 50;

export type UserNotificationType = 'DNS_RECORDS_SENT' | 'DOMAIN_APPROVED' | 'DOMAIN_REJECTED' | 'DOMAIN_TRANSFER_COMPLETED';

export interface UserNotificationItem {
  id: string;
  type: UserNotificationType;
  title: string;
  message: string;
  domain: string;
  recordCount?: number;
  emailSent?: boolean;
  isRead: boolean;
  createdAt: string;
}

/** Manages in-app website notifications shown to regular users in their dashboard bell & banners. */
export class UserNotificationService {
  private static key(userId: string) {
    return `${USER_NOTIFICATIONS_PREFIX}${userId}`;
  }

  private static async readList(userId: string): Promise<UserNotificationItem[]> {
    const row = await prisma.systemSetting.findUnique({ where: { key: this.key(userId) } });
    return Array.isArray(row?.value) ? (row!.value as unknown as UserNotificationItem[]) : [];
  }

  private static async writeList(userId: string, items: UserNotificationItem[]): Promise<void> {
    const trimmed = items.slice(0, MAX_USER_NOTIFICATIONS);
    await prisma.systemSetting.upsert({
      where: { key: this.key(userId) },
      create: { key: this.key(userId), value: trimmed as any },
      update: { value: trimmed as any }
    });
  }

  public static async listForUser(userId: string) {
    const notifications = await this.readList(userId);
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return { unreadCount, notifications };
  }

  public static async pushForUser(
    userId: string,
    payload: {
      type: UserNotificationType;
      title: string;
      message: string;
      domain: string;
      recordCount?: number;
      emailSent?: boolean;
    }
  ): Promise<UserNotificationItem> {
    const item: UserNotificationItem = {
      id: crypto.randomUUID(),
      type: payload.type,
      title: payload.title,
      message: payload.message,
      domain: payload.domain.trim().toLowerCase(),
      recordCount: payload.recordCount,
      emailSent: payload.emailSent,
      isRead: false,
      createdAt: new Date().toISOString()
    };

    const existing = await this.readList(userId);
    await this.writeList(userId, [item, ...existing]);
    return item;
  }

  public static async markRead(userId: string, notificationId: string) {
    const existing = await this.readList(userId);
    const updated = existing.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n));
    await this.writeList(userId, updated);
    return { unreadCount: updated.filter((n) => !n.isRead).length };
  }

  public static async markAllRead(userId: string) {
    const existing = await this.readList(userId);
    const updated = existing.map((n) => ({ ...n, isRead: true }));
    await this.writeList(userId, updated);
    return { unreadCount: 0 };
  }
}
