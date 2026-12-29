'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { usePermissions } from '@/hooks/usePermissions';
import type { PermissionCode } from '@/lib/auth/core';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import {
  MagnifyingGlassIcon,
  XMarkIcon,
  BookOpenIcon,
  UserGroupIcon,
  AcademicCapIcon,
  ClipboardDocumentCheckIcon,
  BanknotesIcon,
  Cog6ToothIcon,
  ShieldCheckIcon,
  ArrowRightIcon,
  SparklesIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SearchItem {
  type: 'feature' | 'student' | 'teacher' | 'class' | 'course';
  category: string;
  name: string;
  sub?: string;
  href: string;
  icon?: any;
  permission?: PermissionCode;
}

export function SearchModal({ isOpen, onClose }: SearchModalProps) {
  if (!isOpen) return null;

  return <SearchModalContent key="open" onClose={onClose} />;
}

function SearchModalContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { can } = usePermissions();

  const [searchQuery, setSearchQuery] = useState('');
  const [dbSearchState, setDbSearchState] = useState<{ query: string; items: SearchItem[] }>({
    query: '',
    items: [],
  });
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);

  // Full Feature Directory (20+ features mapped to routes)
  const appFeatures: SearchItem[] = useMemo(() => {
    const items: SearchItem[] = [
      // Học vụ & Đào tạo
      {
        type: 'feature',
        category: 'Học vụ & Đào tạo',
        name: 'Lớp học',
        sub: 'Quản lý danh sách lớp, phòng học & môn',
        href: routes.classes.list(),
        icon: AcademicCapIcon,
        permission: 'classes.view',
      },
      {
        type: 'feature',
        category: 'Học vụ & Đào tạo',
        name: 'Hồ sơ học sinh',
        sub: 'Danh sách hồ sơ và mã học sinh',
        href: routes.students.list(),
        icon: UserGroupIcon,
        permission: 'students.view',
      },
      {
        type: 'feature',
        category: 'Học vụ & Đào tạo',
        name: 'Thời khóa biểu',
        sub: 'Lịch học theo tuần và phòng học',
        href: routes.timetable.manage(),
        icon: ClockIcon,
        permission: 'timetable.view_all',
      },
      {
        type: 'feature',
        category: 'Học vụ & Đào tạo',
        name: 'Lịch học kèm',
        sub: 'Quản lý buổi học kèm và gia sư',
        href: '/dashboard/tutoring',
        icon: BookOpenIcon,
        permission: 'tutoring.sessions.view',
      },
      {
        type: 'feature',
        category: 'Học vụ & Đào tạo',
        name: 'Nhập danh sách học sinh',
        sub: 'Tải dữ liệu học sinh từ Excel',
        href: routes.students.import(),
        icon: UserGroupIcon,
        permission: 'students.import',
      },

      // Điểm danh & Điểm số
      {
        type: 'feature',
        category: 'Điểm danh & Điểm số',
        name: 'Điểm danh lớp học',
        sub: 'Nhật ký chuyên cần hàng ngày',
        href: routes.attendance.list(),
        icon: ClipboardDocumentCheckIcon,
        permission: 'attendance.view',
      },
      {
        type: 'feature',
        category: 'Điểm danh & Điểm số',
        name: 'Nhập điểm học tập',
        sub: 'Sổ điểm, điểm thi và kiểm tra',
        href: routes.grades.entry(),
        icon: AcademicCapIcon,
        permission: 'grades.entry',
      },
      {
        type: 'feature',
        category: 'Điểm danh & Điểm số',
        name: 'Báo cáo & Phân tích',
        sub: 'Thống kê kết quả và học lực',
        href: routes.grades.analytics(),
        icon: SparklesIcon,
        permission: 'grades.analytics',
      },

      // Tài chính
      {
        type: 'feature',
        category: 'Tài chính',
        name: 'Thu học phí',
        sub: 'Hóa đơn, thanh toán và công nợ',
        href: '/dashboard/admin/finance',
        icon: BanknotesIcon,
        permission: 'finance.view',
      },

      // Nhân sự & Người dùng
      {
        type: 'feature',
        category: 'Nhân sự',
        name: 'Quản lý Giáo viên & Gia sư',
        sub: 'Danh sách đội ngũ nhân sự',
        href: '/dashboard/teachers',
        icon: UserGroupIcon,
        permission: 'users.view',
      },
      {
        type: 'feature',
        category: 'Nhân sự',
        name: 'Lời mời tham gia',
        sub: 'Tạo mã mời phụ huynh và giáo viên',
        href: '/dashboard/admin/invitations',
        icon: UserGroupIcon,
        permission: 'users.invite',
      },

      // Cấu hình Học vụ
      {
        type: 'feature',
        category: 'Cấu hình Học vụ',
        name: 'Năm học & Học kỳ',
        sub: 'Thiết lập niên khóa và giai đoạn',
        href: '/dashboard/admin/academic-years',
        icon: AcademicCapIcon,
        permission: 'classes.manage',
      },
      {
        type: 'feature',
        category: 'Cấu hình Học vụ',
        name: 'Thang điểm & Xếp loại',
        sub: 'Quy chuẩn tính điểm trung bình và xếp loại',
        href: '/dashboard/admin/grading-scales',
        icon: SparklesIcon,
        permission: 'classes.manage',
      },
      {
        type: 'feature',
        category: 'Cấu hình Học vụ',
        name: 'Thông báo trung tâm',
        sub: 'Đăng tin tức và thông báo',
        href: '/dashboard/admin/announcements',
        icon: SparklesIcon,
        permission: 'announcements.manage',
      },

      // Quản trị Hệ thống
      {
        type: 'feature',
        category: 'Quản trị Hệ thống',
        name: 'Cài đặt Trung tâm',
        sub: 'Thông tin trung tâm, logo, quy định',
        href: '/dashboard/settings',
        icon: Cog6ToothIcon,
        permission: 'system.settings',
      },
      {
        type: 'feature',
        category: 'Quản trị Hệ thống',
        name: 'Phân quyền & Vai trò',
        sub: 'Ma trận quyền và Custom Roles',
        href: '/dashboard/admin/permissions',
        icon: ShieldCheckIcon,
        permission: 'permissions.manage',
      },
      {
        type: 'feature',
        category: 'Quản trị Hệ thống',
        name: 'Giám sát Hệ thống',
        sub: 'Tình trạng kết nối DB và RAM',
        href: '/dashboard/admin/health',
        icon: SparklesIcon,
        permission: 'system.settings',
      },
      {
        type: 'feature',
        category: 'Quản trị Hệ thống',
        name: 'Sao lưu & Dữ liệu',
        sub: 'Tải bản backup và xuất phân hệ',
        href: '/dashboard/admin/backup',
        icon: ShieldCheckIcon,
        permission: 'system.settings',
      },
      {
        type: 'feature',
        category: 'Cá nhân',
        name: 'Hồ sơ của tôi',
        sub: 'Thông tin tài khoản và đổi mật khẩu',
        href: routes.profile(),
        icon: UserGroupIcon,
      },
    ];
    return items.filter((item) => !item.permission || can(item.permission));
  }, [can]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const localMatches = useMemo(() => {
    if (!normalizedQuery) return appFeatures.slice(0, 8);
    return appFeatures.filter(
      (f) =>
        f.name.toLowerCase().includes(normalizedQuery) ||
        f.category.toLowerCase().includes(normalizedQuery) ||
        (f.sub && f.sub.toLowerCase().includes(normalizedQuery))
    );
  }, [appFeatures, normalizedQuery]);

  const searchResults =
    normalizedQuery.length >= 2 && dbSearchState.query === normalizedQuery
      ? dbSearchState.items
      : localMatches;

  // Asynchronous database query for deep entity search
  useEffect(() => {
    if (normalizedQuery.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      setIsSearching(true);
      try {
        const [profilesRes, classesRes, coursesRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, full_name, email, role')
            .ilike('full_name', `%${normalizedQuery}%`)
            .limit(5),
          supabase
            .from('classes')
            .select('id, name')
            .ilike('name', `%${normalizedQuery}%`)
            .limit(3),
          supabase
            .from('courses')
            .select('id, name')
            .ilike('name', `%${normalizedQuery}%`)
            .limit(2),
        ]);

        const dbResults: SearchItem[] = [];

        profilesRes.data?.forEach((p: any) => {
          const roleLabel =
            p.role === 'super_admin'
              ? 'Quản trị Hệ thống'
              : p.role === 'owner'
                ? 'Chủ trung tâm'
                : p.role === 'admin'
                  ? 'Quản trị viên'
                  : p.role === 'teacher'
                    ? 'Giáo viên'
                    : p.role === 'tutor'
                      ? 'Gia sư'
                      : p.role === 'parent'
                        ? 'Phụ huynh'
                        : 'Học sinh';

          const href =
            p.role === 'student'
              ? `/dashboard/students/${p.id}`
              : p.role === 'teacher' || p.role === 'tutor'
                ? `/dashboard/teachers`
                : `/dashboard/users`;

          dbResults.push({
            type: p.role === 'student' ? 'student' : 'teacher',
            category: `Người dùng • ${roleLabel}`,
            name: p.full_name || p.email,
            sub: p.email ? `Email: ${p.email}` : undefined,
            href,
            icon: UserGroupIcon,
          });
        });

        classesRes.data?.forEach((c: any) =>
          dbResults.push({
            type: 'class',
            category: 'Lớp học',
            name: c.name,
            sub: 'Xem chi tiết và danh sách lớp',
            href: `/dashboard/classes/${c.id}`,
            icon: AcademicCapIcon,
          })
        );

        coursesRes.data?.forEach((co: any) =>
          dbResults.push({
            type: 'course',
            category: 'Môn học / Khóa học',
            name: co.name,
            sub: 'Khung chương trình đào tạo',
            href: `/dashboard/admin/subjects`,
            icon: BookOpenIcon,
          })
        );

        if (!cancelled) {
          const combined = [...localMatches, ...dbResults];
          const seen = new Set<string>();
          setDbSearchState({
            query: normalizedQuery,
            items: combined
              .filter((item) => {
                const key = item.href + item.name;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              })
              .slice(0, 10),
          });
        }
      } catch (e) {
        console.error('Search preview error:', e);
      } finally {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [localMatches, normalizedQuery, supabase]);

  // Handle keyboard navigation for search results
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (searchResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter' && selectedIndex >= 0) {
      e.preventDefault();
      const selected = searchResults[selectedIndex];
      if (selected) {
        router.push(selected.href);
        onClose();
      }
    }
  };

  return (
    <>
      {/* Solid Dim Backdrop */}
      <div className="fixed inset-0 z-[200] bg-black/60 transition-opacity" onClick={onClose} />

      {/* Solid Opaque Dialog Box */}
      <div className="fixed inset-x-4 top-16 md:inset-auto md:top-20 md:left-1/2 md:-translate-x-1/2 md:w-[720px] max-h-[85vh] bg-white dark:bg-[#14120E] rounded-3xl z-[210] flex flex-col overflow-hidden shadow-2xl border-2 border-stone-200 dark:border-stone-800 font-['Be_Vietnam_Pro'] animate-scale-in">
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#1A1814]">
          <MagnifyingGlassIcon className="w-5 h-5 text-amber-500 shrink-0" />
          <input
            type="text"
            autoFocus
            aria-label="Tìm kiếm toàn hệ thống"
            placeholder="Tìm tính năng, học sinh, lớp học, giáo viên (ví dụ: Điểm danh, Lớp 10A)…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full bg-transparent text-sm md:text-base font-bold text-stone-900 dark:text-white placeholder-stone-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              aria-label="Xóa nội dung tìm kiếm"
              className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-400 text-xs"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Đóng tìm kiếm (ESC)"
            className="px-2.5 py-1 rounded-xl bg-stone-200 dark:bg-stone-800 text-[10px] font-mono font-bold text-stone-600 dark:text-stone-300 uppercase tracking-widest hover:bg-stone-300 dark:hover:bg-stone-700 transition-colors"
          >
            ESC
          </button>
        </div>

        {/* Results Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto max-h-[60vh] p-3 space-y-1.5 custom-scrollbar bg-white dark:bg-[#14120E]"
        >
          {isSearching && searchResults.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-400 font-bold flex items-center justify-center gap-2">
              <span className="w-4 h-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
              Đang tìm kiếm dữ liệu...
            </div>
          ) : searchResults.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                Không tìm thấy kết quả phù hợp
              </p>
              <p className="text-xs text-stone-400">
                Thử tìm kiếm với từ khóa khác như tên học sinh, tên lớp hoặc tên trang.
              </p>
            </div>
          ) : (
            <>
              {!searchQuery && (
                <div className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-stone-400">
                  Gợi ý truy cập nhanh
                </div>
              )}

              {searchResults.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                const IconComponent = item.icon || SparklesIcon;

                return (
                  <button
                    key={`${item.href}-${idx}`}
                    ref={isSelected ? selectedRef : null}
                    onClick={() => {
                      router.push(item.href);
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={cn(
                      'w-full flex items-center justify-between p-3 rounded-2xl transition-all text-left cursor-pointer group',
                      isSelected
                        ? 'bg-amber-500/10 dark:bg-[#25221D] text-amber-900 dark:text-amber-300 border-2 border-amber-500/50 shadow-sm'
                        : 'bg-stone-50/50 dark:bg-[#181612] hover:bg-stone-100 dark:hover:bg-[#201D18] text-stone-800 dark:text-stone-200 border border-stone-100 dark:border-stone-800/60'
                    )}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={cn(
                          'p-2.5 rounded-xl shrink-0 transition-colors',
                          isSelected
                            ? 'bg-amber-500 text-white'
                            : 'bg-stone-200/70 dark:bg-[#25221D] text-stone-600 dark:text-stone-300 group-hover:text-amber-500'
                        )}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs md:text-sm font-black line-clamp-2 leading-snug break-words">
                            {item.name}
                          </p>
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 uppercase tracking-wider shrink-0">
                            {item.category}
                          </span>
                        </div>
                        {item.sub && (
                          <p className="text-[11px] text-stone-400 dark:text-stone-400 line-clamp-2 leading-tight break-words mt-0.5">
                            {item.sub}
                          </p>
                        )}
                      </div>
                    </div>

                    <ArrowRightIcon
                      className={cn(
                        'w-4 h-4 shrink-0 transition-transform',
                        isSelected
                          ? 'text-amber-500 translate-x-0.5'
                          : 'text-stone-300 dark:text-stone-700 opacity-0 group-hover:opacity-100'
                      )}
                    />
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Footer shortcuts helper */}
        <div className="px-6 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#1A1814] flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 font-bold">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 text-[9px] text-stone-700 dark:text-stone-300">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 text-[9px] text-stone-700 dark:text-stone-300">
                ↓
              </kbd>
              <span>Điều hướng</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 text-[9px] text-stone-700 dark:text-stone-300">
                ENTER
              </kbd>
              <span>Truy cập</span>
            </span>
          </div>
          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase tracking-wider">
            BH-EDU SPOTLIGHT SEARCH
          </span>
        </div>
      </div>
    </>
  );
}
