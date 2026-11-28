import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildUnifiedExpensesSummary } from '../src/utils/expensesFeed';
import { summarizeDailyCaisse } from '../src/utils/dailyCaisseSummary';
import { attachCreditPayments } from '../src/utils/fundBalance';
import { matchesPersonQuery } from '../src/utils/personSearch';
import type { Credit, CreditPayment, Expense, Seamstress, SeamstressPayment, StaffMember, StaffPayout } from '../src/types';

test('unified expenses feed includes all worker payouts and all seamstress payments without double counting', () => {
  const razika: Seamstress = { id: 'seam_1', name: 'رازيقا' };

  const generalBill: Expense = {
    id: 'exp_bill',
    category: 'فواتير الكهرباء والغاز',
    desc: 'فاتورة الكهرباء',
    amount: 5000,
    date: '2026-11-18',
    fundSource: 'daily',
  };

  const seamstressInvoice: Expense = {
    id: 'exp_seam_inv',
    seamstressId: razika.id,
    category: 'فاتورة خياطة',
    desc: 'فاتورة خياطة رازيقا',
    goodsDescription: 'فساتين',
    amount: 260000,
    paidAmount: 270000,
    totalInvoiceAmount: 360000,
    creditAmount: 90000,
    date: '2026-11-20',
    fundSource: 'daily',
  };

  const seamstressCredit: Credit = {
    id: 'cred_seam',
    name: 'رازيقا',
    phone: '',
    type: 'دين للخياطة',
    desc: 'متبقي فاتورة خياطة',
    amount: 100000,
    date: '2026-11-20',
    relatedExpenseId: seamstressInvoice.id,
    seamstressId: razika.id,
    supplierDebt: true,
  };

  const settlement1M: CreditPayment = {
    id: 'cp_1m',
    creditId: seamstressCredit.id,
    amount: 10000,
    date: '2026-11-26',
    fundSource: 'general',
  };

  const standaloneSeamPay: SeamstressPayment = {
    id: 'sp_1',
    seamstressId: razika.id,
    seamstressName: 'رازيقا',
    amount: 15000,
    date: '2026-11-27',
    fundSource: 'daily',
    note: 'دفعة على الحساب',
  };

  const workerPayout: StaffPayout = {
    id: 'staff_pay_1',
    staffId: 'w_1',
    name: 'ياسمين',
    amount: 35000,
    type: 'راتب شهري',
    date: '2026-11-28',
    fundSource: 'general',
    notes: 'راتب نوفمبر',
  };

  const summary = buildUnifiedExpensesSummary({
    expenses: [generalBill, seamstressInvoice],
    credits: attachCreditPayments([seamstressCredit], [settlement1M]),
    staffPayouts: [workerPayout],
    seamstresses: [razika],
    seamstressPayments: [standaloneSeamPay],
  });

  // 1 فاتورة كهرباء + 1 راتب عامل + 3 دفعات خياطة (260k + 10k + 15k) = 5 عمليات
  assert.equal(summary.entries.length, 5);
  assert.equal(summary.entries[0].entryType, 'staff_payout');
  assert.equal(summary.entries[0].amount, 35000);
  assert.equal(summary.entries[0].fundSource, 'general');
  assert.equal(summary.entries[0].date, '2026-11-28');

  assert.equal(summary.totalStaffPayouts, 35000);
  assert.equal(summary.salariesTotal, 35000);
  assert.equal(summary.totalSeamstressPaid, 285000); // 260000 + 10000 + 15000
  assert.equal(summary.totalPaidGeneral, 5000);
  assert.equal(summary.totalCashOut, 325000); // 5000 + 35000 + 285000
});

test('staff payouts respect daily vs general fund source and custom date in daily caisse summary', () => {
  const payouts: StaffPayout[] = [
    {
      id: 'p_daily',
      name: 'آمال',
      amount: 12000,
      type: 'تسليف (عربون)',
      date: '2026-11-25',
      fundSource: 'daily',
    },
    {
      id: 'p_general',
      name: 'ياسمين',
      amount: 35000,
      type: 'راتب شهري',
      date: '2026-11-25',
      fundSource: 'general',
    },
  ];

  const day = summarizeDailyCaisse({
    date: '2026-11-25',
    sales: [],
    rentals: [],
    maintenanceOrders: [],
    expenses: [],
    credits: [],
    staffPayouts: payouts,
    seamstressPayments: [],
  });

  assert.equal(day.dateStaffPayouts.length, 2);
  assert.equal(day.dateStaffPayoutsPaid, 12000);
  assert.equal(day.dateStaffPayoutsGeneral, 35000);
  assert.equal(day.totalDailyOutflow, 12000);
});

test('staff salary search matches worker by Arabic name variants and by phone number formats', () => {
  const staff: StaffMember = {
    id: 'w_fatima',
    name: 'إيمان فاطمة بن علي',
    role: 'مساعدة بيع وكراء',
    phone: '0550 12 34 56',
    baseSalary: 35000,
    salaryType: 'monthly',
    workDaysPerMonth: 26,
  };

  // مطابقة بالاسم مع اختلاف الهمزات والتاء المربوطة وترتيب الكلمات
  assert.equal(matchesPersonQuery('ايمان فاطمه', { names: [staff.name], phones: [staff.phone] }), true);
  assert.equal(matchesPersonQuery('بن علي ايمان', { names: [staff.name], phones: [staff.phone] }), true);

  // مطابقة برقم الهاتف مع أو بدون مسافات أو مع +213 أو أرقام عربية
  assert.equal(matchesPersonQuery('0550123456', { names: [staff.name], phones: [staff.phone] }), true);
  assert.equal(matchesPersonQuery('+213550123456', { names: [staff.name], phones: [staff.phone] }), true);
  assert.equal(matchesPersonQuery('٠٥٥٠١٢٣٤', { names: [staff.name], phones: [staff.phone] }), true);
  assert.equal(matchesPersonQuery('0770999999', { names: [staff.name], phones: [staff.phone] }), false);

  // ربط رقم هاتف العامل تلقائياً بدفعات الرواتب في سجل المصاريف الموحّد
  const summary = buildUnifiedExpensesSummary({
    expenses: [],
    staffMembers: [staff],
    staffPayouts: [
      {
        id: 'pay_1',
        name: 'ايمان فاطمه بن علي',
        amount: 35000,
        type: 'راتب شهري',
        date: '2026-11-28',
        fundSource: 'daily',
      },
    ],
  });

  assert.equal(summary.entries.length, 1);
  assert.equal(summary.entries[0].phone, '0550 12 34 56');
  assert.equal(
    matchesPersonQuery('0550123456', {
      names: [summary.entries[0].searchText],
      phones: [summary.entries[0].phone],
    }),
    true
  );
});

