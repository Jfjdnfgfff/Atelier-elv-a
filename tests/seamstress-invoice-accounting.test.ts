import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { summarizeDailyCaisse } from '../src/utils/dailyCaisseSummary';
import { attachCreditPayments, creditRemaining } from '../src/utils/fundBalance';
import type { Credit, CreditPayment, Expense } from '../src/types';

test('independent seamstress invoice and dated debt payments affect the right funds only once', () => {
  const invoice: Expense = { id: 'invoice', seamstressId: 'seam', category: 'فاتورة خياطة', desc: 'عمل', date: '2026-10-01', amount: 200, paidAmount: 700, totalInvoiceAmount: 1000, creditAmount: 300, fundSource: 'daily', expenseScope: 'tailoring' };
  const credit: Credit = { id: 'credit', name: 'خياطة', phone: '', type: 'دين للخياطة', desc: '', amount: 800, date: '2026-10-01', relatedExpenseId: invoice.id, supplierDebt: true };
  const payments: CreditPayment[] = [
    { id: 'one', creditId: credit.id, amount: 300, date: '2026-10-02', fundSource: 'daily' },
    { id: 'two', creditId: credit.id, amount: 200, date: '2026-10-03', fundSource: 'general' },
  ];
  const credits = attachCreditPayments([credit], payments);
  const base = { sales: [], rentals: [], maintenanceOrders: [], expenses: [invoice], credits, staffPayouts: [] };
  assert.equal(creditRemaining(credits[0]), 300);
  assert.equal(summarizeDailyCaisse({ ...base, date: '2026-10-01' }).totalDailyOutflow, 200);
  assert.equal(summarizeDailyCaisse({ ...base, date: '2026-10-02' }).totalDailyOutflow, 300);
  const third = summarizeDailyCaisse({ ...base, date: '2026-10-03' });
  assert.equal(third.totalDailyOutflow, 0);
  assert.equal(third.dateCreditGeneralOutflow, 200);
});

import {
  collectAllSeamstressesRecordedPayments,
  collectSeamstressRecordedPayments,
  isSeamstressCredit,
  makeSeamstressCreditInvoice,
} from '../src/utils/seamstressCredit';

test('a new seamstress credit is an unpaid independent invoice', () => {
  const invoice = makeSeamstressCreditInvoice({ id: 's1', name: 'سميرة', phone: '0550' }, 1000, '2026-10-01', '  تفصيل  ');
  assert.equal(invoice.seamstressId, 's1');
  assert.equal(invoice.goodsDescription, 'تفصيل');
  assert.equal(invoice.amount, 0);
  assert.equal(invoice.paidAmount, 0);
  assert.equal(invoice.totalInvoiceAmount, 1000);
  assert.equal(invoice.creditAmount, 1000);
  assert.equal(invoice.expenseScope, 'tailoring');
  const day = summarizeDailyCaisse({ date: '2026-10-01', sales: [], rentals: [], maintenanceOrders: [], expenses: [invoice as Expense], credits: [], staffPayouts: [] });
  assert.equal(day.totalDailyOutflow, 0);
});

test('seamstress debt classification preserves old invoice-linked debts and excludes supplier debts', () => {
  const base: Credit = { id: 'c', name: 'اسم', phone: '', type: '', desc: '', amount: 100, date: '2026-10-01', supplierDebt: true };
  const invoiceIds = new Set(['old-invoice']);
  assert.equal(isSeamstressCredit({ ...base, seamstressId: 's1' }, invoiceIds), true);
  assert.equal(isSeamstressCredit({ ...base, relatedExpenseId: 'old-invoice' }, invoiceIds), true);
  assert.equal(isSeamstressCredit({ ...base, relatedExpenseId: 'supplier-invoice' }, invoiceIds), false);
  assert.equal(isSeamstressCredit(base, invoiceIds), false);
});

