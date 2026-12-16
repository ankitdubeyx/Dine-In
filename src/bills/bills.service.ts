import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Bill,
  BillStatus,
  CouponType,
  OrderStatus,
  Payment,
  Prisma,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { paiseToRupees, rupeesToPaise } from '../common/utils/money.util';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { mergeRestaurantSettings } from '../restaurants/restaurant-settings.types';
import { BillPdfService } from './bill-pdf.service';
import { signBillPdfParams, verifyBillPdfSignature } from './bill-signing.util';
import { calculateBillTotals } from './billing-calculator';
import type {
  ApplyDiscountDto,
  ListBillsQueryDto,
  MarkBillPaidDto,
  OwnerCredentialsDto,
  VoidBillItemDto,
} from './dto/bill.dto';
import {
  formatInvoiceNumber,
  getIndianFinancialYear,
} from './invoice-number.util';

const BILLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.accepted,
  OrderStatus.preparing,
  OrderStatus.served,
];

@Injectable()
export class BillsService {
  private readonly signingSecret: string;
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly auditService: AuditService,
    private readonly realtime: RealtimeService,
    private readonly billPdfService: BillPdfService,
    private readonly authService: AuthService,
  ) {
    this.signingSecret = this.configService.get('JWT_ACCESS_SECRET', {
      infer: true,
    });
    this.appUrl = this.configService
      .get('APP_URL', { infer: true })
      .replace(/\/$/, '');
  }

  buildSignedPdfUrl(billId: string, ttlSeconds: number = 86400): string {
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = signBillPdfParams(billId, expires, this.signingSecret);
    return `${this.appUrl}/api/v1/bills/${billId}/pdf?expires=${expires}&sig=${sig}`;
  }

  async requestBill(session: TableSession) {
    if (session.status === TableSessionStatus.closed) {
      throw new BadRequestException('Session is already closed');
    }
    if (session.status === TableSessionStatus.paid) {
      return this.getCustomerBill(session);
    }

    const orders = await this.prisma.order.findMany({
      where: { sessionId: session.id },
      include: { items: true },
    });

    const hasPendingPlaced = orders.some((o) => o.status === OrderStatus.placed);
    if (hasPendingPlaced) {
      throw new BadRequestException(
        'Please wait for staff to accept or reject pending orders before requesting the bill',
      );
    }

    const activeLines = this.extractBillableLines(orders);
    if (activeLines.length === 0) {
      throw new BadRequestException(
        'Cannot request bill with no accepted or served items',
      );
    }

    const bill = await this.recomputeOrCreateBill(
      session.restaurantId,
      session.id,
      BillStatus.requested,
      true,
    );

    const table = await this.prisma.table.findUnique({
      where: { id: session.tableId },
      select: { number: true },
    });

    this.realtime.emitToStaff(session.restaurantId, 'bill.updated', {
      alertSound: true,
      billId: bill.id,
      sessionId: session.id,
      tableId: session.tableId,
      tableNumber: table?.number ?? null,
      status: bill.status,
      total: bill.total,
    });
    this.realtime.emitToStaff(session.restaurantId, 'table.status_changed', {
      tableId: session.tableId,
      sessionId: session.id,
      liveStatus: 'bill_requested',
    });
    this.realtime.emitToSession(session.id, 'bill.updated', {
      billId: bill.id,
      status: bill.status,
      total: bill.total,
    });
    this.realtime.emitToSession(session.id, 'session.updated', {
      sessionId: session.id,
      status: TableSessionStatus.bill_requested,
    });

    return bill;
  }

  async getCustomerBill(session: TableSession) {
    const existing = await this.prisma.bill.findUnique({
      where: { sessionId: session.id },
    });

    if (
      existing &&
      (existing.status === BillStatus.paid ||
        existing.status === BillStatus.closed)
    ) {
      return this.loadSerializedBill(existing.id);
    }

    const bill = await this.recomputeOrCreateBill(
      session.restaurantId,
      session.id,
      existing?.status ?? BillStatus.open,
      false,
    );
    return bill;
  }

  async getCustomerBillPdf(session: TableSession) {
    const bill = await this.getCustomerBill(session);
    const buffer = await this.renderPdfFromSerialized(bill);
    const namePart = bill.invoiceNumber
      ? `invoice-${bill.invoiceNumber.replace('/', '-')}`
      : `bill-${bill.tableLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    return {
      buffer,
      filename: `${namePart}.pdf`,
    };
  }

  async getSignedBillPdf(
    billId: string,
    expiresRaw: string,
    sig: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const expires = Number(expiresRaw);
    if (
      !sig ||
      !verifyBillPdfSignature(billId, expires, sig, this.signingSecret)
    ) {
      throw new ForbiddenException('Invalid or expired bill PDF link');
    }

    const bill = await this.loadSerializedBill(billId);
    const buffer = await this.renderPdfFromSerialized(bill);
    const namePart = bill.invoiceNumber
      ? `invoice-${bill.invoiceNumber.replace('/', '-')}`
      : `bill-${bill.id}`;

    return {
      buffer,
      filename: `${namePart}.pdf`,
    };
  }

  async listBills(restaurantId: string, query: ListBillsQueryDto) {
    const bills = await this.prisma.bill.findMany({
      where: {
        restaurantId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.sessionId ? { sessionId: query.sessionId } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        payments: true,
        session: {
          select: {
            tableId: true,
            status: true,
            primaryTable: { select: { number: true, name: true } },
          },
        },
      },
    });

    return bills.map((b) => ({
      id: b.id,
      restaurantId: b.restaurantId,
      sessionId: b.sessionId,
      tableNumber: b.session.primaryTable.number,
      invoiceNumber: b.invoiceNumber,
      status: b.status,
      subtotal: paiseToRupees(b.subtotalPaise),
      discount: paiseToRupees(b.discountPaise),
      serviceCharge: paiseToRupees(b.serviceChargePaise),
      cgst: paiseToRupees(b.cgstPaise),
      sgst: paiseToRupees(b.sgstPaise),
      roundOff: paiseToRupees(b.roundOffPaise),
      total: paiseToRupees(b.totalPaise),
      totalPaise: b.totalPaise,
      paidAt: b.paidAt,
      createdAt: b.createdAt,
      payments: b.payments.map((p) => this.serializePayment(p)),
    }));
  }

  async getBillForStaff(restaurantId: string, billId: string) {
    const existing = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Bill not found');
    }

    if (
      existing.status === BillStatus.open ||
      existing.status === BillStatus.requested
    ) {
      return this.recomputeOrCreateBill(
        restaurantId,
        existing.sessionId,
        existing.status,
        false,
      );
    }

    return this.loadSerializedBill(existing.id);
  }

  async applyDiscount(
    restaurantId: string,
    actorId: string,
    billId: string,
    dto: ApplyDiscountDto,
  ) {
    const existing = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Bill not found');
    }
    if (
      existing.status === BillStatus.paid ||
      existing.status === BillStatus.closed
    ) {
      throw new BadRequestException('Cannot apply discount to a paid/closed bill');
    }

    let discountType: CouponType;
    let discountValue: number;
    let couponId: string | null = null;

    if (dto.couponCode) {
      const coupon = await this.prisma.coupon.findFirst({
        where: {
          restaurantId,
          code: dto.couponCode.trim().toUpperCase(),
          isActive: true,
        },
      });
      if (!coupon) {
        throw new BadRequestException('Invalid or inactive coupon code');
      }
      const now = new Date();
      if (
        (coupon.validFrom && now < coupon.validFrom) ||
        (coupon.validTo && now > coupon.validTo)
      ) {
        throw new BadRequestException('Coupon is outside its validity window');
      }
      if (
        coupon.usageLimit !== null &&
        coupon.usedCount >= coupon.usageLimit
      ) {
        throw new BadRequestException('Coupon usage limit reached');
      }

      const currentOrders = await this.prisma.order.findMany({
        where: { sessionId: existing.sessionId },
        include: { items: true },
      });
      const currentMenuTotal = this.extractBillableLines(currentOrders).reduce(
        (sum, l) => sum + l.lineTotalPaise,
        0,
      );
      if (currentMenuTotal < coupon.minOrderPaise) {
        throw new BadRequestException(
          `Minimum order of INR ${paiseToRupees(coupon.minOrderPaise)} required for this coupon`,
        );
      }

      discountType = coupon.type;
      discountValue = Number(coupon.value);
      couponId = coupon.id;
    } else {
      if (dto.type === undefined || dto.value === undefined) {
        throw new BadRequestException(
          'Provide either couponCode or both discount type and value',
        );
      }
      if (dto.type === CouponType.percent && dto.value > 100) {
        throw new BadRequestException('Percent discount cannot exceed 100%');
      }
      discountType = dto.type;
      discountValue = dto.value;
    }

    await this.prisma.bill.update({
      where: { id: billId },
      data: {
        discountType,
        discountValue: new Prisma.Decimal(discountValue),
        discountReason: dto.reason.trim(),
        couponId,
      },
    });

    const updated = await this.recomputeOrCreateBill(
      restaurantId,
      existing.sessionId,
      existing.status,
      false,
    );

    await this.auditService.log({
      restaurantId,
      actorId,
      action: 'bill.discount_apply',
      entity: 'bill',
      entityId: billId,
      before: {
        discountPaise: existing.discountPaise,
        totalPaise: existing.totalPaise,
      },
      after: {
        discountType,
        discountValue,
        discountReason: dto.reason.trim(),
        discountPaise: updated.discountPaise,
        totalPaise: updated.totalPaise,
      },
    });

    this.realtime.emitToSession(existing.sessionId, 'bill.updated', {
      billId,
      total: updated.total,
      discount: updated.discount,
    });
    this.realtime.emitToStaff(restaurantId, 'bill.updated', {
      billId,
      sessionId: existing.sessionId,
      total: updated.total,
    });

    return updated;
  }

  async voidItem(
    restaurantId: string,
    actorId: string,
    billId: string,
    dto: VoidBillItemDto,
  ) {
    const existing = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Bill not found');
    }
    if (
      existing.status === BillStatus.paid ||
      existing.status === BillStatus.closed
    ) {
      throw new BadRequestException('Cannot void items on a paid/closed bill');
    }

    const orderItem = await this.prisma.orderItem.findFirst({
      where: {
        id: dto.orderItemId,
        order: { sessionId: existing.sessionId, restaurantId },
      },
      include: { order: { include: { items: true } } },
    });

    if (!orderItem) {
      throw new NotFoundException('Order item not found on this bill');
    }
    if (orderItem.isVoided) {
      throw new BadRequestException('Order item is already voided');
    }

    const newOrderSubtotalPaise = orderItem.order.items
      .filter((i) => i.id !== orderItem.id && !i.isVoided)
      .reduce((sum, i) => sum + i.lineTotalPaise, 0);

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.update({
        where: { id: orderItem.id },
        data: {
          isVoided: true,
          voidReason: dto.reason.trim(),
        },
      });

      await tx.order.update({
        where: { id: orderItem.orderId },
        data: { subtotalPaise: newOrderSubtotalPaise },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'bill.item_void',
          entity: 'bill',
          entityId: billId,
          before: {
            orderItemId: orderItem.id,
            itemName: orderItem.itemName,
            lineTotalPaise: orderItem.lineTotalPaise,
          },
          after: {
            isVoided: true,
            voidReason: dto.reason.trim(),
          },
        },
        tx,
      );
    });

    const updated = await this.recomputeOrCreateBill(
      restaurantId,
      existing.sessionId,
      existing.status,
      false,
    );

    this.realtime.emitToSession(existing.sessionId, 'bill.updated', {
      billId,
      total: updated.total,
    });
    this.realtime.emitToStaff(restaurantId, 'bill.updated', {
      billId,
      sessionId: existing.sessionId,
      total: updated.total,
    });

    return updated;
  }

  async markPaid(
    restaurantId: string,
    actorId: string,
    billId: string,
    dto: MarkBillPaidDto,
    now: Date = new Date(),
  ) {
    const existing = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
      include: { payments: true, session: true },
    });

    if (!existing) {
      throw new NotFoundException('Bill not found');
    }
    if (
      existing.status === BillStatus.paid ||
      existing.status === BillStatus.closed
    ) {
      throw new ConflictException('Bill is already marked as paid');
    }

    // Recompute latest totals right before collecting payment
    const refreshed = await this.recomputeOrCreateBill(
      restaurantId,
      existing.sessionId,
      existing.status,
      false,
    );

    const alreadyPaidPaise = existing.payments.reduce(
      (sum, p) => sum + p.amountPaise,
      0,
    );
    const remainingPaise = Math.max(0, refreshed.totalPaise - alreadyPaidPaise);

    const paymentAmountPaise =
      dto.amount !== undefined ? rupeesToPaise(dto.amount) : remainingPaise;

    if (paymentAmountPaise <= 0 && refreshed.totalPaise > 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }
    if (paymentAmountPaise > remainingPaise) {
      throw new BadRequestException(
        `Payment amount exceeds remaining balance (INR ${paiseToRupees(remainingPaise)})`,
      );
    }

    const fullyPaid = alreadyPaidPaise + paymentAmountPaise >= refreshed.totalPaise;

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          restaurantId,
          billId,
          method: dto.method,
          amountPaise: paymentAmountPaise,
          reference: dto.reference?.trim() || null,
          receivedByStaffId: actorId,
          paidAt: now,
        },
      });

      if (fullyPaid) {
        const invoiceNumber = await this.generateNextInvoiceNumber(
          tx,
          restaurantId,
          now,
        );

        await tx.bill.update({
          where: { id: billId },
          data: {
            status: BillStatus.paid,
            invoiceNumber,
            paidAt: now,
          },
        });

        await tx.tableSession.update({
          where: { id: existing.sessionId },
          data: { status: TableSessionStatus.paid },
        });

        if (existing.couponId) {
          await tx.coupon.update({
            where: { id: existing.couponId },
            data: { usedCount: { increment: 1 } },
          });
        }

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'bill.mark_paid',
            entity: 'bill',
            entityId: billId,
            before: { status: existing.status },
            after: {
              status: BillStatus.paid,
              invoiceNumber,
              method: dto.method,
              amountPaise: paymentAmountPaise,
            },
          },
          tx,
        );
      } else {
        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'bill.partial_payment',
            entity: 'bill',
            entityId: billId,
            after: {
              method: dto.method,
              amountPaise: paymentAmountPaise,
              remainingPaise: remainingPaise - paymentAmountPaise,
            },
          },
          tx,
        );
      }
    });

    const finalBill = await this.loadSerializedBill(billId);

    this.realtime.emitToSession(existing.sessionId, 'bill.updated', {
      billId,
      status: finalBill.status,
      invoiceNumber: finalBill.invoiceNumber,
      total: finalBill.total,
    });
    this.realtime.emitToStaff(restaurantId, 'bill.updated', {
      billId,
      sessionId: existing.sessionId,
      status: finalBill.status,
      invoiceNumber: finalBill.invoiceNumber,
    });

    if (fullyPaid) {
      this.realtime.emitToSession(existing.sessionId, 'session.updated', {
        sessionId: existing.sessionId,
        status: TableSessionStatus.paid,
      });
      this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
        tableId: existing.session.tableId,
        sessionId: existing.sessionId,
        liveStatus: 'paid',
      });
    }

    return finalBill;
  }

  async deleteTransactionByOwner(
    restaurantId: string,
    billId: string,
    dto: OwnerCredentialsDto,
  ) {
    const verifiedOwner = await this.authService.verifyOwnerCredentials(
      restaurantId,
      dto.ownerIdentifier,
      dto.password,
    );

    const existing = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
      include: {
        session: {
          include: { primaryTable: { select: { id: true, number: true } } },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Transaction / bill not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.table.updateMany({
        where: { restaurantId, currentSessionId: existing.sessionId },
        data: { currentSessionId: null },
      });

      await tx.tableSession.delete({
        where: { id: existing.sessionId },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId: verifiedOwner.id,
          action: 'transaction.owner_delete',
          entity: 'bill',
          entityId: billId,
          before: {
            sessionId: existing.sessionId,
            tableNumber: existing.session.primaryTable.number,
            invoiceNumber: existing.invoiceNumber,
            status: existing.status,
            totalPaise: existing.totalPaise,
          },
        },
        tx,
      );
    });

    this.realtime.emitToStaff(restaurantId, 'bill.updated', {
      billId,
      sessionId: existing.sessionId,
      deleted: true,
    });
    this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
      tableId: existing.session.tableId,
      sessionId: null,
      liveStatus: 'free',
    });

    return {
      deletedBillId: billId,
      deletedSessionId: existing.sessionId,
    };
  }

  async hardResetTransactionsByOwner(
    restaurantId: string,
    dto: OwnerCredentialsDto,
  ) {
    const verifiedOwner = await this.authService.verifyOwnerCredentials(
      restaurantId,
      dto.ownerIdentifier,
      dto.password,
    );

    const deletedCounts = await this.prisma.$transaction(async (tx) => {
      await tx.table.updateMany({
        where: { restaurantId },
        data: { currentSessionId: null },
      });

      const [payments, whatsapp, reviews, bills, orders, sessions, counters] =
        await Promise.all([
          tx.payment.deleteMany({ where: { restaurantId } }),
          tx.whatsappMessage.deleteMany({ where: { restaurantId } }),
          tx.review.deleteMany({ where: { restaurantId } }),
          tx.bill.deleteMany({ where: { restaurantId } }),
          tx.order.deleteMany({ where: { restaurantId } }),
          tx.tableSession.deleteMany({ where: { restaurantId } }),
          tx.invoiceCounter.deleteMany({ where: { restaurantId } }),
        ]);

      await tx.coupon.updateMany({
        where: { restaurantId },
        data: { usedCount: 0 },
      });

      const summary = {
        payments: payments.count,
        whatsappMessages: whatsapp.count,
        reviews: reviews.count,
        bills: bills.count,
        orders: orders.count,
        sessions: sessions.count,
        invoiceCounters: counters.count,
      };

      await this.auditService.log(
        {
          restaurantId,
          actorId: verifiedOwner.id,
          action: 'transactions.owner_hard_reset',
          entity: 'restaurant',
          entityId: restaurantId,
          before: summary,
        },
        tx,
      );

      return summary;
    });

    this.realtime.emitToStaff(restaurantId, 'bill.updated', { hardReset: true });
    this.realtime.emitToStaff(restaurantId, 'order.status_changed', {
      hardReset: true,
    });
    this.realtime.emitToStaff(restaurantId, 'table.status_changed', {
      hardReset: true,
    });

    return {
      reset: true,
      deleted: deletedCounts,
    };
  }

  async generateNextInvoiceNumber(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    now: Date = new Date(),
  ): Promise<string> {
    const fy = getIndianFinancialYear(now);

    if (typeof tx.$queryRaw === 'function') {
      const rows = await tx.$queryRaw<Array<{ last_sequence: number }>>`
        INSERT INTO invoice_counters (id, restaurant_id, financial_year, last_sequence, created_at, updated_at)
        VALUES (gen_random_uuid(), ${restaurantId}::uuid, ${fy}, 1, NOW(), NOW())
        ON CONFLICT (restaurant_id, financial_year)
        DO UPDATE SET last_sequence = invoice_counters.last_sequence + 1, updated_at = NOW()
        RETURNING last_sequence
      `;

      if (Array.isArray(rows) && typeof rows[0]?.last_sequence === 'number') {
        return formatInvoiceNumber(fy, rows[0].last_sequence);
      }
    }

    const counter = await tx.invoiceCounter.upsert({
      where: {
        restaurantId_financialYear: { restaurantId, financialYear: fy },
      },
      create: {
        restaurantId,
        financialYear: fy,
        lastSequence: 1,
      },
      update: {
        lastSequence: { increment: 1 },
      },
    });
    return formatInvoiceNumber(fy, counter.lastSequence);
  }

  private async recomputeOrCreateBill(
    restaurantId: string,
    sessionId: string,
    targetStatus: BillStatus,
    transitionSessionToBillRequested: boolean,
  ) {
    const [restaurant, existingBill, orders] = await Promise.all([
      this.prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId } }),
      this.prisma.bill.findUnique({ where: { sessionId } }),
      this.prisma.order.findMany({
        where: { sessionId },
        include: { items: true },
      }),
    ]);

    const settings = mergeRestaurantSettings(restaurant.settings);
    const activeLines = this.extractBillableLines(orders);

    const discount =
      existingBill?.discountType && existingBill.discountValue !== null
        ? {
            type: existingBill.discountType,
            value: Number(existingBill.discountValue),
          }
        : null;

    const totals = calculateBillTotals({
      lines: activeLines.map((l) => ({
        lineTotalPaise: l.lineTotalPaise,
        gstRate: Number(l.gstRate),
      })),
      pricesIncludeTax: settings.pricesIncludeTax,
      defaultGstRate: settings.defaultGstRate,
      serviceChargeEnabled: settings.serviceChargeEnabled,
      serviceChargePercent: settings.serviceChargePercent,
      discount,
    });

    const billPayload = {
      status: targetStatus,
      pricesIncludeTax: settings.pricesIncludeTax,
      menuTotalPaise: totals.menuTotalPaise,
      subtotalPaise: totals.subtotalPaise,
      grossDiscountPaise: totals.grossDiscountPaise,
      discountPaise: totals.discountPaise,
      serviceChargePaise: totals.serviceChargePaise,
      cgstPaise: totals.cgstPaise,
      sgstPaise: totals.sgstPaise,
      roundOffPaise: totals.roundOffPaise,
      totalPaise: totals.totalPaise,
    };

    const runSave = (updateOnlyId?: string) =>
      this.prisma.$transaction(async (tx) => {
        if (transitionSessionToBillRequested) {
          await tx.tableSession.update({
            where: { id: sessionId },
            data: { status: TableSessionStatus.bill_requested },
          });
        }

        if (updateOnlyId) {
          await tx.bill.update({
            where: { id: updateOnlyId },
            data: billPayload,
          });
          return updateOnlyId;
        }

        const created = await tx.bill.create({
          data: {
            restaurantId,
            sessionId,
            ...billPayload,
          },
        });
        return created.id;
      });

    let billId: string;
    try {
      billId = await runSave(existingBill?.id);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const raced = await this.prisma.bill.findUnique({ where: { sessionId } });
        if (!raced) throw err;
        billId = await runSave(raced.id);
      } else {
        throw err;
      }
    }

    return this.loadSerializedBill(billId);
  }

  private async loadSerializedBill(billId: string) {
    const bill = await this.prisma.bill.findUnique({
      where: { id: billId },
      include: {
        restaurant: true,
        payments: { orderBy: [{ paidAt: 'asc' }] },
        session: {
          include: {
            primaryTable: { select: { number: true, name: true } },
            attachedTables: { select: { number: true } },
            orders: {
              orderBy: [{ roundNumber: 'asc' }],
              include: { items: { orderBy: [{ createdAt: 'asc' }] } },
            },
          },
        },
      },
    });

    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const activeLines = this.extractBillableLines(bill.session.orders);
    const tableLabel =
      bill.session.attachedTables.length > 0
        ? bill.session.attachedTables.map((t) => t.number).join(' + ')
        : bill.session.primaryTable.number;

    const paidPaise = bill.payments.reduce((sum, p) => sum + p.amountPaise, 0);

    return {
      id: bill.id,
      restaurantId: bill.restaurantId,
      sessionId: bill.sessionId,
      invoiceNumber: bill.invoiceNumber,
      status: bill.status,
      pricesIncludeTax: bill.pricesIncludeTax,
      tableLabel,
      restaurant: {
        name: bill.restaurant.name,
        address: bill.restaurant.address,
        gstin: bill.restaurant.gstin,
        fssaiNumber: bill.restaurant.fssaiNumber,
        phone: bill.restaurant.phone,
      },
      items: activeLines.map((item) => ({
        orderItemId: item.id,
        orderId: item.orderId,
        itemName: item.itemName,
        variantName: item.variantName,
        addonNames: item.addonNames,
        quantity: item.quantity,
        unitPrice: paiseToRupees(item.unitPricePaise),
        unitPricePaise: item.unitPricePaise,
        lineTotal: paiseToRupees(item.lineTotalPaise),
        lineTotalPaise: item.lineTotalPaise,
        gstRate: Number(item.gstRate),
      })),
      menuTotal: paiseToRupees(bill.menuTotalPaise),
      subtotal: paiseToRupees(bill.subtotalPaise),
      subtotalPaise: bill.subtotalPaise,
      grossDiscount: paiseToRupees(bill.grossDiscountPaise),
      discount: paiseToRupees(bill.discountPaise),
      discountPaise: bill.discountPaise,
      discountReason: bill.discountReason,
      serviceCharge: paiseToRupees(bill.serviceChargePaise),
      serviceChargePaise: bill.serviceChargePaise,
      cgst: paiseToRupees(bill.cgstPaise),
      cgstPaise: bill.cgstPaise,
      sgst: paiseToRupees(bill.sgstPaise),
      sgstPaise: bill.sgstPaise,
      roundOff: paiseToRupees(bill.roundOffPaise),
      roundOffPaise: bill.roundOffPaise,
      total: paiseToRupees(bill.totalPaise),
      totalPaise: bill.totalPaise,
      paidAmount: paiseToRupees(paidPaise),
      paidAmountPaise: paidPaise,
      balanceDue: paiseToRupees(Math.max(0, bill.totalPaise - paidPaise)),
      payments: bill.payments.map((p) => this.serializePayment(p)),
      paidAt: bill.paidAt,
      createdAt: bill.createdAt,
      updatedAt: bill.updatedAt,
    };
  }

  private async renderPdfFromSerialized(
    bill: Awaited<ReturnType<BillsService['loadSerializedBill']>>,
  ): Promise<Buffer> {
    return this.billPdfService.generate({
      restaurantName: bill.restaurant.name,
      address: bill.restaurant.address,
      gstin: bill.restaurant.gstin,
      fssaiNumber: bill.restaurant.fssaiNumber,
      phone: bill.restaurant.phone,
      invoiceNumber: bill.invoiceNumber,
      status: bill.status,
      tableLabel: bill.tableLabel,
      issuedAt: bill.paidAt ?? bill.updatedAt,
      pricesIncludeTax: bill.pricesIncludeTax,
      lines: bill.items,
      subtotalPaise: bill.subtotalPaise,
      discountPaise: bill.discountPaise,
      discountReason: bill.discountReason,
      serviceChargePaise: bill.serviceChargePaise,
      cgstPaise: bill.cgstPaise,
      sgstPaise: bill.sgstPaise,
      roundOffPaise: bill.roundOffPaise,
      totalPaise: bill.totalPaise,
      payments: bill.payments.map((p) => ({
        method: p.method,
        amountPaise: p.amountPaise,
        reference: p.reference,
        paidAt: p.paidAt,
      })),
    });
  }

  private extractBillableLines<
    T extends { status: OrderStatus; items: Array<{ isVoided: boolean } & Record<string, unknown>> },
  >(orders: T[]) {
    return orders
      .filter((o) => BILLABLE_ORDER_STATUSES.includes(o.status))
      .flatMap((o) => o.items)
      .filter((i) => !i.isVoided) as Array<T['items'][number] & {
      id: string;
      orderId: string;
      itemName: string;
      variantName: string | null;
      addonNames: string[];
      quantity: number;
      unitPricePaise: number;
      lineTotalPaise: number;
      gstRate: Prisma.Decimal | number;
    }>;
  }

  private serializePayment(p: Payment) {
    return {
      id: p.id,
      method: p.method,
      amount: paiseToRupees(p.amountPaise),
      amountPaise: p.amountPaise,
      reference: p.reference,
      receivedByStaffId: p.receivedByStaffId,
      paidAt: p.paidAt,
    };
  }
}
