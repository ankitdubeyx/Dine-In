import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';

export interface QrPrintableCard {
  restaurantName: string;
  tableNumber: string;
  tableName: string | null;
  qrUrl: string;
}

@Injectable()
export class QrGeneratorService {
  async toPngBuffer(url: string, width: number = 512): Promise<Buffer> {
    return QRCode.toBuffer(url, {
      type: 'png',
      width,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
  }

  async toSingleTablePdf(card: QrPrintableCard): Promise<Buffer> {
    const qrPng = await this.toPngBuffer(card.qrUrl);

    return this.renderPdfBuffer((doc) => {
      const pageWidth = doc.page.width;
      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .text(card.restaurantName, 40, 60, {
          width: pageWidth - 80,
          align: 'center',
        });

      const title = card.tableName
        ? `Table ${card.tableNumber} - ${card.tableName}`
        : `Table ${card.tableNumber}`;

      doc
        .moveDown(0.6)
        .font('Helvetica-Bold')
        .fontSize(28)
        .text(title, {
          width: pageWidth - 80,
          align: 'center',
        });

      const qrSize = 260;
      const qrX = (pageWidth - qrSize) / 2;
      doc.image(qrPng, qrX, 175, { width: qrSize, height: qrSize });

      doc
        .font('Helvetica-Bold')
        .fontSize(15)
        .text('Scan to View Menu & Order', 40, 460, {
          width: pageWidth - 80,
          align: 'center',
        });

      doc
        .moveDown(0.5)
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#555555')
        .text(card.qrUrl, 40, 490, {
          width: pageWidth - 80,
          align: 'center',
        });
    });
  }

  async toPrintableSheetPdf(cards: QrPrintableCard[]): Promise<Buffer> {
    const qrBuffers = await Promise.all(
      cards.map((c) => this.toPngBuffer(c.qrUrl, 280)),
    );

    return this.renderPdfBuffer((doc) => {
      const marginX = 36;
      const marginY = 36;
      const cols = 2;
      const rows = 3;
      const perPage = cols * rows;
      const usableWidth = doc.page.width - marginX * 2;
      const usableHeight = doc.page.height - marginY * 2;
      const cellW = usableWidth / cols;
      const cellH = usableHeight / rows;

      cards.forEach((card, index) => {
        if (index > 0 && index % perPage === 0) {
          doc.addPage();
        }

        const slot = index % perPage;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = marginX + col * cellW;
        const y = marginY + row * cellH;

        doc
          .save()
          .lineWidth(0.75)
          .strokeColor('#CCCCCC')
          .rect(x + 6, y + 6, cellW - 12, cellH - 12)
          .stroke()
          .restore();

        doc
          .fillColor('#111111')
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(card.restaurantName, x + 14, y + 18, {
            width: cellW - 28,
            align: 'center',
            ellipsis: true,
          });

        const label = card.tableName
          ? `Table ${card.tableNumber} (${card.tableName})`
          : `Table ${card.tableNumber}`;
        doc
          .font('Helvetica-Bold')
          .fontSize(15)
          .text(label, x + 14, y + 36, {
            width: cellW - 28,
            align: 'center',
            ellipsis: true,
          });

        const qrSize = 132;
        const qrX = x + (cellW - qrSize) / 2;
        doc.image(qrBuffers[index], qrX, y + 60, {
          width: qrSize,
          height: qrSize,
        });

        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#333333')
          .text('Scan to order', x + 14, y + 200, {
            width: cellW - 28,
            align: 'center',
          });

        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#666666')
          .text(card.qrUrl, x + 14, y + 216, {
            width: cellW - 28,
            align: 'center',
            ellipsis: true,
          });
      });
    });
  }

  private renderPdfBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 36 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));
      build(doc);
      doc.end();
    });
  }
}
