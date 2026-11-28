import type { Credit, CreditPayment, Expense, FundSource, Seamstress, SeamstressPayment } from '../types';

export type SeamstressRecordedPaymentKind =
  | 'invoice_initial'
  | 'credit_settlement'
  | 'standalone';

export interface SeamstressRecordedPayment {
  id: string;
  /** معرف السجل الأصلي عند القابلية للحذف المباشر */
  sourcePaymentId?: string;
  creditId?: string;
  relatedExpenseId?: string;
  seamstressId: string;
  seamstressName: string;
  kind: SeamstressRecordedPaymentKind;
  amount: number;
  date: string;
  createdAt?: string;
  fundSource: FundSource;
  note?: string;
  /** دفعة تسديد مستنتجة من فرق المدفوع في الفاتورة عند غياب مستند دفعة مستقل */
  recoveredFromInvoice?: boolean;
}

export interface SeamstressInvoiceBreakdown {
  invoice: Expense;
  totalAmount: number;
  initialCashPaid: number;
  settlementPayments: CreditPayment[];
  recoveredSettlementAmount: number;
  effectivePaid: number;
  effectiveDebt: number;
}

function normalizeName(value?: string): string {
  return (value || '').trim().toLowerCase();
}

/** Recognise both new debts and invoices created before seamstressId was added to Credit. */
export function isSeamstressCredit(credit: Credit, seamstressInvoiceIds: ReadonlySet<string>): boolean {
  return Boolean(
    credit.seamstressId ||
    (credit.relatedExpenseId && seamstressInvoiceIds.has(credit.relatedExpenseId)) ||
    (credit.supplierDebt && credit.type === 'دين للخياطة')
  );
}

/** A credit is an unpaid independent invoice, so it shares the normal invoice lifecycle. */
export function makeSeamstressCreditInvoice(seamstress: Seamstress, amount: number, date: string, description: string): Partial<Expense> {
  const details = description.trim() || 'كريدي خياطة';
  return {
    seamstressId: seamstress.id, category: 'فاتورة خياطة', expenseScope: 'tailoring',
    desc: `فاتورة خياطة (${seamstress.name}): ${details}`,
    supplierName: seamstress.name, supplierPhone: seamstress.phone || '', goodsDescription: details,
    amount: 0, paidAmount: 0, totalInvoiceAmount: amount, creditAmount: amount,
    date, fundSource: 'daily',
  };
}

/**
 * يحسب تفصيل الفاتورة الواحدة للخياطة (الدفعة الأولى + دفعات التسديد اللاحقة + المتبقي الفعلي)
 * دون أي ازدواج في الاحتساب حتى لو تأخر تحديث أحد السجلين أو فُقد سجل قديم.
 */
export function computeSeamstressInvoiceBreakdown(
  invoice: Expense,
  credits: readonly Credit[] = []
): SeamstressInvoiceBreakdown {
  const linkedCredits = credits.filter(c => c.relatedExpenseId === invoice.id);
  const seenPaymentIds = new Set<string>();
  const settlementPayments: CreditPayment[] = [];

  for (const credit of linkedCredits) {
    const list = Array.isArray(credit.payments) ? credit.payments : [];
    for (const p of list) {
      if (!p) continue;
      const amt = Number(p.amount) || 0;
      if (amt <= 0) continue;
      const pid = p.id || `${credit.id}_${p.date}_${amt}`;
      if (seenPaymentIds.has(pid)) continue;
      seenPaymentIds.add(pid);
      settlementPayments.push(p);
    }
  }

  settlementPayments.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const settlementsSum = settlementPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const originalCreditAmount = linkedCredits.reduce((s, c) => s + Math.max(0, Number(c.amount) || 0), 0);
  const rawInitial = Math.max(0, Number(invoice.amount) || 0);
  const storedPaid = invoice.paidAmount !== undefined ? Math.max(0, Number(invoice.paidAmount) || 0) : rawInitial;
  const totalAmount = Math.max(
    Number(invoice.totalInvoiceAmount) || 0,
    storedPaid + Math.max(0, Number(invoice.creditAmount) || 0),
    originalCreditAmount > 0 && rawInitial <= storedPaid ? rawInitial + originalCreditAmount : 0
  );

  // الدفعة الأولى عند إنشاء الفاتورة تبقى ثابتة في invoice.amount؛
  // ولا نُقلّصها إلا إذا تبيّن أن سجلّاً قديماً زاد invoice.amount فوق (إجمالي الفاتورة - أصل الدين).
  const initialCashPaid =
    totalAmount > 0 && originalCreditAmount > 0 && rawInitial + originalCreditAmount > totalAmount
      ? Math.max(0, totalAmount - originalCreditAmount)
      : rawInitial;

  const effectivePaidRaw = Math.max(storedPaid, initialCashPaid + settlementsSum);
  const effectivePaid = totalAmount > 0 ? Math.min(totalAmount, effectivePaidRaw) : effectivePaidRaw;

  const accounted = initialCashPaid + settlementsSum;
  const recoveredSettlementAmount = Math.round(Math.max(0, effectivePaid - accounted) * 100) / 100;
  const effectiveDebt = Math.round(Math.max(0, totalAmount - effectivePaid) * 100) / 100;

  return {
    invoice,
    totalAmount,
    initialCashPaid,
    settlementPayments,
    recoveredSettlementAmount: recoveredSettlementAmount > 0.009 ? recoveredSettlementAmount : 0,
    effectivePaid,
    effectiveDebt,
  };
}

