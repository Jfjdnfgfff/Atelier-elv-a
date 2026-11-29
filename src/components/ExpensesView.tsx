import React, { useState, useMemo, useEffect } from 'react';
import { Expense, Supplier, Credit, FundSource, StaffPayout, StaffMember, Seamstress, SeamstressPayment } from '../types';
import { LettersInput, NumbersInput } from './Shared';
import { sanitizeName, sanitizePhone, sanitizeText } from '../utils/security';
import { downloadElementAsPng } from '../utils/pngDownload';
import { openPrintInterface } from '../utils/printInterface';
import { FundSourcePicker } from './FundSourcePicker';
import { buildUnifiedExpensesSummary } from '../utils/expensesFeed';
import { matchesPersonQuery } from '../utils/personSearch';
import {
  Building2,
  Receipt,
  Clock,
  Download,
  Printer,
  FileText,
  DollarSign,
  Phone,
  Calendar,
  MessageSquare,
  AlertCircle,
  Plus,
  Check,
  Trash2,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Zap,
  Droplets,
  Sparkles,
  Package,
  Scissors,
  Wrench,
  Truck,
  Coffee,
  Tag,
  Filter,
  Wallet,
  Landmark,
  Users
} from 'lucide-react';

interface ExpensesViewProps {
  expenses: Expense[];
  suppliers?: Supplier[];
  credits?: Credit[];
  staffPayouts?: StaffPayout[];
  staffMembers?: StaffMember[];
  seamstresses?: Seamstress[];
  seamstressPayments?: SeamstressPayment[];
  onAddExpense: (exp: any) => void;
  onDeleteExpense: (id: string) => void;
  onSettleSupplierCredit?: (expenseId: string, paidNow: number) => void;
  onAddSupplier?: (sup: Supplier) => void;
  onDeleteStaffPayout?: (id: string) => void;
  onDeleteSeamstressPayment?: (id: string) => void;
  onDeleteCreditPayment?: (id: string) => void;
  onOpenStaffPayoutsModal?: () => void;
  onOpenSeamstressAccounts?: () => void;
  /** الرصيد المتوفر حالياً في الصندوق العام (الخزينة) */
  generalFundBalance?: number;
}

