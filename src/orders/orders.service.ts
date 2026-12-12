import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Order,
  OrderItem,
  OrderPlacedBy,
  OrderStatus,
  Prisma,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { paiseToRupees } from '../common/utils/money.util';
import { isWithinIstTimeWindow } from '../common/utils/time.util';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { mergeRestaurantSettings } from '../restaurants/restaurant-settings.types';
import { RestaurantsService } from '../restaurants/restaurants.service';
import type {
  ListOrdersQueryDto,
  OrderItemInputDto,
  PlaceOrderDto,
  StaffCreateOrderDto,
} from './dto/order.dto';
import { formatOrderKot } from './kot-formatter';
import { assertValidOrderTransition } from './order-transitions';

type OrderWithItems = Order & { items: OrderItem[] };

interface ResolvedOrderLine {
  menuItemId: string;
  itemName: string;
  variantName: string | null;
  addonNames: string[];
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  gstRate: number;
  spiceLevel: string | null;
  notes: string | null;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly realtime: RealtimeService,
    private readonly restaurantsService: RestaurantsService,
  ) {}

  async placeCustomerOrder(
    session: TableSession,
    dto: PlaceOrderDto,
    idempotencyKey: string,
    now: Date = new Date(),
  ) {
    const trimmedKey = idempotencyKey?.trim();
    if (!trimmedKey || trimmedKey.length > 128) {
      throw new BadRequestException(
        'Idempotency-Key header is required (1-128 characters)',
      );
    }

    const existingReplay = await this.prisma.order.findFirst({
      where: { sessionId: session.id, idempotencyKey: trimmedKey },
      include: { items: true },
    });
    if (existingReplay) {
      return this.serializeOrder(existingReplay);
    }

    if (
      session.status !== TableSessionStatus.pending &&
      session.status !== TableSessionStatus.active
    ) {
      throw new BadRequestException(
        `Cannot place orders while session status is '${session.status}'`,
      );
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: session.restaurantId },
    });
    const settings = mergeRestaurantSettings(restaurant.settings);

    if (!restaurant.isOpen || !restaurant.acceptingOrders) {
      throw new BadRequestException(
        'Restaurant is currently closed or not accepting online table orders',
      );
    }

    if (!this.restaurantsService.isWithinOperatingHours(settings, now)) {
      throw new BadRequestException(
        'Restaurant is currently outside operating hours',
      );
    }

    const resolvedLines = await this.resolveAndPriceOrderItems(
      restaurant.id,
      settings.defaultGstRate,
      dto.items,
      now,
    );

    const created = await this.persistOrderWithIdempotency({
      restaurantId: restaurant.id,
      sessionId: session.id,
      status: OrderStatus.placed,
      placedBy: OrderPlacedBy.customer,
      placedByStaffId: null,
      acceptedByStaffId: null,
      notes: dto.notes?.trim() || null,
      idempotencyKey: trimmedKey,
      lines: resolvedLines,
    });

    const table = await this.prisma.table.findUnique({
      where: { id: session.tableId },
      select: { number: true },
    });

    const serialized = this.serializeOrder(created);

    this.realtime.emitToStaff(restaurant.id, 'order.placed', {
      alertSound: true,
      orderId: created.id,
      sessionId: session.id,
      tableId: session.tableId,
      tableNumber: table?.number ?? null,
      roundNumber: created.roundNumber,
      placedBy: OrderPlacedBy.customer,
      itemCount: resolvedLines.reduce((sum, l) => sum + l.quantity, 0),
      total: serialized.subtotal,
    });
    this.realtime.emitToStaff(restaurant.id, 'table.status_changed', {
      tableId: session.tableId,
      sessionId: session.id,
      liveStatus: 'pending_orders',
    });
    this.realtime.emitToSession(session.id, 'order.placed', {
      orderId: created.id,
      roundNumber: created.roundNumber,
      status: created.status,
    });

    return serialized;
  }

  async placeStaffOrder(
    actor: AuthenticatedStaff,
    dto: StaffCreateOrderDto,
    idempotencyKey?: string,
    now: Date = new Date(),
  ) {
    const trimmedKey = idempotencyKey?.trim() || null;
    if (trimmedKey && trimmedKey.length > 128) {
      throw new BadRequestException('Idempotency-Key must be <= 128 characters');
    }

    if (trimmedKey) {
      const existingReplay = await this.prisma.order.findFirst({
        where: { sessionId: dto.sessionId, idempotencyKey: trimmedKey },
        include: { items: true },
      });
      if (existingReplay) {
        return this.serializeOrder(existingReplay);
      }
    }

    const session = await this.prisma.tableSession.findFirst({
      where: { id: dto.sessionId, restaurantId: actor.restaurantId },
    });
    if (!session) {
      throw new NotFoundException('Table session not found');
    }

    if (
      session.status !== TableSessionStatus.pending &&
      session.status !== TableSessionStatus.active
    ) {
      throw new BadRequestException(
        `Cannot place orders while session status is '${session.status}'`,
      );
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: actor.restaurantId },
    });
    const settings = mergeRestaurantSettings(restaurant.settings);

    const resolvedLines = await this.resolveAndPriceOrderItems(
      restaurant.id,
      settings.defaultGstRate,
      dto.items,
      now,
    );

    const autoAccept = dto.autoAccept ?? true;
    const status = autoAccept ? OrderStatus.accepted : OrderStatus.placed;

    const created = await this.persistOrderWithIdempotency({
      restaurantId: restaurant.id,
      sessionId: session.id,
      status,
      placedBy: OrderPlacedBy.staff,
      placedByStaffId: actor.id,
      acceptedByStaffId: autoAccept ? actor.id : null,
      notes: dto.notes?.trim() || null,
      idempotencyKey: trimmedKey,
      lines: resolvedLines,
      activatePendingSession: autoAccept && session.status === TableSessionStatus.pending,
    });

    await this.auditService.log({
      restaurantId: actor.restaurantId,
      actorId: actor.id,
      action: 'order.staff_create',
      entity: 'order',
      entityId: created.id,
      after: {
        sessionId: session.id,
        status: created.status,
        subtotalPaise: created.subtotalPaise,
      },
    });

    const table = await this.prisma.table.findUnique({
      where: { id: session.tableId },
      select: { number: true },
    });

    const serialized = this.serializeOrder(created);

    this.realtime.emitToStaff(restaurant.id, 'order.placed', {
      alertSound: false,
      orderId: created.id,
      sessionId: session.id,
      tableId: session.tableId,
      tableNumber: table?.number ?? null,
      roundNumber: created.roundNumber,
      placedBy: OrderPlacedBy.staff,
      status: created.status,
    });
    this.realtime.emitToSession(session.id, 'order.placed', {
      orderId: created.id,
      roundNumber: created.roundNumber,
      status: created.status,
    });

    return serialized;
  }

  async listSessionOrders(sessionId: string) {
    const orders = await this.prisma.order.findMany({
      where: { sessionId },
      orderBy: [{ roundNumber: 'asc' }],
      include: { items: { orderBy: [{ createdAt: 'asc' }] } },
    });

    return orders.map((o) => this.serializeOrder(o));
  }

  async listStaffOrders(
    restaurantId: string,
    query: ListOrdersQueryDto,
    includePricing = true,
  ) {
    const orders = await this.prisma.order.findMany({
      where: {
        restaurantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.sessionId ? { sessionId: query.sessionId } : {}),
        ...(query.placedBy ? { placedBy: query.placedBy } : {}),
        ...(query.tableId ? { session: { tableId: query.tableId } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        items: { orderBy: [{ createdAt: 'asc' }] },
        session: {
          select: {
            tableId: true,
            primaryTable: { select: { number: true, name: true } },
          },
        },
      },
    });

    return orders.map((o) => ({
      ...this.serializeOrder(o, includePricing),
      tableId: o.session.tableId,
      tableNumber: o.session.primaryTable.number,
    }));
  }

  async acceptOrder(restaurantId: string, actorId: string, orderId: string) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true, session: true },
    });
    if (!existing) {
      throw new NotFoundException('Order not found');
    }

    assertValidOrderTransition(existing.status, OrderStatus.accepted);

    if (
      existing.session.status === TableSessionStatus.paid ||
      existing.session.status === TableSessionStatus.closed
    ) {
      throw new BadRequestException(
        `Cannot accept order on a '${existing.session.status}' session`,
      );
    }

    const sessionActivated =
      existing.session.status === TableSessionStatus.pending;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.accepted,
          acceptedByStaffId: actorId,
        },
        include: { items: true },
      });

      if (sessionActivated) {
        await tx.tableSession.update({
          where: { id: existing.sessionId },
          data: { status: TableSessionStatus.active },
        });
      }

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'order.accept',
          entity: 'order',
          entityId: orderId,
          before: { status: existing.status },
          after: { status: OrderStatus.accepted, sessionActivated },
        },
        tx,
      );

      return saved;
    });

    this.realtime.emitToStaff(restaurantId, 'order.status_changed', {
      orderId,
      sessionId: existing.sessionId,
      status: OrderStatus.accepted,
    });
    this.realtime.emitToSession(existing.sessionId, 'order.status_changed', {
      orderId,
      status: OrderStatus.accepted,
    });

    if (sessionActivated) {
      this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
        tableId: existing.session.tableId,
        sessionId: existing.sessionId,
        liveStatus: 'occupied',
      });
      this.realtime.emitToSession(existing.sessionId, 'session.updated', {
        sessionId: existing.sessionId,
        status: TableSessionStatus.active,
      });
    }

    return this.serializeOrder(updated);
  }

  async rejectOrder(
    restaurantId: string,
    actorId: string,
    orderId: string,
    reason: string,
  ) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('Order not found');
    }

    assertValidOrderTransition(existing.status, OrderStatus.rejected);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.rejected,
          rejectionReason: reason.trim(),
        },
        include: { items: true },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'order.reject',
          entity: 'order',
          entityId: orderId,
          before: { status: existing.status },
          after: { status: OrderStatus.rejected, reason: reason.trim() },
        },
        tx,
      );

      return saved;
    });

    this.realtime.emitToStaff(restaurantId, 'order.status_changed', {
      orderId,
      sessionId: existing.sessionId,
      status: OrderStatus.rejected,
      reason: reason.trim(),
    });
    this.realtime.emitToSession(existing.sessionId, 'order.status_changed', {
      orderId,
      status: OrderStatus.rejected,
      reason: reason.trim(),
    });

    return this.serializeOrder(updated);
  }

  async updateStatus(
    restaurantId: string,
    actorId: string,
    orderId: string,
    nextStatus: typeof OrderStatus.preparing | typeof OrderStatus.served,
  ) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('Order not found');
    }

    assertValidOrderTransition(existing.status, nextStatus);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.order.update({
        where: { id: orderId },
        data: { status: nextStatus },
        include: { items: true },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'order.status_update',
          entity: 'order',
          entityId: orderId,
          before: { status: existing.status },
          after: { status: nextStatus },
        },
        tx,
      );

      return saved;
    });

    this.realtime.emitToStaff(restaurantId, 'order.status_changed', {
      orderId,
      sessionId: existing.sessionId,
      status: nextStatus,
    });
    this.realtime.emitToSession(existing.sessionId, 'order.status_changed', {
      orderId,
      status: nextStatus,
    });

    return this.serializeOrder(updated);
  }

  async cancelOrder(
    restaurantId: string,
    actorId: string,
    orderId: string,
    reason?: string,
  ) {
    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('Order not found');
    }

    assertValidOrderTransition(existing.status, OrderStatus.cancelled);

    const trimmedReason = reason?.trim() || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.cancelled,
          rejectionReason: trimmedReason,
        },
        include: { items: true },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'order.cancel',
          entity: 'order',
          entityId: orderId,
          before: { status: existing.status },
          after: { status: OrderStatus.cancelled, reason: trimmedReason },
        },
        tx,
      );

      return saved;
    });

    this.realtime.emitToStaff(restaurantId, 'order.status_changed', {
      orderId,
      sessionId: existing.sessionId,
      status: OrderStatus.cancelled,
      reason: trimmedReason,
    });
    this.realtime.emitToSession(existing.sessionId, 'order.status_changed', {
      orderId,
      status: OrderStatus.cancelled,
      reason: trimmedReason,
    });

    return this.serializeOrder(updated);
  }

  async getOrderKot(restaurantId: string, orderId: string): Promise<string> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, restaurantId },
      include: {
        items: { orderBy: [{ createdAt: 'asc' }] },
        restaurant: { select: { name: true } },
        session: {
          include: {
            primaryTable: { select: { number: true } },
            attachedTables: { select: { number: true } },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    const tableNumbers =
      order.session.attachedTables.length > 0
        ? order.session.attachedTables.map((t) => t.number).join(' + ')
        : order.session.primaryTable.number;

    return formatOrderKot({
      restaurantName: order.restaurant.name,
      tableLabel: tableNumbers,
      roundNumber: order.roundNumber,
      placedBy: order.placedBy,
      createdAt: order.createdAt,
      notes: order.notes,
      items: order.items,
    });
  }

  private async resolveAndPriceOrderItems(
    restaurantId: string,
    defaultGstRate: number,
    inputs: OrderItemInputDto[],
    now: Date,
  ): Promise<ResolvedOrderLine[]> {
    const uniqueItemIds = [...new Set(inputs.map((i) => i.menuItemId))];
    const dbItems = await this.prisma.menuItem.findMany({
      where: { id: { in: uniqueItemIds }, restaurantId },
      include: {
        category: true,
        variants: true,
        addons: true,
      },
    });

    const itemMap = new Map(dbItems.map((item) => [item.id, item]));
    const resolved: ResolvedOrderLine[] = [];

    for (const input of inputs) {
      const item = itemMap.get(input.menuItemId);
      if (!item) {
        throw new BadRequestException(
          `Menu item '${input.menuItemId}' not found in this restaurant`,
        );
      }

      if (
        !item.category.isActive ||
        !isWithinIstTimeWindow(
          item.category.availableFrom,
          item.category.availableTo,
          now,
        )
      ) {
        throw new BadRequestException(
          `Category '${item.category.name}' is currently unavailable`,
        );
      }

      if (
        !item.isAvailable ||
        !isWithinIstTimeWindow(item.availableFrom, item.availableTo, now)
      ) {
        throw new BadRequestException(
          `Item '${item.name}' is currently out of stock or unavailable`,
        );
      }

      let basePricePaise = item.pricePaise;
      let variantName: string | null = null;

      if (input.variantId) {
        const variant = item.variants.find((v) => v.id === input.variantId);
        if (!variant || !variant.isAvailable) {
          throw new BadRequestException(
            `Selected variant for '${item.name}' is invalid or unavailable`,
          );
        }
        variantName = variant.name;
        basePricePaise =
          variant.absolutePricePaise !== null
            ? variant.absolutePricePaise
            : Math.max(0, item.pricePaise + variant.priceDeltaPaise);
      }

      const addonIds = input.addonIds ?? [];
      let addonsSumPaise = 0;
      const addonNames: string[] = [];
      const groupCounts = new Map<string, number>();

      for (const addonId of addonIds) {
        const addon = item.addons.find((a) => a.id === addonId);
        if (!addon || !addon.isAvailable) {
          throw new BadRequestException(
            `Selected addon '${addonId}' for '${item.name}' is invalid or unavailable`,
          );
        }

        const groupKey = addon.groupName ?? addon.id;
        const nextCount = (groupCounts.get(groupKey) ?? 0) + 1;
        groupCounts.set(groupKey, nextCount);
        if (addon.maxSelect !== null && nextCount > addon.maxSelect) {
          throw new BadRequestException(
            `Addon selection for '${addon.groupName ?? addon.name}' exceeds maxSelect (${addon.maxSelect})`,
          );
        }

        addonsSumPaise += addon.pricePaise;
        addonNames.push(addon.name);
      }

      let spiceLevel: string | null = null;
      if (input.spiceLevel !== undefined) {
        if (!item.supportsSpiceLevel) {
          throw new BadRequestException(
            `Item '${item.name}' does not support spice level selection`,
          );
        }
        const trimmedSpice = input.spiceLevel.trim().toLowerCase();
        const allowed = item.spiceLevels.map((s) => s.toLowerCase());
        if (!allowed.includes(trimmedSpice)) {
          throw new BadRequestException(
            `Invalid spiceLevel '${input.spiceLevel}' for '${item.name}'`,
          );
        }
        spiceLevel = trimmedSpice;
      }

      const unitPricePaise = basePricePaise + addonsSumPaise;
      const lineTotalPaise = unitPricePaise * input.quantity;
      const gstRate =
        item.gstRate !== null ? Number(item.gstRate) : defaultGstRate;

      resolved.push({
        menuItemId: item.id,
        itemName: item.name,
        variantName,
        addonNames,
        unitPricePaise,
        quantity: input.quantity,
        lineTotalPaise,
        gstRate,
        spiceLevel,
        notes: input.notes?.trim() || null,
      });
    }

    return resolved;
  }

  private async persistOrderWithIdempotency(params: {
    restaurantId: string;
    sessionId: string;
    status: OrderStatus;
    placedBy: OrderPlacedBy;
    placedByStaffId: string | null;
    acceptedByStaffId: string | null;
    notes: string | null;
    idempotencyKey: string | null;
    lines: ResolvedOrderLine[];
    activatePendingSession?: boolean;
  }): Promise<OrderWithItems> {
    const subtotalPaise = params.lines.reduce(
      (sum, l) => sum + l.lineTotalPaise,
      0,
    );

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM table_sessions WHERE id = ${params.sessionId}::uuid FOR UPDATE`;
        }

        if (params.idempotencyKey) {
          const replay = await tx.order.findFirst({
            where: {
              sessionId: params.sessionId,
              idempotencyKey: params.idempotencyKey,
            },
            include: { items: true },
          });
          if (replay) return replay;
        }

        const existingOrders = await tx.order.findMany({
          where: { sessionId: params.sessionId },
          select: { roundNumber: true },
        });
        const nextRound =
          existingOrders.reduce(
            (max, o) => Math.max(max, o.roundNumber),
            0,
          ) + 1;

        if (params.activatePendingSession) {
          await tx.tableSession.update({
            where: { id: params.sessionId },
            data: { status: TableSessionStatus.active },
          });
        }

        return tx.order.create({
          data: {
            restaurantId: params.restaurantId,
            sessionId: params.sessionId,
            roundNumber: nextRound,
            status: params.status,
            placedBy: params.placedBy,
            placedByStaffId: params.placedByStaffId,
            acceptedByStaffId: params.acceptedByStaffId,
            notes: params.notes,
            idempotencyKey: params.idempotencyKey,
            subtotalPaise,
            items: {
              create: params.lines.map((l) => ({
                menuItemId: l.menuItemId,
                itemName: l.itemName,
                variantName: l.variantName,
                addonNames: l.addonNames,
                unitPricePaise: l.unitPricePaise,
                quantity: l.quantity,
                lineTotalPaise: l.lineTotalPaise,
                gstRate: new Prisma.Decimal(l.gstRate),
                spiceLevel: l.spiceLevel,
                notes: l.notes,
              })),
            },
          },
          include: { items: true },
        });
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002' &&
        params.idempotencyKey
      ) {
        const replay = await this.prisma.order.findFirst({
          where: {
            sessionId: params.sessionId,
            idempotencyKey: params.idempotencyKey,
          },
          include: { items: true },
        });
        if (replay) return replay;
        throw new ConflictException('Duplicate idempotency key');
      }
      throw err;
    }
  }

  private serializeOrder(order: OrderWithItems, includePricing = true) {
    return {
      id: order.id,
      restaurantId: order.restaurantId,
      sessionId: order.sessionId,
      roundNumber: order.roundNumber,
      status: order.status,
      placedBy: order.placedBy,
      placedByStaffId: order.placedByStaffId,
      acceptedByStaffId: order.acceptedByStaffId,
      notes: order.notes,
      rejectionReason: order.rejectionReason,
      ...(includePricing
        ? {
            subtotal: paiseToRupees(order.subtotalPaise),
            subtotalPaise: order.subtotalPaise,
          }
        : {}),
      items: order.items.map((item) => ({
        id: item.id,
        menuItemId: item.menuItemId,
        itemName: item.itemName,
        variantName: item.variantName,
        addonNames: item.addonNames,
        ...(includePricing
          ? {
              unitPrice: paiseToRupees(item.unitPricePaise),
              unitPricePaise: item.unitPricePaise,
            }
          : {}),
        quantity: item.quantity,
        ...(includePricing
          ? {
              lineTotal: paiseToRupees(item.lineTotalPaise),
              lineTotalPaise: item.lineTotalPaise,
              gstRate: Number(item.gstRate),
            }
          : {}),
        spiceLevel: item.spiceLevel,
        notes: item.notes,
        isVoided: item.isVoided,
      })),
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }
}
