'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api/client';
import { useToast } from '@/hooks';
import { usePermissions } from '@/hooks/usePermissions';
import PageGuard from '@/components/PageGuard';
import {
  UserPlusIcon,
  XMarkIcon,
  MagnifyingGlassIcon,
  AcademicCapIcon,
  CheckIcon,
  TrashIcon,
  UsersIcon,
  CalendarIcon,
  BookOpenIcon,
  UserIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';

import { ClassResponse } from '@/lib/schemas/responses/class';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';

interface Class extends ClassResponse {
  _count?: {
    enrollments: number;
  };
}

interface Student {
  id: string;
  full_name: string;
  email: string;
  student_code?: string;
  grade_level?: string;
}

interface Enrollment {
  enrollment_id: string;
  student_id: string;
  full_name: string;
  email: string;
  student_code?: string;
  enrollment_date?: string;
  status?: string;
}

export default function EnrollmentsPage() {
  return (
    <PageGuard permissions={['classes.view', 'enrollments.view']} requireAll>
      <EnrollmentsContent />
    </PageGuard>
  );
}

function EnrollmentsContent() {
  const toast = useToast();
  const { can } = usePermissions();
  const canManage = can('enrollments.manage');
  const canViewUsers = can('users.view');
  const canAddStudents = canManage && (canViewUsers || can('students.view'));
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [enrolledStudents, setEnrolledStudents] = useState<Enrollment[]>([]);
  const [availableStudents, setAvailableStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [selectedToEnroll, setSelectedToEnroll] = useState<Set<string>>(new Set());
  const [enrollmentDate, setEnrollmentDate] = useState(getCurrentDateOnly);
  const [enrollmentNotes, setEnrollmentNotes] = useState('');
  const [selectedToRemove, setSelectedToRemove] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'enrolled' | 'dropped' | 'completed' | 'withdrawn'
  >('all');
  const [editingEnrollment, setEditingEnrollment] = useState<string | null>(null);
  const [endDialog, setEndDialog] = useState<{
    targets: Enrollment[];
    status: 'withdrawn' | 'dropped' | 'completed';
  } | null>(null);
  const [endDate, setEndDate] = useState(getCurrentDateOnly);
  const [endReason, setEndReason] = useState('');
  const [ending, setEnding] = useState(false);
  const enrollmentRequestIdRef = useRef(0);

  const loadAllStudents = useCallback(async () => {
    try {
      const endpoint = canViewUsers
        ? '/api/admin/users?role=student&limit=1000'
        : '/api/students?limit=100';
      const response = await apiFetch(endpoint);
      if (response.ok) {
        const data = await response.json();
        setAvailableStudents(data.users || data.data || []);
      }
    } catch (error) {
      console.error('Failed to load students:', error);
    }
  }, [canViewUsers]);

  const loadClasses = useCallback(async () => {
    try {
      const response = await apiFetch('/api/classes?include_count=true');
      if (response.ok) {
        const data = await response.json();
        setClasses(data.classes || data.data || []);
      }
    } catch (error) {
      console.error('Failed to load classes:', error);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await loadClasses();
      if (!cancelled && canAddStudents) {
        await loadAllStudents();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canAddStudents, loadAllStudents, loadClasses]);

  const fetchClassEnrollmentsData = useCallback(async (classId: string, requestId: number) => {
    try {
      const response = await apiFetch(`/api/classes/${classId}/enrollments`);
      if (response.ok) {
        const data = await response.json();
        if (requestId !== enrollmentRequestIdRef.current) return;
        setEnrolledStudents(data.enrollments || data.data || []);
      }
    } catch (error) {
      if (requestId !== enrollmentRequestIdRef.current) return;
      console.error('Failed to load enrollments:', error);
      setEnrolledStudents([]);
    } finally {
      if (requestId === enrollmentRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const loadEnrollments = useCallback(
    async (classId: string) => {
      const requestId = ++enrollmentRequestIdRef.current;
      setLoading(true);
      await fetchClassEnrollmentsData(classId, requestId);
    },
    [fetchClassEnrollmentsData]
  );

  useEffect(() => {
    if (!selectedClass) return;
    const requestId = ++enrollmentRequestIdRef.current;
    void fetchClassEnrollmentsData(selectedClass, requestId);
  }, [selectedClass, fetchClassEnrollmentsData]);

  const handleClassChange = (nextClass: string) => {
    if (nextClass === selectedClass) return;

    const hasPendingSelection =
      selectedToEnroll.size > 0 || selectedToRemove.size > 0 || endDialog !== null;
    if (
      hasPendingSelection &&
      !window.confirm('Bạn có lựa chọn ghi danh chưa xử lý. Bạn có muốn bỏ các lựa chọn này không?')
    ) {
      return;
    }

    enrollmentRequestIdRef.current += 1;
    setSelectedClass(nextClass);
    setLoading(false);
    setEnrolledStudents([]);
    setSelectedToEnroll(new Set());
    setSelectedToRemove(new Set());
    setEditingEnrollment(null);
    setEndDialog(null);
    setSearchTerm('');
  };

  const handleEnrollStudents = async () => {
    if (!canAddStudents) return;

    if (selectedToEnroll.size === 0 || !selectedClass || !enrollmentDate) return;

    try {
      setEnrolling(true);
      const response = await apiFetch('/api/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentIds: Array.from(selectedToEnroll),
          classId: selectedClass,
          enrollment_date: enrollmentDate,
          notes: enrollmentNotes.trim() || null,
        }),
      });

      if (response.ok) {
        toast.success(`Đã ghi danh ${selectedToEnroll.size} học sinh`);
        setSelectedToEnroll(new Set());
        setEnrollmentNotes('');
        void loadEnrollments(selectedClass);
        loadClasses(); // Refresh count
      } else {
        const data = await response.json();
        toast.error(data.error || 'Không thể ghi danh học sinh');
      }
    } catch {
      toast.error('Lỗi khi ghi danh học sinh');
    } finally {
      setEnrolling(false);
    }
  };

  const handleRemoveEnrollment = async (enrollmentId: string) => {
    if (!canManage) return;

    const enrollment = enrolledStudents.find((item) => item.enrollment_id === enrollmentId);
    if (!enrollment?.enrollment_id) return;
    setEndDialog({ targets: [enrollment], status: 'withdrawn' });
    setEndDate(getCurrentDateOnly());
    setEndReason('');
  };

  const handleBulkRemove = async () => {
    if (!canManage) return;

    if (selectedToRemove.size === 0) return;
    const targets = enrolledStudents.filter(
      (item) => selectedToRemove.has(item.enrollment_id) && item.status === 'enrolled'
    );
    if (targets.length === 0) {
      toast.error('Chỉ có thể kết thúc các ghi danh đang học');
      return;
    }
    setEndDialog({ targets, status: 'withdrawn' });
    setEndDate(getCurrentDateOnly());
    setEndReason('');
  };

  const handleUpdateStatus = async (enrollmentId: string, newStatus: string) => {
    if (!canManage) return;

    const enrollment = enrolledStudents.find((item) => item.enrollment_id === enrollmentId);
    if (!enrollment?.enrollment_id || newStatus === 'enrolled') {
      setEditingEnrollment(null);
      return;
    }
    setEndDialog({
      targets: [enrollment],
      status: newStatus as 'withdrawn' | 'dropped' | 'completed',
    });
    setEndDate(getCurrentDateOnly());
    setEndReason('');
    setEditingEnrollment(null);
  };

  const submitEndEnrollments = async () => {
    if (!canManage) return;

    if (!endDialog || endReason.trim().length < 3) return;

    try {
      setEnding(true);
      let successCount = 0;
      for (const enrollment of endDialog.targets) {
        const response = await apiFetch(`/api/enrollments/${enrollment.enrollment_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'end',
            end_date: endDate,
            status: endDialog.status,
            reason: endReason.trim(),
          }),
        });
        if (response.ok) successCount++;
      }

      if (successCount === 0) throw new Error('Không thể kết thúc ghi danh');
      toast.success(`Đã kết thúc ${successCount} ghi danh`);
      setSelectedToRemove(new Set());
      setEndDialog(null);
      await Promise.all([loadEnrollments(selectedClass), loadClasses()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể kết thúc ghi danh');
    } finally {
      setEnding(false);
    }
  };

  const toggleStudentSelection = (studentId: string) => {
    if (!canManage) return;

    const newSelection = new Set(selectedToEnroll);
    if (newSelection.has(studentId)) {
      newSelection.delete(studentId);
    } else {
      newSelection.add(studentId);
    }
    setSelectedToEnroll(newSelection);
  };

  const toggleRemoveSelection = (enrollmentId: string) => {
    if (!canManage) return;

    const newSelection = new Set(selectedToRemove);
    if (newSelection.has(enrollmentId)) {
      newSelection.delete(enrollmentId);
    } else {
      newSelection.add(enrollmentId);
    }
    setSelectedToRemove(newSelection);
  };

  const toggleSelectAllForRemove = () => {
    if (!canManage) return;

    const activeEnrollments = filteredEnrolled.filter((item) => item.status === 'enrolled');
    if (selectedToRemove.size === activeEnrollments.length) {
      setSelectedToRemove(new Set());
    } else {
      setSelectedToRemove(new Set(activeEnrollments.map((e) => e.enrollment_id)));
    }
  };

  const handleCSVImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const rows = text
        .split('\n')
        .map((line) => line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '')));
      if (rows.length < 2) {
        toast.warning('File rỗng', 'Không có dữ liệu trong file CSV.');
        return;
      }

      const firstRow = rows[0];
      if (!firstRow) {
        toast.warning('File không hợp lệ', 'Không thể đọc dòng tiêu đề của file CSV.');
        return;
      }

      const headers = firstRow.map((h) => h.toLowerCase().trim());
      const emailIdx = headers.indexOf('email');
      const codeIdx =
        headers.indexOf('student_code') !== -1
          ? headers.indexOf('student_code')
          : headers.indexOf('ma_hs');

      const lookups = new Set<string>();

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0 || !row[0]) continue;

        const emailVal = emailIdx !== -1 && row[emailIdx] ? row[emailIdx] : undefined;
        const codeVal = codeIdx !== -1 && row[codeIdx] ? row[codeIdx] : undefined;

        if (emailVal) {
          lookups.add(emailVal.toLowerCase());
        }
        if (codeVal) {
          lookups.add(codeVal.toLowerCase());
        }
        if (emailIdx === -1 && codeIdx === -1 && row[0]) {
          lookups.add(row[0].toLowerCase());
        }
      }

      const matchedIds: string[] = [];
      const activeStudentIds = new Set(
        enrolledStudents
          .filter(
            (enrollment) => enrollment.status === 'enrolled' || enrollment.status === 'active'
          )
          .map((enrollment) => enrollment.student_id)
      );
      availableStudents.forEach((student) => {
        if (
          !activeStudentIds.has(student.id) &&
          ((student.email && lookups.has(student.email.toLowerCase())) ||
            (student.student_code && lookups.has(student.student_code.toLowerCase())))
        ) {
          matchedIds.push(student.id);
        }
      });

      if (matchedIds.length === 0) {
        toast.error('Lỗi', 'Không tìm thấy học sinh nào khớp mã số hoặc email trong file CSV.');
      } else {
        const newSelection = new Set(selectedToEnroll);
        matchedIds.forEach((id) => newSelection.add(id));
        setSelectedToEnroll(newSelection);
        toast.success(
          'Nhập file thành công',
          `Đã khớp thành công ${matchedIds.length} học sinh từ file CSV.`
        );
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  // Filter available students
  const enrolledIds = new Set(
    enrolledStudents
      .filter((enrollment) => enrollment.status === 'enrolled' || enrollment.status === 'active')
      .map((enrollment) => enrollment.student_id)
  );
  const filteredStudents = availableStudents.filter((s) => {
    if (enrolledIds.has(s.id)) return false;
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      s.full_name?.toLowerCase().includes(term) ||
      s.email?.toLowerCase().includes(term) ||
      s.student_code?.toLowerCase().includes(term)
    );
  });

  // Filter enrolled by status
  const filteredEnrolled = enrolledStudents.filter((e) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'enrolled')
      return e.status === 'enrolled' || e.status === 'active' || !e.status;
    if (statusFilter === 'dropped') return e.status === 'dropped' || e.status === 'inactive';
    return e.status === statusFilter;
  });

  const selectedClassData = classes.find((c) => c.id === selectedClass);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('vi-VN');
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
            <AcademicCapIcon className="w-8 h-8 text-primary" />
            Đăng ký lớp
          </h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            Đăng ký lớp, nghỉ lớp và chuyển lớp cho học sinh
          </p>
        </div>

        {/* Class Selector */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 mb-6">
          <label
            htmlFor="enrollment-class-select"
            className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
          >
            Chọn lớp
          </label>
          <select
            id="enrollment-class-select"
            value={selectedClass}
            onChange={(e) => handleClassChange(e.target.value)}
            disabled={enrolling || ending}
            className="w-full md:w-96 px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary dark:bg-gray-700 dark:text-white"
          >
            <option value="">Chọn lớp...</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.code || (cls as any).subject?.code || 'Không có mã'}) -{' '}
                {cls._count?.enrollments || cls.enrollment_count || 0} HS
              </option>
            ))}
          </select>
        </div>

        {/* Class Info Card */}
        {selectedClassData && (
          <div className="bg-gradient-to-r from-primary to-accent rounded-xl p-6 mb-6 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">{selectedClassData.name}</h2>
                <p className="text-primary-100 text-sm mt-1">Mã: {selectedClassData.code}</p>
              </div>
              <div className="flex flex-wrap gap-6">
                <div className="flex items-center gap-2">
                  <UsersIcon className="w-5 h-5 text-surface-hover" />
                  <div>
                    <p className="text-2xl font-bold">{enrolledStudents.length}</p>
                    <p className="text-xs text-surface-hover">Học sinh</p>
                  </div>
                </div>
                {selectedClassData.grade_level && (
                  <div className="flex items-center gap-2">
                    <BookOpenIcon className="w-5 h-5 text-surface-hover" />
                    <div>
                      <p className="text-lg font-bold">{selectedClassData.grade_level}</p>
                      <p className="text-xs text-surface-hover">Khối</p>
                    </div>
                  </div>
                )}
                {selectedClassData.teacher && (
                  <div className="flex items-center gap-2">
                    <UserIcon className="w-5 h-5 text-surface-hover" />
                    <div>
                      <p className="text-sm font-medium">{selectedClassData.teacher.full_name}</p>
                      <p className="text-xs text-surface-hover">GVCN</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {selectedClass && (
          <div className={`grid grid-cols-1 gap-6 ${canAddStudents ? 'lg:grid-cols-2' : ''}`}>
            {/* Enrolled Students */}
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="bg-emerald-50 dark:bg-emerald-900/30 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                      <CheckIcon className="w-5 h-5 text-emerald-600" />
                      Đã ghi danh ({filteredEnrolled.length})
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Lọc theo trạng thái ghi danh"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as any)}
                      className="text-sm px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg dark:bg-gray-700 dark:text-white"
                    >
                      <option value="all">Tất cả</option>
                      <option value="enrolled">Đang học</option>
                      <option value="dropped">Nghỉ học</option>
                      <option value="completed">Hoàn thành</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Bulk Actions */}
              {canManage && selectedToRemove.size > 0 && (
                <div className="bg-red-50 dark:bg-red-900/20 px-4 py-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                  <span className="text-sm text-red-700 dark:text-red-300">
                    Đã chọn {selectedToRemove.size} học sinh
                  </span>
                  <button
                    onClick={handleBulkRemove}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-sm rounded-lg flex items-center gap-1"
                  >
                    <TrashIcon className="w-4 h-4" />
                    Kết thúc ghi danh
                  </button>
                </div>
              )}

              {loading ? (
                <div className="p-8 text-center text-gray-500">Đang tải...</div>
              ) : filteredEnrolled.length === 0 ? (
                <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                  <AcademicCapIcon className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
                  Chưa có học sinh nào trong lớp
                </div>
              ) : (
                <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-[500px] overflow-y-auto">
                  {/* Select All Header */}
                  {canManage && (
                    <div className="p-3 bg-gray-50 dark:bg-gray-900/50 flex items-center gap-3 sticky top-0">
                      <input
                        type="checkbox"
                        checked={
                          selectedToRemove.size ===
                            filteredEnrolled.filter((item) => item.status === 'enrolled').length &&
                          filteredEnrolled.some((item) => item.status === 'enrolled')
                        }
                        onChange={toggleSelectAllForRemove}
                        className="w-4 h-4 text-primary rounded"
                      />
                      <span className="text-xs text-gray-500 font-medium">Chọn tất cả</span>
                    </div>
                  )}

                  {filteredEnrolled.map((student) => (
                    <div
                      key={student.enrollment_id}
                      className="p-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 flex items-center gap-3"
                    >
                      {canManage && (
                        <input
                          type="checkbox"
                          checked={selectedToRemove.has(student.enrollment_id)}
                          onChange={() => toggleRemoveSelection(student.enrollment_id)}
                          disabled={student.status !== 'enrolled'}
                          className="w-4 h-4 text-primary rounded"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white truncate">
                          {student.full_name}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                          {student.email}
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                          {student.student_code && <span>Mã: {student.student_code}</span>}
                          <span className="flex items-center gap-1">
                            <CalendarIcon className="w-3 h-3" />
                            {formatDate(student.enrollment_date)}
                          </span>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <div className="relative">
                        {editingEnrollment === student.enrollment_id ? (
                          <select
                            defaultValue={student.status || 'enrolled'}
                            onChange={(e) =>
                              handleUpdateStatus(student.enrollment_id, e.target.value)
                            }
                            onBlur={() => setEditingEnrollment(null)}
                            autoFocus
                            className="text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 focus:ring-2 focus:ring-primary/20 outline-none"
                          >
                            <option value="enrolled">Chọn trạng thái kết thúc</option>
                            <option value="dropped">Trung tâm dừng</option>
                            <option value="completed">Hoàn thành</option>
                            <option value="withdrawn">Học sinh nghỉ</option>
                          </select>
                        ) : (
                          <button
                            onClick={() => setEditingEnrollment(student.enrollment_id)}
                            disabled={!canManage || student.status !== 'enrolled'}
                            className={`text-[10px] uppercase tracking-wider px-3 py-1 rounded-full font-bold flex items-center gap-1.5 transition-all hover:scale-105 active:scale-95 ${
                              student.status?.toLowerCase() === 'enrolled' ||
                              student.status?.toLowerCase() === 'active' ||
                              !student.status
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/20'
                                : student.status?.toLowerCase() === 'dropped' ||
                                    student.status?.toLowerCase() === 'inactive' ||
                                    student.status?.toLowerCase() === 'withdrawn'
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border border-amber-100 dark:border-amber-500/20'
                                  : student.status?.toLowerCase() === 'completed'
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20'
                                    : 'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div
                              className={`w-1.5 h-1.5 rounded-full ${
                                student.status?.toLowerCase() === 'enrolled' ||
                                student.status?.toLowerCase() === 'active' ||
                                !student.status
                                  ? 'bg-emerald-500'
                                  : student.status?.toLowerCase() === 'dropped' ||
                                      student.status?.toLowerCase() === 'inactive' ||
                                      student.status?.toLowerCase() === 'withdrawn'
                                    ? 'bg-amber-500'
                                    : student.status?.toLowerCase() === 'completed'
                                      ? 'bg-blue-500'
                                      : 'bg-slate-400'
                              }`}
                            />
                            {student.status?.toLowerCase() === 'enrolled' ||
                            student.status?.toLowerCase() === 'active' ||
                            !student.status
                              ? 'Đang học'
                              : student.status?.toLowerCase() === 'dropped' ||
                                  student.status?.toLowerCase() === 'inactive' ||
                                  student.status?.toLowerCase() === 'withdrawn'
                                ? 'Nghỉ học'
                                : student.status?.toLowerCase() === 'completed'
                                  ? 'Hoàn thành'
                                  : 'Nghỉ học'}
                            {canManage && <ChevronDownIcon className="w-3 h-3 opacity-50" />}
                          </button>
                        )}
                      </div>

                      {canManage && (
                        <button
                          onClick={() => handleRemoveEnrollment(student.enrollment_id)}
                          disabled={student.status !== 'enrolled'}
                          className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                          title="Kết thúc ghi danh"
                        >
                          <XMarkIcon className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add Students */}
            {canAddStudents && (
              <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                <div className="bg-green-50 dark:bg-green-900/20 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                    <UserPlusIcon className="w-5 h-5 text-green-600" />
                    Thêm học sinh
                  </h2>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    Chọn học sinh để ghi danh vào lớp
                  </p>
                </div>

                {/* Search & CSV Import */}
                <div className="p-4 border-b border-gray-200 dark:border-gray-700 space-y-3">
                  <div className="relative">
                    <MagnifyingGlassIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm theo tên, email, mã HS..."
                      className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-green-500 dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/50 p-2.5 rounded-lg border border-gray-100 dark:border-gray-700">
                    <span>Hoặc chọn file danh sách học sinh:</span>
                    <label className="cursor-pointer px-3 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded text-green-600 hover:bg-gray-50 font-bold transition-colors">
                      Nhập từ CSV
                      <input
                        type="file"
                        accept=".csv"
                        onChange={handleCSVImport}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Student List */}
                <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-[400px] overflow-y-auto">
                  {filteredStudents.length === 0 ? (
                    <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                      Không tìm thấy học sinh
                    </div>
                  ) : (
                    filteredStudents.slice(0, 50).map((student) => (
                      <label
                        key={student.id}
                        className={`p-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 flex items-center gap-3 cursor-pointer ${
                          selectedToEnroll.has(student.id) ? 'bg-green-50 dark:bg-green-900/20' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedToEnroll.has(student.id)}
                          onChange={() => toggleStudentSelection(student.id)}
                          className="w-4 h-4 text-green-600 rounded border-gray-300 focus:ring-green-500"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 dark:text-white truncate">
                            {student.full_name}
                          </p>
                          <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                            {student.email}
                          </p>
                        </div>
                        {student.grade_level && (
                          <span className="text-xs px-2 py-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
                            {student.grade_level}
                          </span>
                        )}
                      </label>
                    ))
                  )}
                </div>

                {/* Enroll Button */}
                {selectedToEnroll.size > 0 && (
                  <div className="space-y-4 border-t border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900/50">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                        Ngày bắt đầu học
                        <input
                          required
                          type="date"
                          value={enrollmentDate}
                          onChange={(event) => setEnrollmentDate(event.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                        />
                      </label>
                      <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                        Ghi chú (không bắt buộc)
                        <input
                          type="text"
                          maxLength={500}
                          value={enrollmentNotes}
                          onChange={(event) => setEnrollmentNotes(event.target.value)}
                          placeholder="VD: Học thử đã xác nhận"
                          className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                        />
                      </label>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300">
                      Ngày này áp dụng cho cả {selectedToEnroll.size} học sinh và được dùng để tính
                      lịch học, điểm danh, học phí.
                    </p>
                    <button
                      onClick={handleEnrollStudents}
                      disabled={enrolling || !enrollmentDate}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 font-medium text-white transition-colors hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {enrolling ? (
                        <>
                          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="4"
                              className="opacity-25"
                            ></circle>
                            <path
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                              className="opacity-75"
                            ></path>
                          </svg>
                          Đang xử lý...
                        </>
                      ) : (
                        <>
                          <UserPlusIcon className="w-5 h-5" />
                          Ghi danh {selectedToEnroll.size} học sinh
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Empty State */}
        {!selectedClass && (
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-12 text-center">
            <AcademicCapIcon className="w-16 h-16 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              Chọn một lớp để quản lý
            </h3>
            <p className="text-gray-500 dark:text-gray-400">
              Chọn lớp từ danh sách ở trên để xem và quản lý học sinh
            </p>
          </div>
        )}

        {canManage && endDialog && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="end-enrollment-title"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800">
              <h2
                id="end-enrollment-title"
                className="text-lg font-bold text-gray-900 dark:text-white"
              >
                Kết thúc {endDialog.targets.length} ghi danh
              </h2>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                Lịch sử lớp, điểm danh và học phí vẫn được giữ lại. Hãy ghi rõ ngày hiệu lực và lý
                do.
              </p>
              <div className="mt-5 space-y-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Trạng thái kết thúc
                  <select
                    value={endDialog.status}
                    onChange={(event) =>
                      setEndDialog({
                        ...endDialog,
                        status: event.target.value as 'withdrawn' | 'dropped' | 'completed',
                      })
                    }
                    className="mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary dark:border-gray-600 dark:bg-gray-900"
                  >
                    <option value="withdrawn">Học sinh nghỉ</option>
                    <option value="completed">Hoàn thành lớp</option>
                    <option value="dropped">Trung tâm dừng ghi danh</option>
                  </select>
                </label>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Ngày cuối học
                  <input
                    required
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary dark:border-gray-600 dark:bg-gray-900"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Lý do
                  <textarea
                    required
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    value={endReason}
                    onChange={(event) => setEndReason(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary dark:border-gray-600 dark:bg-gray-900"
                    placeholder="VD: Phụ huynh xác nhận nghỉ từ ngày này"
                  />
                </label>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={ending}
                  onClick={() => setEndDialog(null)}
                  className="cursor-pointer rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-400 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={ending || !endDate || endReason.trim().length < 3}
                  onClick={submitEndEnrollments}
                  className="cursor-pointer rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {ending ? 'Đang xử lý...' : 'Xác nhận kết thúc'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
