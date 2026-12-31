'use client';

import { useMemo, useState } from 'react';
import { Loader2, MessageSquarePlus, Send, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui';

export interface SessionFeedbackStudentOption {
  id: string;
  full_name: string;
  status?: string;
}

interface SessionFeedbackModalProps {
  open: boolean;
  onClose: () => void;
  classId: string;
  className: string;
  date: string;
  students: SessionFeedbackStudentOption[];
}

const QUICK_TEMPLATES = [
  'Lớp học tập tích cực, nắm bài tốt.',
  'Học sinh đã hoàn thành bài tập trên lớp.',
  'Cần ôn lại kiến thức trọng tâm ở nhà.',
];

export default function SessionFeedbackModal({
  open,
  onClose,
  classId,
  className,
  date,
  students,
}: SessionFeedbackModalProps) {
  const [scope, setScope] = useState<'all' | 'present' | 'custom'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [summary, setSummary] = useState('');
  const [homework, setHomework] = useState('');
  const [saveToNotes, setSaveToNotes] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const presentStudents = useMemo(
    () => students.filter((s) => s.status === 'present' || s.status === 'late'),
    [students]
  );

  if (!open) return null;

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedSummary = summary.trim();
    if (trimmedSummary.length < 3) {
      toast.error('Vui lòng nhập nhận xét tối thiểu 3 ký tự');
      return;
    }

    let studentIds: string[] | undefined;
    if (scope === 'present') {
      studentIds = presentStudents.map((s) => s.id);
    } else if (scope === 'custom') {
      studentIds = selectedIds;
      if (studentIds.length === 0) {
        toast.error('Vui lòng chọn ít nhất 1 học sinh');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/classes/${classId}/session-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          summary: trimmedSummary,
          homework: homework.trim() || null,
          ...(studentIds ? { student_ids: studentIds } : {}),
          save_to_notes: saveToNotes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Không thể gửi nhận xét buổi học');
      }
      const data = json.data || {};
      toast.success(
        `Đã gửi nhận xét tới ${data.parents_notified ?? 0} phụ huynh và ${data.targeted_students ?? 0} học sinh!`
      );
      setSummary('');
      setHomework('');
      setSelectedIds([]);
      setScope('all');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi gửi nhận xét');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-feedback-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="session-feedback-title"
                className="text-base font-black text-stone-900 dark:text-white truncate"
              >
                Gửi nhận xét buổi học
              </h2>
              <p className="text-xs text-stone-500 truncate">
                Lớp {className} • Ngày {date}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Đối tượng nhận thông báo
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  scope === 'all'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-stone-50 border-stone-200 text-stone-700 dark:bg-stone-900 dark:border-stone-700 dark:text-stone-300'
                }`}
              >
                Cả lớp ({students.length})
              </button>
              {presentStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScope('present')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    scope === 'present'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-stone-50 border-stone-200 text-stone-700 dark:bg-stone-900 dark:border-stone-700 dark:text-stone-300'
                  }`}
                >
                  Học sinh có mặt ({presentStudents.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setScope('custom')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  scope === 'custom'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-stone-50 border-stone-200 text-stone-700 dark:bg-stone-900 dark:border-stone-700 dark:text-stone-300'
                }`}
              >
                Chọn học sinh ({selectedIds.length})
              </button>
            </div>

            {scope === 'custom' && (
              <div className="max-h-36 overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 p-2 space-y-1">
                {students.map((student) => (
                  <label
                    key={student.id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-900 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(student.id)}
                      onChange={() => toggleStudent(student.id)}
                      className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-medium text-stone-800 dark:text-stone-200">
                      {student.full_name}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Mẫu nhanh</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setSummary(tpl)}
                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/40 cursor-pointer text-left"
                >
                  {tpl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="feedback-summary"
              className="text-xs font-bold text-stone-700 dark:text-stone-300"
            >
              Nhận xét buổi học *
            </label>
            <textarea
              id="feedback-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={3}
              placeholder="Ví dụ: Học sinh hăng hái phát biểu, nắm vững phần phương trình bậc hai..."
              className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="feedback-homework"
              className="text-xs font-bold text-stone-700 dark:text-stone-300"
            >
              Bài tập về nhà / Dặn dò (tùy chọn)
            </label>
            <textarea
              id="feedback-homework"
              value={homework}
              onChange={(e) => setHomework(e.target.value)}
              rows={2}
              placeholder="Ví dụ: Hoàn thành phiếu bài tập số 3 trước buổi học tới."
              className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToNotes}
              onChange={(e) => setSaveToNotes(e.target.checked)}
              className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Lưu vào sổ ghi chú của từng học sinh</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
            <Button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-stone-100 text-stone-700 hover:bg-stone-200 text-xs font-bold"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{submitting ? 'Đang gửi...' : 'Gửi tới phụ huynh'}</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
