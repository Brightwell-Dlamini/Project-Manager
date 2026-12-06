/**
 * Server-side PDF generation for finance documents (quotes, orders, invoices).
 * Uses PDFKit — pure Node, works on Vercel serverless.
 */
import PDFDocument from 'pdfkit';
import type { FinanceClient, FinanceDocument, FinanceLineItem } from '../db/repoInvoices.ts';

export type PdfCompanyInfo = {
  companyName: string;
  /** Optional absolute path or buffer for logo. Omitted when unavailable. */
  logoBuffer?: Buffer | null;
};

function formatMoney(cents: number, currency = 'SZL'): string {
  const value = (cents / 100).toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${value}`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
    return d.toLocaleDateString('en-ZA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

function docTitle(docType: string): string {
  if (docType === 'quote') return 'QUOTATION';
  if (docType === 'order') return 'SALES ORDER';
  return 'INVOICE';
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Build a professional A4 PDF for a finance document.
 * Returns a Buffer ready to send as application/pdf.
 */
export async function generateDocumentPdf(
  document: FinanceDocument,
  client: FinanceClient,
  company: PdfCompanyInfo,
): Promise<Buffer> {
  const items: FinanceLineItem[] = document.lineItems ?? [];

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 56, left: 48, right: 48 },
      info: {
        Title: `${docTitle(document.docType)} ${document.docNumber}`,
        Author: company.companyName,
        Subject: `${docTitle(document.docType)} for ${client.name}`,
        Creator: 'SM3 Flow Finance',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 96; // margins
    const left = 48;
    const right = pageWidth - 48;

    // Accent colour (matches SM3 gold)
    const accent = '#C59436';
    const dark = '#1A1714';
    const muted = '#6B645C';
    const line = '#E7E2DA';

    // ── Header ──────────────────────────────────────────────
    let y = 48;

    // Company name / logo area
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor(dark)
      .text(company.companyName || 'SM3 Flow', left, y, { width: contentWidth * 0.55 });

    // Document type badge on the right
    doc
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor(accent)
      .text(docTitle(document.docType), left + contentWidth * 0.45, y, {
        width: contentWidth * 0.55,
        align: 'right',
      });

    y += 28;

    // Thin accent rule
    doc
      .moveTo(left, y)
      .lineTo(right, y)
      .strokeColor(accent)
      .lineWidth(1.5)
      .stroke();

    y += 18;

    // ── Meta + Bill To ──────────────────────────────────────
    const metaLeft = left;
    const metaRight = left + contentWidth * 0.52;

    doc.font('Helvetica-Bold').fontSize(9).fillColor(muted).text('BILL TO', metaLeft, y);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(muted).text('DOCUMENT', metaRight, y);

    y += 14;

    // Bill-to block
    let billY = y;
    doc.font('Helvetica-Bold').fontSize(11).fillColor(dark).text(client.name, metaLeft, billY, {
      width: contentWidth * 0.48,
    });
    billY += 14;
    if (client.company) {
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(client.company, metaLeft, billY, {
        width: contentWidth * 0.48,
      });
      billY += 12;
    }
    if (client.billingAddress) {
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(client.billingAddress, metaLeft, billY, {
        width: contentWidth * 0.48,
      });
      billY += 12 + (client.billingAddress.split('\n').length - 1) * 11;
    }
    if (client.email) {
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(client.email, metaLeft, billY);
      billY += 12;
    }
    if (client.phone) {
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(client.phone, metaLeft, billY);
      billY += 12;
    }

    // Document meta block
    let metaY = y;
    const metaRows: Array<[string, string]> = [
      ['Number', document.docNumber],
      ['Issue date', formatDate(document.issueDate)],
      ['Due date', formatDate(document.dueDate)],
      ['Status', statusLabel(document.status)],
      ['Currency', document.currency],
    ];
    if (document.projectTitle) {
      metaRows.push(['Project', document.projectTitle]);
    }

    for (const [label, value] of metaRows) {
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(label, metaRight, metaY, { width: 70 });
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(dark)
        .text(value, metaRight + 74, metaY, { width: contentWidth * 0.4 });
      metaY += 13;
    }

    y = Math.max(billY, metaY) + 20;

    // ── Line items table ────────────────────────────────────
    const colDesc = left;
    const colQty = left + contentWidth * 0.52;
    const colUnit = left + contentWidth * 0.64;
    const colAmt = left + contentWidth * 0.78;

    // Table header background
    doc.rect(left, y - 4, contentWidth, 20).fill('#F7F4EF');
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(muted)
      .text('DESCRIPTION', colDesc + 4, y + 2, { width: contentWidth * 0.5 })
      .text('QTY', colQty, y + 2, { width: 50, align: 'right' })
      .text('UNIT PRICE', colUnit, y + 2, { width: 70, align: 'right' })
      .text('AMOUNT', colAmt, y + 2, { width: right - colAmt, align: 'right' });

    y += 22;

    doc.font('Helvetica').fontSize(9).fillColor(dark);

    for (const item of items) {
      // Page break if needed
      if (y > doc.page.height - 160) {
        doc.addPage();
        y = 48;
      }

      const descHeight = doc.heightOfString(item.description, {
        width: contentWidth * 0.5,
      });
      const rowH = Math.max(descHeight, 14) + 8;

      doc.text(item.description, colDesc + 4, y, { width: contentWidth * 0.5 });
      doc.text(String(item.quantity), colQty, y, { width: 50, align: 'right' });
      doc.text(formatMoney(item.unitPriceCents, document.currency), colUnit, y, {
        width: 70,
        align: 'right',
      });
      doc.text(formatMoney(item.amountCents, document.currency), colAmt, y, {
        width: right - colAmt,
        align: 'right',
      });

      y += rowH;
      doc
        .moveTo(left, y - 4)
        .lineTo(right, y - 4)
        .strokeColor(line)
        .lineWidth(0.5)
        .stroke();
    }

    y += 12;

    // ── Totals ──────────────────────────────────────────────
    const totalsX = left + contentWidth * 0.55;
    const totalsW = contentWidth * 0.45;

    const totals: Array<[string, string, boolean]> = [
      ['Subtotal', formatMoney(document.subtotalCents, document.currency), false],
    ];
    if (document.taxCents > 0) {
      const rate = (document.taxRateBps / 100).toFixed(1);
      totals.push([`Tax (${rate}%)`, formatMoney(document.taxCents, document.currency), false]);
    }
    totals.push(['Total', formatMoney(document.totalCents, document.currency), true]);

    if (document.docType === 'invoice' && document.amountPaidCents > 0) {
      totals.push(['Amount paid', formatMoney(document.amountPaidCents, document.currency), false]);
      totals.push([
        'Balance due',
        formatMoney(document.totalCents - document.amountPaidCents, document.currency),
        true,
      ]);
    }

    for (const [label, value, bold] of totals) {
      if (bold) {
        doc.font('Helvetica-Bold').fontSize(11).fillColor(dark);
      } else {
        doc.font('Helvetica').fontSize(9).fillColor(muted);
      }
      doc.text(label, totalsX, y, { width: totalsW * 0.5 });
      doc.text(value, totalsX + totalsW * 0.45, y, {
        width: totalsW * 0.55,
        align: 'right',
      });
      y += bold ? 18 : 14;
    }

    // Accent underline under final total
    doc
      .moveTo(totalsX, y - 4)
      .lineTo(right, y - 4)
      .strokeColor(accent)
      .lineWidth(1)
      .stroke();

    y += 20;

    // ── Notes & Terms ───────────────────────────────────────
    if (document.notes) {
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = 48;
      }
      doc.font('Helvetica-Bold').fontSize(9).fillColor(muted).text('NOTES', left, y);
      y += 12;
      doc.font('Helvetica').fontSize(9).fillColor(dark).text(document.notes, left, y, {
        width: contentWidth,
      });
      y += doc.heightOfString(document.notes, { width: contentWidth }) + 14;
    }

    if (document.terms) {
      if (y > doc.page.height - 100) {
        doc.addPage();
        y = 48;
      }
      doc.font('Helvetica-Bold').fontSize(9).fillColor(muted).text('TERMS', left, y);
      y += 12;
      doc.font('Helvetica').fontSize(9).fillColor(dark).text(document.terms, left, y, {
        width: contentWidth,
      });
    }

    // ── Footer ──────────────────────────────────────────────
    const footerY = doc.page.height - 40;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(muted)
      .text(
        `${company.companyName} · Generated by SM3 Flow`,
        left,
        footerY,
        { width: contentWidth, align: 'center' },
      );

    doc.end();
  });
}
