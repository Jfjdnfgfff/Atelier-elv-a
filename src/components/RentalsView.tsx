import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Rental, ClothItem, FundSource } from '../types';
import { FundSourcePicker } from './FundSourcePicker';
import { VirtualizedList } from './VirtualizedList';
import { getListImage } from '../utils/imageUtils';
import { matchesPersonQuery } from '../utils/personSearch';
import { 
  Shirt, 
  Crown, 
  Calendar, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  FileText, 
  MessageSquare, 
  Edit3, 
  Trash2, 
  X, 
  Info,
  Check
} from 'lucide-react';

interface RentalsViewProps {
  rentals: Rental[];
  clothes: ClothItem[];
  onAddRental: (preselectedItemId?: string) => void;
  onEditRental: (rental: Rental) => void;
  onDeleteRental: (id: string) => void;
  onActivateRental?: (rental: Rental, collectedAmount?: number, notes?: string, fundSource?: FundSource, handoverPaymentDate?: string) => void;
  onOpenReturnModal: (rental: Rental) => void;
  onOpenReceiptModal: (rental: Rental) => void;
  onSendMessage: (rental: Rental) => void;
  onScanBarcode?: () => void;
  generalFundBalance?: number;
}

export const RentalsView: React.FC<RentalsViewProps> = React.memo(({
  rentals,
  clothes,
  onAddRental,
  onEditRental,
  onDeleteRental,
  onActivateRental,
  onOpenReturnModal,
  onOpenReceiptModal,
  onSendMessage,
  onScanBarcode,
  generalFundBalance = 0
}) => {
  const [filter, setFilter] = useState<'all' | 'reserved' | 'active' | 'overdue' | 'returned'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'returns_today' | 'starts_today' | 'this_week' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<string>('');
  const [search, setSearch] = useState('');
  const [handoverModalRental, setHandoverModalRental] = useState<Rental | null>(null);
  const [handoverCollectedAmount, setHandoverCollectedAmount] = useState<number>(0);
  const [handoverNotes, setHandoverNotes] = useState<string>('');
  const [handoverFundSource, setHandoverFundSource] = useState<FundSource>('daily');
  // تاريخ دخول المبلغ المحصل في الصندوق (يوم تسجيل المدخول في حساب الدرج/الخزينة)
  const [handoverPaymentDate, setHandoverPaymentDate] = useState<string>('');

  const today = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const parseDateUtcMs = (dateStr: string | undefined): number | null => {
    if (!dateStr) return null;
    const clean = dateStr.trim().slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
    if (!match) return null;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };

  const addDays = (dateStr: string, days: number): string => {
    const baseMs = parseDateUtcMs(dateStr);
    if (baseMs === null) return dateStr;
    const shifted = new Date(baseMs + Number(days) * 86400000);
    return shifted.toISOString().split('T')[0];
  };

  const rentClothesBarcodeMap = useMemo(() => {
    const map = new Map<string, ClothItem>();
    for (let i = 0; i < clothes.length; i++) {
      const c = clothes[i];
      if (c.purpose === 'rent' || c.purpose === 'both') {
        if (c.barcode) map.set(c.barcode.trim().toLowerCase(), c);
        if (c.id) map.set(c.id.trim().toLowerCase(), c);
      }
    }
    return map;
  }, [clothes]);

  const getDaysDiffFromToday = (dateStr: string) => {
    const d1 = parseDateUtcMs(dateStr);
    const d2 = parseDateUtcMs(today);
    if (d1 === null || d2 === null) return 0;
    return Math.round((d1 - d2) / 86400000);
  };

  const openHandoverModal = (rental: Rental) => {
    setHandoverModalRental(rental);
    setHandoverCollectedAmount(rental.remainingAmount || 0);
    setHandoverNotes('');
    setHandoverFundSource((rental.fundSource as FundSource) || 'daily');
    // افتراضياً: المبلغ يدخل الصندوق اليوم
    setHandoverPaymentDate(today);
  };

  const confirmHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverModalRental) return;
    if (onActivateRental) {
      onActivateRental(
        handoverModalRental,
        Number(handoverCollectedAmount) || 0,
        handoverNotes.trim(),
        handoverFundSource,
        handoverPaymentDate || today
      );
    }
    setHandoverModalRental(null);
  };

  // Handheld laser barcode reader listener on Rentals View
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA';
      if (isInput) return;

      const currentTime = Date.now();
      if (currentTime - lastKeyTime > 90) {
        buffer = '';
      }
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        if (buffer.length >= 3) {
          e.preventDefault();
          const cleanCode = buffer.trim().toLowerCase();
          const found = rentClothesBarcodeMap.get(cleanCode);
          if (found) {
            onAddRental(found.id);
          }
          buffer = '';
        }
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rentClothesBarcodeMap, onAddRental]);

  const deferredSearch = useDeferredValue(search);

  // Status classification with memoization
  const {
    reservedRentals,
    activeRentalsList,
    overdueRentalsList,
    returnedRentalsList,
    dateCounts,
    filteredRentals
  } = useMemo(() => {
    const toDay = (v?: string) => (v || '').trim().slice(0, 10);
    const reserved = rentals.filter(r => r.status === 'reserved');
    const activeList = rentals.filter(r => r.status === 'active' && toDay(r.expectedReturnDate) >= today);
    const overdueList = rentals.filter(r => r.status === 'active' && toDay(r.expectedReturnDate) < today);
    const returnedList = rentals.filter(r => r.status === 'returned');

    // فلتر الحالة أولاً حتى تعكس أرقام التواريخ القسم المختار بدقة
    const statusMatched = rentals.filter(r => {
      const isReserved = r.status === 'reserved';
      const isReturned = r.status === 'returned';
      const isOverdue = r.status === 'active' && toDay(r.expectedReturnDate) < today;
      const isActive = r.status === 'active' && !isOverdue;

      if (filter === 'reserved' && !isReserved) return false;
      if (filter === 'active' && !isActive) return false;
      if (filter === 'overdue' && !isOverdue) return false;
      if (filter === 'returned' && !isReturned) return false;
      return true;
    });

    const matchesDateMode = (r: Rental, mode: typeof dateFilter, targetCustom: string): boolean => {
      const startStr = toDay(r.startDate);
      const returnStr = toDay(r.expectedReturnDate);
      const payStr = toDay(r.paymentDate || r.createdAt);
      const handoverPayStr = toDay(r.handoverPaymentDate || r.handoverDate);

      if (mode === 'returns_today') return returnStr === today;
      if (mode === 'starts_today') return startStr === today;
      if (mode === 'this_week') {
        const startDiff = getDaysDiffFromToday(startStr);
        const returnDiff = getDaysDiffFromToday(returnStr);
        return (startDiff >= 0 && startDiff <= 7) || (returnDiff >= 0 && returnDiff <= 7);
      }
      if (mode === 'custom') {
        if (!targetCustom) return true;
        return (
          startStr === targetCustom ||
          returnStr === targetCustom ||
          payStr === targetCustom ||
          handoverPayStr === targetCustom
        );
      }
      return true;
    };

    const counts = {
      all: statusMatched.length,
      returns_today: statusMatched.filter(r => matchesDateMode(r, 'returns_today', customDate)).length,
      starts_today: statusMatched.filter(r => matchesDateMode(r, 'starts_today', customDate)).length,
      this_week: statusMatched.filter(r => matchesDateMode(r, 'this_week', customDate)).length,
      custom: customDate ? statusMatched.filter(r => matchesDateMode(r, 'custom', customDate)).length : statusMatched.length,
    };

    const filtered = statusMatched.filter(r => {
      if (!matchesDateMode(r, dateFilter, customDate)) return false;

      if (deferredSearch.trim()) {
        return matchesPersonQuery(deferredSearch, {
          names: [r.customerName, r.itemName, r.notes],
          phones: [r.customerPhone, r.customerIdNumber],
        });
      }
      return true;
    });

    return {
      reservedRentals: reserved,
      activeRentalsList: activeList,
      overdueRentalsList: overdueList,
      returnedRentalsList: returnedList,
      dateCounts: counts,
      filteredRentals: filtered
    };
  }, [rentals, filter, dateFilter, customDate, deferredSearch, today]);

  return (
    <div className="space-y-4 sm:space-y-5 p-3 sm:p-6" dir="rtl">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-gradient-to-r from-sky-50/70 via-white to-blue-50/70 p-4 sm:p-5 rounded-2xl border border-sky-100 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs">
              <Calendar className="w-4 h-4" />
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>سجل كراء وحجز الفساتين</span>
            </h2>
            <div className="flex items-center gap-1.5">
              <span className="text-xs bg-sky-100/80 text-sky-800 px-2.5 py-0.5 rounded-md font-bold border border-sky-200">
                {activeRentalsList.length + overdueRentalsList.length} كراء جاري
              </span>
              {reservedRentals.length > 0 && (
                <span className="text-xs bg-amber-50 text-amber-800 px-2.5 py-0.5 rounded-md font-bold border border-amber-200">
                  {reservedRentals.length} حجز مستقبلي
                </span>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-600 font-normal mt-1 mr-10">
            إدارة الكراء الفوري، الفساتين المستأجرة مستقبلاً (الحجوزات)، ومتابعة التسليم وتصفية الحسابات.
          </p>
        </div>

        <div className="flex gap-2 w-full sm:w-auto">
          {onScanBarcode && (
            <button
              onClick={onScanBarcode}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-white hover:bg-sky-50 text-sky-800 px-3.5 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 border border-sky-200 shadow-2xs"
              title="مسح باركود الفستان لبدء كراء جديد"
            >
              <svg className="w-3.5 h-3.5 text-sky-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M7 12h10" />
              </svg>
              <span>كراء بالباركود</span>
            </button>
          )}

          <button
            onClick={() => onAddRental()}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs hover:shadow-md hover:shadow-sky-500/20 active:scale-95"
          >
            + تسجيل كراء / حجز
          </button>
        </div>
      </div>

      <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row gap-3 justify-between items-center">
        <div className="flex gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 hide-scrollbar">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs transition-all shrink-0 font-medium ${
              filter === 'all' 
                ? 'bg-sky-600 text-white shadow-xs font-bold' 
                : 'bg-slate-100 text-slate-600 hover:bg-sky-50 hover:text-sky-700'
            }`}
          >
            الكل ({rentals.length})
          </button>

          <button
            onClick={() => setFilter('reserved')}
            className={`px-3 py-1.5 rounded-xl text-xs transition-all shrink-0 flex items-center gap-1.5 font-medium ${
              filter === 'reserved' 
                ? 'bg-amber-600 text-white shadow-xs font-bold' 
                : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
            }`}
          >
            <span>مستأجرة مستقبلاً</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
              filter === 'reserved' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
            }`}>
              {reservedRentals.length}
            </span>
          </button>

          <button
            onClick={() => setFilter('active')}
            className={`px-3 py-1.5 rounded-xl text-xs transition-all shrink-0 flex items-center gap-1.5 font-medium ${
              filter === 'active' 
                ? 'bg-emerald-600 text-white shadow-xs font-bold' 
                : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
            }`}
          >
            <span>جارية عند الزبون</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
              filter === 'active' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
            }`}>
              {activeRentalsList.length}
            </span>
          </button>

          <button
            onClick={() => setFilter('overdue')}
            className={`px-3 py-1.5 rounded-xl text-xs transition-all shrink-0 flex items-center gap-1.5 font-medium ${
              filter === 'overdue' 
                ? 'bg-rose-700 text-white shadow-xs font-bold' 
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/60'
            }`}
          >
            <span>متأخرة عن الإرجاع</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
              filter === 'overdue' ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
            }`}>
              {overdueRentalsList.length}
            </span>
          </button>

          <button
            onClick={() => setFilter('returned')}
            className={`px-3 py-1.5 rounded-xl text-xs transition-all shrink-0 flex items-center gap-1.5 font-medium ${
              filter === 'returned' 
                ? 'bg-slate-900 text-white shadow-xs font-bold' 
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            <span>مسترجعة</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
              filter === 'returned' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
            }`}>
              {returnedRentalsList.length}
            </span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الزبون، الهاتف، الفستان..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2 text-xs font-normal text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:bg-white transition-colors"
          />
          <svg className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>

      <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-sky-600" />
          <span className="font-bold text-slate-800 text-[11px]">التحكم في التواريخ:</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'جميع التواريخ', count: dateCounts.all },
            { id: 'returns_today', label: 'إرجاع اليوم 📅', count: dateCounts.returns_today },
            { id: 'starts_today', label: 'استلام اليوم', count: dateCounts.starts_today },
            { id: 'this_week', label: 'مواعيد هذا الأسبوع', count: dateCounts.this_week },
            { id: 'custom', label: 'تاريخ محدد 🗓️', count: dateCounts.custom }
          ].map(df => (
            <button
              key={df.id}
              type="button"
              onClick={() => {
                setDateFilter(df.id as any);
                if (df.id === 'custom' && !customDate) {
                  setCustomDate(today);
                }
              }}
              className={`px-2.5 py-1 rounded-lg whitespace-nowrap font-medium text-[11px] transition-all border flex items-center gap-1 ${
                dateFilter === df.id
                  ? 'bg-sky-600 text-white font-bold border-sky-600 shadow-2xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>{df.label}</span>
              <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
                dateFilter === df.id ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-700'
              }`}>
                {df.count}
              </span>
            </button>
          ))}

          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1 bg-sky-50/70 border border-sky-200 rounded-xl px-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setCustomDate(addDays(customDate || today, -1))}
                className="px-1.5 py-0.5 rounded-md bg-white hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold"
                title="اليوم السابق"
              >
                ◀
              </button>
              <input
                type="date"
                value={customDate || today}
                onChange={(e) => setCustomDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-[11px] font-mono font-bold text-slate-800 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => setCustomDate(addDays(customDate || today, 1))}
                className="px-1.5 py-0.5 rounded-md bg-white hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold"
                title="اليوم التالي"
              >
                ▶
              </button>
              {customDate && customDate !== today && (
                <button
                  type="button"
                  onClick={() => setCustomDate(today)}
                  className="px-2 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-bold"
                >
                  اليوم
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {filter === 'reserved' && (
        <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-3.5 text-xs text-slate-700 flex items-center gap-3">
          <Info className="w-4 h-4 text-sky-600 shrink-0" />
          <div>
            <strong className="block font-semibold text-slate-900">الفساتين المستأجرة مستقبلاً (حجوزات المواعيد القادمة):</strong>
            <span className="font-normal text-slate-600">
              هذه القطع محجوزة بعربون لتواريخ قادمة، ولا تُحسب ضمن الكراء الجاري ولا تنقص من المخزن الفعلي. عند حضور الزبون واستلام الفستان، اضغط <strong>«تسليم الفستان وبدء الكراء»</strong> لإتمام الصفقة وإدخالها في الكراء.
            </span>
          </div>
        </div>
      )}

      <VirtualizedList<Rental>
        items={filteredRentals}
        getItemKey={(rental) => rental.id}
        estimateSize={280}
        emptyMessage="لا توجد عمليات في هذا القسم."
        renderItem={(rental) => {
          const isReserved = rental.status === 'reserved';
          const isReturned = rental.status === 'returned';
          const isOverdue = rental.status === 'active' && (rental.expectedReturnDate || '').slice(0, 10) < today;
          const daysUntilStart = getDaysDiffFromToday(rental.startDate);
          const daysDiffFromReturn = getDaysDiffFromToday(rental.expectedReturnDate);
          const matchedCloth = clothes.find(c => c.id === rental.itemId);
          const clothImg = matchedCloth ? getListImage(matchedCloth) : '';

          return (
            <div
              className={`bg-white rounded-2xl border p-4 sm:p-5 flex flex-col justify-between transition-all duration-200 shadow-2xs hover:shadow-xs group cv-auto ${
                isReturned
                  ? 'border-slate-200/70 bg-slate-50/30'
                  : isReserved
                  ? 'border-sky-200/80 bg-sky-50/20'
                  : isOverdue
                  ? 'border-rose-300 bg-rose-50/20'
                  : 'border-slate-200/80'
              }`}
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    {clothImg ? (
                      <img 
                        src={clothImg} 
                        alt={rental.itemName} 
                        decoding="async"
                        loading="lazy"
                        className="w-12 h-12 rounded-xl object-contain bg-slate-50 border border-slate-200 shrink-0 p-0.5" 
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 font-bold bg-slate-100 text-slate-500">
                        <Shirt className="w-6 h-6 text-slate-400" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-bold text-slate-900 text-sm sm:text-base leading-tight">
                          {rental.itemName}
                        </h3>
                        {rental.fundSource === 'general' ? (
                          <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                            <span>الصندوق العام</span>
                          </span>
                        ) : (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                            <span>صندوق اليوم</span>
                          </span>
                        )}
                        {rental.hasAccessories && (
                          <span className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Crown className="w-3 h-3 text-slate-600" />
                            <span>+{rental.accessoryName || 'إكسسوار'}</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-normal text-slate-500 block mt-0.5">
                        الزبون: <strong className="text-slate-800 font-semibold">{rental.customerName}</strong>
                      </span>
                    </div>
                  </div>

                  {isReturned ? (
                    <span className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-slate-600" />
                      <span>تم الإرجاع</span>
                    </span>
                  ) : isReserved ? (
                    <span className="bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      <span>مستأجرة مستقبلاً</span>
                    </span>
                  ) : isOverdue ? (
                    <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>متأخر {Math.abs(daysDiffFromReturn)} يوم</span>
                    </span>
                  ) : (
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-emerald-600" />
                      <span>جاري عند الزبون</span>
                    </span>
                  )}
                </div>

                {isReserved && (
                  <div className="mb-2.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl flex items-center justify-between text-[11px] font-medium text-slate-700">
                    <span>حالة القطعة: متوفرة بالمخزن حتى موعد الصفقة</span>
                    <span className="bg-slate-800 text-white px-2 py-0.5 rounded-md text-[10px] font-semibold">
                      {daysUntilStart > 0 
                        ? `باقي ${daysUntilStart} أيام على الاستلام` 
                        : daysUntilStart === 0 
                        ? 'موعد الاستلام اليوم' 
                        : 'حان موعد الاستلام'}
                    </span>
                  </div>
                )}

                <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-100 space-y-1.5 text-xs text-slate-600 mb-3">
                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-medium text-slate-500">الهاتف:</span>
                    <a href={`tel:${rental.customerPhone}`} className="font-semibold text-slate-900 font-mono hover:text-slate-700 transition-colors">
                      {rental.customerPhone}
                    </a>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-medium text-slate-500">
                      {isReserved ? 'موعد استلام الحجز:' : 'تاريخ بدء الكراء:'}
                    </span>
                    <span className="font-semibold font-mono text-slate-800">{rental.startDate}</span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-medium text-slate-500">موعد الإرجاع:</span>
                    <span className={`font-semibold font-mono ${isOverdue ? 'text-rose-700 font-bold' : 'text-slate-800'}`}>
                      {rental.expectedReturnDate}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-medium text-blue-700">تاريخ استلام المال/العربون:</span>
                    <span className="font-bold font-mono text-blue-900 text-xs">
                      {rental.paymentDate || (rental.createdAt ? rental.createdAt.split('T')[0] : rental.startDate)}
                    </span>
                  </div>

                  {(rental.handoverCollectedAmount || 0) > 0 && (
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-medium text-emerald-700">دفعة التسليم (تاريخ دخولها الصندوق):</span>
                      <span className="font-bold font-mono text-emerald-800 text-xs">
                        {(rental.handoverCollectedAmount || 0).toLocaleString()} دج • {rental.handoverPaymentDate || rental.handoverDate || '—'}
                      </span>
                    </div>
                  )}

                  {rental.cautionAmount > 0 && (
                    <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                      <span className="text-[11px] font-medium text-slate-700">الضمان (Caution):</span>
                      <span className="font-bold text-slate-900 font-mono">{rental.cautionAmount.toLocaleString()} دج</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between px-3 py-2 rounded-xl text-xs mb-3 bg-slate-50 border border-slate-200/80">
                  <div>
                    <span className="text-[10px] text-slate-500 font-medium block">إجمالي الكراء</span>
                    <span className="font-bold text-slate-900 text-sm font-mono">{rental.rentPrice.toLocaleString()} دج</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 font-medium block">
                      {isReserved ? 'العربون المدفوع' : 'المدفوع'}
                    </span>
                    <span className="font-bold text-emerald-700 text-sm font-mono">{rental.paidAmount.toLocaleString()} دج</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 font-medium block">
                      {isReserved ? 'المتبقي عند الاستلام' : 'المتبقي'}
                    </span>
                    <span className={`font-bold text-sm font-mono ${(rental.remainingAmount || 0) > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                      {(rental.remainingAmount || 0).toLocaleString()} دج
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                {isReserved && (
                  <button
                    onClick={() => openHandoverModal(rental)}
                    className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-all shadow-xs flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>تسليم الفستان وبدء الكراء (إتمام الصفقة)</span>
                  </button>
                )}

                {!isReserved && !isReturned && (
                  <button
                    onClick={() => onOpenReturnModal(rental)}
                    className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-all shadow-xs flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>استرجاع الفستان وتسوية الحساب</span>
                  </button>
                )}

                <div className="flex gap-1.5">
                  <button
                    onClick={() => onOpenReceiptModal(rental)}
                    className="flex-1 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-[11px] font-medium transition-all text-center flex items-center justify-center gap-1.5 shadow-2xs"
                    title="طباعة وصل وعقد الكراء / الحجز"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>{isReserved ? 'وصل الحجز' : 'وصل الكراء'}</span>
                  </button>

                  <button
                    onClick={() => onSendMessage(rental)}
                    className="flex-1 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-[11px] font-medium transition-all text-center flex items-center justify-center gap-1.5 shadow-2xs"
                    title="مراسلة الزبون عبر واتساب أو SMS"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{isReserved ? 'تذكير بالموعد' : 'تذكير'}</span>
                  </button>

                  <button
                    onClick={() => onEditRental(rental)}
                    className="p-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 rounded-xl text-xs font-medium transition-all shadow-2xs"
                    title="تعديل بيانات العملية"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  <button
                    onClick={() => onDeleteRental(rental.id)}
                    className="p-1.5 bg-white hover:bg-rose-50 border border-slate-200 text-slate-400 hover:text-rose-600 rounded-xl text-xs font-medium transition-all shadow-2xs"
                    title="حذف العملية"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      />

      {handoverModalRental && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn" dir="rtl">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Check className="w-4 h-4 text-slate-700" />
                  <span>إتمام الصفقة وتسليم الفستان</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  تأكيد تسليم الفستان للزبون وبدء فترة الكراء الفعلية وخصمه من المخزن.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHandoverModalRental(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">الفستان:</span>
                <span className="font-bold text-slate-900">{handoverModalRental.itemName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">الزبون:</span>
                <span className="font-semibold text-slate-800">{handoverModalRental.customerName} ({handoverModalRental.customerPhone})</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">تاريخ الإرجاع المتوقع:</span>
                <span className="font-bold font-mono text-slate-900">{handoverModalRental.expectedReturnDate}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <span className="text-slate-600 font-medium">العربون المدفوع سابقاً:</span>
                <span className="font-bold text-slate-900">{handoverModalRental.paidAmount.toLocaleString()} دج</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-600 font-medium">المتبقي على الزبون:</span>
                <span className="font-bold text-slate-900">{handoverModalRental.remainingAmount.toLocaleString()} دج</span>
              </div>
            </div>

            <form onSubmit={confirmHandover} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ المحصل الآن عند التسليم (دج)
                </label>
                <input
                  type="number"
                  min="0"
                  max={handoverModalRental.remainingAmount}
                  value={handoverCollectedAmount}
                  onChange={(e) => setHandoverCollectedAmount(Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-400 focus:bg-white"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  إذا لم يتم دفع كامل المتبقي، سيُسجل الباقي كدين متبقي في السجل تلقائياً.
                </span>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-1.5">
                <label className="block text-xs font-bold text-emerald-900">
                  تاريخ دخول المبلغ في الصندوق <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  value={handoverPaymentDate}
                  max={today}
                  required={Number(handoverCollectedAmount) > 0}
                  disabled={Number(handoverCollectedAmount) <= 0}
                  onChange={(e) => setHandoverPaymentDate(e.target.value)}
                  className="w-full bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-emerald-900 focus:outline-none focus:border-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed"
                />
                {Number(handoverCollectedAmount) > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setHandoverPaymentDate(today)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all ${
                        handoverPaymentDate === today
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                      }`}
                    >
                      اليوم
                    </button>
                    <button
                      type="button"
                      onClick={() => setHandoverPaymentDate(addDays(today, -1))}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all ${
                        handoverPaymentDate === addDays(today, -1)
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                      }`}
                    >
                      أمس
                    </button>
                    <span className="text-[10px] text-emerald-700/80 font-medium">
                      سيُحسب المبلغ في صندوق هذا التاريخ، ومعه يظهر في تقفيل اليوم.
                    </span>
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-500 font-medium block">
                    لا يوجد مبلغ محصل الآن — لن تُسجَّل أي دفعة في الصندوق عند التسليم.
                  </span>
                )}
              </div>

              <FundSourcePicker
                value={handoverFundSource}
                onChange={setHandoverFundSource}
                generalFundBalance={generalFundBalance}
                amount={handoverCollectedAmount}
                question="أين يتم تسجيل المبلغ المحصل الآن؟ *"
                dailyHint={`سيُضاف مبلغ ${Number(handoverCollectedAmount || 0).toLocaleString()} دج إلى صندوق اليوم (الدرج) ضمن حساب اليوم.`}
                generalHint={`سيُضاف مبلغ ${Number(handoverCollectedAmount || 0).toLocaleString()} دج إلى الصندوق العام (الخزينة) مباشرة.`}
                warnOnInsufficient={false}
                compact
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات التسليم (اختياري)
                </label>
                <input
                  type="text"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="مثال: تم تسليم الفستان مع الحقيبة والإكسسوار..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-slate-400 focus:bg-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>تأكيد التسليم وتفعيل الكراء (إتمام الصفقة)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHandoverModalRental(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-all"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
});
