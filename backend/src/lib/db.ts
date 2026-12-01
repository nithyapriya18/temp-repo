import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export async function audit(businessId: string, byUserId: string, action: string, detail: string) {
  await prisma.auditEvent.create({ data: { businessId, byUserId, action, detail } });
}