function compareRecordedPaymentsDesc(a: SeamstressRecordedPayment, b: SeamstressRecordedPayment): number {
  const dateCmp = (b.date || '').localeCompare(a.date || '');
  if (dateCmp !== 0) return dateCmp;

  if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
    return b.createdAt.localeCompare(a.createdAt);
  }

  // في نفس التاريخ ولنفس الفاتورة: دفعة تسديد الدين تأتي بعد الدفعة الأولى عند الإنشاء (فتظهر أعلى القائمة)
  const rank = (kind: SeamstressRecordedPaymentKind): number => {
    if (kind === 'standalone') return 3;
    if (kind === 'credit_settlement') return 2;
    return 1;
  };
  return rank(b.kind) - rank(a.kind);
}

/**
 * يجمع كل الدفعات المسجلة لخياطة واحدة في سجل موحّد مرتّب من الأحدث للأقدم:
 * 1) الدفعة النقدية الأولى عند تسجيل الفاتورة (إن وجدت > 0)
 * 2) دفعات تسديد الدين / الكريدي اللاحقة على الفواتير أو ديون الخياطة
 * 3) الدفعات المستقلة المسجلة في seamstressPayments
 */
export function collectSeamstressRecordedPayments(params: {
  seamstress: Pick<Seamstress, 'id' | 'name'>;
  invoices: readonly Expense[];
  credits?: readonly Credit[];
  standalonePayments?: readonly SeamstressPayment[];
}): {
  recordedPayments: SeamstressRecordedPayment[];
  invoiceBreakdowns: SeamstressInvoiceBreakdown[];
  invoiceTotal: number;
  invoicePaid: number;
  invoiceDebt: number;
  standalonePaid: number;
  totalRecordedPaid: number;
} {
  const { seamstress, invoices, credits = [], standalonePayments = [] } = params;
  const recordedPayments: SeamstressRecordedPayment[] = [];
  const seenCreditPaymentIds = new Set<string>();
  const invoiceIds = new Set(invoices.map(i => i.id));

  let invoiceTotal = 0;
  let invoicePaid = 0;
  let invoiceDebt = 0;

  const invoiceBreakdowns = invoices.map(inv => {
    const bd = computeSeamstressInvoiceBreakdown(inv, credits);
    invoiceTotal += bd.totalAmount;
    invoicePaid += bd.effectivePaid;
    invoiceDebt += bd.effectiveDebt;

    const invLabel = [
      inv.goodsDescription || inv.desc,
      inv.invoiceNumber ? `N° ${inv.invoiceNumber}` : ''
    ].filter(Boolean).join(' • ');

    if (bd.initialCashPaid > 0) {
      recordedPayments.push({
        id: `inv_init_${inv.id}`,
        relatedExpenseId: inv.id,
        seamstressId: seamstress.id,
        seamstressName: seamstress.name,
        kind: 'invoice_initial',
        amount: bd.initialCashPaid,
        date: (inv.date || '').slice(0, 10),
        createdAt: (inv as any).createdAt || inv.date,
        fundSource: inv.fundSource === 'general' ? 'general' : 'daily',
        note: invLabel || undefined,
      });
    }

    const linkedCredits = credits.filter(c => c.relatedExpenseId === inv.id);
    const creditByPaymentId = new Map<string, string>();
    for (const c of linkedCredits) {
      for (const p of c.payments || []) {
        if (p?.id) creditByPaymentId.set(p.id, c.id);
      }
    }

    for (const p of bd.settlementPayments) {
      const amt = Number(p.amount) || 0;
      if (amt <= 0) continue;
      if (p.id) seenCreditPaymentIds.add(p.id);
      const noteParts = [p.note, invLabel].filter(Boolean);
      recordedPayments.push({
        id: `cred_pay_${p.id || `${inv.id}_${p.date}_${amt}`}`,
        sourcePaymentId: p.id,
        creditId: p.creditId || (p.id ? creditByPaymentId.get(p.id) : linkedCredits[0]?.id),
        relatedExpenseId: inv.id,
        seamstressId: seamstress.id,
        seamstressName: seamstress.name,
        kind: 'credit_settlement',
        amount: amt,
        date: (p.date || '').slice(0, 10),
        createdAt: p.createdAt || p.date,
        fundSource: p.fundSource === 'general' ? 'general' : 'daily',
        note: noteParts.join(' — ') || undefined,
      });
    }

    if (bd.recoveredSettlementAmount > 0) {
      recordedPayments.push({
        id: `inv_recovered_${inv.id}`,
        relatedExpenseId: inv.id,
        seamstressId: seamstress.id,
        seamstressName: seamstress.name,
        kind: 'credit_settlement',
        amount: bd.recoveredSettlementAmount,
        date: ((inv as any).updatedAt || inv.date || '').slice(0, 10),
        createdAt: (inv as any).updatedAt || inv.date,
        fundSource: inv.fundSource === 'general' ? 'general' : 'daily',
        note: invLabel || undefined,
        recoveredFromInvoice: true,
      });
    }

    return bd;
  });

  // ديون خياطة غير مرتبطة بفاتورة محددة (إن وجدت من سجلات قديمة)
  const seamNameKey = normalizeName(seamstress.name);
  for (const credit of credits) {
    if (credit.relatedExpenseId && invoiceIds.has(credit.relatedExpenseId)) continue;
    const belongsToSeamstress =
      credit.seamstressId === seamstress.id ||
      (credit.supplierDebt && credit.type === 'دين للخياطة' && seamNameKey !== '' && normalizeName(credit.name) === seamNameKey);
    if (!belongsToSeamstress) continue;

    for (const p of credit.payments || []) {
      if (!p) continue;
      const amt = Number(p.amount) || 0;
      if (amt <= 0) continue;
      if (p.id && seenCreditPaymentIds.has(p.id)) continue;
      if (p.id) seenCreditPaymentIds.add(p.id);

      const noteParts = [p.note, credit.goodsDescription || credit.desc].filter(Boolean);
      recordedPayments.push({
        id: `cred_pay_${p.id || `${credit.id}_${p.date}_${amt}`}`,
        sourcePaymentId: p.id,
        creditId: p.creditId || credit.id,
        relatedExpenseId: credit.relatedExpenseId,
        seamstressId: seamstress.id,
        seamstressName: seamstress.name,
        kind: 'credit_settlement',
        amount: amt,
        date: (p.date || '').slice(0, 10),
        createdAt: p.createdAt || p.date,
        fundSource: p.fundSource === 'general' ? 'general' : 'daily',
        note: noteParts.join(' — ') || undefined,
      });
      invoicePaid += amt;
    }
  }

  let standalonePaid = 0;
  for (const p of standalonePayments) {
    if (!p) continue;
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    standalonePaid += amt;
    recordedPayments.push({
      id: p.id,
      sourcePaymentId: p.id,
      seamstressId: p.seamstressId || seamstress.id,
      seamstressName: p.seamstressName || seamstress.name,
      kind: 'standalone',
      amount: amt,
      date: (p.date || '').slice(0, 10),
      createdAt: p.createdAt || p.date,
      fundSource: p.fundSource === 'general' ? 'general' : 'daily',
      note: p.note,
    });
  }

  recordedPayments.sort(compareRecordedPaymentsDesc);

  return {
    recordedPayments,
    invoiceBreakdowns,
    invoiceTotal,
    invoicePaid,
    invoiceDebt,
    standalonePaid,
    totalRecordedPaid: invoicePaid + standalonePaid,
  };
}

