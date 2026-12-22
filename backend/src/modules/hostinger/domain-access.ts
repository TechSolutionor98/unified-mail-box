import { prisma } from '../../db';
import { DomainAssignmentService, normalizeDomain } from '../admin/domain-assignment.service';

/** Pending requests permit viewing and verifying DNS instructions. Changes require an assignment. */
export async function requireDomainAccess(
  userId: string, role: string, domainInput: string, allowPendingRequest = false
): Promise<string> {
  const domain = normalizeDomain(domainInput);
  if (await DomainAssignmentService.canUseDomain(userId, role, domain)) return domain;
  if (allowPendingRequest) {
    const requests = await prisma.domainRequest.count({
      where: { userId, domain, status: { notIn: ['DELETED', 'REJECTED'] } }
    });
    if (requests > 0) return domain;
  }
  throw Object.assign(new Error(`You do not have permission to manage ${domain}.`), { statusCode: 403 });
}
