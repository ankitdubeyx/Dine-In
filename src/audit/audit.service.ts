import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntryInput {
  restaurantId?: string | null;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(
    entry: AuditEntryInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: {
        restaurantId: entry.restaurantId ?? null,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        before:
          entry.before === undefined
            ? Prisma.DbNull
            : (entry.before as Prisma.InputJsonValue),
        after:
          entry.after === undefined
            ? Prisma.DbNull
            : (entry.after as Prisma.InputJsonValue),
      },
    });
  }
}
