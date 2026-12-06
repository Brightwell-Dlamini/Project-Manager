/**
 * Finance module routes — expenses/budgets + Express Invoice style (clients, quotes, orders, invoices, payments, aging, PDF).
 * Access: admin | manager | department === Finance
 * Approve expenses / convert docs: admin | manager
 */
import type { Express } from 'express';
import {
  canUserAccessProject,
  createFinanceExpenseRecord,
  deleteFinanceExpenseRecord,
  getFinanceExpenseById,
  getFinanceSummary,
  listFinanceExpenses,
  updateFinanceExpenseRecord,
  updateProjectBudgetRecord,
  getProjectById,
  listFinanceClients,
  getFinanceClientById,
  createFinanceClientRecord,
  updateFinanceClientRecord,
  deleteFinanceClientRecord,
  listFinanceDocuments,
  getFinanceDocumentById,
  createFinanceDocumentRecord,
  updateFinanceDocumentRecord,
  deleteFinanceDocumentRecord,
  convertFinanceDocument,
  listFinancePayments,
  createFinancePaymentRecord,
  deleteFinancePaymentRecord,
  getInvoiceAgingSummary,
  getOrInitWorkspaceSettings,
} from '../db/repository.ts';
import { createNotification } from '../db/notifications.ts';
import {
  createFinanceExpenseSchema,
  updateFinanceExpenseSchema,
  updateProjectBudgetSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAuth,
  requireFinanceAccess,
  canApproveFinance,
  canEditBudgets,
} from '../middleware/auth.ts';
import { generateDocumentPdf } from './pdfInvoice.ts';

export type FinanceRouteDeps = {
  parseId: (raw: string | undefined) => number | null;
};

