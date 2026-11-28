import type {
  Credit,
  Expense,
  FundSource,
  Seamstress,
  SeamstressPayment,
  StaffMember,
  StaffPayout,
  Supplier,
} from '../types';
import {
  collectAllSeamstressesRecordedPayments,
  type SeamstressRecordedPayment,
} from './seamstressCredit';
import { normalizeSearchText } from './searchIndexCore';

export type UnifiedExpenseEntryType =
  | 'expense'
  | 'staff_payout'
  | 'seamstress_payment';

export interface UnifiedExpenseEntry {
  id: string;
  entryType: UnifiedExpenseEntryType;
  date: string; // YYYY-MM-DD
  sortKey: string;
  amount: number;
  fundSource: FundSource;
  category: string;
  searchText: string;
  phone?: string;
  expense?: Expense;
  staffPayout?: StaffPayout;
  seamstressPayment?: SeamstressRecordedPayment;
  linkedSeamstressInvoice?: Expense;
}

export interface UnifiedExpensesSummary {
  entries: UnifiedExpenseEntry[];
  supplierExpenses: Expense[];
  generalExpenses: Expense[];
  seamstressRecordedPayments: SeamstressRecordedPayment[];
  totalPaidSupplier: number;
  totalSupplierDebts: number;
  totalPaidGeneral: number;
  totalStaffPayouts: number;
  totalSeamstressPaid: number;
  totalCashOut: number;
  rentTotal: number;
  billsTotal: number;
  salariesTotal: number;
  pressingPackagingTotal: number;
}

function toDayKey(raw?: string): string {
  if (!raw) return '';
  const clean = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) return clean.slice(0, 10);
  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return clean.slice(0, 10);
}

