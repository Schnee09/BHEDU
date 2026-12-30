'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  CheckIcon,
  IdentificationIcon,
  PlusIcon,
  TrashIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { Badge } from '../../_components/FormElements';
import { ConfirmDialog } from '../../_components/Alert';
import { Pagination } from '../../_components/Pagination';
import { usePermissions } from '@/hooks/usePermissions';

type LinkStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

interface ParentStudentLink {
  id: string;
  relationship: string;
  status: LinkStatus;
  created_at: string;
  parent: { full_name: string; email: string | null; phone: string | null };
  student: { full_name: string; student_code: string | null };
}

interface SearchOption {
  id: string;
  full_name: string;
  secondary: string;
}

const STATUS_OPTIONS: Array<{ value: 'all' | LinkStatus; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'approved', label: 'Đã duyệt' },
  { value: 'rejected', label: 'Đã từ chối' },
  { value: 'revoked', label: 'Đã thu hồi' },
];

const RELATIONSHIP_LABELS: Record<string, string> = {
  father: 'Bố',
  mother: 'Mẹ',
  parent: 'Bố/Mẹ',
  guardian: 'Người giám hộ',
  grandparent: 'Ông/Bà',
  other: 'Khác',
};

const PAGE_SIZE = 20;

function StatusBadge({ status }: { status: LinkStatus }) {
  if (status === 'pending') return <Badge variant="warning">Chờ duyệt</Badge>;
  if (status === 'approved') return <Badge variant="success">Đã duyệt</Badge>;
  if (status === 'revoked') return <Badge variant="default">Đã thu hồi</Badge>;
  return <Badge variant="error">Đã từ chối</Badge>;
}

