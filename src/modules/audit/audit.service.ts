import { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";

export interface RecordAuditInput {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

type PrismaLike = Pick<PrismaClient, "auditEvent"> | Prisma.TransactionClient;

export class AuditService {
  constructor(private readonly db: PrismaLike = defaultPrisma) {}

  async record(input: RecordAuditInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.db;
    return client.auditEvent.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }
}

export const auditService = new AuditService();