export function buildUnifiedExpensesSummary(params: {
  expenses: readonly Expense[];
  credits?: readonly Credit[];
  staffPayouts?: readonly StaffPayout[];
  staffMembers?: readonly StaffMember[];
  suppliers?: readonly Supplier[];
  seamstresses?: readonly Seamstress[];
  seamstressPayments?: readonly SeamstressPayment[];
}): UnifiedExpensesSummary {
  const {
    expenses,
    credits = [],
    staffPayouts = [],
    staffMembers = [],
    suppliers = [],
    seamstresses = [],
    seamstressPayments = [],
  } = params;

  const invoiceById = new Map<string, Expense>();
  for (const exp of expenses) {
    if (exp?.id) invoiceById.set(exp.id, exp);
  }

  const findStaffPhone = (staffId?: string, name?: string): string | undefined => {
    if (staffId) {
      const byId = staffMembers.find(s => s.id === staffId);
      if (byId?.phone) return byId.phone;
    }
    const norm = normalizeSearchText(name || '');
    if (!norm) return undefined;
    return staffMembers.find(s => normalizeSearchText(s.name) === norm)?.phone;
  };

  const findSupplierPhone = (name?: string): string | undefined => {
    const norm = normalizeSearchText(name || '');
    if (!norm) return undefined;
    return suppliers.find(s => normalizeSearchText(s.name) === norm)?.phone;
  };

  const findSeamstressPhone = (seamstressId?: string, name?: string): string | undefined => {
    if (seamstressId) {
      const byId = seamstresses.find(s => s.id === seamstressId);
      if (byId?.phone) return byId.phone;
    }
    const norm = normalizeSearchText(name || '');
    if (!norm) return undefined;
    return seamstresses.find(s => normalizeSearchText(s.name) === norm)?.phone;
  };

  // فواتير الموردين (غير الخياطات) والمصاريف العامة المباشرة
  const supplierExpenses = expenses.filter(
    e => Boolean(e.isSupplierPurchase) && !e.seamstressId
  );
  const generalExpenses = expenses.filter(
    e => !e.isSupplierPurchase && !e.seamstressId
  );

  // جميع الدفعات الفعلية للخياطات (دفعة أولى عند الفاتورة + تسديد دين فاتورة + دفعة مستقلة) بدون ازدواج
  const seamstressRecordedPayments = collectAllSeamstressesRecordedPayments({
    seamstresses,
    seamstressPayments,
    expenses,
    credits,
  });

  const entries: UnifiedExpenseEntry[] = [];

  for (const exp of expenses) {
    if (exp.seamstressId) continue; // دفعات الخياطات تُمثَّل عبر seamstressRecordedPayments بدقة كل دفعة وتاريخها
    const day = toDayKey(exp.date);
    const paidVal = exp.isSupplierPurchase
      ? Number(exp.paidAmount !== undefined ? exp.paidAmount : exp.amount) || 0
      : Number(exp.amount) || 0;
    const supPhone = exp.isSupplierPurchase ? findSupplierPhone(exp.supplierName) : undefined;
    entries.push({
      id: exp.id,
      entryType: 'expense',
      date: day,
      sortKey: `${day}_${exp.date || ''}_1_${exp.id}`,
      amount: paidVal,
      fundSource: exp.fundSource === 'general' ? 'general' : 'daily',
      category: exp.isSupplierPurchase
        ? 'مشتريات موردين'
        : exp.category || 'مصاريف عامة',
      phone: supPhone,
      searchText: [
        exp.desc,
        exp.category,
        exp.supplierName,
        supPhone,
        exp.goodsDescription,
        exp.invoiceNumber,
        exp.periodNote,
        exp.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      expense: exp,
    });
  }

  for (const payout of staffPayouts) {
    const amt = Number(payout.amount) || 0;
    if (amt <= 0) continue;
    const day = toDayKey(payout.date);
    const workerPhone = findStaffPhone(payout.staffId, payout.name);
    entries.push({
      id: `staff_${payout.id}`,
      entryType: 'staff_payout',
      date: day,
      sortKey: `${day}_${payout.createdAt || payout.date || ''}_3_${payout.id}`,
      amount: amt,
      fundSource: payout.fundSource === 'general' ? 'general' : 'daily',
      category: 'أجور ورواتب العمال ومساعدين',
      phone: workerPhone,
      searchText: [
        'عامل',
        'عمال',
        'راتب',
        'رواتب',
        'أجور',
        payout.name,
        workerPhone,
        payout.type,
        payout.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      staffPayout: payout,
    });
  }

  for (const rec of seamstressRecordedPayments) {
    const amt = Number(rec.amount) || 0;
    if (amt <= 0) continue;
    const day = toDayKey(rec.date);
    const linkedInvoice = rec.relatedExpenseId
      ? invoiceById.get(rec.relatedExpenseId)
      : undefined;
    const seamPhone = findSeamstressPhone(rec.seamstressId, rec.seamstressName);
    entries.push({
      id: `seam_${rec.id}`,
      entryType: 'seamstress_payment',
      date: day,
      sortKey: `${day}_${rec.createdAt || rec.date || ''}_2_${rec.id}`,
      amount: amt,
      fundSource: rec.fundSource === 'general' ? 'general' : 'daily',
      category: 'دفعات وأتعاب الخياطات',
      phone: seamPhone,
      searchText: [
        'خياطة',
        'خياطات',
        rec.seamstressName,
        seamPhone,
        rec.note,
        linkedInvoice?.goodsDescription,
        linkedInvoice?.desc,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      seamstressPayment: rec,
      linkedSeamstressInvoice: linkedInvoice,
    });
  }

  entries.sort((a, b) => {
    const dCmp = (b.date || '').localeCompare(a.date || '');
    if (dCmp !== 0) return dCmp;
    return b.sortKey.localeCompare(a.sortKey);
  });

  const totalPaidSupplier = supplierExpenses.reduce(
    (s, e) => s + (Number(e.paidAmount !== undefined ? e.paidAmount : e.amount) || 0),
    0
  );
  const totalSupplierDebts = supplierExpenses.reduce(
    (s, e) => s + (Number(e.creditAmount) || 0),
    0
  );
  const totalPaidGeneral = generalExpenses.reduce(
    (s, e) => s + (Number(e.amount) || 0),
    0
  );
  const totalStaffPayouts = staffPayouts.reduce(
    (s, p) => s + (Number(p.amount) || 0),
    0
  );
  const totalSeamstressPaid = seamstressRecordedPayments.reduce(
    (s, p) => s + (Number(p.amount) || 0),
    0
  );

  const totalCashOut =
    totalPaidSupplier +
    totalPaidGeneral +
    totalStaffPayouts +
    totalSeamstressPaid;

  const rentTotal = generalExpenses
    .filter(e => e.category?.includes('كراء') || e.category?.includes('إيجار'))
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const billsTotal = generalExpenses
    .filter(
      e =>
        e.category?.includes('كهرباء') ||
        e.category?.includes('ماء') ||
        e.category?.includes('إنترنت') ||
        e.category?.includes('فواتير')
    )
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const manualSalariesTotal = generalExpenses
    .filter(e => e.category?.includes('أجور') || e.category?.includes('رواتب'))
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const salariesTotal = manualSalariesTotal + totalStaffPayouts;

  const pressingPackagingTotal = generalExpenses
    .filter(
      e =>
        e.category?.includes('غسيل') ||
        e.category?.includes('تنظيف') ||
        e.category?.includes('تغليف') ||
        e.category?.includes('أكياس')
    )
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  return {
    entries,
    supplierExpenses,
    generalExpenses,
    seamstressRecordedPayments,
    totalPaidSupplier,
    totalSupplierDebts,
    totalPaidGeneral,
    totalStaffPayouts,
    totalSeamstressPaid,
    totalCashOut,
    rentTotal,
    billsTotal,
    salariesTotal,
    pressingPackagingTotal,
  };
}
