import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { paiseToRupees } from '../common/utils/money.util';

export interface BillPdfLine {
  itemName: string;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  gstRate: number;
}

export interface BillPdfPayment {
  method: string;
  amountPaise: number;
  reference: string | null;
  paidAt: Date;
}

export interface BillPdfInput {
  restaurantName: string;
  address: string | null;
  gstin: string | null;
  fssaiNumber: string | null;
  phone: string | null;
  invoiceNumber: string | null;
  status: string;
  tableLabel: string;
  issuedAt: Date;
  pricesIncludeTax: boolean;
  lines: BillPdfLine[];
  subtotalPaise: number;
  discountPaise: number;
  discountReason: string | null;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  payments: BillPdfPayment[];
}

@Injectable()
export class BillPdfService {
  async generate(input: BillPdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));

      const left = 40;
      const right = doc.page.width - 40;
      const width = right - left;

      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .text(input.restaurantName, left, 40, { width, align: 'center' });

      doc.font('Helvetica').fontSize(9).fillColor('#444444');
      if (input.address) {
        doc.text(input.address, { width, align: 'center' });
      }
      const metaLine = [
        input.phone ? `Tel: ${input.phone}` : null,
        input.gstin ? `GSTIN: ${input.gstin}` : null,
        input.fssaiNumber ? `FSSAI: ${input.fssaiNumber}` : null,
      ]
        .filter(Boolean)
        .join('  |  ');
      if (metaLine) {
        doc.text(metaLine, { width, align: 'center' });
      }

      doc.moveDown(0.7);
      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#111111')
        .text(input.invoiceNumber ? 'TAX INVOICE' : 'PROFORMA BILL', {
          width,
          align: 'center',
        });

      const istDate = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
        hour12: true,
      }).format(input.issuedAt);

      doc.moveDown(0.5);
      const infoY = doc.y;
      doc
        .font('Helvetica')
        .fontSize(9)
        .text(`Invoice No: ${input.invoiceNumber ?? 'Pending Payment'}`, left, infoY)
        .text(`Table: ${input.tableLabel}`, left, infoY + 14)
        .text(`Date (IST): ${istDate}`, right - 220, infoY, {
          width: 220,
          align: 'right',
        })
        .text(`Status: ${input.status.toUpperCase()}`, right - 220, infoY + 14, {
          width: 220,
          align: 'right',
        });

      doc.y = infoY + 34;
      this.drawHorizontalLine(doc, left, right);

      // Table Header
      const headerY = doc.y + 6;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text('Item', left, headerY, { width: 245 });
      doc.text('Qty', left + 250, headerY, { width: 40, align: 'right' });
      doc.text('Rate', left + 295, headerY, { width: 70, align: 'right' });
      doc.text('GST%', left + 370, headerY, { width: 45, align: 'right' });
      doc.text('Amount', left + 420, headerY, { width: 95, align: 'right' });

      doc.y = headerY + 16;
      this.drawHorizontalLine(doc, left, right);

      doc.font('Helvetica').fontSize(9);
      for (const line of input.lines) {
        const y = doc.y + 6;
        const label = [
          line.variantName
            ? `${line.itemName} (${line.variantName})`
            : line.itemName,
          ...line.addonNames.map((a) => `+ ${a}`),
        ].join('\n');

        const textHeight = doc.heightOfString(label, { width: 245 });
        doc.text(label, left, y, { width: 245 });
        doc.text(String(line.quantity), left + 250, y, {
          width: 40,
          align: 'right',
        });
        doc.text(formatInr(line.unitPricePaise), left + 295, y, {
          width: 70,
          align: 'right',
        });
        doc.text(`${line.gstRate}%`, left + 370, y, {
          width: 45,
          align: 'right',
        });
        doc.text(formatInr(line.lineTotalPaise), left + 420, y, {
          width: 95,
          align: 'right',
        });

        doc.y = y + Math.max(textHeight, 12) + 4;
      }

      doc.y += 4;
      this.drawHorizontalLine(doc, left, right);

      const addSummaryRow = (label: string, amountText: string, bold = false) => {
        const y = doc.y + 6;
        doc
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(bold ? 11 : 9)
          .text(label, left + 220, y, { width: 195, align: 'right' })
          .text(amountText, left + 420, y, { width: 95, align: 'right' });
        doc.y = y + (bold ? 16 : 12);
      };

      addSummaryRow(
        input.pricesIncludeTax ? 'Taxable Subtotal (Excl. GST)' : 'Subtotal',
        formatInr(input.subtotalPaise),
      );
      if (input.discountPaise > 0) {
        const reasonLabel = input.discountReason
          ? `Discount (${input.discountReason})`
          : 'Discount';
        addSummaryRow(reasonLabel, `-${formatInr(input.discountPaise)}`);
      }
      if (input.serviceChargePaise > 0) {
        addSummaryRow('Service Charge', formatInr(input.serviceChargePaise));
      }
      addSummaryRow('CGST', formatInr(input.cgstPaise));
      addSummaryRow('SGST', formatInr(input.sgstPaise));
      if (input.roundOffPaise !== 0) {
        const sign = input.roundOffPaise > 0 ? '+' : '-';
        addSummaryRow(
          'Round Off',
          `${sign}${formatInr(Math.abs(input.roundOffPaise))}`,
        );
      }

      doc.y += 4;
      this.drawHorizontalLine(doc, left + 220, right);
      addSummaryRow('TOTAL (INR)', formatInr(input.totalPaise), true);

      if (input.payments.length > 0) {
        doc.moveDown(1);
        doc.font('Helvetica-Bold').fontSize(9).text('Payment Details:', left);
        doc.font('Helvetica').fontSize(9);
        for (const p of input.payments) {
          const refText = p.reference ? ` (Ref: ${p.reference})` : '';
          doc.text(
            `${p.method.toUpperCase()}: ${formatInr(p.amountPaise)}${refText}`,
            left,
          );
        }
      }

      doc.moveDown(1.5);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#666666')
        .text('Thank you for dining with us!', left, doc.y, {
          width,
          align: 'center',
        });

      doc.end();
    });
  }

  private drawHorizontalLine(
    doc: PDFKit.PDFDocument,
    x1: number,
    x2: number,
  ): void {
    doc
      .save()
      .lineWidth(0.5)
      .strokeColor('#CCCCCC')
      .moveTo(x1, doc.y)
      .lineTo(x2, doc.y)
      .stroke()
      .restore();
  }
}

function formatInr(paise: number): string {
  return `INR ${paiseToRupees(paise).toFixed(2)}`;
}
