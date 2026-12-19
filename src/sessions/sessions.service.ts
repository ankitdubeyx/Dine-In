import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  StaffRole,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { mergeRestaurantSettings } from '../restaurants/restaurant-settings.types';
import { RestaurantsService } from '../restaurants/restaurants.service';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly realtime: RealtimeService,
    private readonly restaurantsService: RestaurantsService,
  ) {}

  generateSessionToken(): string {
    return randomBytes(24).toString('base64url');
  }

  async resolveTableByNumber(slug: string, rawTableNumber: string) {
    const cleaned = rawTableNumber.trim();
    if (!cleaned) {
      throw new BadRequestException('Table number is required');
    }

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: { id: true, slug: true, name: true },
    });
    if (!restaurant) {
      throw new NotFoundException(`Restaurant '${slug}' not found`);
    }

    const normalizedNum = cleaned.toUpperCase();
    const candidates = normalizedNum.startsWith('T')
      ? [cleaned, normalizedNum, normalizedNum.slice(1)]
      : [cleaned, `T${cleaned}`, `t${cleaned}`];

    const table = await this.prisma.table.findFirst({
      where: {
        restaurantId: restaurant.id,
        isActive: true,
        number: { in: [...new Set(candidates)] },
      },
      select: { id: true, number: true, name: true, qrToken: true },
    });

    if (!table) {
      throw new NotFoundException(`Table '${cleaned}' not found`);
    }

    return {
      restaurantSlug: restaurant.slug,
      tableNumber: table.number,
      tableName: table.name,
      qrToken: table.qrToken,
    };
  }

  async handleQrScan(slug: string, qrToken: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
    });

    if (!restaurant) {
      throw new NotFoundException(`Restaurant '${slug}' not found`);
    }

    const table = await this.prisma.table.findFirst({
      where: {
        restaurantId: restaurant.id,
        qrToken,
        isActive: true,
      },
    });

    if (!table) {
      throw new NotFoundException('Invalid or inactive table QR code');
    }

    const settings = mergeRestaurantSettings(restaurant.settings);
    let session: TableSession | null = null;
    let newlyCreated = false;

    if (table.currentSessionId) {
      const existing = await this.prisma.tableSession.findUnique({
        where: { id: table.currentSessionId },
      });
      if (existing && existing.status !== TableSessionStatus.closed) {
        session = existing;
      }
    }

    if (!session && settings.sessionOpenMode === 'first_scan_pending') {
      const created = await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM tables WHERE id = ${table.id}::uuid FOR UPDATE`;
        }

        const freshTable = await tx.table.findUnique({
          where: { id: table.id },
          include: { currentSession: true },
        });

        if (
          freshTable?.currentSession &&
          freshTable.currentSession.status !== TableSessionStatus.closed
        ) {
          return { session: freshTable.currentSession, created: false };
        }

        const newSession = await tx.tableSession.create({
          data: {
            restaurantId: restaurant.id,
            tableId: table.id,
            status: TableSessionStatus.pending,
            sessionToken: this.generateSessionToken(),
          },
        });

        await tx.table.update({
          where: { id: table.id },
          data: { currentSessionId: newSession.id },
        });

        return { session: newSession, created: true };
      });

      session = created.session;
      newlyCreated = created.created;
    }

    if (newlyCreated && session) {
      this.realtime.emitToStaff(restaurant.id, 'table.status_changed', {
        tableId: table.id,
        tableNumber: table.number,
        sessionId: session.id,
        liveStatus: 'pending_session',
      });
      this.realtime.emitToStaff(restaurant.id, 'session.updated', {
        sessionId: session.id,
        tableId: table.id,
        status: session.status,
      });
    }

    const canOrder =
      session !== null &&
      (session.status === TableSessionStatus.pending ||
        session.status === TableSessionStatus.active) &&
      restaurant.isOpen &&
      restaurant.acceptingOrders;

    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        logoUrl: restaurant.logoUrl,
        fssaiNumber: restaurant.fssaiNumber,
        isOpen: restaurant.isOpen,
        acceptingOrders: restaurant.acceptingOrders,
        currentlyWithinTimings: true,
        googleReviewUrl: settings.googleReviewUrl,
      },
      table: {
        id: table.id,
        number: table.number,
        name: table.name,
        capacity: table.capacity,
      },
      session: session
        ? {
            id: session.id,
            status: session.status,
            sessionToken: session.sessionToken,
            openedAt: session.openedAt,
            canOrder,
          }
        : null,
      message:
        session === null
          ? 'Please ask a staff member to open your table'
          : undefined,
    };
  }

  async openTableSession(
    restaurantId: string,
    actorId: string,
    tableId: string,
    notes?: string,
  ) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, restaurantId, isActive: true },
      include: { currentSession: true },
    });

    if (!table) {
      throw new NotFoundException('Active table not found');
    }

    if (
      table.currentSession &&
      table.currentSession.status !== TableSessionStatus.closed
    ) {
      throw new ConflictException('Table already has an open session');
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const created = await tx.tableSession.create({
        data: {
          restaurantId,
          tableId: table.id,
          status: TableSessionStatus.active,
          sessionToken: this.generateSessionToken(),
          notes: notes?.trim() || null,
        },
      });

      await tx.table.update({
        where: { id: table.id },
        data: { currentSessionId: created.id },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'session.open',
          entity: 'table_session',
          entityId: created.id,
          after: { tableId: table.id, tableNumber: table.number, status: 'active' },
        },
        tx,
      );

      return created;
    });

    this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
      tableId: table.id,
      tableNumber: table.number,
      sessionId: session.id,
      liveStatus: 'occupied',
    });

    return session;
  }

  async closeSession(
    restaurantId: string,
    actorId: string,
    actorRole: StaffRole,
    sessionId: string,
    force: boolean = false,
  ) {
    const session = await this.prisma.tableSession.findFirst({
      where: { id: sessionId, restaurantId },
      include: {
        attachedTables: true,
        orders: { select: { id: true, status: true } },
      },
    });

    if (!session) {
      throw new NotFoundException('Table session not found');
    }

    if (session.status === TableSessionStatus.closed) {
      return session;
    }

    const hasUnpaidActiveOrders = session.orders.some(
      (o) =>
        o.status !== OrderStatus.rejected && o.status !== OrderStatus.cancelled,
    );

    const canCloseWithoutForce =
      session.status === TableSessionStatus.paid || !hasUnpaidActiveOrders;

    if (!canCloseWithoutForce) {
      const isSenior =
        actorRole === StaffRole.owner || actorRole === StaffRole.manager;
      if (!force || !isSenior) {
        throw new BadRequestException(
          'Cannot close session with unpaid active orders; mark bill paid first or use manager/owner force override',
        );
      }
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { settings: true },
    });
    const settings = mergeRestaurantSettings(restaurant.settings);

    const closedAt = new Date();
    const closed = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.tableSession.update({
        where: { id: sessionId },
        data: {
          status: TableSessionStatus.closed,
          closedAt,
        },
      });

      if (settings.rotateTokenOnClose) {
        for (const attached of session.attachedTables) {
          await tx.table.update({
            where: { id: attached.id },
            data: {
              currentSessionId: null,
              qrToken: randomBytes(24).toString('base64url'),
            },
          });
        }
      } else {
        await tx.table.updateMany({
          where: { currentSessionId: sessionId },
          data: { currentSessionId: null },
        });
      }

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: force ? 'session.force_close' : 'session.close',
          entity: 'table_session',
          entityId: sessionId,
          before: { status: session.status },
          after: {
            status: TableSessionStatus.closed,
            rotatedQrTokens: settings.rotateTokenOnClose,
          },
        },
        tx,
      );

      return updated;
    });

    for (const attached of session.attachedTables) {
      this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
        tableId: attached.id,
        tableNumber: attached.number,
        sessionId: null,
        liveStatus: 'free',
      });
    }
    this.realtime.emitToStaff(restaurantId, 'session.updated', {
      sessionId,
      status: TableSessionStatus.closed,
    });
    this.realtime.emitToSession(sessionId, 'session.updated', {
      sessionId,
      status: TableSessionStatus.closed,
    });

    return closed;
  }

  async moveSession(
    restaurantId: string,
    actorId: string,
    fromTableId: string,
    targetTableId: string,
  ) {
    if (fromTableId === targetTableId) {
      throw new BadRequestException('Source and target tables must be different');
    }

    const [fromTable, targetTable] = await Promise.all([
      this.prisma.table.findFirst({
        where: { id: fromTableId, restaurantId },
        include: { currentSession: true },
      }),
      this.prisma.table.findFirst({
        where: { id: targetTableId, restaurantId, isActive: true },
        include: { currentSession: true },
      }),
    ]);

    if (!fromTable) {
      throw new NotFoundException('Source table not found');
    }
    if (!targetTable) {
      throw new NotFoundException('Active target table not found');
    }

    const session = fromTable.currentSession;
    if (!session || session.status === TableSessionStatus.closed) {
      throw new BadRequestException('Source table has no open session to move');
    }

    if (
      targetTable.currentSession &&
      targetTable.currentSession.status !== TableSessionStatus.closed
    ) {
      throw new ConflictException('Target table already has an open session');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.table.update({
        where: { id: fromTableId },
        data: { currentSessionId: null },
      });

      await tx.table.update({
        where: { id: targetTableId },
        data: { currentSessionId: session.id },
      });

      if (session.tableId === fromTableId) {
        await tx.tableSession.update({
          where: { id: session.id },
          data: { tableId: targetTableId },
        });
      }

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'session.move',
          entity: 'table_session',
          entityId: session.id,
          before: { tableId: fromTableId, tableNumber: fromTable.number },
          after: { tableId: targetTableId, tableNumber: targetTable.number },
        },
        tx,
      );
    });

    this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
      tableId: fromTableId,
      sessionId: null,
      liveStatus: 'free',
    });
    this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
      tableId: targetTableId,
      sessionId: session.id,
      liveStatus:
        session.status === TableSessionStatus.pending
          ? 'pending_session'
          : 'occupied',
    });
    this.realtime.emitToSession(session.id, 'session.updated', {
      sessionId: session.id,
      movedToTableNumber: targetTable.number,
    });

    return {
      sessionId: session.id,
      fromTableId,
      targetTableId,
    };
  }

  async mergeTables(
    restaurantId: string,
    actorId: string,
    sourceTableIdsInput: string | string[],
    targetSessionId: string,
  ) {
    const sourceTableIds = [
      ...new Set(
        Array.isArray(sourceTableIdsInput)
          ? sourceTableIdsInput
          : [sourceTableIdsInput],
      ),
    ];

    if (sourceTableIds.length === 0) {
      throw new BadRequestException(
        'Provide at least one source table ID to merge',
      );
    }

    const [sourceTables, targetSession] = await Promise.all([
      this.prisma.table.findMany({
        where: { id: { in: sourceTableIds }, restaurantId, isActive: true },
        include: { currentSession: true },
      }),
      this.prisma.tableSession.findFirst({
        where: { id: targetSessionId, restaurantId },
        include: { orders: { select: { roundNumber: true } } },
      }),
    ]);

    if (sourceTables.length !== sourceTableIds.length) {
      throw new NotFoundException('Active source table not found');
    }
    if (!targetSession || targetSession.status === TableSessionStatus.closed) {
      throw new NotFoundException('Open target session not found');
    }

    if (
      targetSession.status === TableSessionStatus.paid ||
      targetSession.status === TableSessionStatus.bill_requested
    ) {
      throw new BadRequestException(
        'Cannot merge tables into a session that is already billed or paid',
      );
    }

    const tablesToMerge = sourceTables.filter(
      (t) => t.currentSessionId !== targetSessionId,
    );

    if (tablesToMerge.length === 0) {
      return {
        sourceTableId: sourceTableIds[0],
        sourceTableIds,
        targetSessionId,
        movedOrdersCount: 0,
      };
    }

    for (const sourceTable of tablesToMerge) {
      const sourceSession =
        sourceTable.currentSession &&
        sourceTable.currentSession.status !== TableSessionStatus.closed
          ? sourceTable.currentSession
          : null;

      if (
        sourceSession &&
        (sourceSession.status === TableSessionStatus.paid ||
          sourceSession.status === TableSessionStatus.bill_requested)
      ) {
        throw new BadRequestException(
          'Cannot merge a source table whose session is already billed or paid',
        );
      }
    }

    const movedOrdersCount = await this.prisma.$transaction(async (tx) => {
      let moved = 0;
      let nextRound =
        targetSession.orders.reduce(
          (max, o) => Math.max(max, o.roundNumber),
          0,
        ) + 1;
      let promoteTargetToActive = false;
      const mergedSourceSessionIds: string[] = [];

      for (const sourceTable of tablesToMerge) {
        const sourceSession =
          sourceTable.currentSession &&
          sourceTable.currentSession.status !== TableSessionStatus.closed
            ? sourceTable.currentSession
            : null;

        if (sourceSession) {
          mergedSourceSessionIds.push(sourceSession.id);
          const sourceOrders = await tx.order.findMany({
            where: { sessionId: sourceSession.id },
            orderBy: [{ roundNumber: 'asc' }],
          });

          for (const order of sourceOrders) {
            if (
              order.status === OrderStatus.accepted ||
              order.status === OrderStatus.preparing ||
              order.status === OrderStatus.served
            ) {
              promoteTargetToActive = true;
            }
            await tx.order.update({
              where: { id: order.id },
              data: {
                sessionId: targetSessionId,
                roundNumber: nextRound,
              },
            });
            nextRound += 1;
            moved += 1;
          }

          await tx.tableSession.update({
            where: { id: sourceSession.id },
            data: {
              status: TableSessionStatus.closed,
              closedAt: new Date(),
            },
          });
        }

        await tx.table.update({
          where: { id: sourceTable.id },
          data: { currentSessionId: targetSessionId },
        });
      }

      if (
        promoteTargetToActive &&
        targetSession.status === TableSessionStatus.pending
      ) {
        await tx.tableSession.update({
          where: { id: targetSessionId },
          data: { status: TableSessionStatus.active },
        });
      }

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'table.merge',
          entity: 'table_session',
          entityId: targetSessionId,
          after: {
            sourceTableIds: tablesToMerge.map((t) => t.id),
            sourceSessionIds: mergedSourceSessionIds,
            movedOrdersCount: moved,
          },
        },
        tx,
      );

      return moved;
    });

    for (const sourceTable of tablesToMerge) {
      this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
        tableId: sourceTable.id,
        sessionId: targetSessionId,
        liveStatus: 'occupied',
      });
    }
    this.realtime.emitToStaff(restaurantId, 'session.updated', {
      sessionId: targetSessionId,
      mergedTableIds: tablesToMerge.map((t) => t.id),
    });

    return {
      sourceTableId: sourceTableIds[0],
      sourceTableIds,
      targetSessionId,
      movedOrdersCount,
    };
  }
}
