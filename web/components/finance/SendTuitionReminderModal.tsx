'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, Loader2, X, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface SendTuitionReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearId: string;
  classId: string;
  classNameLabel?: string;
  month: string;
}

interface ReminderPreview {
  plannedNotifications: number;
  notifiedParentsCount: number;
  unpaidInvoicesCount: number;
  studentsWithoutParentCount: number;
}

export default function SendTuitionReminderModal({
  isOpen,
  onClose,
  academicYearId,
  classId,
  classNameLabel,
  month,
}: SendTuitionReminderModalProps) {
  const [preview, setPreview] = useState<ReminderPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !academicYearId) return;
    let cancelled = false;

    const loadPreview = async () => {
      setLoading(true);
      setError(null);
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
        if (!cancelled) {
          setPreview(json.data);
        }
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

  const handleSend = async () => {
    if (!academicYearId) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/finance/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academic_year_id: academicYearId,
          ...(classId ? { class_id: classId } : {}),
          ...(month ? { month } : {}),
          dry_run: false,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Không thể gửi thông báo nhắc học phí');
        return;
      }
      toast.success(`Đã gửi ${json.data?.sentCount || 0} thông báo nhắc học phí tới phụ huynh!`);
      onClose();
    } catch {
      toast.error('Lỗi kết nối khi gửi thông báo');
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-[#181613] rounded-3xl w-full max-w-md border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-stone-100">
                Gửi thông báo nhắc học phí
              </h2>
              <p className="text-[11px] text-stone-500">
                {classNameLabel ? `Lớp ${classNameLabel}` : 'Tất cả các lớp'}
                {month ? ` • Tháng ${month}` : ''}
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

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-8 flex flex-col items-center gap-2 text-stone-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
              <span>Đang kiểm tra danh sách phụ huynh...</span>
            </div>
          ) : error ? (
            <p className="text-sm text-rose-600 font-medium text-center py-4">{error}</p>
          ) : preview ? (
            <>
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">Hóa đơn chưa đóng đủ:</span>
                  <strong className="text-stone-900 dark:text-white text-sm">
                    {preview.unpaidInvoicesCount} hóa đơn
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">Phụ huynh sẽ nhận thông báo:</span>
                  <strong className="text-emerald-600 text-sm">
                    {preview.notifiedParentsCount} phụ huynh ({preview.plannedNotifications} thông
                    báo)
                  </strong>
                </div>
              </div>

              {preview.studentsWithoutParentCount > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Có <strong>{preview.studentsWithoutParentCount} học sinh</strong> chưa có liên
                    kết phụ huynh nên sẽ không nhận được thông báo trong app (vẫn có thể in phiếu
                    báo hoặc gửi Zalo).
                  </span>
                </div>
              )}

              {preview.plannedNotifications === 0 && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Không có phụ huynh nào cần nhắc theo bộ lọc hiện tại.</span>
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30">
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
            disabled={loading || sending || !preview || preview.plannedNotifications === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Gửi {preview?.plannedNotifications || 0} thông báo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
