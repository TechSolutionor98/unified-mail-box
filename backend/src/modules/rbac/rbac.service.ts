import { prisma, Role } from '../../db';

export class RbacService {
  private static permissionCache = new Map<Role, Set<string>>();
  private static cacheExpiry = 0;
  private static CACHE_TTL_MS = 60000;

  public static async hasPermission(role: Role, permissionName: string): Promise<boolean> {
    if (role === Role.SUPER_ADMIN) {
      return true;
    }

    const permissions = await this.getPermissionsForRole(role);
    return permissions.has(permissionName);
  }

  public static async getPermissionsForRole(role: Role): Promise<Set<string>> {
    const now = Date.now();
    if (this.permissionCache.has(role) && now < this.cacheExpiry) {
      return this.permissionCache.get(role)!;
    }

    const rolePermissions = await prisma.rolePermission.findMany({
      where: { role },
      include: { permission: true }
    });

    const permSet = new Set<string>();
    for (const rp of rolePermissions) {
      permSet.add(rp.permission.name);
    }

    this.permissionCache.set(role, permSet);
    this.cacheExpiry = now + this.CACHE_TTL_MS;

    return permSet;
  }

  public static invalidateCache(): void {
    this.permissionCache.clear();
    this.cacheExpiry = 0;
  }
}