export const ExpensesView: React.FC<ExpensesViewProps> = React.memo(({
  expenses,
  suppliers = [],
  credits = [],
  staffPayouts = [],
  staffMembers = [],
  seamstresses = [],
  seamstressPayments = [],
  onAddExpense,
  onDeleteExpense,
  onSettleSupplierCredit,
  onAddSupplier,
  onDeleteStaffPayout,
  onDeleteSeamstressPayment,
  onDeleteCreditPayment,
  onOpenStaffPayoutsModal,
  onOpenSeamstressAccounts,
  generalFundBalance = 0
}) => {
  const todayLocal = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  // Mode: 'supplier' (خلاص وشراء من المورد) vs 'general' (مصاريف عامة وتجهيزات)
  const [activeFormTab, setActiveFormTab] = useState<'supplier' | 'general'>('supplier');
  const [filterTab, setFilterTab] = useState<'all' | 'staff' | 'seamstresses' | 'suppliers' | 'general' | 'has_credit'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [expenseDateFilter, setExpenseDateFilter] = useState<'all' | 'today' | 'this_month' | 'custom'>('all');
  const [customExpenseDate, setCustomExpenseDate] = useState<string>(todayLocal);
  const [search, setSearch] = useState('');

  // General Expense Form State
  const [generalDesc, setGeneralDesc] = useState('');
  const [generalAmount, setGeneralAmount] = useState<number | ''>('');
  const [generalCategory, setGeneralCategory] = useState('كراء وإيجار المحل (Loyer)');
  const [generalPeriodNote, setGeneralPeriodNote] = useState('');
  const [generalDate, setGeneralDate] = useState(new Date().toISOString().split('T')[0]);
  const [generalFundSource, setGeneralFundSource] = useState<FundSource>('daily');

  // Supplier Expense Form State
  const [selectedSupplierName, setSelectedSupplierName] = useState('');
  const [customSupplierName, setCustomSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [goodsDescription, setGoodsDescription] = useState('');
  const [totalInvoiceAmount, setTotalInvoiceAmount] = useState<number | ''>('');
  const [supplierPaidAmount, setSupplierPaidAmount] = useState<number | ''>('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [supplierNotes, setSupplierNotes] = useState('');
  const [supplierDate, setSupplierDate] = useState(new Date().toISOString().split('T')[0]);
  const [supplierFundSource, setSupplierFundSource] = useState<FundSource>('daily');

  // Quick Settle Modal State
  const [settleModalExpense, setSettleModalExpense] = useState<Expense | null>(null);
  const [settleAmount, setSettleAmount] = useState<number | ''>('');

  // Voucher Print Modal State
  const [voucherExpense, setVoucherExpense] = useState<Expense | null>(null);

  const generalCategories = [
    'كراء وإيجار المحل (Loyer)',
    'فواتير الكهرباء والغاز',
    'فواتير الماء',
    'فواتير الإنترنت والهاتف',
    'أجور ورواتب العمال ومساعدين',
    'غسيل وتنظيف جاف ومصبغة (Pressing)',
    'تغليف وأكياس وعلب الفساتين',
    'لوازم وأدوات وخيوط الخياطة والأقمشة',
    'صيانة وتجهيزات وديكور المحل',
    'تسويق وإعلانات وتصوير فوتوغرافي',
    'مصاريف نقل وشحن وتوصيل السلع',
    'ضرائب ورسوم قانونية ومحاسبية',
    'ضيافة واستقبال الزبائن',
    'مصاريف تشغيلية ونثرية أخرى'
  ];

  const rentPeriods = [
    'شهر جانفي', 'شهر فيفري', 'شهر مارس', 'شهر أفريل',
    'شهر ماي', 'شهر جوان', 'شهر جويلية', 'شهر أوت',
    'شهر سبتمبر', 'شهر أكتوبر', 'شهر نوفمبر', 'شهر ديسمبر',
    'كراء 3 أشهر', 'كراء 6 أشهر', 'كراء سنوي'
  ];

  const quickGoodsSuggestions = [
    'فساتين سهرة وأعراس جديدة',
    'قفاطين ملكية ومطرزة',
    'أطقم رسمية وبليزرات',
    'أقمشة حرير، ساتان ودانتيل',
    'طرحات وإكسسوارات وحقائب سهرة',
    'برنوس وكراكو تقليدي'
  ];

  // Calculated remaining credit for supplier form
  const safeTotal = typeof totalInvoiceAmount === 'number' ? totalInvoiceAmount : 0;
  const safePaid = typeof supplierPaidAmount === 'number' ? supplierPaidAmount : 0;
  const calculatedCredit = Math.max(0, safeTotal - safePaid);

  const handleSupplierSelect = (name: string) => {
    setSelectedSupplierName(name);
    if (name === '__new__') {
      setCustomSupplierName('');
      setSupplierPhone('');
    } else {
      const sup = suppliers.find(s => s.name === name);
      if (sup) {
        setCustomSupplierName(sup.name);
        setSupplierPhone(sup.phone || '');
      }
    }
  };

  const handleQuickGoodsAdd = (item: string) => {
    if (!goodsDescription) {
      setGoodsDescription(item);
    } else if (!goodsDescription.includes(item)) {
      setGoodsDescription(prev => `${prev} + ${item}`);
    }
  };

  const handleGeneralSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!generalDesc.trim() || !generalAmount) return;

    onAddExpense({
      desc: generalDesc.trim(),
      amount: Number(generalAmount),
      category: generalCategory,
      periodNote: generalPeriodNote ? generalPeriodNote.trim() : undefined,
      date: generalDate,
      isSupplierPurchase: false,
      fundSource: generalFundSource
    });

    setGeneralDesc('');
    setGeneralAmount('');
    setGeneralPeriodNote('');
  };

  const handleSupplierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalSupplierName = selectedSupplierName === '__new__' 
      ? customSupplierName.trim() 
      : (selectedSupplierName.trim() || customSupplierName.trim());

    if (!finalSupplierName) {
      alert('يرجى اختيار أو كتابة اسم المورد');
      return;
    }
    if (!goodsDescription.trim()) {
      alert('يرجى توضيح ماذا شريت على المورد (تفاصيل السلعة)');
      return;
    }
    if (!totalInvoiceAmount || Number(totalInvoiceAmount) <= 0) {
      alert('يرجى إدخال إجمالي مبلغ السلعة / الفاتورة');
      return;
    }

    const totalVal = Number(totalInvoiceAmount);
    const paidVal = supplierPaidAmount === '' ? 0 : Number(supplierPaidAmount);
    const creditVal = Math.max(0, totalVal - paidVal);

    // Save new supplier if not already in list
    if (onAddSupplier && finalSupplierName && !suppliers.some(s => s.name.toLowerCase() === finalSupplierName.toLowerCase())) {
      onAddSupplier({
        id: 'sup_' + Date.now(),
        name: finalSupplierName,
        phone: supplierPhone.trim() || undefined,
        category: goodsDescription.substring(0, 30)
      });
    }

    onAddExpense({
      category: 'خلاص وشراء سلعة من المورد',
      desc: `شراء من المورد (${finalSupplierName}): ${goodsDescription.trim()}`,
      amount: paidVal, // Actual cash spent now
      date: supplierDate,
      fundSource: supplierFundSource,
      isSupplierPurchase: true,
      supplierName: finalSupplierName,
      supplierPhone: supplierPhone.trim(),
      goodsDescription: goodsDescription.trim(),
      totalInvoiceAmount: totalVal,
      paidAmount: paidVal,
      creditAmount: creditVal,
      invoiceNumber: invoiceNumber.trim() || undefined,
      notes: supplierNotes.trim() || undefined
    });

    // Reset Form
    setSelectedSupplierName('');
    setCustomSupplierName('');
    setSupplierPhone('');
    setGoodsDescription('');
    setTotalInvoiceAmount('');
    setSupplierPaidAmount('');
    setInvoiceNumber('');
    setSupplierNotes('');
  };

  // Settle Debt for a supplier purchase
  const handleOpenSettle = (exp: Expense) => {
    setSettleModalExpense(exp);
    setSettleAmount(exp.creditAmount || 0);
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleModalExpense || !settleAmount || Number(settleAmount) <= 0) return;
    
    if (onSettleSupplierCredit) {
      onSettleSupplierCredit(settleModalExpense.id, Number(settleAmount));
    }
    setSettleModalExpense(null);
    setSettleAmount('');
  };

  // ملخص موحّد يشمل مصاريف المحل، مشتريات الموردين، دفعات العمال، ودفعات الخياطات دون أي ازدواج
  const {
    entries: unifiedEntries,
    supplierExpenses,
    generalExpenses: generalExpensesList,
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
  } = useMemo(
    () =>
      buildUnifiedExpensesSummary({
        expenses,
        credits,
        staffPayouts,
        staffMembers,
        suppliers,
        seamstresses,
        seamstressPayments,
      }),
    [expenses, credits, staffPayouts, staffMembers, suppliers, seamstresses, seamstressPayments]
  );

  const staffEntriesCount = useMemo(
    () => unifiedEntries.filter(e => e.entryType === 'staff_payout').length,
    [unifiedEntries]
  );
  const seamstressEntriesCount = useMemo(
    () => unifiedEntries.filter(e => e.entryType === 'seamstress_payment').length,
    [unifiedEntries]
  );

  // Filtered Unified List
  const filteredEntries = useMemo(() => {
    return unifiedEntries.filter(item => {
      if (filterTab === 'staff' && item.entryType !== 'staff_payout') return false;
      if (filterTab === 'seamstresses' && item.entryType !== 'seamstress_payment') return false;
      if (filterTab === 'suppliers' && !(item.entryType === 'expense' && item.expense?.isSupplierPurchase)) return false;
      if (filterTab === 'general' && !(item.entryType === 'expense' && !item.expense?.isSupplierPurchase)) return false;
      if (
        filterTab === 'has_credit' &&
        !(item.entryType === 'expense' && item.expense?.isSupplierPurchase && (item.expense.creditAmount || 0) > 0)
      ) {
        return false;
      }

      if (selectedCategoryFilter !== 'all') {
        if (selectedCategoryFilter === 'دفعات وأتعاب الخياطات') {
          if (item.entryType !== 'seamstress_payment') return false;
        } else if (selectedCategoryFilter === 'أجور ورواتب العمال ومساعدين') {
          if (item.entryType !== 'staff_payout' && item.category !== selectedCategoryFilter) return false;
        } else if (selectedCategoryFilter === 'مشتريات موردين') {
          if (!(item.entryType === 'expense' && item.expense?.isSupplierPurchase)) return false;
        } else {
          if (item.entryType !== 'expense' || item.expense?.isSupplierPurchase || item.category !== selectedCategoryFilter) {
            return false;
          }
        }
      }

      if (expenseDateFilter === 'today' && item.date !== todayLocal) return false;
      if (expenseDateFilter === 'this_month' && item.date.slice(0, 7) !== todayLocal.slice(0, 7)) return false;
      if (expenseDateFilter === 'custom' && customExpenseDate && item.date !== customExpenseDate) return false;

      if (search.trim()) {
        return matchesPersonQuery(search, {
          names: [item.searchText],
          phones: [item.phone],
        });
      }
      return true;
    });
  }, [unifiedEntries, filterTab, selectedCategoryFilter, expenseDateFilter, customExpenseDate, todayLocal, search]);

  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  useEffect(() => {
    setCurrentPage(1);
  }, [filterTab, selectedCategoryFilter, expenseDateFilter, customExpenseDate, search]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const paginatedEntries = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, currentPage]);

  return (
    <div className="space-y-6 p-3 sm:p-6" dir="rtl">
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h2 className="text-xl font-bold text-blue-600 flex items-center gap-2">
              <span>مصاريف البوتيك، الموردين، العمال والخياطات</span>
              <span className="text-xs bg-slate-100 text-slate-700 px-3 py-1 rounded-xl font-bold">
                {unifiedEntries.length} عملية
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-normal mt-0.5">
              كل دفعة للعمال أو الخياطات، فواتير السلعة والموردين، ومصاريف المحل تظهر هنا تلقائياً مع مصدر الدفع والتاريخ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenStaffPayoutsModal && (
              <button
                type="button"
                onClick={onOpenStaffPayoutsModal}
                className="px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
              >
                <Users className="w-3.5 h-3.5" />
                <span>صرف للعمال</span>
              </button>
            )}
            {onOpenSeamstressAccounts && (
              <button
                type="button"
                onClick={onOpenSeamstressAccounts}
                className="px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>دفعات الخياطات</span>
              </button>
            )}
            <button
              onClick={() => setActiveFormTab('supplier')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeFormTab === 'supplier'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>خلاص وشراء من مورد</span>
            </button>
            <button
              onClick={() => setActiveFormTab('general')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeFormTab === 'general'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>مصاريف المحل العامة</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-2xl">
            <span className="text-[11px] text-slate-500 font-normal block mb-0.5">مشتريات الموردين (كاش):</span>
            <span className="text-base sm:text-lg font-bold text-slate-900 font-mono">
              {totalPaidSupplier.toLocaleString()} دج
            </span>
            <span className="text-[10px] text-slate-400 block mt-0.5">({supplierExpenses.length} فاتورة شراء)</span>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-2xl">
            <span className="text-[11px] text-slate-500 font-normal block mb-0.5">ديون الموردين المتبقية:</span>
            <span className="text-base sm:text-lg font-bold text-rose-600 font-mono">
              {totalSupplierDebts.toLocaleString()} دج
            </span>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              ({supplierExpenses.filter(e => (e.creditAmount || 0) > 0).length} موردين بانتظار الخلاص)
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-2xl">
            <span className="text-[11px] text-slate-500 font-normal block mb-0.5">مصاريف المحل والتشغيل:</span>
            <span className="text-base sm:text-lg font-bold text-slate-900 font-mono">
              {totalPaidGeneral.toLocaleString()} دج
            </span>
            <span className="text-[10px] text-slate-400 block mt-0.5">({generalExpensesList.length} بنود مصاريف)</span>
          </div>

          <div className="bg-slate-900 text-white p-3.5 rounded-2xl shadow-xs">
            <span className="text-[11px] text-slate-300 font-normal block mb-0.5">المجموع الكلي المدفوع:</span>
            <span className="text-base sm:text-lg font-bold text-white font-mono">
              {totalCashOut.toLocaleString()} دج
            </span>
            <span className="text-[10px] text-slate-400 block mt-0.5">إجمالي السيولة الخارجة من الصندوق</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="bg-indigo-50/70 border border-indigo-100 p-2.5 rounded-xl">
            <span className="text-indigo-800 text-[11px] font-bold block flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>إيجار وكراء المحل (Loyer)</span>
            </span>
            <span className="text-sm font-bold font-mono text-indigo-950 block mt-1">
              {rentTotal.toLocaleString()} دج
            </span>
          </div>

          <div className="bg-amber-50/70 border border-amber-100 p-2.5 rounded-xl">
            <span className="text-amber-800 text-[11px] font-bold block flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-600" />
              <span>كهرباء، ماء وإنترنت</span>
            </span>
            <span className="text-sm font-bold font-mono text-amber-950 block mt-1">
              {billsTotal.toLocaleString()} دج
            </span>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-100 p-2.5 rounded-xl">
            <span className="text-emerald-800 text-[11px] font-bold block flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>أجور ودفعات العمال</span>
            </span>
            <span className="text-sm font-bold font-mono text-emerald-950 block mt-1">
              {salariesTotal.toLocaleString()} دج
            </span>
          </div>

          <div className="bg-teal-50/70 border border-teal-100 p-2.5 rounded-xl">
            <span className="text-teal-800 text-[11px] font-bold block flex items-center gap-1">
              <Scissors className="w-3.5 h-3.5 text-teal-600" />
              <span>دفعات وأتعاب الخياطات</span>
            </span>
            <span className="text-sm font-bold font-mono text-teal-950 block mt-1">
              {totalSeamstressPaid.toLocaleString()} دج
            </span>
          </div>

          <div className="bg-purple-50/70 border border-purple-100 p-2.5 rounded-xl">
            <span className="text-purple-800 text-[11px] font-bold block flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-purple-600" />
              <span>غسيل، تنظيف وتغليف</span>
            </span>
            <span className="text-sm font-bold font-mono text-purple-950 block mt-1">
              {pressingPackagingTotal.toLocaleString()} دج
            </span>
          </div>
        </div>
      </div>

      {activeFormTab === 'supplier' ? (
        /* Form 1: Supplier Purchase & Payout (خلاص وشراء السلعة من المورد) */
        <form onSubmit={handleSupplierSubmit} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex justify-between items-center pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-sm">
                <Building2 className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">تسجيل خلاص وشراء سلعة من مورد</h3>
                <p className="text-[11px] text-slate-500">سجل ماذا شريت على المورد، المبلغ المدفوع، والمتبقي كريدي.</p>
              </div>
            </div>
            <span className="text-[10px] bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-1 rounded-lg font-medium">
              سلعة وفواتير موردين
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                اسم المورد *
              </label>
              <div className="space-y-1.5">
                <select
                  value={selectedSupplierName}
                  onChange={(e) => handleSupplierSelect(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:border-slate-400"
                >
                  <option value="">-- اختر من قائمة الموردين أو اكتب جديد --</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.name}>
                      {s.name} {s.phone ? `(${s.phone})` : ''} {s.addressOrCity ? `[${s.addressOrCity}]` : ''}
                    </option>
                  ))}
                  <option value="__new__">+ كتابة اسم مورد جديد يدويًا</option>
                </select>

                {(selectedSupplierName === '__new__' || selectedSupplierName === '' || !suppliers.some(s => s.name === selectedSupplierName)) && (
                  <LettersInput
                    required
                    value={customSupplierName}
                    onChange={setCustomSupplierName}
                    placeholder="اكتب اسم المورد (أحرف فقط)..."
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400 focus:bg-white"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                هاتف المورد (أرقام فقط)
              </label>
              <NumbersInput
                allowPlus
                value={supplierPhone}
                onChange={setSupplierPhone}
                placeholder="05 / 06 / 07..."
                className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">تاريخ المعاملة</label>
                <input
                  type="date"
                  value={supplierDate}
                  onChange={(e) => setSupplierDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">رقم الفاتورة/الوصل</label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="مثال: #INV-402"
                  className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-medium focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-xs font-medium text-slate-800">
                ماذا شريت عليه (تفاصيل السلعة المشتراة) *
              </label>
              <span className="text-[10px] text-slate-400 font-normal">يمكنك النقر على الاقتراحات السريعة أدناه</span>
            </div>
            <textarea
              required
              rows={2}
              value={goodsDescription}
              onChange={(e) => setGoodsDescription(e.target.value)}
              placeholder="مثال: 5 فساتين سهرة تركية موديل 2026 + 3 قفاطين ملكية مطرزة باليد + 10 حقائب سهرة..."
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-normal focus:outline-none focus:border-slate-400"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {quickGoodsSuggestions.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleQuickGoodsAdd(item)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all"
                >
                  + {item}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 space-y-3">
            <div className="text-xs font-medium text-slate-800 flex items-center justify-between">
              <span>الحساب المالي للسلعة (الخلاص والكريدي):</span>
              <span className="text-[11px] text-slate-600 font-medium">
                {calculatedCredit > 0 ? `متبقي كريدي: ${calculatedCredit.toLocaleString()} دج` : 'خالص بالكامل كاش'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  1. إجمالي مبلغ السلعة / الفاتورة (دج) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={totalInvoiceAmount}
                  onChange={(e) => {
                    const val = e.target.value === '' ? '' : Number(e.target.value);
                    setTotalInvoiceAmount(val);
                    if (supplierPaidAmount === '' && typeof val === 'number') {
                      setSupplierPaidAmount(val);
                    }
                  }}
                  placeholder="0"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    2. شحال خلصته كاش (المدفوع) (دج) *
                  </label>
                  {typeof totalInvoiceAmount === 'number' && (
                    <button
                      type="button"
                      onClick={() => setSupplierPaidAmount(totalInvoiceAmount)}
                      className="text-[10px] text-slate-600 hover:text-slate-900 font-bold underline"
                    >
                      خلاص كامل
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  max={safeTotal || undefined}
                  value={supplierPaidAmount}
                  onChange={(e) => setSupplierPaidAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  3. شحال كريدي (دين متبقي للمورد)
                </label>
                <div className="w-full rounded-xl px-3 py-2 text-xs font-bold border border-slate-200 bg-white flex items-center justify-between text-slate-900">
                  <span>{calculatedCredit.toLocaleString()} دج</span>
                  <span className={`text-[10px] font-bold ${calculatedCredit > 0 ? 'text-black' : 'text-slate-400'}`}>
                    {calculatedCredit > 0 ? 'دين للمورد' : 'صافي 0 دج'}
                  </span>
                </div>
              </div>
            </div>

            {calculatedCredit > 0 && (
              <div className="bg-white border border-slate-200 p-2.5 rounded-xl text-xs text-slate-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span>
                  <strong>تنبيه الديون:</strong> سيتم تسجيل مبلغ <strong>{calculatedCredit.toLocaleString()} دج</strong> تلقائياً في <u>سجل الديون (كريدي الموردين)</u> حتى تتمكن من متابعته وتسديده لاحقاً بدقة.
                </span>
              </div>
            )}
          </div>

          <FundSourcePicker
            value={supplierFundSource}
            onChange={setSupplierFundSource}
            generalFundBalance={generalFundBalance}
            amount={supplierPaidAmount}
          />

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">ملاحظات إضافية (اختياري)</label>
            <input
              type="text"
              value={supplierNotes}
              onChange={(e) => setSupplierNotes(e.target.value)}
              placeholder="مثال: دفعة أولى كاش والباقي عند وصول شحنة الأسبوع القادم..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
            />
          </div>

          <button
            type="submit"
            className={`w-full py-3 px-4 active:scale-[0.99] text-white rounded-xl text-xs sm:text-sm font-bold transition-all shadow-xs flex items-center justify-center gap-2 ${
              supplierFundSource === 'general' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            <Check className="w-4 h-4" />
            <span className="text-center">
              حفظ عملية الشراء وخلاص المورد — خصم من {supplierFundSource === 'general' ? 'الصندوق العام (الخزينة)' : 'صندوق اليوم (الدرج)'}
            </span>
          </button>
        </form>
      ) : (
        /* Form 2: General Boutique Expenses (مصاريف عامة وتشغيلية) */
        <form onSubmit={handleGeneralSubmit} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex justify-between items-center pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-sm">
                <Receipt className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">تسجيل مصروف عام للمحل</h3>
                <p className="text-[11px] text-slate-500 font-normal">مصاريف التنظيف الجاف (Pressing)، الكراء، الفواتير، التغليف، والصيانة.</p>
              </div>
            </div>
            <span className="text-[10px] bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-1 rounded-lg font-medium">
              مصاريف عامة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">بيان المصروف * (حروف فقط)</label>
              <LettersInput
                required
                value={generalDesc}
                onChange={setGeneralDesc}
                placeholder="مثال: كراء المحل لشهر جانفي / فاتورة الكهرباء / أكياس وتغليف..."
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-normal focus:outline-none focus:border-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">المبلغ (دج) *</label>
              <input
                type="number"
                required
                min="1"
                value={generalAmount}
                onChange={(e) => setGeneralAmount(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="0"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">التصنيف التفصيلي *</label>
              <select
                value={generalCategory}
                onChange={(e) => setGeneralCategory(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-slate-400 bg-white"
              >
                {generalCategories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-bold text-slate-500 mb-1.5">اختيار تصنيف سريع:</span>
            <div className="flex flex-wrap gap-1.5">
              {generalCategories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setGeneralCategory(cat);
                    if ((cat.includes('كراء') || cat.includes('إيجار')) && !generalDesc) {
                      setGeneralDesc('كراء وإيجار المحل');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    generalCategory === cat
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {(generalCategory.includes('كراء') || generalCategory.includes('إيجار')) && (
            <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>تحديد فترة الإيجار (اختر الشهر لإدراجه تلقائياً في السجل والوصل):</span>
                </span>
                {generalPeriodNote && (
                  <span className="text-[11px] bg-indigo-600 text-white px-2 py-0.5 rounded-md font-bold">
                    المحدد: {generalPeriodNote}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {rentPeriods.map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setGeneralPeriodNote(p);
                      setGeneralDesc(`كراء وإيجار المحل - ${p}`);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                      generalPeriodNote === p
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          <FundSourcePicker
            value={generalFundSource}
            onChange={setGeneralFundSource}
            generalFundBalance={generalFundBalance}
            amount={generalAmount}
          />

          <div className="flex items-center gap-3">
            <div className="w-48">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ دفع المصروف</label>
              <input
                type="date"
                required
                value={generalDate}
                onChange={(e) => setGeneralDate(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-800"
              />
            </div>
          </div>

          <button
            type="submit"
            className={`w-full py-2.5 sm:py-3 text-white rounded-xl text-xs sm:text-sm font-bold transition-all shadow-xs active:scale-[0.98] flex items-center justify-center gap-1.5 ${
              generalFundSource === 'general'
                ? 'bg-indigo-600 hover:bg-indigo-700'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {generalFundSource === 'general' ? <Landmark className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
            <span>
              إضافة المصروف العام — خصم من {generalFundSource === 'general' ? 'الصندوق العام (الخزينة)' : 'صندوق اليوم (الدرج)'}
            </span>
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">سجل المصاريف، دفعات العمال، الخياطات والموردين</h3>
            <p className="text-xs text-slate-500 font-normal">تتبع كافة المدفوعات الصادرة من صندوق اليوم أو الصندوق العام بدقة.</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterTab === 'all' ? 'bg-slate-900 text-white font-bold shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              الكل ({unifiedEntries.length})
            </button>
            <button
              onClick={() => setFilterTab('staff')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                filterTab === 'staff' ? 'bg-emerald-700 text-white font-bold shadow-xs' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>دفعات العمال ({staffEntriesCount})</span>
            </button>
            <button
              onClick={() => setFilterTab('seamstresses')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                filterTab === 'seamstresses' ? 'bg-teal-700 text-white font-bold shadow-xs' : 'bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200/70'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>دفعات الخياطات ({seamstressEntriesCount})</span>
            </button>
            <button
              onClick={() => setFilterTab('suppliers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                filterTab === 'suppliers' ? 'bg-slate-900 text-white font-bold shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>مشتريات الموردين ({supplierExpenses.length})</span>
            </button>
            <button
              onClick={() => setFilterTab('has_credit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                filterTab === 'has_credit' ? 'bg-slate-900 text-white font-bold shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>متبقي كريدي للمورد ({supplierExpenses.filter(e => (e.creditAmount || 0) > 0).length})</span>
            </button>
            <button
              onClick={() => setFilterTab('general')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                filterTab === 'general' ? 'bg-slate-900 text-white font-bold shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>مصاريف عامة ({generalExpensesList.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو برقم الهاتف (عامل، خياطة، مورد)، السلعة، أو بيان المصروف..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-normal text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={expenseDateFilter}
              onChange={(e) => setExpenseDateFilter(e.target.value as typeof expenseDateFilter)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:border-slate-400"
            >
              <option value="all">كل التواريخ</option>
              <option value="today">دفعات اليوم ({todayLocal})</option>
              <option value="this_month">هذا الشهر</option>
              <option value="custom">تاريخ محدد...</option>
            </select>
            {expenseDateFilter === 'custom' && (
              <input
                type="date"
                value={customExpenseDate}
                onChange={(e) => setCustomExpenseDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-slate-900"
              />
            )}
          </div>

          <div className="sm:w-60">
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:border-slate-400"
            >
              <option value="all">جميع التصنيفات والمصاريف</option>
              <option value="دفعات وأتعاب الخياطات">دفعات وأتعاب الخياطات</option>
              <option value="مشتريات موردين">مشتريات موردين</option>
              {generalCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="text-center py-10 text-slate-400">
            <Receipt className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            <p className="text-xs font-medium">لا توجد أي مصاريف أو دفعات مطابقة للبحث.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {paginatedEntries.map(entry => {
              if (entry.entryType === 'staff_payout' && entry.staffPayout) {
                const p = entry.staffPayout;
                return (
                  <div
                    key={entry.id}
                    className="p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/20 transition-all hover:border-emerald-300"
                  >
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-emerald-100/80 text-emerald-900 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Users className="w-3 h-3 text-emerald-700" />
                            <span>دفعة عامل/ة:</span>
                            <span>{p.name}</span>
                          </span>
                          {entry.phone && (
                            <span className="bg-white text-slate-600 border border-slate-200 text-[10px] font-mono px-2 py-0.5 rounded-md flex items-center gap-1" dir="ltr">
                              <Phone className="w-2.5 h-2.5 text-slate-400" />
                              <span>{entry.phone}</span>
                            </span>
                          )}
                          <span className="bg-white text-slate-700 border border-slate-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                            {p.type || 'راتب شهري'}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{entry.date}</span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                              entry.fundSource === 'general'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {entry.fundSource === 'general'
                              ? <><Landmark className="w-3 h-3" /><span>من الصندوق العام</span></>
                              : <><Wallet className="w-3 h-3" /><span>من صندوق اليوم</span></>}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-slate-800 mt-1 flex flex-wrap items-center gap-2">
                          <span>صرف {p.type || 'راتب'} للعامل/ة <strong>{p.name}</strong></span>
                          {p.absenceDeduction ? (
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-600">
                              خصم غياب: -{p.absenceDeduction.toLocaleString()} دج
                            </span>
                          ) : null}
                          {p.advancesDeduction ? (
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-600">
                              خصم تسبيق: -{p.advancesDeduction.toLocaleString()} دج
                            </span>
                          ) : null}
                          {p.bonus ? (
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded border border-emerald-200 text-emerald-700">
                              مكافأة: +{p.bonus.toLocaleString()} دج
                            </span>
                          ) : null}
                          {p.notes && (
                            <span className="text-[11px] text-slate-500">• {p.notes}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-emerald-100">
                        <span className="text-sm font-bold text-slate-900 font-mono">
                          {entry.amount.toLocaleString()} دج
                        </span>
                        {onDeleteStaffPayout && (
                          <button
                            onClick={() => {
                              if (window.confirm(`هل تريد حذف دفعة العامل (${p.name}) بقيمة ${entry.amount.toLocaleString()} دج؟`)) {
                                onDeleteStaffPayout(p.id);
                              }
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="حذف دفعة العامل"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              if (entry.entryType === 'seamstress_payment' && entry.seamstressPayment) {
                const rec = entry.seamstressPayment;
                const kindLabel =
                  rec.kind === 'credit_settlement'
                    ? 'تسديد دين فاتورة'
                    : rec.kind === 'invoice_initial'
                    ? 'دفعة فاتورة خياطة'
                    : 'دفعة مستقلة';

                return (
                  <div
                    key={entry.id}
                    className="p-4 rounded-2xl border border-teal-200/80 bg-teal-50/20 transition-all hover:border-teal-300"
                  >
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-teal-100/80 text-teal-900 border border-teal-200 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Scissors className="w-3 h-3 text-teal-700" />
                            <span>دفعة خياطة:</span>
                            <span>{rec.seamstressName}</span>
                          </span>
                          <span className="bg-white text-teal-800 border border-teal-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                            {kindLabel}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{entry.date}</span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                              entry.fundSource === 'general'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {entry.fundSource === 'general'
                              ? <><Landmark className="w-3 h-3" /><span>من الصندوق العام</span></>
                              : <><Wallet className="w-3 h-3" /><span>من صندوق اليوم</span></>}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-slate-800 mt-1">
                          {rec.note || `دفعة مسددة للخياطة ${rec.seamstressName}`}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-teal-100">
                        <span className="text-sm font-bold text-slate-900 font-mono">
                          {entry.amount.toLocaleString()} دج
                        </span>
                        {rec.kind === 'standalone' && rec.sourcePaymentId && onDeleteSeamstressPayment && (
                          <button
                            onClick={() => onDeleteSeamstressPayment(rec.sourcePaymentId!)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="حذف الدفعة المستقلة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        {rec.kind === 'credit_settlement' && !rec.recoveredFromInvoice && rec.sourcePaymentId && onDeleteCreditPayment && (
                          <button
                            onClick={() => onDeleteCreditPayment(rec.sourcePaymentId!)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="حذف دفعة تسديد الدين"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        {rec.kind === 'invoice_initial' && rec.relatedExpenseId && (
                          <button
                            onClick={() => onDeleteExpense(rec.relatedExpenseId!)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="حذف فاتورة الخياطة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              const exp = entry.expense!;
              const isSupplier = exp.isSupplierPurchase;
              const hasCredit = isSupplier && (exp.creditAmount || 0) > 0;
              const paidVal = exp.paidAmount !== undefined ? exp.paidAmount : exp.amount;

              return (
                <div
                  key={exp.id}
                  className="p-4 rounded-2xl border border-slate-200/80 bg-white transition-all hover:border-slate-300"
                >
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isSupplier ? (
                          <span className="bg-slate-100 text-slate-800 border border-slate-200/70 text-[10px] font-medium px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-slate-500" />
                            <span>مورد:</span>
                            <span className="font-bold">{exp.supplierName || 'مورد'}</span>
                          </span>
                        ) : (
                          <span className="bg-slate-100 text-slate-800 border border-slate-200/70 text-[10px] font-medium px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Receipt className="w-3 h-3 text-slate-500" />
                            <span className="font-bold">{exp.category}</span>
                          </span>
                        )}

                        {exp.supplierPhone && (
                          <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-mono flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{exp.supplierPhone}</span>
                          </span>
                        )}

                        {exp.invoiceNumber && (
                          <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-mono font-medium">
                            وصل #{exp.invoiceNumber}
                          </span>
                        )}

                        <span className="text-[10px] text-slate-400 font-normal flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          <span>{new Date(exp.date).toLocaleDateString('ar-DZ')}</span>
                        </span>

                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                            exp.fundSource === 'general'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                          title="مصدر خصم هذا المصروف"
                        >
                          {exp.fundSource === 'general'
                            ? <><Landmark className="w-3 h-3" /><span>من الصندوق العام</span></>
                            : <><Wallet className="w-3 h-3" /><span>من صندوق اليوم</span></>}
                        </span>
                      </div>

                      {isSupplier ? (
                        <div>
                          <div className="text-xs font-bold text-slate-900 mt-1">
                            <span className="text-slate-500 font-normal">السلعة المشتراة: </span>
                            {exp.goodsDescription || exp.desc}
                          </div>
                          {exp.notes && (
                            <div className="text-[11px] text-slate-500 font-normal mt-0.5 flex items-center gap-1">
                              <MessageSquare className="w-3 h-3 text-slate-400" />
                              <span>ملاحظة: {exp.notes}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs font-medium text-slate-800 mt-1 flex flex-wrap items-center gap-1.5">
                          <span>{exp.desc}</span>
                          {exp.periodNote && (
                            <span className="text-[10px] bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded-md border border-indigo-200">
                              {exp.periodNote}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
                      {isSupplier ? (
                        <div className="flex items-center gap-3 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80">
                          {exp.totalInvoiceAmount && (
                            <div className="text-center">
                              <span className="text-[9px] text-slate-400 font-normal block">إجمالي السلعة</span>
                              <span className="text-xs font-bold text-slate-800 font-mono">
                                {exp.totalInvoiceAmount.toLocaleString()} دج
                              </span>
                            </div>
                          )}

                          <div className="text-center border-r border-slate-200 pr-3">
                            <span className="text-[9px] text-slate-500 font-normal block">المسدد كاش</span>
                            <span className="text-xs font-bold text-slate-900 font-mono">
                              {paidVal.toLocaleString()} دج
                            </span>
                          </div>

                          <div className="text-center border-r border-slate-200 pr-3">
                            <span className="text-[9px] text-slate-500 font-normal block">الكريدي المتبقي</span>
                            <span className={`text-xs font-bold font-mono ${
                              (exp.creditAmount || 0) > 0 ? 'text-rose-600' : 'text-slate-400'
                            }`}>
                              {(exp.creditAmount || 0).toLocaleString()} دج
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-left">
                          <span className="text-sm font-bold text-slate-900 font-mono">
                            {exp.amount.toLocaleString()} دج
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        {isSupplier && hasCredit && (
                          <button
                            onClick={() => handleOpenSettle(exp)}
                            className="bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition-all shadow-xs flex items-center gap-1 active:scale-95"
                            title="تسديد الكريدي المتبقي للمورد"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            <span>تسديد كريدي</span>
                          </button>
                        )}

                        {isSupplier && (
                          <button
                            onClick={() => setVoucherExpense(exp)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                            title="عرض وطباعة وصل الشراء"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="حذف السجل"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80 mt-4">
            <div className="text-xs text-slate-500 font-medium">
              عرض {((currentPage - 1) * PAGE_SIZE) + 1} - {Math.min(currentPage * PAGE_SIZE, filteredEntries.length)} من إجمالي {filteredEntries.length} عملية
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all"
              >
                <ChevronRight className="w-4 h-4" />
                <span>السابق</span>
              </button>
              
              <div className="flex items-center gap-1 text-xs font-bold text-slate-800 px-2">
                <span>صفحة</span>
                <span className="font-mono bg-white border border-slate-200 px-2 py-0.5 rounded-lg">{currentPage}</span>
                <span>من</span>
                <span className="font-mono">{totalPages}</span>
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-all"
              >
                <span>التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {settleModalExpense && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-xl border border-slate-200/80 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-slate-700" />
                  <span>تسديد كريدي المورد</span>
                </h3>
                <p className="text-xs text-slate-500 font-normal mt-0.5">
                  تسجيل دفعة نقدية جديدة للمورد لتخفيض أو تصفية الدين المتبقي.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleModalExpense(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 p-3.5 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-normal">المورد:</span>
                <span className="font-bold text-slate-900">{settleModalExpense.supplierName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-normal">السلعة المشتراة:</span>
                <span className="font-medium text-slate-800 line-clamp-1">{settleModalExpense.goodsDescription || settleModalExpense.desc}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-normal">إجمالي الفاتورة:</span>
                <span className="font-bold text-slate-900 font-mono">{settleModalExpense.totalInvoiceAmount?.toLocaleString()} دج</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-normal">المدفوع سابقاً:</span>
                <span className="font-bold text-slate-900 font-mono">{(settleModalExpense.paidAmount || settleModalExpense.amount).toLocaleString()} دج</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <span className="text-slate-700 font-medium">الكريدي المتبقي حالياً:</span>
                <span className="font-bold text-rose-600 font-mono text-sm">{(settleModalExpense.creditAmount || 0).toLocaleString()} دج</span>
              </div>
            </div>

            <form onSubmit={handleConfirmSettle} className="space-y-3">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    المبلغ المسدد الآن (دج) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setSettleAmount(settleModalExpense.creditAmount || 0)}
                    className="text-[10px] text-slate-600 hover:text-slate-900 font-medium underline"
                  >
                    تسديد كامل الكريدي
                  </button>
                </div>
                <input
                  type="number"
                  required
                  min="1"
                  max={settleModalExpense.creditAmount || undefined}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>تأكيد خلاص المبلغ للمورد</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettleModalExpense(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-xl transition-all"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {voucherExpense && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-xl border border-slate-200/80 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-slate-700" />
                  <span>وصل شراء وخلاص من المورد</span>
                </h3>
                <p className="text-[11px] text-slate-400">وثيقة إثبات استلام السلعة والمدفوعات</p>
              </div>
              <button
                onClick={() => setVoucherExpense(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div id="expenseVoucherPrint" className="bg-slate-50 p-4 rounded-xl space-y-3 text-xs border border-slate-200/80">
              <div className="flex justify-between">
                <span className="text-slate-500 font-normal">اسم المورد:</span>
                <span className="font-bold text-slate-900">{voucherExpense.supplierName}</span>
              </div>
              {voucherExpense.supplierPhone && (
                <div className="flex justify-between">
                  <span className="text-slate-500 font-normal">هاتف المورد:</span>
                  <span className="font-mono text-slate-700">{voucherExpense.supplierPhone}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500 font-normal">تاريخ الشراء:</span>
                <span className="font-mono font-medium text-slate-700">{new Date(voucherExpense.date).toLocaleDateString('ar-DZ')}</span>
              </div>
              <div className="border-t border-slate-200/80 pt-2">
                <span className="text-slate-500 font-normal block mb-1">السلعة المشتراة:</span>
                <p className="bg-white p-2.5 rounded-lg border border-slate-200 font-medium text-slate-800">
                  {voucherExpense.goodsDescription || voucherExpense.desc}
                </p>
              </div>

              <div className="border-t border-slate-200/80 pt-2 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600 font-normal">إجمالي قيمة السلعة:</span>
                  <span className="font-bold font-mono">{voucherExpense.totalInvoiceAmount?.toLocaleString()} دج</span>
                </div>
                <div className="flex justify-between text-slate-900">
                  <span className="font-normal">المبلغ المسدد كاش:</span>
                  <span className="font-bold font-mono">{(voucherExpense.paidAmount || voucherExpense.amount).toLocaleString()} دج</span>
                </div>
                <div className="flex justify-between text-slate-900">
                  <span className="font-normal">المتبقي كريدي للمورد:</span>
                  <span className="font-bold text-rose-600 font-mono">{(voucherExpense.creditAmount || 0).toLocaleString()} دج</span>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('expenseVoucherPrint');
                  if (!el || !voucherExpense) return;
                  void downloadElementAsPng(el, `وصل_شراء_${voucherExpense.supplierName || 'مورد'}`).catch(() => {
                    alert('تعذر تنزيل الصورة بصيغة PNG');
                  });
                }}
                className="flex-1 py-2 bg-slate-700 text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition-all flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل صور PNG</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!voucherExpense) return;
                  openPrintInterface({
                    title: `وصل شراء ${voucherExpense.supplierName || ''}`,
                    fileName: `وصل_شراء_${voucherExpense.supplierName || 'مورد'}`,
                    sourceElement: document.getElementById('expenseVoucherPrint'),
                  });
                }}
                className="flex-1 py-2 bg-slate-900 text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition-all flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة الوصل</span>
              </button>
              <button
                onClick={() => setVoucherExpense(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