test('recorded payments list includes both initial invoice payment (26) and subsequent credit settlement (1 million) for Razika', () => {
  const razika = { id: 'seam_razika', name: 'رازيقا' };
  const invoice: Expense = {
    id: 'inv_razika_1',
    seamstressId: razika.id,
    category: 'فاتورة خياطة',
    desc: 'فاتورة خياطة (رازيقا): فساتين سهرة',
    goodsDescription: 'فساتين سهرة',
    date: '2026-11-20',
    amount: 260000,
    paidAmount: 270000,
    totalInvoiceAmount: 360000,
    creditAmount: 90000,
    fundSource: 'daily',
    expenseScope: 'tailoring',
  };
  const credit: Credit = {
    id: 'cred_razika_1',
    name: 'رازيقا',
    phone: '',
    type: 'دين للخياطة',
    desc: 'متبقي فاتورة خياطة: فساتين سهرة',
    amount: 100000,
    date: '2026-11-20',
    relatedExpenseId: invoice.id,
    seamstressId: razika.id,
    supplierDebt: true,
  };
  const settlement: CreditPayment = {
    id: 'pay_1m',
    creditId: credit.id,
    amount: 10000,
    date: '2026-11-28',
    fundSource: 'daily',
  };
  const creditsWithPayments = attachCreditPayments([credit], [settlement]);

  const result = collectSeamstressRecordedPayments({
    seamstress: razika,
    invoices: [invoice],
    credits: creditsWithPayments,
    standalonePayments: [],
  });

  assert.equal(result.invoiceTotal, 360000);
  assert.equal(result.invoicePaid, 270000);
  assert.equal(result.invoiceDebt, 90000);
  assert.equal(result.totalRecordedPaid, 270000);
  assert.equal(result.recordedPayments.length, 2);
  assert.equal(result.recordedPayments[0].kind, 'credit_settlement');
  assert.equal(result.recordedPayments[0].amount, 10000);
  assert.equal(result.recordedPayments[1].kind, 'invoice_initial');
  assert.equal(result.recordedPayments[1].amount, 260000);

  const reportPayments = collectAllSeamstressesRecordedPayments({
    seamstresses: [razika],
    seamstressPayments: [],
    expenses: [invoice],
    credits: creditsWithPayments,
  });
  assert.equal(reportPayments.length, 2);
  assert.equal(reportPayments.reduce((s, p) => s + p.amount, 0), 270000);
});

test('recorded payments self-heals when credit settlement exists before expense paidAmount syncs or when settlement doc is missing', () => {
  const razika = { id: 'seam_razika', name: 'رازيقا' };

  // الحالة أ: مستند دفعة المليون وصل قبل تحديث paidAmount في الفاتورة
  const laggingInvoice: Expense = {
    id: 'inv_a',
    seamstressId: razika.id,
    category: 'فاتورة خياطة',
    desc: 'عمل',
    date: '2026-11-20',
    amount: 260000,
    paidAmount: 260000,
    totalInvoiceAmount: 360000,
    creditAmount: 100000,
    fundSource: 'daily',
  };
  const credit: Credit = {
    id: 'cred_a',
    name: 'رازيقا',
    phone: '',
    type: 'دين للخياطة',
    desc: 'عمل',
    amount: 100000,
    date: '2026-11-20',
    relatedExpenseId: laggingInvoice.id,
    seamstressId: razika.id,
    supplierDebt: true,
    payments: [{ id: 'p_1m', creditId: 'cred_a', amount: 10000, date: '2026-11-20', fundSource: 'daily' }],
  };
  const resA = collectSeamstressRecordedPayments({
    seamstress: razika,
    invoices: [laggingInvoice],
    credits: [credit],
  });
  assert.equal(resA.invoicePaid, 270000);
  assert.equal(resA.invoiceDebt, 90000);
  assert.equal(resA.recordedPayments.length, 2);
  // في نفس التاريخ تظهر دفعة التسديد (الأحدث) فوق دفعة الفاتورة الأولى
  assert.equal(resA.recordedPayments[0].kind, 'credit_settlement');
  assert.equal(resA.recordedPayments[0].amount, 10000);
  assert.equal(resA.recordedPayments[1].kind, 'invoice_initial');
  assert.equal(resA.recordedPayments[1].amount, 260000);

  // الحالة ب: paidAmount محدّث (270000) ومستند CreditPayment مفقود من السحابة
  const orphanPaidInvoice: Expense = {
    id: 'inv_b',
    seamstressId: razika.id,
    category: 'فاتورة خياطة',
    desc: 'عمل',
    date: '2026-11-20',
    amount: 260000,
    paidAmount: 270000,
    totalInvoiceAmount: 360000,
    creditAmount: 90000,
    fundSource: 'daily',
  };
  const resB = collectSeamstressRecordedPayments({
    seamstress: razika,
    invoices: [orphanPaidInvoice],
    credits: [],
  });
  assert.equal(resB.invoicePaid, 270000);
  assert.equal(resB.invoiceDebt, 90000);
  assert.equal(resB.recordedPayments.length, 2);
  assert.equal(resB.recordedPayments[0].amount, 10000);
  assert.equal(resB.recordedPayments[0].recoveredFromInvoice, true);
  assert.equal(resB.recordedPayments[1].amount, 260000);
});
