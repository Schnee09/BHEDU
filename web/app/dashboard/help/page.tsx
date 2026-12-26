'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  BookOpen,
  ArrowRight,
  ChevronDown,
  Share2,
  ShieldCheck,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { useProfile } from '@/hooks/useProfile';
import {
  ROLE_GUIDES,
  ROLE_GUIDE_ORDER,
  resolveGuideRole,
  canBrowseAllGuides,
  type GuideRoleKey,
} from '@/lib/help/roleGuides';
import { cn } from '@/lib/utils';

export default function HelpGuidePage() {
  const { profile, loading } = useProfile();

  const defaultRole = useMemo(() => resolveGuideRole(profile?.role), [profile?.role]);
  const allowSwitch = useMemo(() => canBrowseAllGuides(profile?.role), [profile?.role]);

  const [selectedRole, setSelectedRole] = useState<GuideRoleKey | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const activeRoleKey = allowSwitch && selectedRole ? selectedRole : defaultRole;
  const guide = ROLE_GUIDES[activeRoleKey];

  const handleCopyLink = async () => {
    try {
      const url = typeof window !== 'undefined' ? window.location.href : '';
      if (!url) return;
      await navigator.clipboard.writeText(url);
      toast.success('Đã sao chép đường dẫn trang hướng dẫn');
    } catch {
      toast.error('Không thể sao chép đường dẫn, vui lòng sao chép trên thanh địa chỉ');
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
        <div className="h-28 rounded-2xl bg-stone-200/70 dark:bg-stone-800/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-36 rounded-2xl bg-stone-200/60 dark:bg-stone-800/60 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-5 sm:px-6 sm:py-8 space-y-6 pb-24 sm:pb-12">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-200/80 dark:border-amber-500/20 bg-gradient-to-br from-amber-50 via-white to-stone-50 dark:from-amber-950/30 dark:via-[#1A1815] dark:to-[#141210] p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-bold">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Hướng dẫn sử dụng • {guide.label}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-stone-50 tracking-tight">
              Bắt đầu nhanh trên BH-EDU
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-300 max-w-2xl leading-relaxed">
              {guide.summary}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Sao chép link</span>
            </button>
            <Link
              href="/dashboard/profile"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Đổi mật khẩu</span>
            </Link>
          </div>
        </div>

        {/* Role Switcher for Admin / Owner / Staff */}
        {allowSwitch && (
          <div className="mt-5 pt-4 border-t border-amber-200/60 dark:border-white/10">
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2">
              Xem hướng dẫn theo vai trò
            </p>
            <div className="flex flex-wrap gap-2">
              {ROLE_GUIDE_ORDER.map((roleKey) => {
                const item = ROLE_GUIDES[roleKey];
                const isActive = activeRoleKey === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => {
                      setSelectedRole(roleKey);
                      setOpenFaqIdx(0);
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border',
                      isActive
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-white dark:bg-stone-800/80 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-400'
                    )}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Quick Start Steps */}
      <section aria-labelledby="quick-steps-heading" className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <h2
            id="quick-steps-heading"
            className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100"
          >
            Thao tác chính hằng ngày
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {guide.steps.map((step, index) => (
            <div
              key={step.title}
              className="flex flex-col justify-between rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181613] p-4 sm:p-5 shadow-2xs hover:border-amber-300 dark:hover:border-amber-500/40 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {index + 1}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100 leading-snug">
                    {step.title}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed pl-10">
                  {step.description}
                </p>
                {step.tip && (
                  <p className="text-xs text-amber-800 dark:text-amber-300/90 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-500/20 rounded-xl px-3 py-2 ml-10">
                    <span className="font-bold">Mẹo:</span> {step.tip}
                  </p>
                )}
              </div>

              <div className="pt-4 pl-10">
                <Link
                  href={step.href}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300"
                >
                  <span>{step.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section aria-labelledby="faq-heading" className="space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-amber-500" />
          <h2
            id="faq-heading"
            className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100"
          >
            Câu hỏi thường gặp
          </h2>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181613] divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
          {guide.faqs.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5 sm:py-4 text-left hover:bg-stone-50 dark:hover:bg-white/2 transition-colors cursor-pointer"
                >
                  <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      'w-4 h-4 text-stone-400 shrink-0 transition-transform duration-200',
                      isOpen && 'rotate-180 text-amber-600'
                    )}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 sm:px-5 sm:pb-4 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Support Footer */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#161412] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-bold text-stone-900 dark:text-stone-100">Cần hỗ trợ thêm?</p>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Nếu cần cấp lại mật khẩu, bổ sung liên kết phụ huynh hoặc điều chỉnh lớp học, vui lòng
            liên hệ bộ phận lễ tân Trung tâm Giáo dục Bùi Hoàng.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://github.com/Schnee09/BHEDU/releases/latest/download/bh-edu-android.apk"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:border-amber-500 transition-colors"
          >
            <span>Tải app Android (APK)</span>
          </a>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 transition-opacity"
          >
            <span>Về trang chính</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
