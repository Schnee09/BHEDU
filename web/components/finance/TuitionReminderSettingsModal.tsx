'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertCircle, BellRing, Clock, Loader2, Search, UserMinus, Users, X } from 'lucide-react';
import type {
  ReminderAudience,
  ReminderInvoiceScope,
  ReminderScheduleMode,
  TuitionReminderConfig,
} from '@/lib/finance/reminderSettings';

interface ExcludedStudentItem {
  id: string;
  full_name: string;
  student_code: string | null;
}

interface TuitionReminderSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const WEEKDAYS = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 0, label: 'CN' },
];

const HOURS = Array.from({ length: 16 }, (_, idx) => idx + 6); // 06:00 -> 21:00
const MONTH_DAYS = Array.from({ length: 28 }, (_, idx) => idx + 1);

const AUDIENCE_OPTIONS: Array<{
  value: ReminderAudience;
  title: string;
  desc: string;
}> = [
  {
    value: 'parents_only',
    title: 'Chỉ Phụ huynh',
    desc: 'Gửi tới tất cả tài khoản phụ huynh đã liên kết và duyệt.',
  },
  {
    value: 'parents_fallback_student',
    title: 'Phụ huynh + tự gửi Học sinh nếu chưa liên kết',
    desc: 'Ưu tiên gửi phụ huynh; nếu học sinh chưa có phụ huynh liên kết thì gửi trực tiếp cho học sinh.',
  },
  {
    value: 'parents_and_students',
    title: 'Cả Phụ huynh và Học sinh',
    desc: 'Gửi đồng thời cho cả phụ huynh đã liên kết và tài khoản học sinh.',
  },
];

