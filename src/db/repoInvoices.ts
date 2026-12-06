/**
 * Express Invoice–style repository: clients, quotes/orders/invoices, line items, payments, aging.
 */
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  financeClients,
  financeDocuments,
  financeLineItems,
  financePayments,
  projects,
} from './schema.ts';
import { dbError, toIso } from './helpers.ts';

export type FinanceDocType = 'quote' | 'order' | 'invoice';
export type FinanceDocStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'declined'
  | 'invoiced'
  | 'partial'
  | 'paid'
  | 'void'
  | 'overdue';

export interface FinanceClient {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  billingAddress: string | null;
  notes: string | null;
  createdById: number | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceLineItem {
  id: number;
  documentId: number;
  position: number;
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
  createdAt: string;
}

export interface FinanceDocument {
  id: number;
  docType: FinanceDocType;
  docNumber: string;
  clientId: number;
  projectId: number | null;
  status: FinanceDocStatus;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  taxRateBps: number;
  notes: string | null;
  terms: string | null;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  sourceDocumentId: number | null;
  createdById: number | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  clientName?: string | null;
  projectTitle?: string | null;
  lineItems?: FinanceLineItem[];
  balanceCents?: number;
}

export interface FinancePayment {
  id: number;
  documentId: number;
  amountCents: number;
  currency: string;
  paidOn: string;
  method: string;
  reference: string | null;
  notes: string | null;
  recordedById: number | null;
  deletedAt: string | null;
  createdAt: string;
  docNumber?: string | null;
  clientName?: string | null;
}

export interface AgingBucket {
  current: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  totalOutstanding: number;
}

function serializeClient(row: typeof financeClients.$inferSelect): FinanceClient {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    company: row.company,
    billingAddress: row.billingAddress,
    notes: row.notes,
    createdById: row.createdById,
    deletedAt: toIso(row.deletedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
  };
}

function serializeLineItem(row: typeof financeLineItems.$inferSelect): FinanceLineItem {
  return {
    id: row.id,
    documentId: row.documentId,
    position: row.position,
    description: row.description,
    quantity: Number(row.quantity),
    unitPriceCents: row.unitPriceCents,
    amountCents: row.amountCents,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

function serializeDocument(
  row: typeof financeDocuments.$inferSelect,
  extras?: { clientName?: string | null; projectTitle?: string | null; lineItems?: FinanceLineItem[] },
): FinanceDocument {
  const balance = row.totalCents - row.amountPaidCents;
  return {
    id: row.id,
    docType: row.docType,
    docNumber: row.docNumber,
    clientId: row.clientId,
    projectId: row.projectId,
    status: row.status,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    currency: row.currency,
    taxRateBps: row.taxRateBps,
    notes: row.notes,
    terms: row.terms,
    subtotalCents: row.subtotalCents,
    taxCents: row.taxCents,
    totalCents: row.totalCents,
    amountPaidCents: row.amountPaidCents,
    sourceDocumentId: row.sourceDocumentId,
    createdById: row.createdById,
    deletedAt: toIso(row.deletedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
    clientName: extras?.clientName ?? null,
    projectTitle: extras?.projectTitle ?? null,
    lineItems: extras?.lineItems,
    balanceCents: balance,
  };
}

function serializePayment(
  row: typeof financePayments.$inferSelect,
  extras?: { docNumber?: string | null; clientName?: string | null },
): FinancePayment {
  return {
    id: row.id,
    documentId: row.documentId,
    amountCents: row.amountCents,
    currency: row.currency,
    paidOn: row.paidOn,
    method: row.method,
    reference: row.reference,
    notes: row.notes,
    recordedById: row.recordedById,
    deletedAt: toIso(row.deletedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    docNumber: extras?.docNumber ?? null,
    clientName: extras?.clientName ?? null,
  };
}

function computeTotals(
  items: Array<{ quantity: number; unitPriceCents: number }>,
  taxRateBps: number,
): { subtotalCents: number; taxCents: number; totalCents: number } {
  let subtotal = 0;
  for (const it of items) {
    subtotal += Math.round(it.quantity * it.unitPriceCents);
  }
  const tax = Math.round((subtotal * taxRateBps) / 10000);
  return { subtotalCents: subtotal, taxCents: tax, totalCents: subtotal + tax };
}

// ---- Clients ----

export async function listFinanceClients(): Promise<FinanceClient[]> {
  try {
    const rows = await db
      .select()
      .from(financeClients)
      .where(isNull(financeClients.deletedAt))
      .orderBy(asc(financeClients.name));
    return rows.map(serializeClient);
  } catch (error) {
    throw dbError('Failed to list clients', error);
  }
}

export async function getFinanceClientById(id: number): Promise<FinanceClient | null> {
  try {
    const rows = await db
      .select()
      .from(financeClients)
      .where(and(eq(financeClients.id, id), isNull(financeClients.deletedAt)))
      .limit(1);
    return rows[0] ? serializeClient(rows[0]) : null;
  } catch (error) {
    throw dbError('Failed to load client', error);
  }
}

export async function createFinanceClientRecord(
  createdById: number | null,
  input: {
    name: string;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    billingAddress?: string | null;
    notes?: string | null;
  },
): Promise<FinanceClient> {
  try {
    const inserted = await db
      .insert(financeClients)
      .values({
        name: input.name.trim(),
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        company: input.company?.trim() || null,
        billingAddress: input.billingAddress?.trim() || null,
        notes: input.notes?.trim() || null,
        createdById,
      })
      .returning();
    return serializeClient(inserted[0]);
  } catch (error) {
    throw dbError('Failed to create client', error);
  }
}

export async function updateFinanceClientRecord(
  id: number,
  input: {
    name?: string;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    billingAddress?: string | null;
    notes?: string | null;
  },
): Promise<FinanceClient | null> {
  try {
    const existing = await getFinanceClientById(id);
    if (!existing) return null;
    await db
      .update(financeClients)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.email !== undefined ? { email: input.email?.trim() || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        ...(input.company !== undefined ? { company: input.company?.trim() || null } : {}),
        ...(input.billingAddress !== undefined
          ? { billingAddress: input.billingAddress?.trim() || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(financeClients.id, id));
    return getFinanceClientById(id);
  } catch (error) {
    throw dbError('Failed to update client', error);
  }
}

export async function deleteFinanceClientRecord(id: number): Promise<boolean> {
  try {
    const deleted = await db
      .update(financeClients)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(financeClients.id, id), isNull(financeClients.deletedAt)))
      .returning({ id: financeClients.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete client', error);
  }
}

// ---- Documents ----

async function nextDocNumber(docType: FinanceDocType): Promise<string> {
  const prefix = docType === 'quote' ? 'QT' : docType === 'order' ? 'SO' : 'INV';
  const year = new Date().getFullYear();
  const rows = await db
    .select({ docNumber: financeDocuments.docNumber })
    .from(financeDocuments)
    .where(eq(financeDocuments.docType, docType))
    .orderBy(desc(financeDocuments.id))
    .limit(50);
  let maxSeq = 0;
  const re = new RegExp(`^${prefix}-${year}-(\d+)$`);
  for (const r of rows) {
    const m = r.docNumber.match(re);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export async function listFinanceDocuments(opts?: {
  docType?: FinanceDocType;
  status?: string;
  clientId?: number;
  projectId?: number;
  limit?: number;
}): Promise<FinanceDocument[]> {
  try {
    const conditions = [isNull(financeDocuments.deletedAt)];
    if (opts?.docType) conditions.push(eq(financeDocuments.docType, opts.docType));
    if (opts?.status) conditions.push(eq(financeDocuments.status, opts.status as FinanceDocStatus));
    if (opts?.clientId) conditions.push(eq(financeDocuments.clientId, opts.clientId));
    if (opts?.projectId) conditions.push(eq(financeDocuments.projectId, opts.projectId));

    const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 300);
    const rows = await db
      .select({
        doc: financeDocuments,
        clientName: financeClients.name,
        projectTitle: projects.title,
      })
      .from(financeDocuments)
      .leftJoin(financeClients, eq(financeDocuments.clientId, financeClients.id))
      .leftJoin(projects, eq(financeDocuments.projectId, projects.id))
      .where(and(...conditions))
      .orderBy(desc(financeDocuments.issueDate), desc(financeDocuments.id))
      .limit(limit);

    return rows.map((r) =>
      serializeDocument(r.doc, {
        clientName: r.clientName,
        projectTitle: r.projectTitle,
      }),
    );
  } catch (error) {
    throw dbError('Failed to list documents', error);
  }
}

export async function getFinanceDocumentById(
  id: number,
  withItems = true,
): Promise<FinanceDocument | null> {
  try {
    const rows = await db
      .select({
        doc: financeDocuments,
        clientName: financeClients.name,
        projectTitle: projects.title,
      })
      .from(financeDocuments)
      .leftJoin(financeClients, eq(financeDocuments.clientId, financeClients.id))
      .leftJoin(projects, eq(financeDocuments.projectId, projects.id))
      .where(and(eq(financeDocuments.id, id), isNull(financeDocuments.deletedAt)))
      .limit(1);
    if (!rows[0]) return null;

    let lineItems: FinanceLineItem[] | undefined;
    if (withItems) {
      const items = await db
        .select()
        .from(financeLineItems)
        .where(eq(financeLineItems.documentId, id))
        .orderBy(asc(financeLineItems.position), asc(financeLineItems.id));
      lineItems = items.map(serializeLineItem);
    }

    return serializeDocument(rows[0].doc, {
      clientName: rows[0].clientName,
      projectTitle: rows[0].projectTitle,
      lineItems,
    });
  } catch (error) {
    throw dbError('Failed to load document', error);
  }
}

export async function createFinanceDocumentRecord(
  createdById: number | null,
  input: {
    docType: FinanceDocType;
    clientId: number;
    projectId?: number | null;
    status?: FinanceDocStatus;
    issueDate: string;
    dueDate?: string | null;
    currency?: string;
    taxRateBps?: number;
    notes?: string | null;
    terms?: string | null;
    sourceDocumentId?: number | null;
    lineItems: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  },
): Promise<FinanceDocument> {
  try {
    const taxRateBps = input.taxRateBps ?? 0;
    const totals = computeTotals(input.lineItems, taxRateBps);
    const docNumber = await nextDocNumber(input.docType);

    const inserted = await db
      .insert(financeDocuments)
      .values({
        docType: input.docType,
        docNumber,
        clientId: input.clientId,
        projectId: input.projectId ?? null,
        status: input.status ?? 'draft',
        issueDate: input.issueDate,
        dueDate: input.dueDate ?? null,
        currency: input.currency ?? 'SZL',
        taxRateBps,
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        amountPaidCents: 0,
        sourceDocumentId: input.sourceDocumentId ?? null,
        createdById,
      })
      .returning();

    const docId = inserted[0].id;
    if (input.lineItems.length > 0) {
      await db.insert(financeLineItems).values(
        input.lineItems.map((it, idx) => ({
          documentId: docId,
          position: idx,
          description: it.description,
          quantity: String(it.quantity),
          unitPriceCents: it.unitPriceCents,
          amountCents: Math.round(it.quantity * it.unitPriceCents),
        })),
      );
    }

    return (await getFinanceDocumentById(docId))!;
  } catch (error) {
    throw dbError('Failed to create document', error);
  }
}

export async function updateFinanceDocumentRecord(
  id: number,
  input: {
    status?: FinanceDocStatus;
    issueDate?: string;
    dueDate?: string | null;
    taxRateBps?: number;
    notes?: string | null;
    terms?: string | null;
    projectId?: number | null;
    lineItems?: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  },
): Promise<FinanceDocument | null> {
  try {
    const existing = await getFinanceDocumentById(id, false);
    if (!existing) return null;

    let totalsPatch: Partial<typeof financeDocuments.$inferInsert> = {};
    if (input.lineItems) {
      const taxRate = input.taxRateBps ?? existing.taxRateBps;
      const totals = computeTotals(input.lineItems, taxRate);
      totalsPatch = {
        subtotalCents: totals.subtotalCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        taxRateBps: taxRate,
      };
      await db.delete(financeLineItems).where(eq(financeLineItems.documentId, id));
      if (input.lineItems.length > 0) {
        await db.insert(financeLineItems).values(
          input.lineItems.map((it, idx) => ({
            documentId: id,
            position: idx,
            description: it.description,
            quantity: String(it.quantity),
            unitPriceCents: it.unitPriceCents,
            amountCents: Math.round(it.quantity * it.unitPriceCents),
          })),
        );
      }
    }

    await db
      .update(financeDocuments)
      .set({
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.issueDate !== undefined ? { issueDate: input.issueDate } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.taxRateBps !== undefined && !input.lineItems
          ? { taxRateBps: input.taxRateBps }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.terms !== undefined ? { terms: input.terms } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...totalsPatch,
        updatedAt: new Date(),
      })
      .where(eq(financeDocuments.id, id));

    return getFinanceDocumentById(id);
  } catch (error) {
    throw dbError('Failed to update document', error);
  }
}

export async function deleteFinanceDocumentRecord(id: number): Promise<boolean> {
  try {
    const deleted = await db
      .update(financeDocuments)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(financeDocuments.id, id), isNull(financeDocuments.deletedAt)))
      .returning({ id: financeDocuments.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete document', error);
  }
}

/** Convert quote → order or quote/order → invoice */
export async function convertFinanceDocument(
  sourceId: number,
  targetType: 'order' | 'invoice',
  createdById: number | null,
): Promise<FinanceDocument> {
  const source = await getFinanceDocumentById(sourceId, true);
  if (!source) throw new Error('Source document not found');
  if (!source.lineItems || source.lineItems.length === 0) {
    throw new Error('Source document has no line items');
  }

  const newDoc = await createFinanceDocumentRecord(createdById, {
    docType: targetType,
    clientId: source.clientId,
    projectId: source.projectId,
    status: 'draft',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: source.dueDate,
    currency: source.currency,
    taxRateBps: source.taxRateBps,
    notes: source.notes,
    terms: source.terms,
    sourceDocumentId: source.id,
    lineItems: source.lineItems.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unitPriceCents: li.unitPriceCents,
    })),
  });

  // Mark source as accepted/invoiced
  const newStatus: FinanceDocStatus =
    source.docType === 'quote' && targetType === 'order'
      ? 'accepted'
      : 'invoiced';
  await updateFinanceDocumentRecord(sourceId, { status: newStatus });

  return newDoc;
}

// ---- Payments ----

export async function listFinancePayments(opts?: {
  documentId?: number;
  limit?: number;
}): Promise<FinancePayment[]> {
  try {
    const conditions = [isNull(financePayments.deletedAt)];
    if (opts?.documentId) conditions.push(eq(financePayments.documentId, opts.documentId));
    const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 300);

    const rows = await db
      .select({
        payment: financePayments,
        docNumber: financeDocuments.docNumber,
        clientName: financeClients.name,
      })
      .from(financePayments)
      .leftJoin(financeDocuments, eq(financePayments.documentId, financeDocuments.id))
      .leftJoin(financeClients, eq(financeDocuments.clientId, financeClients.id))
      .where(and(...conditions))
      .orderBy(desc(financePayments.paidOn), desc(financePayments.id))
      .limit(limit);

    return rows.map((r) =>
      serializePayment(r.payment, {
        docNumber: r.docNumber,
        clientName: r.clientName,
      }),
    );
  } catch (error) {
    throw dbError('Failed to list payments', error);
  }
}

export async function createFinancePaymentRecord(
  recordedById: number | null,
  input: {
    documentId: number;
    amountCents: number;
    currency?: string;
    paidOn: string;
    method?: string;
    reference?: string | null;
    notes?: string | null;
  },
): Promise<FinancePayment> {
  try {
    const doc = await getFinanceDocumentById(input.documentId, false);
    if (!doc) throw new Error('Document not found');
    if (doc.docType !== 'invoice') throw new Error('Payments can only be applied to invoices');

    const inserted = await db
      .insert(financePayments)
      .values({
        documentId: input.documentId,
        amountCents: input.amountCents,
        currency: input.currency ?? doc.currency,
        paidOn: input.paidOn,
        method: input.method ?? 'bank',
        reference: input.reference ?? null,
        notes: input.notes ?? null,
        recordedById,
      })
      .returning();

    const newPaid = doc.amountPaidCents + input.amountCents;
    let newStatus: FinanceDocStatus = doc.status;
    if (newPaid >= doc.totalCents) newStatus = 'paid';
    else if (newPaid > 0) newStatus = 'partial';

    await db
      .update(financeDocuments)
      .set({
        amountPaidCents: newPaid,
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(eq(financeDocuments.id, input.documentId));

    return serializePayment(inserted[0]);
  } catch (error) {
    throw dbError('Failed to record payment', error);
  }
}

export async function deleteFinancePaymentRecord(id: number): Promise<boolean> {
  try {
    const rows = await db
      .select()
      .from(financePayments)
      .where(and(eq(financePayments.id, id), isNull(financePayments.deletedAt)))
      .limit(1);
    if (!rows[0]) return false;

    await db
      .update(financePayments)
      .set({ deletedAt: new Date() })
      .where(eq(financePayments.id, id));

    // Recalculate paid amount on document
    const remaining = await db
      .select({
        total: sql<number>`COALESCE(SUM(${financePayments.amountCents}), 0)`,
      })
      .from(financePayments)
      .where(
        and(eq(financePayments.documentId, rows[0].documentId), isNull(financePayments.deletedAt)),
      );

    const paid = Number(remaining[0]?.total ?? 0);
    const doc = await getFinanceDocumentById(rows[0].documentId, false);
    if (doc) {
      let status: FinanceDocStatus = doc.status;
      if (paid >= doc.totalCents) status = 'paid';
      else if (paid > 0) status = 'partial';
      else if (doc.status === 'paid' || doc.status === 'partial') status = 'sent';

      await db
        .update(financeDocuments)
        .set({ amountPaidCents: paid, status, updatedAt: new Date() })
        .where(eq(financeDocuments.id, doc.id));
    }

    return true;
  } catch (error) {
    throw dbError('Failed to delete payment', error);
  }
}

// ---- Aging report ----

export async function getInvoiceAgingSummary(): Promise<{
  currency: string;
  buckets: AgingBucket;
  invoices: FinanceDocument[];
}> {
  try {
    const invoices = await listFinanceDocuments({
      docType: 'invoice',
      limit: 300,
    });
    const open = invoices.filter(
      (d) =>
        d.status !== 'paid' &&
        d.status !== 'void' &&
        d.status !== 'draft' &&
        (d.balanceCents ?? 0) > 0,
    );

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets: AgingBucket = {
      current: 0,
      days1to30: 0,
      days31to60: 0,
      days61to90: 0,
      over90: 0,
      totalOutstanding: 0,
    };

    for (const inv of open) {
      const balance = inv.balanceCents ?? 0;
      buckets.totalOutstanding += balance;
      if (!inv.dueDate) {
        buckets.current += balance;
        continue;
      }
      const due = new Date(inv.dueDate);
      due.setHours(0, 0, 0, 0);
      const days = Math.floor((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
      if (days <= 0) buckets.current += balance;
      else if (days <= 30) buckets.days1to30 += balance;
      else if (days <= 60) buckets.days31to60 += balance;
      else if (days <= 90) buckets.days61to90 += balance;
      else buckets.over90 += balance;
    }

    return { currency: 'SZL', buckets, invoices: open };
  } catch (error) {
    throw dbError('Failed to load aging summary', error);
  }
}
