import React, { useState, useMemo } from 'react';
import { StaffPayout, StaffMember, StaffAbsence, FundSource } from '../types';
import { LettersInput, NumbersInput } from './Shared';
import { FundSourcePicker } from './FundSourcePicker';
import { StaffMemberLedgerModal } from './StaffMemberLedgerModal';
import { matchesPersonQuery } from '../utils/personSearch';
import { normalizeSearchText } from '../utils/searchIndexCore';
import { Banknote, Calendar, Users, History, AlertCircle, Check, UserPlus, X, Plus, ChevronLeft, ChevronRight, Search, Sparkles, Landmark, Wallet, Phone, Pencil } from 'lucide-react';

interface StaffPayoutsModalProps {
  staffPayouts: StaffPayout[];
  staffMembers: StaffMember[];
  staffAbsences: StaffAbsence[];
  onAddPayout: (data: Omit<StaffPayout, 'id'>, deductedAbsenceIds?: string[]) => void;
  onDeletePayout: (id: string) => void;
  onAddStaffMember: (data: Omit<StaffMember, 'id'>) => void;
  onUpdateStaffMember: (id: string, data: Partial<StaffMember>) => void;
  onDeleteStaffMember: (id: string) => void;
  onAddAbsence: (data: Omit<StaffAbsence, 'id'>) => void;
  onDeleteAbsence: (id: string) => void;
  hideFinances?: boolean;
  generalFundBalance?: number;
}

