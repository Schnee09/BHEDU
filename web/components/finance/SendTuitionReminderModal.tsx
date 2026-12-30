'use client';

import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, BellRing, CheckCircle2, Loader2, Search, Settings, X } from 'lucide-react';
import type { ReminderAudience } from '@/lib/finance/reminderSettings';
import type { ReminderStudentSummary } from '@/lib/finance/tuitionReminder';

interface SendTuitionReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearId: string;
  classId: string;
  classNameLabel?: string;
  month: string;
  onOpenSettings?: () => void;
}

interface ReminderPreview {
  plannedNotifications: number;
  notifiedParentsCount: number;
  notifiedStudentsCount: number;
  unpaidInvoicesCount: number;
  studentsWithoutParentCount: number;
  effectiveAudience: ReminderAudience;
  students: ReminderStudentSummary[];
}

const AUDIENCE_LABELS: Array<{ value: ReminderAudience; label: string }> = [
  { value: 'parents_only', label: 'Chỉ Phụ huynh' },
  { value: 'parents_fallback_student', label: 'PH + HS chưa liên kết' },
  { value: 'parents_and_students', label: 'Cả PH & HS' },
];

export default function SendTuitionReminderModal({
  isOpen,
  onClose,
  academicYearId,
  classId,
  classNameLabel,
  month,
  onOpenSettings,
}: SendTuitionReminderModalProps) {
  const [preview, setPreview] = useState<ReminderPreview | null>(null);
  const [audience, setAudience] = useState<ReminderAudience>('parents_only');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !academicYearId) return;
    let cancelled = false;

    const loadPreview = async () => {
      setLoading(true);
      setError(null);
      setSearch('');
      try {
        const res = await fetch('/api/admin/finance/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            academic_year_id: academicYearId,
            ...(classId ? { class_id: classId } : {}),
            ...(month ? { month } : {}),
            dry_run: true,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Không thể kiểm tra danh sách nhận thông báo');
        }
        if (cancelled) return;
        const data = json.data as ReminderPreview;
        const students = Array.isArray(data?.students) ? data.students : [];
        setPreview({ ...data, students });
        setAudience(data?.effectiveAudience || 'parents_only');
        setSelectedIds(new Set(students.filter((s) => !s.is_excluded).map((s) => s.student_id)));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi kết nối');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPreview();
    return () => {
      cancelled = true;
    };
  }, [isOpen, academicYearId, classId, month]);

  const students = useMemo(() => preview?.students || [], [preview]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        (s.student_code && s.student_code.toLowerCase().includes(q)) ||
        s.class_names.some((c) => c.toLowerCase().includes(q))
    );
  }, [students, search]);

  const liveCounts = useMemo(() => {
    let plannedNotifications = 0;
    let notifiedStudentCount = 0;
    let studentsWithoutParent = 0;
    let selectedStudents = 0;

    for (const s of students) {
      if (!selectedIds.has(s.student_id)) continue;
      selectedStudents += 1;
      if (s.approved_parent_count === 0) studentsWithoutParent += 1;

      plannedNotifications += s.approved_parent_count;
      const notifyStudent =
        audience === 'parents_and_students' ||
        (audience === 'parents_fallback_student' && s.approved_parent_count === 0);
      if (notifyStudent) {
        plannedNotifications += 1;
        notifiedStudentCount += 1;
      }
    }

    return {
      plannedNotifications,
      notifiedStudentCount,
      studentsWithoutParent,
      selectedStudents,
    };
  }, [students, selectedIds, audience]);

  const toggleStudent = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of filteredStudents) {
        next.add(s.student_id);
      }
      return next;
    });
  };

  const clearAllSelection = () => {
    setSelectedIds(new Set());
  };

  const handleSend = async () => {
    if (!academicYearId || selectedIds.size === 0 || liveCounts.plannedNotifications === 0) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/finance/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academic_year_id: academicYearId,
          ...(classId ? { class_id: classId } : {}),
          ...(month ? { month } : {}),
          audience,
          student_ids: Array.from(selectedIds),
          dry_run: false,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Không thể gửi thông báo nhắc học phí');
        return;
      }
      toast.success(`Đã gửi ${json.data?.sentCount || 0} thông báo nhắc học phí!`);
      onClose();
    } catch {
      toast.error('Lỗi kết nối khi gửi thông báo');
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white dark:bg-[#181613] rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-stone-100 truncate">
                Gửi thông báo nhắc học phí
              </h2>
              <p className="text-[11px] text-stone-500 truncate">
                {classNameLabel ? `Lớp ${classNameLabel}` : 'Tất cả các lớp'}
                {month ? ` • Tháng ${month}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Cài đặt tự động</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-stone-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
              <span>Đang kiểm tra danh sách học sinh còn nợ...</span>
            </div>
          ) : error ? (
            <p className="text-sm text-rose-600 font-medium text-center py-6">{error}</p>
          ) : students.length === 0 ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Không có học sinh nào còn nợ học phí theo bộ lọc hiện tại.</span>
            </div>
          ) : (
            <>
              {/* Audience selector */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">
                  Người nhận
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {AUDIENCE_LABELS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAudience(opt.value)}
                      className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                        audience === opt.value
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & bulk toggle */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm tên, mã học sinh hoặc lớp..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-500">
                    Đã chọn <strong>{liveCounts.selectedStudents}</strong>/{students.length} học
                    sinh
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      className="font-bold text-emerald-600 hover:underline cursor-pointer"
                    >
                      Chọn tất cả
                    </button>
                    <button
                      type="button"
                      onClick={clearAllSelection}
                      className="font-bold text-stone-500 hover:underline cursor-pointer"
                    >
                      Bỏ chọn tất cả
                    </button>
                  </div>
                </div>
              </div>

              {/* Student checklist */}
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 max-h-64 overflow-y-auto">
                {filteredStudents.length === 0 ? (
                  <p className="py-6 text-center text-xs text-stone-400">
                    Không tìm thấy học sinh phù hợp.
                  </p>
                ) : (
                  filteredStudents.map((s) => {
                    const checked = selectedIds.has(s.student_id);
                    return (
                      <label
                        key={s.student_id}
                        className="flex items-start gap-3 p-3 hover:bg-stone-50 dark:hover:bg-stone-900/50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.student_id)}
                          className="mt-1 h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                              {s.student_name}
                              {s.student_code && (
                                <span className="ml-1.5 text-[11px] font-mono text-stone-400">
                                  {s.student_code}
                                </span>
                              )}
                            </p>
                            <span className="text-xs font-extrabold text-rose-600 shrink-0">
                              {s.total_remaining.toLocaleString('vi-VN')} đ
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-bold">
                            <span className="text-stone-500 font-medium">
                              {s.invoice_count} hóa đơn
                              {s.class_names.length > 0 ? ` • ${s.class_names.join(', ')}` : ''}
                            </span>
                            {s.approved_parent_count > 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                {s.approved_parent_count} PH liên kết
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400">
                                Chưa có PH
                              </span>
                            )}
                            {s.is_overdue && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                Quá hạn
                              </span>
                            )}
                            {s.is_excluded && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Đang miễn nhắc
                              </span>
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              {/* Summary & warnings */}
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 p-3.5 text-xs flex items-center justify-between">
                <span className="text-stone-500">Tổng thông báo dự kiến gửi:</span>
                <strong className="text-emerald-600 text-sm">
                  {liveCounts.plannedNotifications} thông báo
                </strong>
              </div>

              {audience === 'parents_only' && liveCounts.studentsWithoutParent > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Có <strong>{liveCounts.studentsWithoutParent} học sinh</strong> đang chọn chưa
                    liên kết phụ huynh. Chọn chế độ <strong>PH + HS chưa liên kết</strong> hoặc{' '}
                    <strong>Cả PH &amp; HS</strong> nếu muốn gửi trực tiếp cho học sinh.
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={loading || sending || liveCounts.plannedNotifications === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Gửi {liveCounts.plannedNotifications} thông báo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
