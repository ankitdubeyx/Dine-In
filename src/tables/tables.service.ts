import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OrderStatus,
  Prisma,
  Table,
  TableSessionStatus,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTableDto, UpdateTableDto } from './dto/table.dto';
import { QrGeneratorService } from './qr-generator.service';

/**
 * Natural serial comparator for table numbers so "T2" precedes "T10"
 * and "2" precedes "10" instead of ASCII lexicographical order.
 */
export function compareTableNumbers(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

@Injectable()
export class TablesService {
  private readonly qrBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly auditService: AuditService,
    private readonly qrGenerator: QrGeneratorService,
  ) {
    this.qrBaseUrl = this.configService
      .get('QR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  generateQrToken(): string {
    return randomBytes(24).toString('base64url');
  }

  buildQrUrl(restaurantSlug: string, qrToken: string): string {
    return `${this.qrBaseUrl}/r/${restaurantSlug}/t/${qrToken}`;
  }

  async list(restaurantId: string) {
    const [restaurant, tables] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { slug: true },
      }),
      this.prisma.table.findMany({
        where: { restaurantId },
        orderBy: [{ number: 'asc' }],
        include: {
          currentSession: {
            select: {
              id: true,
              status: true,
              openedAt: true,
              orders: {
                select: { id: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    return [...tables]
      .sort((a, b) => compareTableNumbers(a.number, b.number))
      .map((table) =>
        this.serializeTable(table, restaurant.slug, table.currentSession),
      );
  }

  async create(restaurantId: string, actorId: string, dto: CreateTableDto) {
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { slug: true },
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const table = await tx.table.create({
          data: {
            restaurantId,
            number: dto.number.trim(),
            name: dto.name?.trim() || null,
            capacity: dto.capacity ?? 4,
            qrToken: this.generateQrToken(),
            isActive: true,
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'table.create',
            entity: 'table',
            entityId: table.id,
            after: {
              number: table.number,
              name: table.name,
              capacity: table.capacity,
            },
          },
          tx,
        );

        return table;
      });

      return this.serializeTable(created, restaurant.slug);
    } catch (err) {
      this.handleConflict(err);
    }
  }

  async update(
    restaurantId: string,
    actorId: string,
    tableId: string,
    dto: UpdateTableDto,
  ) {
    const [restaurant, existing] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { slug: true },
      }),
      this.prisma.table.findFirst({
        where: { id: tableId, restaurantId },
      }),
    ]);

    if (!existing) {
      throw new NotFoundException('Table not found');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.table.update({
          where: { id: tableId },
          data: {
            ...(dto.number !== undefined ? { number: dto.number.trim() } : {}),
            ...(dto.name !== undefined
              ? { name: dto.name ? dto.name.trim() : null }
              : {}),
            ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'table.update',
            entity: 'table',
            entityId: tableId,
            before: {
              number: existing.number,
              name: existing.name,
              capacity: existing.capacity,
              isActive: existing.isActive,
            },
            after: {
              number: saved.number,
              name: saved.name,
              capacity: saved.capacity,
              isActive: saved.isActive,
            },
          },
          tx,
        );

        return saved;
      });

      return this.serializeTable(updated, restaurant.slug);
    } catch (err) {
      this.handleConflict(err);
    }
  }

  async remove(restaurantId: string, actorId: string, tableId: string) {
    const existing = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId },
    });

    if (!existing) {
      throw new NotFoundException('Table not found');
    }

    if (existing.currentSessionId) {
      throw new BadRequestException(
        'Cannot delete a table with an active session; close the session first',
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.table.delete({ where: { id: tableId } });
        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'table.delete',
            entity: 'table',
            entityId: tableId,
            before: { number: existing.number, name: existing.name },
          },
          tx,
        );
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2003'
      ) {
        throw new BadRequestException(
          'Cannot delete a table with session history; deactivate it instead',
        );
      }
      throw err;
    }
  }

  async regenerateQr(restaurantId: string, actorId: string, tableId: string) {
    const [restaurant, existing] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { slug: true },
      }),
      this.prisma.table.findFirst({
        where: { id: tableId, restaurantId },
      }),
    ]);

    if (!existing) {
      throw new NotFoundException('Table not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.table.update({
        where: { id: tableId },
        data: { qrToken: this.generateQrToken() },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'table.regenerate_qr',
          entity: 'table',
          entityId: tableId,
        },
        tx,
      );

      return saved;
    });

    return this.serializeTable(updated, restaurant.slug);
  }

  async downloadTableQr(
    restaurantId: string,
    tableId: string,
    format: 'png' | 'pdf',
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const [restaurant, table] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { name: true, slug: true },
      }),
      this.prisma.table.findFirst({
        where: { id: tableId, restaurantId },
      }),
    ]);

    if (!table) {
      throw new NotFoundException('Table not found');
    }

    const qrUrl = this.buildQrUrl(restaurant.slug, table.qrToken);
    const safeNum = table.number.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (format === 'pdf') {
      const buffer = await this.qrGenerator.toSingleTablePdf({
        restaurantName: restaurant.name,
        tableNumber: table.number,
        tableName: table.name,
        qrUrl,
      });
      return {
        buffer,
        contentType: 'application/pdf',
        filename: `table-${safeNum}-qr.pdf`,
      };
    }

    const buffer = await this.qrGenerator.toPngBuffer(qrUrl);
    return {
      buffer,
      contentType: 'image/png',
      filename: `table-${safeNum}-qr.png`,
    };
  }

  async downloadQrSheetPdf(
    restaurantId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const [restaurant, tables] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { name: true, slug: true },
      }),
      this.prisma.table.findMany({
        where: { restaurantId, isActive: true },
        orderBy: [{ number: 'asc' }],
      }),
    ]);

    if (tables.length === 0) {
      throw new BadRequestException('No active tables found to generate QR sheet');
    }

    const sortedTables = [...tables].sort((a, b) =>
      compareTableNumbers(a.number, b.number),
    );

    const buffer = await this.qrGenerator.toPrintableSheetPdf(
      sortedTables.map((t) => ({
        restaurantName: restaurant.name,
        tableNumber: t.number,
        tableName: t.name,
        qrUrl: this.buildQrUrl(restaurant.slug, t.qrToken),
      })),
    );

    return {
      buffer,
      filename: `${restaurant.slug}-tables-qr-sheet.pdf`,
    };
  }

  private serializeTable(
    table: Table,
    restaurantSlug: string,
    currentSession?: {
      id: string;
      status: TableSessionStatus;
      openedAt: Date;
      orders: Array<{ id: string; status: OrderStatus }>;
    } | null,
  ) {
    const liveStatus = this.computeLiveStatus(currentSession);
    return {
      id: table.id,
      restaurantId: table.restaurantId,
      number: table.number,
      name: table.name,
      capacity: table.capacity,
      qrToken: table.qrToken,
      qrUrl: this.buildQrUrl(restaurantSlug, table.qrToken),
      isActive: table.isActive,
      currentSessionId: table.currentSessionId,
      liveStatus,
      currentSession: currentSession
        ? {
            id: currentSession.id,
            status: currentSession.status,
            openedAt: currentSession.openedAt,
            pendingOrdersCount: currentSession.orders.filter(
              (o) => o.status === OrderStatus.placed,
            ).length,
          }
        : null,
      createdAt: table.createdAt,
      updatedAt: table.updatedAt,
    };
  }

  private computeLiveStatus(
    session?: {
      status: TableSessionStatus;
      orders: Array<{ status: OrderStatus }>;
    } | null,
  ):
    | 'free'
    | 'pending_session'
    | 'pending_orders'
    | 'occupied'
    | 'bill_requested'
    | 'paid' {
    if (!session || session.status === TableSessionStatus.closed) {
      return 'free';
    }
    if (session.status === TableSessionStatus.paid) {
      return 'paid';
    }
    if (session.status === TableSessionStatus.bill_requested) {
      return 'bill_requested';
    }
    if (session.orders.some((o) => o.status === OrderStatus.placed)) {
      return 'pending_orders';
    }
    if (session.status === TableSessionStatus.pending) {
      return 'pending_session';
    }
    return 'occupied';
  }

  private handleConflict(err: unknown): never {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new ConflictException(
        'A table with that number already exists in this restaurant',
      );
    }
    throw err;
  }
}
