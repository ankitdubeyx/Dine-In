import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TableSessionStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import { mergeRestaurantSettings } from '../restaurants/restaurant-settings.types';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PrivacyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrivacyService.name);
  private intervalHandle: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly auditService: AuditService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    if (nodeEnv === 'test') {
      return;
    }

    this.intervalHandle = setInterval(() => {
      void this.anonymizeExpiredPhones().catch((err: unknown) => {
        this.logger.warn(
          `DPDP scheduled anonymization failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, ONE_DAY_MS);
    this.intervalHandle.unref();
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  async anonymizeExpiredPhones(
    restaurantId?: string,
    actorId?: string,
    now: Date = new Date(),
  ) {
    const restaurants = await this.prisma.restaurant.findMany({
      where: restaurantId ? { id: restaurantId } : undefined,
      select: { id: true, settings: true },
    });

    let totalSessionsAnonymized = 0;
    let totalMessagesMasked = 0;

    for (const restaurant of restaurants) {
      const settings = mergeRestaurantSettings(restaurant.settings);
      const retentionDays = Math.max(1, settings.dpdp.retentionDays);
      const cutoff = new Date(now.getTime() - retentionDays * ONE_DAY_MS);

      const expiredSessions = await this.prisma.tableSession.findMany({
        where: {
          restaurantId: restaurant.id,
          customerPhone: { not: null },
          status: { in: [TableSessionStatus.paid, TableSessionStatus.closed] },
          openedAt: { lt: cutoff },
        },
        select: { id: true },
      });

      if (expiredSessions.length === 0) {
        continue;
      }

      const sessionIds = expiredSessions.map((s) => s.id);
      const result = await this.prisma.$transaction(async (tx) => {
        const updatedSessions = await tx.tableSession.updateMany({
          where: { id: { in: sessionIds } },
          data: {
            customerPhone: null,
            whatsappConsent: false,
            phoneDeletedAt: now,
          },
        });

        const updatedMessages = await tx.whatsappMessage.updateMany({
          where: {
            restaurantId: restaurant.id,
            bill: { sessionId: { in: sessionIds } },
            phone: { not: 'REDACTED' },
          },
          data: { phone: 'REDACTED' },
        });

        await this.auditService.log(
          {
            restaurantId: restaurant.id,
            actorId: actorId ?? null,
            action: 'dpdp.retention_anonymize',
            entity: 'table_session',
            entityId: restaurant.id,
            after: {
              retentionDays,
              sessionsAnonymized: updatedSessions.count,
              messagesMasked: updatedMessages.count,
            },
          },
          tx,
        );

        return {
          sessions: updatedSessions.count,
          messages: updatedMessages.count,
        };
      });

      totalSessionsAnonymized += result.sessions;
      totalMessagesMasked += result.messages;
    }

    return {
      sessionsAnonymized: totalSessionsAnonymized,
      messagesMasked: totalMessagesMasked,
      executedAt: now,
    };
  }
}