export function registerFinanceRoutes(app: Express, deps: FinanceRouteDeps): void {
  const { parseId } = deps;

  // ---------- Expenses (existing) ----------
  app.get('/api/finance/summary', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const summary = await getFinanceSummary(req.profile!);
      res.json(summary);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load finance summary';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/finance/expenses', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const projectId = req.query.projectId ? parseId(String(req.query.projectId)) : null;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const expenses = await listFinanceExpenses(req.profile!, {
        projectId: projectId ?? undefined,
        status,
      });
      res.json({ expenses });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to list expenses';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/expenses', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const parsed = createFinanceExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, parsed.data.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const expense = await createFinanceExpenseRecord(req.profile!.id, parsed.data);
      res.status(201).json({ expense });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create expense';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/finance/expenses/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid expense ID' });
      return;
    }
    const parsed = updateFinanceExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense update' });
      return;
    }
    try {
      const existing = await getFinanceExpenseById(id);
      if (!existing || !existing.projectId) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const statusChange = parsed.data.status !== undefined && parsed.data.status !== existing.status;
      if (statusChange && ['approved', 'rejected', 'paid'].includes(parsed.data.status!)) {
        if (!canApproveFinance(req.profile)) {
          res.status(403).json({ error: 'Only managers or admins can approve, reject, or mark paid.' });
          return;
        }
      }

      const payload = { ...parsed.data } as typeof parsed.data & { approvedById?: number | null };
      if (statusChange && (parsed.data.status === 'approved' || parsed.data.status === 'paid')) {
        payload.approvedById = req.profile!.id;
      }
      if (statusChange && (parsed.data.status === 'pending' || parsed.data.status === 'draft' || parsed.data.status === 'rejected')) {
        payload.approvedById = null;
      }

      const expense = await updateFinanceExpenseRecord(id, payload);
      if (!expense) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }

      if (
        statusChange &&
        expense.createdById &&
        expense.createdById !== req.profile!.id &&
        ['approved', 'rejected', 'paid'].includes(expense.status)
      ) {
        const label =
          expense.status === 'approved'
            ? 'approved'
            : expense.status === 'rejected'
              ? 'rejected'
              : 'marked as paid';
        const amount = (expense.amountCents / 100).toFixed(2);
        void createNotification({
          userId: expense.createdById,
          type: 'finance_status',
          title: `Expense ${label}`,
          body: `"${expense.title}" (${expense.currency} ${amount}) was ${label} by ${req.profile!.fullName || req.profile!.email}.`,
          projectId: expense.projectId,
        });
      }

      res.json({ expense });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update expense';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/finance/expenses/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid expense ID' });
      return;
    }
    try {
      const existing = await getFinanceExpenseById(id);
      if (!existing || !existing.projectId) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const isApprover = canApproveFinance(req.profile);
      const isOwner = existing.createdById === req.profile!.id;
      if (!isApprover && !isOwner) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (!isApprover && existing.status !== 'draft' && existing.status !== 'pending') {
        res.status(403).json({ error: 'Only draft or pending expenses can be deleted by the creator.' });
        return;
      }
      await deleteFinanceExpenseRecord(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete expense';
      res.status(500).json({ error: message });
    }
  });

  app.patch(
    '/api/projects/:projectId/budget',
    requireAuth,
    requireFinanceAccess,
    async (req: AuthRequest, res) => {
      if (!canEditBudgets(req.profile)) {
        res.status(403).json({ error: 'Forbidden: Budget edits require Finance access.' });
        return;
      }
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = updateProjectBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid budget' });
        return;
      }
      try {
        const allowed = await canUserAccessProject(req.profile!, projectId);
        if (!allowed) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        const project = await getProjectById(projectId);
        if (!project) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        await updateProjectBudgetRecord(projectId, parsed.data.budgetAmountCents);
        const updated = await getProjectById(projectId);
        res.json({ project: updated });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to update budget';
        res.status(500).json({ error: message });
      }
    },
  );

  // ---------- Clients ----------
  app.get('/api/finance/clients', requireAuth, requireFinanceAccess, async (_req: AuthRequest, res) => {
    try {
      const clients = await listFinanceClients();
      res.json({ clients });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to list clients';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/clients', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Client name is required' });
      return;
    }
    try {
      const client = await createFinanceClientRecord(req.profile!.id, {
        name,
        email: typeof body.email === 'string' ? body.email : null,
        phone: typeof body.phone === 'string' ? body.phone : null,
        company: typeof body.company === 'string' ? body.company : null,
        billingAddress: typeof body.billingAddress === 'string' ? body.billingAddress : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
      });
      res.status(201).json({ client });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create client';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/finance/clients/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid client ID' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const client = await updateFinanceClientRecord(id, {
        name: typeof body.name === 'string' ? body.name : undefined,
        email: body.email === null || typeof body.email === 'string' ? (body.email as string | null) : undefined,
        phone: body.phone === null || typeof body.phone === 'string' ? (body.phone as string | null) : undefined,
        company: body.company === null || typeof body.company === 'string' ? (body.company as string | null) : undefined,
        billingAddress:
          body.billingAddress === null || typeof body.billingAddress === 'string'
            ? (body.billingAddress as string | null)
            : undefined,
        notes: body.notes === null || typeof body.notes === 'string' ? (body.notes as string | null) : undefined,
      });
      if (!client) {
        res.status(404).json({ error: 'Client not found' });
        return;
      }
      res.json({ client });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update client';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/finance/clients/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid client ID' });
      return;
    }
    try {
      const ok = await deleteFinanceClientRecord(id);
      if (!ok) {
        res.status(404).json({ error: 'Client not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete client';
      res.status(500).json({ error: message });
    }
  });

  // ---------- Documents (quotes / orders / invoices) ----------
  app.get('/api/finance/documents', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const docType = typeof req.query.docType === 'string' ? req.query.docType : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const clientId = req.query.clientId ? parseId(String(req.query.clientId)) : null;
      const projectId = req.query.projectId ? parseId(String(req.query.projectId)) : null;
      const documents = await listFinanceDocuments({
        docType: docType as 'quote' | 'order' | 'invoice' | undefined,
        status,
        clientId: clientId ?? undefined,
        projectId: projectId ?? undefined,
      });
      res.json({ documents });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to list documents';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/finance/documents/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid document ID' });
      return;
    }
    try {
      const document = await getFinanceDocumentById(id, true);
      if (!document) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ document });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load document';
      res.status(500).json({ error: message });
    }
  });

  // PDF download — must be registered before generic :id routes that could conflict
  app.get('/api/finance/documents/:id/pdf', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid document ID' });
      return;
    }
    try {
      const document = await getFinanceDocumentById(id, true);
      if (!document) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      const client = await getFinanceClientById(document.clientId);
      if (!client) {
        res.status(404).json({ error: 'Client not found for this document' });
        return;
      }
      const settings = await getOrInitWorkspaceSettings();
      const pdfBuffer = await generateDocumentPdf(document, client, {
        companyName: settings.companyName || 'SM3 Flow',
      });

      const safeName = document.docNumber.replace(/[^a-zA-Z0-9-_]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdfBuffer);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate PDF';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/documents', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const docType = body.docType as string;
    if (!['quote', 'order', 'invoice'].includes(docType)) {
      res.status(400).json({ error: 'docType must be quote, order, or invoice' });
      return;
    }
    const clientId = typeof body.clientId === 'number' ? body.clientId : parseId(String(body.clientId ?? ''));
    if (!clientId) {
      res.status(400).json({ error: 'clientId is required' });
      return;
    }
    const issueDate = typeof body.issueDate === 'string' ? body.issueDate : new Date().toISOString().slice(0, 10);
    const rawItems = Array.isArray(body.lineItems) ? body.lineItems : [];
    const lineItems = rawItems
      .map((it: Record<string, unknown>) => ({
        description: String(it.description ?? '').trim(),
        quantity: Number(it.quantity) || 1,
        unitPriceCents: Math.round(Number(it.unitPriceCents) || 0),
      }))
      .filter((it) => it.description);

    if (lineItems.length === 0) {
      res.status(400).json({ error: 'At least one line item is required' });
      return;
    }

    try {
      const client = await getFinanceClientById(clientId);
      if (!client) {
        res.status(404).json({ error: 'Client not found' });
        return;
      }
      const document = await createFinanceDocumentRecord(req.profile!.id, {
        docType: docType as 'quote' | 'order' | 'invoice',
        clientId,
        projectId: body.projectId != null ? parseId(String(body.projectId)) : null,
        status: (body.status as 'draft' | 'sent') || 'draft',
        issueDate,
        dueDate: typeof body.dueDate === 'string' ? body.dueDate : null,
        currency: typeof body.currency === 'string' ? body.currency : 'SZL',
        taxRateBps: typeof body.taxRateBps === 'number' ? body.taxRateBps : 0,
        notes: typeof body.notes === 'string' ? body.notes : null,
        terms: typeof body.terms === 'string' ? body.terms : null,
        lineItems,
      });
      res.status(201).json({ document });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create document';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/finance/documents/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid document ID' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    try {
      let lineItems:
        | Array<{ description: string; quantity: number; unitPriceCents: number }>
        | undefined;
      if (Array.isArray(body.lineItems)) {
        lineItems = body.lineItems
          .map((it: Record<string, unknown>) => ({
            description: String(it.description ?? '').trim(),
            quantity: Number(it.quantity) || 1,
            unitPriceCents: Math.round(Number(it.unitPriceCents) || 0),
          }))
          .filter((it) => it.description);
      }

      const document = await updateFinanceDocumentRecord(id, {
        status: typeof body.status === 'string' ? (body.status as never) : undefined,
        issueDate: typeof body.issueDate === 'string' ? body.issueDate : undefined,
        dueDate: body.dueDate === null || typeof body.dueDate === 'string' ? (body.dueDate as string | null) : undefined,
        taxRateBps: typeof body.taxRateBps === 'number' ? body.taxRateBps : undefined,
        notes: body.notes === null || typeof body.notes === 'string' ? (body.notes as string | null) : undefined,
        terms: body.terms === null || typeof body.terms === 'string' ? (body.terms as string | null) : undefined,
        projectId: body.projectId === null ? null : body.projectId != null ? parseId(String(body.projectId)) : undefined,
        lineItems,
      });
      if (!document) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ document });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update document';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/documents/:id/convert', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid document ID' });
      return;
    }
    const targetType = (req.body as { targetType?: string }).targetType;
    if (targetType !== 'order' && targetType !== 'invoice') {
      res.status(400).json({ error: 'targetType must be order or invoice' });
      return;
    }
    try {
      const document = await convertFinanceDocument(id, targetType, req.profile!.id);
      res.status(201).json({ document });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to convert document';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/finance/documents/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid document ID' });
      return;
    }
    try {
      const ok = await deleteFinanceDocumentRecord(id);
      if (!ok) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete document';
      res.status(500).json({ error: message });
    }
  });

  // ---------- Payments ----------
  app.get('/api/finance/payments', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const documentId = req.query.documentId ? parseId(String(req.query.documentId)) : null;
      const payments = await listFinancePayments({
        documentId: documentId ?? undefined,
      });
      res.json({ payments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to list payments';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/payments', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const documentId = typeof body.documentId === 'number' ? body.documentId : parseId(String(body.documentId ?? ''));
    const amountCents = Math.round(Number(body.amountCents) || 0);
    const paidOn = typeof body.paidOn === 'string' ? body.paidOn : new Date().toISOString().slice(0, 10);
    if (!documentId || amountCents <= 0) {
      res.status(400).json({ error: 'documentId and positive amountCents are required' });
      return;
    }
    try {
      const payment = await createFinancePaymentRecord(req.profile!.id, {
        documentId,
        amountCents,
        currency: typeof body.currency === 'string' ? body.currency : undefined,
        paidOn,
        method: typeof body.method === 'string' ? body.method : 'bank',
        reference: typeof body.reference === 'string' ? body.reference : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
      });
      res.status(201).json({ payment });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to record payment';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/finance/payments/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid payment ID' });
      return;
    }
    try {
      const ok = await deleteFinancePaymentRecord(id);
      if (!ok) {
        res.status(404).json({ error: 'Payment not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete payment';
      res.status(500).json({ error: message });
    }
  });

  // ---------- Aging ----------
  app.get('/api/finance/aging', requireAuth, requireFinanceAccess, async (_req: AuthRequest, res) => {
    try {
      const aging = await getInvoiceAgingSummary();
      res.json(aging);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load aging report';
      res.status(500).json({ error: message });
    }
  });
}