export const StaffPayoutsModal: React.FC<StaffPayoutsModalProps> = ({
  staffPayouts,
  staffMembers,
  staffAbsences,
  onAddPayout,
  onDeletePayout,
  onAddStaffMember,
  onUpdateStaffMember,
  onDeleteStaffMember,
  onAddAbsence,
  onDeleteAbsence,
  hideFinances,
  generalFundBalance = 0
}) => {
  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);
  const shiftDateStr = (base: string, deltaDays: number): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(base);
    if (!m) return base;
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
    return dt.toISOString().split('T')[0];
  };
  const firstOfMonthStr = `${todayStr.slice(0, 7)}-01`;
  const thisMonthPrefix = todayStr.slice(0, 7);

  const [activeTab, setActiveTab] = useState<'payout' | 'absences' | 'staff' | 'history'>('payout');
  const [inspectingMember, setInspectingMember] = useState<StaffMember | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isManualStaffMode, setIsManualStaffMode] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);

  // فلتر التاريخ في سجل خلاص العمال والرواتب
  const [historyDateMode, setHistoryDateMode] = useState<'all' | 'today' | 'yesterday' | 'this_month' | 'custom_month' | 'custom_day'>('all');
  const [historyCustomDay, setHistoryCustomDay] = useState<string>(todayStr);
  const [historyCustomMonth, setHistoryCustomMonth] = useState<string>(thisMonthPrefix);

  // Payout Form States
  const [selectedStaffId, setSelectedStaffId] = useState<string>(staffMembers[0]?.id || '');
  const [customName, setCustomName] = useState('');
  const [payoutType, setPayoutType] = useState<string>('راتب شهري');
  const [baseAmount, setBaseAmount] = useState<number | ''>('');
  const [absenceDeduction, setAbsenceDeduction] = useState<number>(0);
  const [advancesDeduction, setAdvancesDeduction] = useState<number>(0);
  const [bonusAmount, setBonusAmount] = useState<number>(0);
  const [payoutDate, setPayoutDate] = useState<string>(todayStr);
  const [payoutFundSource, setPayoutFundSource] = useState<FundSource>('daily');
  const [notes, setNotes] = useState('');

  // Absence Form States
  const [absStaffId, setAbsStaffId] = useState<string>(staffMembers[0]?.id || '');
  const [absDate, setAbsDate] = useState<string>(todayStr);
  const [absDaysCount, setAbsDaysCount] = useState<number>(1);
  const [absReason, setAbsReason] = useState<string>('غياب غير مبرر');
  const [absCustomReason, setAbsCustomReason] = useState<string>('');

  // Staff Member Form States
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('مساعدة بيع وكراء');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffSalary, setNewStaffSalary] = useState<number | ''>(35000);
  const [newStaffWorkDays, setNewStaffWorkDays] = useState<number>(26);
  const [newStaffJoinDate, setNewStaffJoinDate] = useState<string>(todayStr);

  // ربط العامل المسجل بأي دفعة أو غياب بالمعرف أو بالاسم المطبّع (لإيجاد رقم الهاتف دائماً)
  const resolveStaffMember = React.useCallback(
    (staffId?: string, name?: string): StaffMember | undefined => {
      if (staffId) {
        const byId = staffMembers.find(s => s.id === staffId);
        if (byId) return byId;
      }
      const normName = normalizeSearchText(name || '');
      if (!normName) return undefined;
      return staffMembers.find(s => normalizeSearchText(s.name) === normName);
    },
    [staffMembers]
  );

  // فلترة العمال، الدفعات، والغيابات بالاسم أو برقم الهاتف
  const filteredStaffMembers = useMemo(() => {
    if (!searchQuery.trim()) return staffMembers;
    return staffMembers.filter(s =>
      matchesPersonQuery(searchQuery, {
        names: [s.name],
        phones: [s.phone],
        extras: [s.role],
      })
    );
  }, [staffMembers, searchQuery]);

  const filteredPayouts = useMemo(() => {
    const yesterdayStr = shiftDateStr(todayStr, -1);
    return staffPayouts.filter(p => {
      const pDay = (p.date || '').trim().slice(0, 10);
      if (historyDateMode === 'today' && pDay !== todayStr) return false;
      if (historyDateMode === 'yesterday' && pDay !== yesterdayStr) return false;
      if (historyDateMode === 'this_month' && pDay.slice(0, 7) !== thisMonthPrefix) return false;
      if (historyDateMode === 'custom_month' && historyCustomMonth && pDay.slice(0, 7) !== historyCustomMonth) return false;
      if (historyDateMode === 'custom_day' && historyCustomDay && pDay !== historyCustomDay) return false;

      if (!searchQuery.trim()) return true;
      const m = resolveStaffMember(p.staffId, p.name);
      return matchesPersonQuery(searchQuery, {
        names: [p.name, m?.name],
        phones: [m?.phone],
        extras: [p.type, p.notes, m?.role, pDay],
      });
    });
  }, [staffPayouts, searchQuery, resolveStaffMember, historyDateMode, historyCustomDay, historyCustomMonth, todayStr, thisMonthPrefix]);

  const filteredAbsences = useMemo(() => {
    if (!searchQuery.trim()) return staffAbsences;
    return staffAbsences.filter(a => {
      const m = resolveStaffMember(a.staffId, a.staffName);
      return matchesPersonQuery(searchQuery, {
        names: [a.staffName, m?.name],
        phones: [m?.phone],
        extras: [a.reason, a.date],
      });
    });
  }, [staffAbsences, searchQuery, resolveStaffMember]);

  // عند تحميل العمال من القاعدة بعد فتح النافذة، نختار أول عامل تلقائياً إن لم يختر المستخدم الإدخال اليدوي
  React.useEffect(() => {
    if (staffMembers.length > 0) {
      if (!selectedStaffId && !isManualStaffMode) {
        setSelectedStaffId(staffMembers[0].id);
      }
      if (!absStaffId) {
        setAbsStaffId(staffMembers[0].id);
      }
    }
  }, [staffMembers, selectedStaffId, absStaffId, isManualStaffMode]);

  // عند البحث بالاسم أو برقم الهاتف، يتم تحديد العامل المطابق تلقائياً في تبويب صرف الراتب والغياب
  React.useEffect(() => {
    if (!searchQuery.trim() || filteredStaffMembers.length === 0) return;
    if (!filteredStaffMembers.some(s => s.id === selectedStaffId)) {
      setIsManualStaffMode(false);
      setSelectedStaffId(filteredStaffMembers[0].id);
    }
    if (!filteredStaffMembers.some(s => s.id === absStaffId)) {
      setAbsStaffId(filteredStaffMembers[0].id);
    }
  }, [searchQuery, filteredStaffMembers, selectedStaffId, absStaffId]);

  // Selected staff details & pending absences calculation
  const currentStaff = useMemo(() => {
    return staffMembers.find(s => s.id === selectedStaffId);
  }, [staffMembers, selectedStaffId]);

  // Pending (not yet deducted) absences for currently selected staff
  const pendingAbsences = useMemo(() => {
    if (!selectedStaffId) return [];
    return staffAbsences.filter(a => a.staffId === selectedStaffId && !a.isDeducted);
  }, [staffAbsences, selectedStaffId]);

  const pendingAbsenceDays = useMemo(() => {
    return pendingAbsences.reduce((sum, a) => sum + (a.daysCount || 1), 0);
  }, [pendingAbsences]);

  // When staff selection changes in Payout tab, recalculate defaults
  React.useEffect(() => {
    if (currentStaff) {
      const salary = currentStaff.baseSalary || 0;
      setBaseAmount(salary);
      const days = currentStaff.workDaysPerMonth || 26;
      const dailyRate = Math.round(salary / days);
      const calculatedDeduction = Math.round(pendingAbsenceDays * dailyRate);
      setAbsenceDeduction(calculatedDeduction);
      setCustomName(currentStaff.name);
    } else {
      setBaseAmount('');
      setAbsenceDeduction(0);
      setCustomName('');
    }
  }, [currentStaff, pendingAbsenceDays]);

  // Net final payout calculation
  const netPayoutAmount = useMemo(() => {
    const base = Number(baseAmount) || 0;
    const deduction = Number(absenceDeduction) || 0;
    const advances = Number(advancesDeduction) || 0;
    const bonus = Number(bonusAmount) || 0;
    return Math.max(0, base - deduction - advances + bonus);
  }, [baseAmount, absenceDeduction, advancesDeduction, bonusAmount]);

  // Handle Payout Submit
  const handlePayoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = currentStaff ? currentStaff.name : customName.trim();
    if (!finalName || netPayoutAmount <= 0) return;

    const deductedIds = pendingAbsences.map(a => a.id);

    onAddPayout(
      {
        staffId: currentStaff?.id,
        name: finalName,
        amount: netPayoutAmount,
        baseAmount: Number(baseAmount) || netPayoutAmount,
        absenceDeduction: Number(absenceDeduction) || 0,
        advancesDeduction: Number(advancesDeduction) || 0,
        bonus: Number(bonusAmount) || 0,
        absencesCount: pendingAbsenceDays,
        type: payoutType,
        date: payoutDate || todayStr,
        fundSource: payoutFundSource,
        createdAt: new Date().toISOString(),
        notes: notes.trim() || undefined
      },
      deductedIds
    );

    setNotes('');
    setBonusAmount(0);
    setAdvancesDeduction(0);
  };

  // Handle Absence Submit
  const handleAbsenceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetStaff = staffMembers.find(s => s.id === absStaffId);
    if (!targetStaff) return;

    const days = targetStaff.workDaysPerMonth || 26;
    const dailyRate = Math.round(targetStaff.baseSalary / days);
    const deduction = Math.round(dailyRate * absDaysCount);
    const reasonText = absReason === 'أخرى' ? absCustomReason.trim() : absReason;

    onAddAbsence({
      staffId: targetStaff.id,
      staffName: targetStaff.name,
      date: absDate,
      daysCount: absDaysCount,
      reason: reasonText,
      deductionAmount: deduction,
      isDeducted: false
    });

    setAbsCustomReason('');
  };

  // Handle New or Edited Staff Submit
  const handleNewStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim() || !newStaffSalary) return;

    const salary = Number(newStaffSalary);
    const days = Number(newStaffWorkDays) || 26;

    if (editingStaffId) {
      onUpdateStaffMember(editingStaffId, {
        name: newStaffName.trim(),
        role: newStaffRole.trim(),
        phone: newStaffPhone.trim() || undefined,
        baseSalary: salary,
        workDaysPerMonth: days,
        dailyRate: Math.round(salary / days),
        joinDate: newStaffJoinDate || todayStr,
      });
      setEditingStaffId(null);
    } else {
      onAddStaffMember({
        name: newStaffName.trim(),
        role: newStaffRole.trim(),
        phone: newStaffPhone.trim() || undefined,
        baseSalary: salary,
        salaryType: 'monthly',
        workDaysPerMonth: days,
        dailyRate: Math.round(salary / days),
        joinDate: newStaffJoinDate || todayStr
      });
    }

    setNewStaffName('');
    setNewStaffPhone('');
    setNewStaffJoinDate(todayStr);
  };

  const handleStartEditStaff = (s: StaffMember) => {
    setEditingStaffId(s.id);
    setNewStaffName(s.name);
    setNewStaffRole(s.role || 'مساعدة بيع وكراء');
    setNewStaffPhone(s.phone || '');
    setNewStaffSalary(s.baseSalary || 35000);
    setNewStaffWorkDays(s.workDaysPerMonth || 26);
    setNewStaffJoinDate((s.joinDate || '').slice(0, 10) || todayStr);
    setActiveTab('staff');
  };

  const totalPayouts = filteredPayouts.reduce((s, p) => s + (p.amount || 0), 0);
  const totalDeductions = filteredPayouts.reduce((s, p) => s + (p.absenceDeduction || 0), 0);

  return (
    <div className="space-y-4" dir="rtl">
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('payout')}
          className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'payout'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Banknote className="w-4 h-4 text-slate-600" />
          <span>صرف الراتب</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('absences')}
          className={`py-2 px-2 rounded-xl text-xs font-bold transition-all relative flex items-center justify-center gap-1.5 ${
            activeTab === 'absences'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calendar className="w-4 h-4 text-slate-600" />
          <span>تسجيل الغياب</span>
          {staffAbsences.filter(a => !a.isDeducted).length > 0 && (
            <span className="w-2 h-2 bg-slate-900 rounded-full animate-pulse"></span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('staff')}
          className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'staff'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4 text-slate-600" />
          <span>العمال والرواتب</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'history'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-4 h-4 text-slate-600" />
          <span>السجل</span>
        </button>
      </div>

      {/* شريط البحث الذكي بالاسم أو برقم الهاتف عبر كل تبويبات العمال والرواتب */}
      <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-2xs space-y-2">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث سريع عن عامل أو راتب بالاسم أو برقم الهاتف (مثال: ياسمين أو 0550...)..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-20 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-slate-900 transition-colors"
          />
          {searchQuery.trim() && (
            <div className="absolute left-2 flex items-center gap-1.5">
              <span className="text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded-md font-mono">
                {activeTab === 'history'
                  ? `${filteredPayouts.length} دفعة`
                  : activeTab === 'absences'
                  ? `${filteredAbsences.length} غياب`
                  : `${filteredStaffMembers.length} عامل`}
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-slate-400 hover:text-slate-800 rounded-lg hover:bg-slate-100"
                title="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {searchQuery.trim() && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {filteredStaffMembers.length === 0 ? (
              <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg font-bold">
                لا يوجد عامل مسجل يطابق «{searchQuery}» بالاسم أو رقم الهاتف
              </span>
            ) : (
              filteredStaffMembers.map(s => {
                const isSelected =
                  (activeTab === 'payout' && selectedStaffId === s.id) ||
                  (activeTab === 'absences' && absStaffId === s.id);
                return (
                  <div
                    key={s.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualStaffMode(false);
                        setSelectedStaffId(s.id);
                        setAbsStaffId(s.id);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <span>{s.name}</span>
                      {s.phone && (
                        <span className={`font-mono text-[10px] ${isSelected ? 'text-slate-300' : 'text-slate-500'}`} dir="ltr">
                          {s.phone}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectingMember(s)}
                      className={`text-[10px] px-1.5 py-0.5 rounded-md border ${
                        isSelected
                          ? 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                          : 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50'
                      }`}
                    >
                      كشف الحساب
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {activeTab === 'payout' && (
        <form onSubmit={handlePayoutSubmit} className="space-y-3">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-slate-600" />
                <span>حساب الراتب وتطبيق خصم الغيابات تلقائياً</span>
              </h4>
              {currentStaff && (
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded-lg">
                  اليومية: {Math.round(currentStaff.baseSalary / (currentStaff.workDaysPerMonth || 26)).toLocaleString()} دج/يوم
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">اختر العامل/ة المسجل/ة</label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setIsManualStaffMode(val === '');
                    setSelectedStaffId(val);
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-800"
                >
                  {(filteredStaffMembers.length > 0 ? filteredStaffMembers : staffMembers).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.phone ? ` (${s.phone})` : ''} — {s.role} • راتب: {s.baseSalary.toLocaleString()} دج
                    </option>
                  ))}
                  <option value="">+ عامل غير مسجل (إدخال يدوي)</option>
                </select>
              </div>

              {!selectedStaffId && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">اسم العامل/ة * (حروف فقط)</label>
                  <LettersInput
                    required
                    value={customName}
                    onChange={setCustomName}
                    placeholder="الاسم الكامل (أحرف فقط)..."
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none focus:border-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">نوع الدفعة / الخلاص</label>
                <select
                  value={payoutType}
                  onChange={(e) => setPayoutType(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none focus:border-slate-800"
                >
                  <option value="راتب شهري">راتب شهري</option>
                  <option value="نسبة مبيعات/كراء">نسبة مبيعات/كراء</option>
                  <option value="تسليف (عربون)">تسليف (عربون)</option>
                  <option value="مكافأة">مكافأة</option>
                  <option value="تسوية غيابات وحساب">تسوية غيابات وحساب</option>
                </select>
              </div>

              <div className={!selectedStaffId ? 'sm:col-span-3' : ''}>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[10px] font-bold text-emerald-800 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    <span>تاريخ خلاص / صرف الدفعة *</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPayoutDate(todayStr)}
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold border transition-all ${
                        payoutDate === todayStr
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      اليوم
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayoutDate(shiftDateStr(todayStr, -1))}
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold border transition-all ${
                        payoutDate === shiftDateStr(todayStr, -1)
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      أمس
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayoutDate(firstOfMonthStr)}
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold border transition-all ${
                        payoutDate === firstOfMonthStr
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      أول الشهر
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPayoutDate(shiftDateStr(payoutDate || todayStr, -1))}
                    title="اليوم السابق"
                    className="p-2 bg-white hover:bg-slate-100 border border-emerald-200 rounded-xl text-slate-700 transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="date"
                    required
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                    className="flex-1 bg-emerald-50/50 border border-emerald-300 rounded-xl px-2.5 py-2 text-xs font-bold font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setPayoutDate(shiftDateStr(payoutDate || todayStr, 1))}
                    title="اليوم التالي"
                    className="p-2 bg-white hover:bg-slate-100 border border-emerald-200 rounded-xl text-slate-700 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">الراتب الأساسي (دج)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={baseAmount}
                    onChange={(e) => setBaseAmount(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-800"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[10px] font-bold text-slate-700">خصم الغيابات (-)</label>
                    {pendingAbsenceDays > 0 && (
                      <span className="text-[9px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                        {pendingAbsenceDays} يوم
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={absenceDeduction}
                    onChange={(e) => setAbsenceDeduction(Number(e.target.value) || 0)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">خصم تسبيقات سابقة (-)</label>
                  <input
                    type="number"
                    min="0"
                    value={advancesDeduction}
                    onChange={(e) => setAdvancesDeduction(Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1">مكافأة تشجيعية (+)</label>
                  <input
                    type="number"
                    min="0"
                    value={bonusAmount}
                    onChange={(e) => setBonusAmount(Number(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                  />
                </div>
              </div>

              {pendingAbsences.length > 0 ? (
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="font-bold text-slate-800 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
                      <span>أيام غياب مسجلة لم يتم خصمها بعد ({pendingAbsences.length} أيام):</span>
                    </span>
                    <span className="font-bold text-slate-900">خصم مقترح: {absenceDeduction.toLocaleString()} دج</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {pendingAbsences.map(a => (
                      <span key={a.id} className="text-[10px] bg-white px-2 py-0.5 rounded-md border border-slate-200 text-slate-700">
                        {a.date} ({a.daysCount === 0.5 ? 'نصف يوم' : `${a.daysCount} يوم`}) - {a.reason || 'بدون سبب'}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                currentStaff && (
                  <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 font-medium flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-slate-500" />
                    <span>لا توجد أي أيام غياب مسجلة غير مخصومة لهذا العامل.</span>
                  </div>
                )
              )}

              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات حول الدفعة أو تفاصيل الخصم..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-slate-800"
                />
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-3">
              <FundSourcePicker
                value={payoutFundSource}
                onChange={setPayoutFundSource}
                generalFundBalance={generalFundBalance}
                amount={netPayoutAmount}
                question="من أين يخرج مبلغ دفعة العامل؟ *"
                dailyHint={`سيُخصم مبلغ ${netPayoutAmount.toLocaleString()} دج من صندوق اليوم (الدرج) بتاريخ ${payoutDate}.`}
                generalHint={`سيُخصم مبلغ ${netPayoutAmount.toLocaleString()} دج مباشرة من الصندوق العام (الخزينة) بتاريخ ${payoutDate} دون التأثير على درج اليوم.`}
              />
            </div>

            <div className="flex items-center justify-between p-3.5 bg-slate-100 border border-slate-200 rounded-xl">
              <div>
                <span className="text-xs font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>الصافي المستحق للدفع (Net Payout):</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-white text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md">
                    <Calendar className="w-3 h-3 text-emerald-600" />
                    {payoutDate}
                  </span>
                </span>
                <span className="text-[10px] text-slate-500">
                  الأساسي ({Number(baseAmount) || 0}) - غيابات ({absenceDeduction}) - سلفيات ({advancesDeduction}) + مكافأة ({bonusAmount})
                </span>
              </div>
              <div className="text-lg font-bold text-slate-900">
                {hideFinances ? '•••• دج' : `${netPayoutAmount.toLocaleString()} دج`}
              </div>
            </div>

            <button
              type="submit"
              disabled={netPayoutAmount <= 0}
              className={`w-full py-3 active:scale-98 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 ${
                payoutFundSource === 'general' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {payoutFundSource === 'general' ? <Landmark className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
              <span>
                تأكيد خلاص المبلغ بتاريخ ({payoutDate}) — خصم من {payoutFundSource === 'general' ? 'الصندوق العام (الخزينة)' : 'صندوق اليوم (الدرج)'}
              </span>
            </button>
          </div>
        </form>
      )}

      {activeTab === 'absences' && (
        <div className="space-y-3">
          <form onSubmit={handleAbsenceSubmit} className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
            <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-600" />
              <span>تسجيل غياب جديد لعامل لحساب الخصم</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">اختر العامل/ة *</label>
                <select
                  required
                  value={absStaffId}
                  onChange={(e) => setAbsStaffId(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                >
                  {(filteredStaffMembers.length > 0 ? filteredStaffMembers : staffMembers).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.phone ? ` (${s.phone})` : ''} — {s.role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">تاريخ الغياب *</label>
                <input
                  type="date"
                  required
                  value={absDate}
                  onChange={(e) => setAbsDate(e.target.value)}
                  className="w-[145px] sm:w-[155px] bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">المدة (أيام)</label>
                <select
                  value={absDaysCount}
                  onChange={(e) => setAbsDaysCount(Number(e.target.value))}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                >
                  <option value={1}>يوم كامل (1.0)</option>
                  <option value={0.5}>نصف يوم (0.5)</option>
                  <option value={2}>يومان (2.0)</option>
                  <option value={3}>3 أيام (3.0)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">سبب الغياب</label>
                <select
                  value={absReason}
                  onChange={(e) => setAbsReason(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                >
                  <option value="غياب غير مبرر">غياب غير مبرر (يُخصم)</option>
                  <option value="عطلة مرضية">عطلة مرضية</option>
                  <option value="ظرف عائلي طارئ">ظرف عائلي طارئ</option>
                  <option value="تأخر كبير عن الدوام">تأخر كبير عن الدوام</option>
                  <option value="أخرى">سبب آخر...</option>
                </select>
              </div>

              {absReason === 'أخرى' && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">اكتب السبب بالتفصيل (حروف فقط)</label>
                  <LettersInput
                    required
                    value={absCustomReason}
                    onChange={setAbsCustomReason}
                    placeholder="سبب الغياب (أحرف فقط)..."
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 active:scale-98 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة الغياب للسجل</span>
            </button>
          </form>

          <div className="space-y-2">
            <h5 className="font-bold text-slate-700 text-xs">
              سجل غيابات العمال ({filteredAbsences.length}):
            </h5>
            {filteredAbsences.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                {searchQuery.trim()
                  ? `لا توجد غيابات مطابقة للبحث «${searchQuery}» بالاسم أو رقم الهاتف.`
                  : 'لا توجد أي غيابات مسجلة حالياً.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto pr-1 bg-white border border-slate-200 rounded-xl">
                {filteredAbsences.map(a => {
                  const memberForAbs = resolveStaffMember(a.staffId, a.staffName);
                  return (
                  <div key={a.id} className="p-3 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                        <span>{a.staffName}</span>
                        {memberForAbs?.phone && (
                          <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded" dir="ltr">
                            {memberForAbs.phone}
                          </span>
                        )}
                        {a.isDeducted ? (
                          <span className="text-[9px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                            تم الخصم
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold bg-slate-200 text-slate-800 px-1.5 py-0.5 rounded">
                            معلق للخصم
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {a.date} • المدة: {a.daysCount === 0.5 ? 'نصف يوم' : `${a.daysCount} يوم`} • السبب: {a.reason || 'بدون سبب'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-700">-{a.deductionAmount.toLocaleString()} دج</span>
                      <button 
                        onClick={() => onDeleteAbsence(a.id)} 
                        title="حذف الغياب"
                        className="text-slate-300 hover:text-black p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'staff' && (
        <div className="space-y-3">
          <form onSubmit={handleNewStaffSubmit} className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-slate-600" />
                <span>
                  {editingStaffId
                    ? 'تعديل بيانات العامل ورقم الهاتف والراتب'
                    : 'إضافة عامل / مساعدة جديدة وتحديد الراتب وأيام العمل'}
                </span>
              </h4>
              {editingStaffId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingStaffId(null);
                    setNewStaffName('');
                    setNewStaffPhone('');
                    setNewStaffSalary(35000);
                    setNewStaffWorkDays(26);
                  }}
                  className="text-[10px] font-bold text-slate-600 hover:text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">اسم العامل/ة * (حروف فقط)</label>
                <LettersInput
                  required
                  value={newStaffName}
                  onChange={setNewStaffName}
                  placeholder="مثال: ياسمين بن علي..."
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">المهمة / الدور (حروف فقط)</label>
                <LettersInput
                  required
                  value={newStaffRole}
                  onChange={setNewStaffRole}
                  placeholder="مساعدة بيع، خياطة..."
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">رقم الهاتف (أرقام فقط)</label>
                <NumbersInput
                  allowPlus
                  value={newStaffPhone}
                  onChange={setNewStaffPhone}
                  placeholder="05XXXXXXXX"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">الراتب الأساسي الشهري (دج) *</label>
                <input
                  type="number"
                  required
                  min="1000"
                  value={newStaffSalary}
                  onChange={(e) => setNewStaffSalary(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="35000"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">أيام العمل في الشهر (لحساب اليومية)</label>
                <input
                  type="number"
                  required
                  min="1"
                  max="31"
                  value={newStaffWorkDays}
                  onChange={(e) => setNewStaffWorkDays(Number(e.target.value))}
                  placeholder="26"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">تاريخ بداية العمل</label>
                <input
                  type="date"
                  required
                  value={newStaffJoinDate}
                  onChange={(e) => setNewStaffJoinDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-slate-800"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 active:scale-98 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{editingStaffId ? 'حفظ تعديلات بيانات العامل' : 'حفظ بيانات العامل'}</span>
            </button>
          </form>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <h5 className="font-bold text-slate-800 text-xs">
                قائمة العمال المسجلين ({filteredStaffMembers.length}
                {searchQuery.trim() ? ` من ${staffMembers.length}` : ''}):
              </h5>
              <span className="text-[10px] text-slate-600 font-medium bg-slate-100 px-2 py-0.5 rounded-md flex items-center gap-1 border border-slate-200/80">
                <Sparkles className="w-3 h-3 text-slate-500" />
                <span>اضغط على أي عامل لعرض كشف المعاملات (يومي / شهري)</span>
              </span>
            </div>

            {filteredStaffMembers.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                {searchQuery.trim()
                  ? `لا يوجد عامل يطابق البحث «${searchQuery}» بالاسم أو رقم الهاتف.`
                  : 'لم يتم تسجيل أي عامل بعد.'}
              </p>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredStaffMembers.map(s => {
                const days = s.workDaysPerMonth || 26;
                const daily = Math.round(s.baseSalary / days);
                const absences = staffAbsences.filter(a => a.staffId === s.id);
                const pendingCount = absences.filter(a => !a.isDeducted).reduce((sum, a) => sum + (a.daysCount || 1), 0);
                const normMemberName = normalizeSearchText(s.name);
                const memberPayoutsList = staffPayouts.filter(
                  p => p.staffId === s.id || (Boolean(normMemberName) && normalizeSearchText(p.name || '') === normMemberName)
                );
                const latestPayoutDate = memberPayoutsList.reduce((latest, p) => {
                  const d = (p.date || '').slice(0, 10);
                  return d > latest ? d : latest;
                }, '');

                return (
                  <div 
                    key={s.id} 
                    onClick={() => setInspectingMember(s)}
                    className="p-3.5 bg-white border border-slate-200/80 hover:border-slate-400 rounded-2xl space-y-2.5 shadow-2xs hover:shadow-xs transition-all cursor-pointer group"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-bold text-slate-900 text-xs sm:text-sm group-hover:text-slate-950 transition-colors flex items-center gap-1.5 flex-wrap">
                          <span>{s.name}</span>
                          <span className="text-[10px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/60">
                            كشف الحساب ➔
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{s.role}</span>
                          {s.phone && (
                            <span className="inline-flex items-center gap-1 font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded" dir="ltr">
                              <Phone className="w-2.5 h-2.5 text-slate-400" />
                              {s.phone}
                            </span>
                          )}
                          {s.joinDate && (
                            <span className="inline-flex items-center gap-1 font-mono bg-slate-50 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200/70">
                              <Calendar className="w-2.5 h-2.5 text-slate-400" />
                              بداية: {s.joinDate.slice(0, 10)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsManualStaffMode(false);
                            setSelectedStaffId(s.id);
                            setActiveTab('payout');
                          }}
                          className="text-[10px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-lg transition-colors"
                          title="الانتقال لخلاص وصرف راتب العامل"
                        >
                          خلاص ➔
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartEditStaff(s);
                          }}
                          className="text-slate-400 hover:text-blue-600 p-1 rounded-lg hover:bg-blue-50 transition-colors"
                          title="تعديل الاسم أو رقم الهاتف أو الراتب"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteStaffMember(s.id);
                          }}
                          className="text-slate-300 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors"
                          title="حذف العامل"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-100 font-mono">
                      <div>
                        <span className="text-slate-500 block text-[9px] font-sans">الراتب الشهري</span>
                        <span className="font-bold text-slate-800">{hideFinances ? '••••' : `${s.baseSalary.toLocaleString()} دج`}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[9px] font-sans">سعر اليومية ({days} يوم)</span>
                        <span className="font-semibold text-slate-800">{hideFinances ? '••••' : `${daily.toLocaleString()} دج`}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[9px] font-sans">غيابات معلقة</span>
                        <span className={`font-semibold ${pendingCount > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                          {pendingCount} يوم
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] text-slate-600 font-medium">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>
                          آخر خلاص:{' '}
                          <strong className="font-mono text-slate-800">
                            {latestPayoutDate || 'لا يوجد بعد'}
                          </strong>
                        </span>
                      </span>
                      <ChevronLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-2.5">
          {/* شريط التحكم في التاريخ لسجل خلاص العمال */}
          <div className="bg-slate-50 p-2.5 rounded-2xl border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                <span>التحكم في تاريخ خلاص العمال:</span>
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'all', label: 'كل التواريخ' },
                  { id: 'today', label: 'اليوم' },
                  { id: 'yesterday', label: 'أمس' },
                  { id: 'this_month', label: 'هذا الشهر' },
                  { id: 'custom_month', label: 'شهر محدد' },
                  { id: 'custom_day', label: 'يوم محدد' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHistoryDateMode(opt.id as typeof historyDateMode)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                      historyDateMode === opt.id
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {historyDateMode === 'custom_day' && (
              <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/70">
                <span className="text-[10px] font-bold text-slate-600">اختر اليوم:</span>
                <button
                  type="button"
                  onClick={() => setHistoryCustomDay(shiftDateStr(historyCustomDay || todayStr, -1))}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-700"
                  title="اليوم السابق"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={historyCustomDay}
                  onChange={(e) => setHistoryCustomDay(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setHistoryCustomDay(shiftDateStr(historyCustomDay || todayStr, 1))}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-700"
                  title="اليوم التالي"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryCustomDay(todayStr)}
                  className="px-2 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-bold hover:bg-emerald-100"
                >
                  اليوم
                </button>
              </div>
            )}

            {historyDateMode === 'custom_month' && (
              <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/70">
                <span className="text-[10px] font-bold text-slate-600">اختر الشهر:</span>
                <input
                  type="month"
                  value={historyCustomMonth}
                  onChange={(e) => setHistoryCustomMonth(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            )}
          </div>

          <div className="flex justify-between items-center text-xs font-bold text-slate-500 pb-1 border-b border-slate-100">
            <span>
              سجل الرواتب والمدفوعات ({filteredPayouts.length}
              {searchQuery.trim() || historyDateMode !== 'all' ? ` من ${staffPayouts.length}` : ''})
            </span>
            <div className="flex gap-2">
              <span>الصافي المدفوع: {hideFinances ? '••••' : `${totalPayouts.toLocaleString()} دج`}</span>
              {totalDeductions > 0 && (
                <span className="text-slate-600">(إجمالي الخصومات: {totalDeductions.toLocaleString()} دج)</span>
              )}
            </div>
          </div>

          {filteredPayouts.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              {searchQuery.trim() || historyDateMode !== 'all'
                ? 'لا توجد أي مدفوعات رواتب مطابقة للتاريخ أو البحث المحدد.'
                : 'لم يتم تسجيل أي مدفوعات رواتب بعد.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1 bg-white border border-slate-200 rounded-xl">
              {filteredPayouts.map(p => {
                const matchedMember = resolveStaffMember(p.staffId, p.name);
                const payoutDay = (p.date || '').slice(0, 10);

                return (
                  <div key={p.id} className="p-3 flex justify-between items-center text-xs hover:bg-slate-50/60 transition-colors">
                    <div 
                      onClick={() => {
                        if (matchedMember) setInspectingMember(matchedMember);
                      }}
                      className={matchedMember ? 'cursor-pointer group' : ''}
                    >
                      <div className="font-bold text-slate-800 group-hover:text-blue-600 transition-colors flex items-center gap-1.5 flex-wrap">
                        <span>{p.name}</span>
                        {payoutDay && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded-md">
                            <Calendar className="w-2.5 h-2.5 text-emerald-600" />
                            {payoutDay}
                          </span>
                        )}
                        {matchedMember?.phone && (
                          <span className="text-[10px] font-mono font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded" dir="ltr">
                            {matchedMember.phone}
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-1 ${
                          p.fundSource === 'general'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {p.fundSource === 'general' ? 'من الصندوق العام' : 'من صندوق اليوم'}
                        </span>
                        {matchedMember && (
                          <span className="text-[9px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 border border-blue-100">
                            <Search className="w-2.5 h-2.5" />
                            <span>كشف الحساب</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {p.type}
                        {p.absencesCount ? ` • خصم ${p.absencesCount} يوم غياب` : ''}
                        {p.notes ? ` • ${p.notes}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-left">
                        <div className="font-bold text-slate-900">{hideFinances ? '••••' : `${p.amount.toLocaleString()} دج`}</div>
                        {p.absenceDeduction && !hideFinances ? (
                          <div className="text-[9px] text-slate-500">خصم: -{p.absenceDeduction.toLocaleString()} دج</div>
                        ) : null}
                      </div>
                      <button 
                        onClick={() => onDeletePayout(p.id)} 
                        title="حذف السجل"
                        className="text-slate-300 hover:text-red-600 p-1 rounded hover:bg-red-50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {inspectingMember && (
        <StaffMemberLedgerModal
          member={inspectingMember}
          allMembers={staffMembers}
          staffPayouts={staffPayouts}
          staffAbsences={staffAbsences}
          onClose={() => setInspectingMember(null)}
          onSelectMember={(m) => setInspectingMember(m)}
          onAddPayout={onAddPayout}
          onDeletePayout={onDeletePayout}
          onAddAbsence={onAddAbsence}
          onDeleteAbsence={onDeleteAbsence}
          hideFinances={hideFinances}
          generalFundBalance={generalFundBalance}
        />
      )}
    </div>
  );
};