export default function ParentLinksPage() {
  const { can } = usePermissions();
  const canApprove = can('parent_links.approve');
  const [links, setLinks] = useState<ParentStudentLink[]>([]);
  const [status, setStatus] = useState<'all' | LinkStatus>('pending');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reviewAction, setReviewAction] = useState<{
    item: ParentStudentLink;
    status: 'approved' | 'rejected';
  } | null>(null);
  const [revokeItem, setRevokeItem] = useState<ParentStudentLink | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Direct link creation modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [parentQuery, setParentQuery] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [parentOptions, setParentOptions] = useState<SearchOption[]>([]);
  const [studentOptions, setStudentOptions] = useState<SearchOption[]>([]);
  const [selectedParentId, setSelectedParentId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [relationship, setRelationship] = useState('parent');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/admin/parent-links?status=${status}&page=${page}&limit=${PAGE_SIZE}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Không thể tải danh sách yêu cầu.');
        return {
          links: (result.data || []) as ParentStudentLink[],
          total: Number(result.pagination?.total || 0),
        };
      })
      .then((result) => {
        if (!cancelled) {
          setLinks(result.links);
          setTotal(result.total);
        }
      })
      .catch((requestError) => {
        if (cancelled) return;
        setError(
          requestError instanceof Error ? requestError.message : 'Không thể tải danh sách yêu cầu.'
        );
        setLinks([]);
        setTotal(0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, status, reloadKey]);

  useEffect(() => {
    if (!showCreateModal || !canApprove) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ role: 'parent', limit: '20' });
        if (parentQuery.trim()) params.set('search', parentQuery.trim());
        const response = await fetch(`/api/admin/users?${params.toString()}`);
        if (!cancelled && response.ok) {
          const result = await response.json();
          const list = Array.isArray(result.data) ? result.data : [];
          setParentOptions(
            list.map((u: any) => ({
              id: u.id,
              full_name: u.full_name || 'Phụ huynh',
              secondary: u.phone || u.email || 'Chưa có liên hệ',
            }))
          );
        }
      } catch {
        if (!cancelled) setParentOptions([]);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showCreateModal, parentQuery, canApprove]);

  useEffect(() => {
    if (!showCreateModal || !canApprove) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: '20' });
        if (studentQuery.trim()) params.set('search', studentQuery.trim());
        const response = await fetch(`/api/admin/students?${params.toString()}`);
        if (!cancelled && response.ok) {
          const result = await response.json();
          const list = Array.isArray(result.data) ? result.data : [];
          setStudentOptions(
            list.map((s: any) => ({
              id: s.id,
              full_name: s.full_name || 'Học sinh',
              secondary: s.student_code || 'Chưa có mã HS',
            }))
          );
        }
      } catch {
        if (!cancelled) setStudentOptions([]);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showCreateModal, studentQuery, canApprove]);

  const handleCreateDirectLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!canApprove || !selectedParentId || !selectedStudentId) return;

    setCreating(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch('/api/admin/parent-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parent_id: selectedParentId,
          student_id: selectedStudentId,
          relationship,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Không thể tạo liên kết trực tiếp.');
      setSuccess('Đã liên kết phụ huynh với học sinh thành công.');
      setShowCreateModal(false);
      setSelectedParentId('');
      setSelectedStudentId('');
      setParentQuery('');
      setStudentQuery('');
      setRelationship('parent');
      setLoading(true);
      setReloadKey((k) => k + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Không thể tạo liên kết trực tiếp.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!canApprove) return;
    setActionLoading(id);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/admin/parent-links?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Không thể gỡ liên kết.');
      setSuccess('Đã gỡ liên kết phụ huynh.');
      setRevokeItem(null);
      setLoading(true);
      setReloadKey((k) => k + 1);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Không thể gỡ liên kết.');
    } finally {
      setActionLoading(null);
    }
  };

  const updateStatus = async (id: string, nextStatus: 'approved' | 'rejected', notes?: string) => {
    if (!canApprove) return;

    setActionLoading(id);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch('/api/admin/parent-links', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus, notes }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Không thể cập nhật trạng thái.');
      if (status === 'all') {
        setLinks((currentLinks) =>
          currentLinks.map((link) => (link.id === id ? { ...link, status: nextStatus } : link))
        );
      } else if (links.length === 1 && page > 1) {
        setLoading(true);
        setPage((currentPage) => currentPage - 1);
        setTotal((currentTotal) => Math.max(0, currentTotal - 1));
      } else {
        setLinks((currentLinks) => currentLinks.filter((link) => link.id !== id));
        setTotal((currentTotal) => Math.max(0, currentTotal - 1));
      }
      setSuccess(
        nextStatus === 'approved' ? 'Đã duyệt yêu cầu kết nối.' : 'Đã từ chối yêu cầu kết nối.'
      );
      setReviewAction(null);
      setRejectionReason('');
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Không thể cập nhật trạng thái.'
      );
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-stone-950 dark:text-white sm:text-3xl">
            Kết nối phụ huynh với học sinh
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Xác minh yêu cầu hoặc tạo liên kết trực tiếp để phụ huynh theo dõi học tập của học sinh.
          </p>
        </div>
        {canApprove && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowCreateModal(true);
            }}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-stone-950 shadow-sm transition-colors hover:bg-amber-400 self-start sm:self-auto"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            <span>Tạo liên kết trực tiếp</span>
          </button>
        )}
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Lọc theo trạng thái">
        {STATUS_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              if (status === option.value) return;
              setLoading(true);
              setError(null);
              setPage(1);
              setStatus(option.value);
            }}
            aria-pressed={status === option.value}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              status === option.value
                ? 'border-amber-500 bg-amber-500 text-stone-950'
                : 'border-stone-200 bg-white text-stone-700 hover:border-amber-400 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
            }`}
          >
            {option.label}
          </button>
        ))}
      </nav>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          {success}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-800 dark:bg-stone-900">
        {loading ? (
          <p className="p-10 text-center text-sm text-stone-500">Đang tải yêu cầu…</p>
        ) : links.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-12 text-center">
            <UserGroupIcon className="h-10 w-10 text-stone-400" aria-hidden="true" />
            <p className="font-semibold text-stone-700 dark:text-stone-200">
              Không có yêu cầu phù hợp
            </p>
            <p className="text-sm text-stone-500">Các yêu cầu mới sẽ xuất hiện tại đây.</p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {links.map((item) => (
              <article
                key={item.id}
                className="grid gap-4 p-5 transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/50 md:grid-cols-[1fr_1fr_auto_auto] md:items-center"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Phụ huynh
                  </p>
                  <p className="mt-1 font-semibold text-stone-950 dark:text-white">
                    {item.parent.full_name}
                  </p>
                  <p className="text-sm text-stone-600 dark:text-stone-400">
                    {item.parent.phone || item.parent.email || 'Chưa có thông tin liên hệ'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Học sinh
                  </p>
                  <p className="mt-1 font-semibold text-stone-950 dark:text-white">
                    {item.student.full_name}
                  </p>
                  <p className="flex items-center gap-1 text-sm text-stone-600 dark:text-stone-400">
                    <IdentificationIcon className="h-4 w-4" aria-hidden="true" />
                    {item.student.student_code || 'Chưa có mã học sinh'}
                  </p>
                </div>
                <div className="space-y-1 text-sm">
                  <StatusBadge status={item.status} />
                  <p className="text-stone-600 dark:text-stone-400">
                    {RELATIONSHIP_LABELS[item.relationship] || 'Khác'}
                  </p>
                  <time className="block text-xs text-stone-500" dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleDateString('vi-VN')}
                  </time>
                </div>
                {canApprove && item.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSuccess(null);
                        setReviewAction({ item, status: 'approved' });
                      }}
                      disabled={actionLoading !== null}
                      className="cursor-pointer rounded-xl bg-emerald-600 p-2.5 text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Phê duyệt yêu cầu"
                    >
                      <CheckIcon className="h-5 w-5" aria-hidden="true" />
                      <span className="sr-only">Phê duyệt yêu cầu của {item.parent.full_name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSuccess(null);
                        setRejectionReason('');
                        setReviewAction({ item, status: 'rejected' });
                      }}
                      disabled={actionLoading !== null}
                      className="cursor-pointer rounded-xl bg-red-600 p-2.5 text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Từ chối yêu cầu"
                    >
                      <XMarkIcon className="h-5 w-5" aria-hidden="true" />
                      <span className="sr-only">Từ chối yêu cầu của {item.parent.full_name}</span>
                    </button>
                  </div>
                )}
                {canApprove && item.status === 'approved' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSuccess(null);
                        setRevokeItem(item);
                      }}
                      disabled={actionLoading !== null}
                      className="cursor-pointer rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30 disabled:opacity-50 inline-flex items-center gap-1"
                      title="Gỡ liên kết"
                    >
                      <TrashIcon className="h-4 w-4" aria-hidden="true" />
                      <span>Gỡ liên kết</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {!loading && (
          <Pagination
            page={page}
            perPage={PAGE_SIZE}
            total={total}
            onPageChange={(nextPage) => {
              setLoading(true);
              setError(null);
              setPage(nextPage);
            }}
          />
        )}
      </section>

      {canApprove && showCreateModal && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-stone-800 dark:bg-stone-900 my-8">
            <h2 className="text-xl font-bold text-stone-950 dark:text-white">
              Tạo liên kết phụ huynh – học sinh trực tiếp
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Liên kết sẽ được kích hoạt ngay mà không cần chờ duyệt.
            </p>
            <form onSubmit={handleCreateDirectLink} className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
                    Chọn phụ huynh
                  </label>
                  <input
                    type="text"
                    value={parentQuery}
                    onChange={(e) => setParentQuery(e.target.value)}
                    placeholder="Tìm tên, SĐT, email..."
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 outline-none focus:border-amber-500 dark:border-stone-700 dark:bg-stone-950 dark:text-white"
                  />
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-100 dark:border-stone-700 dark:divide-stone-800">
                    {parentOptions.length === 0 ? (
                      <p className="p-3 text-center text-xs text-stone-500">
                        Không có tài khoản phụ huynh
                      </p>
                    ) : (
                      parentOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setSelectedParentId(option.id)}
                          className={`w-full px-3 py-2.5 text-left text-xs cursor-pointer transition-colors ${
                            selectedParentId === option.id
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                              : 'hover:bg-stone-50 dark:hover:bg-stone-800'
                          }`}
                        >
                          <p className="font-semibold">{option.full_name}</p>
                          <p className="text-[11px] opacity-75">{option.secondary}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
                    Chọn học sinh
                  </label>
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Tìm tên hoặc mã HS..."
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 outline-none focus:border-amber-500 dark:border-stone-700 dark:bg-stone-950 dark:text-white"
                  />
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200 divide-y divide-stone-100 dark:border-stone-700 dark:divide-stone-800">
                    {studentOptions.length === 0 ? (
                      <p className="p-3 text-center text-xs text-stone-500">Không có học sinh</p>
                    ) : (
                      studentOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setSelectedStudentId(option.id)}
                          className={`w-full px-3 py-2.5 text-left text-xs cursor-pointer transition-colors ${
                            selectedStudentId === option.id
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                              : 'hover:bg-stone-50 dark:hover:bg-stone-800'
                          }`}
                        >
                          <p className="font-semibold">{option.full_name}</p>
                          <p className="font-mono text-[11px] opacity-75">{option.secondary}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
                  Mối quan hệ
                </label>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-950 dark:border-stone-700 dark:bg-stone-950 dark:text-white"
                >
                  {Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setShowCreateModal(false)}
                  className="cursor-pointer rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating || !selectedParentId || !selectedStudentId}
                  className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2 text-sm font-bold text-stone-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creating ? 'Đang liên kết…' : 'Liên kết ngay'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={canApprove && Boolean(revokeItem)}
        title="Gỡ liên kết phụ huynh?"
        message={
          revokeItem
            ? `Tài khoản ${revokeItem.parent.full_name} sẽ không còn quyền theo dõi học sinh ${revokeItem.student.full_name}.`
            : ''
        }
        variant="danger"
        confirmLabel="Xác nhận gỡ"
        cancelLabel="Quay lại"
        loading={Boolean(revokeItem && actionLoading === revokeItem.id)}
        loadingLabel="Đang gỡ…"
        onCancel={() => setRevokeItem(null)}
        onConfirm={() => {
          if (!canApprove || !revokeItem) return;
          void handleRevoke(revokeItem.id);
        }}
      />

      <ConfirmDialog
        isOpen={canApprove && Boolean(reviewAction)}
        title={reviewAction?.status === 'approved' ? 'Duyệt yêu cầu kết nối?' : 'Từ chối yêu cầu?'}
        message={
          reviewAction
            ? `${reviewAction.item.parent.full_name} yêu cầu kết nối với học sinh ${reviewAction.item.student.full_name}.`
            : ''
        }
        variant={reviewAction?.status === 'rejected' ? 'danger' : 'default'}
        confirmLabel={reviewAction?.status === 'approved' ? 'Xác nhận duyệt' : 'Xác nhận từ chối'}
        cancelLabel="Quay lại"
        loading={Boolean(reviewAction && actionLoading === reviewAction.item.id)}
        loadingLabel="Đang cập nhật…"
        confirmDisabled={reviewAction?.status === 'rejected' && !rejectionReason.trim()}
        onCancel={() => {
          setReviewAction(null);
          setRejectionReason('');
        }}
        onConfirm={() => {
          if (!canApprove || !reviewAction) return;
          void updateStatus(
            reviewAction.item.id,
            reviewAction.status,
            reviewAction.status === 'rejected' ? rejectionReason.trim() : undefined
          );
        }}
      >
        {reviewAction?.status === 'approved' ? (
          <p className="rounded-xl bg-blue-50 p-3 text-sm leading-6 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
            Sau khi duyệt, phụ huynh có thể xem các thông tin học tập được trung tâm cho phép.
          </p>
        ) : (
          <div>
            <label
              htmlFor="rejection-reason"
              className="mb-2 block text-sm font-semibold text-stone-800 dark:text-stone-200"
            >
              Lý do từ chối <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="rejection-reason"
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Ví dụ: Thông tin chưa đủ để xác minh mối quan hệ."
              className="w-full resize-y rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 dark:border-stone-700 dark:bg-stone-950 dark:text-white"
            />
            <p className="mt-1 text-right text-xs text-stone-500">{rejectionReason.length}/500</p>
          </div>
        )}
      </ConfirmDialog>
    </main>
  );
}