/**
 * يجمع كل الدفعات المسجلة لجميع الخياطات (للتقرير المالي الشامل) دون تكرار.
 */
export function collectAllSeamstressesRecordedPayments(params: {
  seamstresses: readonly Seamstress[];
  seamstressPayments?: readonly SeamstressPayment[];
  expenses?: readonly Expense[];
  credits?: readonly Credit[];
}): SeamstressRecordedPayment[] {
  const { seamstresses, seamstressPayments = [], expenses = [], credits = [] } = params;
  const all: SeamstressRecordedPayment[] = [];
  const usedStandaloneIds = new Set<string>();
  const usedInvoiceIds = new Set<string>();
  const usedCreditPaymentIds = new Set<string>();

  const paymentsById = new Map<string, SeamstressPayment[]>();
  const paymentsByName = new Map<string, SeamstressPayment[]>();
  for (const p of seamstressPayments) {
    if (!p) continue;
    if (p.seamstressId) {
      const list = paymentsById.get(p.seamstressId) || [];
      list.push(p);
      paymentsById.set(p.seamstressId, list);
    }
    const nk = normalizeName(p.seamstressName);
    if (nk) {
      const list = paymentsByName.get(nk) || [];
      list.push(p);
      paymentsByName.set(nk, list);
    }
  }

  for (const seam of seamstresses) {
    const nk = normalizeName(seam.name);
    const standaloneSet = new Set<SeamstressPayment>();
    (paymentsById.get(seam.id) || []).forEach(p => standaloneSet.add(p));
    (paymentsByName.get(nk) || []).forEach(p => standaloneSet.add(p));
    const standaloneList = Array.from(standaloneSet).filter(p => !usedStandaloneIds.has(p.id));
    standaloneList.forEach(p => usedStandaloneIds.add(p.id));

    const seamInvoices = expenses.filter(e => e.seamstressId === seam.id);
    seamInvoices.forEach(inv => usedInvoiceIds.add(inv.id));

    const result = collectSeamstressRecordedPayments({
      seamstress: seam,
      invoices: seamInvoices,
      credits,
      standalonePayments: standaloneList,
    });

    for (const rec of result.recordedPayments) {
      if (rec.kind === 'credit_settlement' && rec.sourcePaymentId) {
        if (usedCreditPaymentIds.has(rec.sourcePaymentId)) continue;
        usedCreditPaymentIds.add(rec.sourcePaymentId);
      }
      all.push(rec);
    }
  }

  // أي دفعات مستقلة لخياطة حُذف سجلها من قائمة الخياطات تبقى ظاهرة في التقرير
  for (const p of seamstressPayments) {
    if (!p || usedStandaloneIds.has(p.id)) continue;
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    all.push({
      id: p.id,
      sourcePaymentId: p.id,
      seamstressId: p.seamstressId || '',
      seamstressName: p.seamstressName || 'خياطة',
      kind: 'standalone',
      amount: amt,
      date: (p.date || '').slice(0, 10),
      createdAt: p.createdAt || p.date,
      fundSource: p.fundSource === 'general' ? 'general' : 'daily',
      note: p.note,
    });
  }

  // أي فواتير خياطة لخياطة غير موجودة في القائمة الحالية
  const orphanInvoices = expenses.filter(e => e.seamstressId && !usedInvoiceIds.has(e.id));
  for (const inv of orphanInvoices) {
    const pseudoSeam = { id: inv.seamstressId!, name: inv.supplierName || 'خياطة' };
    const result = collectSeamstressRecordedPayments({
      seamstress: pseudoSeam,
      invoices: [inv],
      credits,
      standalonePayments: [],
    });
    for (const rec of result.recordedPayments) {
      if (rec.kind === 'credit_settlement' && rec.sourcePaymentId) {
        if (usedCreditPaymentIds.has(rec.sourcePaymentId)) continue;
        usedCreditPaymentIds.add(rec.sourcePaymentId);
      }
      all.push(rec);
    }
  }

  // أي دفعات تسديد دين لخياطة غير مرتبطة بفاتورة أو لخياطة حُذف سجلها
  const seamInvoiceIdSet = new Set(expenses.filter(e => e.seamstressId).map(e => e.id));
  for (const credit of credits) {
    if (!isSeamstressCredit(credit, seamInvoiceIdSet)) continue;
    const list = Array.isArray(credit.payments) ? credit.payments : [];
    for (const p of list) {
      if (!p) continue;
      const pid = p.id || `${credit.id}_${p.date}_${p.amount}`;
      if (usedCreditPaymentIds.has(pid)) continue;
      const amt = Number(p.amount) || 0;
      if (amt <= 0) continue;
      usedCreditPaymentIds.add(pid);
      all.push({
        id: `credit_pay_${credit.id}_${pid}`,
        sourcePaymentId: p.id,
        creditId: credit.id,
        relatedExpenseId: credit.relatedExpenseId,
        seamstressId: credit.seamstressId || '',
        seamstressName: credit.name || 'خياطة',
        kind: 'credit_settlement',
        amount: amt,
        date: (p.date || credit.date || '').slice(0, 10),
        createdAt: p.createdAt || p.date || credit.date,
        fundSource: p.fundSource === 'general' ? 'general' : 'daily',
        note: p.note || `تسديد دين خياطة: ${credit.desc || credit.type || ''}`.trim(),
      });
    }
  }

  all.sort(compareRecordedPaymentsDesc);
  return all;
}
