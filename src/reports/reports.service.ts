import { Injectable } from '@nestjs/common';
import {
  BillStatus,
  OrderStatus,
  PaymentMethod,
} from '@prisma/client';
import { paiseToRupees } from '../common/utils/money.util';
import { PrismaService } from '../prisma/prisma.service';
import type { ReportRangeQueryDto } from './dto/report.dto';

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function getIstDateBucket(
  date: Date,
  groupBy: 'day' | 'week' | 'month',
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');

  if (groupBy === 'month') {
    return `${year}-${String(month).padStart(2, '0')}`;
  }

  if (groupBy === 'day') {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // Week starting Monday (UTC arithmetic on the IST calendar date)
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = utcDate.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = weekday === 0 ? -6 : 1 - weekday;
  utcDate.setUTCDate(utcDate.getUTCDate() + offsetToMonday);
  return utcDate.toISOString().slice(0, 10);
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(restaurantId: string, query: ReportRangeQueryDto) {
    const groupBy = query.groupBy ?? 'day';
    const dateFilter = this.buildDateRangeFilter(query.from, query.to);

    const [bills, reviews] = await Promise.all([
      this.prisma.bill.findMany({
        where: {
          restaurantId,
          status: { in: [BillStatus.paid, BillStatus.closed] },
          ...(dateFilter ? { paidAt: dateFilter } : {}),
        },
        include: { payments: true },
        orderBy: [{ paidAt: 'asc' }],
      }),
      this.prisma.review.findMany({
        where: {
          restaurantId,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        select: { rating: true },
      }),
    ]);

    let totalRevenuePaise = 0;
    let totalSubtotalPaise = 0;
    let totalTaxPaise = 0;
    let totalDiscountPaise = 0;
    let totalServiceChargePaise = 0;

    const paymentSplitPaise: Record<PaymentMethod, number> = {
      [PaymentMethod.cash]: 0,
      [PaymentMethod.upi]: 0,
      [PaymentMethod.card]: 0,
      [PaymentMethod.due]: 0,
    };

    const buckets = new Map<
      string,
      {
        period: string;
        billsCount: number;
        revenuePaise: number;
        subtotalPaise: number;
        taxPaise: number;
        discountPaise: number;
      }
    >();

    for (const bill of bills) {
      const taxPaise = bill.cgstPaise + bill.sgstPaise;
      totalRevenuePaise += bill.totalPaise;
      totalSubtotalPaise += bill.subtotalPaise;
      totalTaxPaise += taxPaise;
      totalDiscountPaise += bill.discountPaise;
      totalServiceChargePaise += bill.serviceChargePaise;

      for (const p of bill.payments) {
        paymentSplitPaise[p.method] += p.amountPaise;
      }

      const bucketKey = getIstDateBucket(
        bill.paidAt ?? bill.createdAt,
        groupBy,
      );
      const current = buckets.get(bucketKey) ?? {
        period: bucketKey,
        billsCount: 0,
        revenuePaise: 0,
        subtotalPaise: 0,
        taxPaise: 0,
        discountPaise: 0,
      };
      current.billsCount += 1;
      current.revenuePaise += bill.totalPaise;
      current.subtotalPaise += bill.subtotalPaise;
      current.taxPaise += taxPaise;
      current.discountPaise += bill.discountPaise;
      buckets.set(bucketKey, current);
    }

    const billsCount = bills.length;
    const avgOrderValuePaise =
      billsCount > 0 ? Math.round(totalRevenuePaise / billsCount) : 0;

    const averageRating =
      reviews.length > 0
        ? Math.round(
            (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 100,
          ) / 100
        : null;

    return {
      groupBy,
      billsCount,
      totalRevenue: paiseToRupees(totalRevenuePaise),
      totalSubtotal: paiseToRupees(totalSubtotalPaise),
      totalTax: paiseToRupees(totalTaxPaise),
      totalDiscount: paiseToRupees(totalDiscountPaise),
      totalServiceCharge: paiseToRupees(totalServiceChargePaise),
      averageOrderValue: paiseToRupees(avgOrderValuePaise),
      paymentSplit: {
        cash: paiseToRupees(paymentSplitPaise.cash),
        upi: paiseToRupees(paymentSplitPaise.upi),
        card: paiseToRupees(paymentSplitPaise.card),
        due: paiseToRupees(paymentSplitPaise.due),
      },
      reviewsCount: reviews.length,
      averageRating,
      series: [...buckets.values()].map((b) => ({
        period: b.period,
        billsCount: b.billsCount,
        revenue: paiseToRupees(b.revenuePaise),
        subtotal: paiseToRupees(b.subtotalPaise),
        tax: paiseToRupees(b.taxPaise),
        discount: paiseToRupees(b.discountPaise),
      })),
    };
  }

  async getTopItems(
    restaurantId: string,
    from?: string,
    to?: string,
    limit: number = 10,
  ) {
    const dateFilter = this.buildDateRangeFilter(from, to);

    const bills = await this.prisma.bill.findMany({
      where: {
        restaurantId,
        status: { in: [BillStatus.paid, BillStatus.closed] },
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      include: {
        session: {
          include: {
            orders: {
              where: {
                status: {
                  in: [
                    OrderStatus.accepted,
                    OrderStatus.preparing,
                    OrderStatus.served,
                  ],
                },
              },
              include: { items: true },
            },
          },
        },
      },
    });

    const stats = new Map<
      string,
      { itemName: string; quantitySold: number; revenuePaise: number }
    >();

    for (const bill of bills) {
      for (const order of bill.session.orders) {
        for (const item of order.items) {
          if (item.isVoided) continue;
          const entry = stats.get(item.itemName) ?? {
            itemName: item.itemName,
            quantitySold: 0,
            revenuePaise: 0,
          };
          entry.quantitySold += item.quantity;
          entry.revenuePaise += item.lineTotalPaise;
          stats.set(item.itemName, entry);
        }
      }
    }

    return [...stats.values()]
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, limit)
      .map((row) => ({
        itemName: row.itemName,
        quantitySold: row.quantitySold,
        revenue: paiseToRupees(row.revenuePaise),
      }));
  }

  async exportInvoicesCsv(
    restaurantId: string,
    from?: string,
    to?: string,
  ): Promise<string> {
    const dateFilter = this.buildDateRangeFilter(from, to);

    const bills = await this.prisma.bill.findMany({
      where: {
        restaurantId,
        status: { in: [BillStatus.paid, BillStatus.closed] },
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      include: {
        payments: true,
        session: {
          select: { primaryTable: { select: { number: true } } },
        },
      },
      orderBy: [{ paidAt: 'asc' }],
    });

    const header = [
      'Invoice Number',
      'Paid At (IST)',
      'Table',
      'Subtotal (INR)',
      'Discount (INR)',
      'Service Charge (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'Round Off (INR)',
      'Total (INR)',
      'Payment Methods',
    ].join(',');

    const rows = bills.map((b) => {
      const istPaidAt = b.paidAt
        ? new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(b.paidAt)
        : '';
      const methods = b.payments
        .map((p) => `${p.method}:${paiseToRupees(p.amountPaise).toFixed(2)}`)
        .join(' | ');

      return [
        escapeCsvCell(b.invoiceNumber ?? ''),
        escapeCsvCell(istPaidAt),
        escapeCsvCell(b.session.primaryTable.number),
        escapeCsvCell(paiseToRupees(b.subtotalPaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.discountPaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.serviceChargePaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.cgstPaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.sgstPaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.roundOffPaise).toFixed(2)),
        escapeCsvCell(paiseToRupees(b.totalPaise).toFixed(2)),
        escapeCsvCell(methods),
      ].join(',');
    });

    return [header, ...rows].join('\n');
  }

  private buildDateRangeFilter(from?: string, to?: string) {
    if (!from && !to) return undefined;
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }
}