export default function TuitionReminderSettingsModal({
  isOpen,
  onClose,
}: TuitionReminderSettingsModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cronSecretConfigured, setCronSecretConfigured] = useState(true);

  const [enabled, setEnabled] = useState(true);
  const [sendHour, setSendHour] = useState(15);
  const [scheduleMode, setScheduleMode] = useState<ReminderScheduleMode>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [daysOfMonth, setDaysOfMonth] = useState<number[]>([5, 10, 15]);
  const [audience, setAudience] = useState<ReminderAudience>('parents_only');
  const [invoiceScope, setInvoiceScope] = useState<ReminderInvoiceScope>('due_soon_and_overdue');
  const [daysBeforeDue, setDaysBeforeDue] = useState(3);
  const [cooldownDays, setCooldownDays] = useState(7);
  const [excludedStudents, setExcludedStudents] = useState<ExcludedStudentItem[]>([]);
  const [lastRunDate, setLastRunDate] = useState<string | null>(null);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [lastSentCount, setLastSentCount] = useState<number>(0);

  const [studentQuery, setStudentQuery] = useState('');
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [searchResults, setSearchResults] = useState<ExcludedStudentItem[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const loadSettings = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/admin/finance/reminder-settings');
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Không thể tải cài đặt nhắc học phí');
        }
        if (cancelled) return;
        const cfg = json.data?.config as TuitionReminderConfig;
        if (cfg) {
          setEnabled(Boolean(cfg.enabled));
          setSendHour(cfg.send_hour ?? 15);
          setScheduleMode(cfg.schedule_mode || 'daily');
          setDaysOfWeek(Array.isArray(cfg.days_of_week) ? cfg.days_of_week : [1, 3, 5]);
          setDaysOfMonth(Array.isArray(cfg.days_of_month) ? cfg.days_of_month : [5, 10, 15]);
          setAudience(cfg.audience || 'parents_only');
          setInvoiceScope(cfg.invoice_scope || 'due_soon_and_overdue');
          setDaysBeforeDue(cfg.days_before_due ?? 3);
          setCooldownDays(cfg.cooldown_days ?? 7);
          setLastRunDate(cfg.last_auto_run_date || null);
          setLastRunAt(cfg.last_auto_run_at || null);
          setLastSentCount(cfg.last_auto_sent_count || 0);
        }
        setExcludedStudents(
          Array.isArray(json.data?.excluded_students) ? json.data.excluded_students : []
        );
        setCronSecretConfigured(json.data?.cronSecretConfigured !== false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi kết nối');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSettings();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const q = studentQuery.trim();
    if (q.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingStudents(true);
      try {
        const res = await fetch(`/api/students?search=${encodeURIComponent(q)}&limit=8`);
        const json = await res.json();
        if (cancelled) return;
        const raw = Array.isArray(json?.data) ? json.data : [];
        const mapped: ExcludedStudentItem[] = raw
          .map((row: Record<string, unknown>) => ({
            id: String(row.id || ''),
            full_name: String(row.full_name || 'Học sinh'),
            student_code: row.student_code ? String(row.student_code) : null,
          }))
          .filter((item: ExcludedStudentItem) => Boolean(item.id));
        setSearchResults(mapped);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchingStudents(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, studentQuery]);

  const toggleWeekday = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const toggleMonthDay = (day: number) => {
    setDaysOfMonth((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const addExcludedStudent = (student: ExcludedStudentItem) => {
    setExcludedStudents((prev) =>
      prev.some((s) => s.id === student.id) ? prev : [...prev, student]
    );
    setStudentQuery('');
    setSearchResults([]);
  };

  const removeExcludedStudent = (studentId: string) => {
    setExcludedStudents((prev) => prev.filter((s) => s.id !== studentId));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scheduleMode === 'weekly' && daysOfWeek.length === 0) {
      toast.error('Vui lòng chọn ít nhất 1 thứ trong tuần');
      return;
    }
    if (scheduleMode === 'monthly' && daysOfMonth.length === 0) {
      toast.error('Vui lòng chọn ít nhất 1 ngày trong tháng');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/finance/reminder-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          send_hour: Number(sendHour),
          schedule_mode: scheduleMode,
          days_of_week: daysOfWeek,
          days_of_month: daysOfMonth,
          audience,
          invoice_scope: invoiceScope,
          days_before_due: Math.max(0, Math.min(30, Number(daysBeforeDue) || 0)),
          cooldown_days: Math.max(1, Math.min(30, Number(cooldownDays) || 7)),
          excluded_student_ids: excludedStudents.map((s) => s.id),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Không thể lưu cài đặt nhắc học phí');
        return;
      }
      toast.success('Đã lưu cài đặt nhắc học phí tự động!');
      onClose();
    } catch {
      toast.error('Lỗi kết nối khi lưu cài đặt');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const lastRunLabel = lastRunAt
    ? new Date(lastRunAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
    : lastRunDate || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white dark:bg-[#181613] rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-stone-100">
                Cài đặt nhắc học phí tự động
              </h2>
              <p className="text-[11px] text-stone-500">
                Tùy chỉnh giờ gửi (mặc định 15:00 giờ VN), lịch gửi, đối tượng nhận và miễn nhắc
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500 text-xs">
            <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
            <span>Đang tải cài đặt nhắc học phí...</span>
          </div>
        ) : error ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-sm text-rose-600 font-medium">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-stone-100 dark:bg-stone-800 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Master Toggle & Status */}
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                      Bật nhắc học phí tự động
                    </p>
                    <p className="text-xs text-stone-500">
                      Tự động gửi thông báo trong app & push FCM theo lịch đã chọn
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => setEnabled((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                      enabled ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                        enabled ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {lastRunLabel && (
                  <p className="text-[11px] text-stone-500">
                    Lần tự động gửi gần nhất: <strong>{lastRunLabel}</strong> ({lastSentCount} thông
                    báo)
                  </p>
                )}

                {!cronSecretConfigured && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Biến <code>CRON_SECRET</code> chưa được cấu hình trên Vercel — nhắc tự động sẽ
                      tạm chưa kích hoạt cho tới khi quản trị viên thêm khóa bí mật trên Vercel và
                      GitHub Actions.
                    </span>
                  </div>
                )}
              </div>

              {/* Send Hour & Schedule */}
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-400">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Thời gian gửi (giờ Việt Nam)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reminder-send-hour"
                      className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Khung giờ gửi
                    </label>
                    <select
                      id="reminder-send-hour"
                      value={sendHour}
                      onChange={(e) => setSendHour(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm font-semibold focus:outline-none focus:border-amber-500"
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reminder-cooldown"
                      className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Chống gửi trùng (ngày)
                    </label>
                    <input
                      id="reminder-cooldown"
                      type="number"
                      min={1}
                      max={30}
                      value={cooldownDays}
                      onChange={(e) => setCooldownDays(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm font-semibold focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {/* Schedule mode pills */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'daily', label: 'Hàng ngày' },
                      { value: 'weekly', label: 'Theo thứ' },
                      { value: 'monthly', label: 'Theo ngày/tháng' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setScheduleMode(opt.value)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        scheduleMode === opt.value
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {scheduleMode === 'weekly' && (
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAYS.map((day) => {
                      const active = daysOfWeek.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => toggleWeekday(day.value)}
                          className={`w-10 h-9 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500 text-stone-950 border-amber-500'
                              : 'bg-stone-50 dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {scheduleMode === 'monthly' && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-stone-500">
                      Chọn các ngày gửi trong tháng (1–28):
                    </p>
                    <div className="grid grid-cols-7 gap-1.5">
                      {MONTH_DAYS.map((day) => {
                        const active = daysOfMonth.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleMonthDay(day)}
                            className={`h-8 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-500 text-stone-950 border-amber-500'
                                : 'bg-stone-50 dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Audience */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-400">
                  <Users className="w-3.5 h-3.5 text-amber-500" />
                  <span>Đối tượng nhận thông báo</span>
                </div>
                <div className="space-y-2">
                  {AUDIENCE_OPTIONS.map((opt) => {
                    const selected = audience === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAudience(opt.value)}
                        className={`w-full text-left p-3 rounded-2xl border transition-colors cursor-pointer ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/25'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                        }`}
                      >
                        <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
                          {opt.title}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Invoice scope */}
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-400">
                  Điều kiện hóa đơn cần nhắc
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInvoiceScope('due_soon_and_overdue')}
                    className={`p-3 rounded-2xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                      invoiceScope === 'due_soon_and_overdue'
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300'
                        : 'border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Sắp đến hạn & đã quá hạn
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoiceScope('overdue_only')}
                    className={`p-3 rounded-2xl border text-left text-xs font-bold transition-colors cursor-pointer ${
                      invoiceScope === 'overdue_only'
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300'
                        : 'border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    Chỉ hóa đơn quá hạn
                  </button>
                </div>

                {invoiceScope === 'due_soon_and_overdue' && (
                  <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                    <label htmlFor="reminder-days-before">Nhắc trước hạn đóng:</label>
                    <input
                      id="reminder-days-before"
                      type="number"
                      min={0}
                      max={30}
                      value={daysBeforeDue}
                      onChange={(e) => setDaysBeforeDue(Number(e.target.value))}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-bold text-center"
                    />
                    <span>ngày</span>
                  </div>
                )}
              </div>

              {/* Exempt students */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-400">
                  <UserMinus className="w-3.5 h-3.5 text-amber-500" />
                  <span>Học sinh tạm miễn nhắc tự động (đã hẹn đóng)</span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Tìm tên hoặc mã học sinh để thêm vào danh sách miễn nhắc..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs sm:text-sm focus:outline-none focus:border-amber-500"
                  />
                  {studentQuery.trim().length >= 2 && searchingStudents && (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-500 absolute right-3 top-1/2 -translate-y-1/2" />
                  )}
                </div>

                {studentQuery.trim().length >= 2 && searchResults.length > 0 && (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 divide-y divide-stone-100 dark:divide-stone-800 max-h-40 overflow-y-auto">
                    {searchResults.map((student) => {
                      const alreadyAdded = excludedStudents.some((s) => s.id === student.id);
                      return (
                        <button
                          key={student.id}
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => addExcludedStudent(student)}
                          className="w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                        >
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {student.full_name}
                            {student.student_code && (
                              <span className="text-stone-400 font-mono ml-1.5">
                                ({student.student_code})
                              </span>
                            )}
                          </span>
                          <span className="text-emerald-600 font-bold">
                            {alreadyAdded ? 'Đã thêm' : '+ Miễn nhắc'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {excludedStudents.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {excludedStudents.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-semibold"
                      >
                        <span>
                          {s.full_name}
                          {s.student_code ? ` (${s.student_code})` : ''}
                        </span>
                        <button
                          type="button"
                          aria-label={`Gỡ miễn nhắc ${s.full_name}`}
                          onClick={() => removeExcludedStudent(s.id)}
                          className="hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-stone-400">
                    Chưa có học sinh nào trong danh sách tạm miễn nhắc.
                  </p>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Lưu cài đặt</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
