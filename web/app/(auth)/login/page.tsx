'use client';

import React, { useState, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import GuestGuard from '@/components/GuestGuard';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Globe,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { localizeUserError } from '@/lib/ui/localizeError';

export default function LoginPage() {
  return (
    <GuestGuard>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-[#0E0D0B]">
            <div className="w-8 h-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
          </div>
        }
      >
        <LoginContent />
      </Suspense>
    </GuestGuard>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Standard login fields (identifier can be Student Code, Teacher Code, Phone, Username or Email)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // State
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const urlError = searchParams.get('error');
    const email = searchParams.get('email');
    if (urlError === 'account_not_found') {
      return `Tài khoản Google (${email || 'này'}) chưa được liên kết với hồ sơ nào tại BH-EDU. Vui lòng liên hệ trung tâm để được hỗ trợ hoặc đăng nhập bằng mã UID / số điện thoại.`;
    }
    if (urlError === 'account_deactivated') {
      return 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ trung tâm để được hỗ trợ.';
    }
    if (urlError === 'oauth_exchange_failed' || urlError === 'auth_failed') {
      return 'Xác thực với Google không thành công. Vui lòng thử lại.';
    }
    return null;
  });
  const [message, setMessage] = useState<string | null>(null);

  const handleRedirect = (role: string | null | undefined) => {
    switch (role) {
      case 'parent':
        router.replace('/dashboard/parent');
        break;
      case 'student':
        router.replace('/dashboard/grades');
        break;
      case 'teacher':
        router.replace('/dashboard/teacher/classes');
        break;
      case 'tutor':
        router.replace('/dashboard/tutor/students');
        break;
      case 'owner':
      case 'super_admin':
      case 'admin':
      default:
        router.replace('/dashboard');
    }
  };

  const getProfileRole = async (userId: string) => {
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();
    return (profileRow as { role?: string } | null)?.role;
  };

  const handleAuthResult = async (userId: string | undefined, metadataRole?: string) => {
    if (!userId) return;
    let userRole = metadataRole;
    if (!userRole) {
      userRole = await getProfileRole(userId);
    }
    handleRedirect(userRole);
  };

  // 1. Standard Multi-Identifier Sign In
  const handleStandardSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const rawIdentifier = identifier.trim();
    if (!rawIdentifier) {
      setError('Vui lòng nhập Mã học sinh, Tên đăng nhập, SĐT hoặc Email');
      return;
    }

    if (!password) {
      setError('Vui lòng nhập mật khẩu');
      return;
    }

    setLoading(true);

    try {
      let targetEmail = rawIdentifier.includes('@')
        ? rawIdentifier.toLowerCase()
        : `${rawIdentifier.toLowerCase()}@student.bhedu.vn`;

      // Always resolve via lookup-identifier (handles personal_email, student/teacher codes, and normalized phones)
      try {
        const lookupRes = await fetch('/api/auth/lookup-identifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: rawIdentifier }),
        });
        const lookupData = await lookupRes.json();
        if (lookupRes.ok && lookupData.success && lookupData.data?.email) {
          targetEmail = lookupData.data.email;
        }
      } catch {
        // Keep safe fallback computed above
      }

      const { data, error: authErr } = await supabase.auth.signInWithPassword({
        email: targetEmail,
        password,
      });

      if (authErr) {
        setError(localizeUserError(authErr, 'Không thể đăng nhập. Vui lòng thử lại.'));
      } else {
        await handleAuthResult(data.user?.id, data.user?.user_metadata?.role);
      }
    } catch (err: any) {
      setError(localizeUserError(err, 'Đã xảy ra lỗi trong quá trình đăng nhập.'));
    } finally {
      setLoading(false);
    }
  };

  // 2. Google OAuth Sign In
  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);

    try {
      const { error: googleErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (googleErr) {
        setError(localizeUserError(googleErr, 'Không thể kết nối với tài khoản Google.'));
        setGoogleLoading(false);
      }
    } catch (err: any) {
      setError(localizeUserError(err, 'Không thể kết nối với tài khoản Google.'));
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-3 sm:p-6 bg-stone-100 dark:bg-[#0E0D0B] text-stone-900 dark:text-stone-100 selection:bg-amber-500/30">
      {/* Return to Landing Page Button */}
      <div className="w-full max-w-md mb-3 flex items-center justify-between px-1">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 hover:text-amber-600 dark:text-stone-400 dark:hover:text-amber-400 transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span>Về Trang giới thiệu</span>
        </Link>
        <span className="text-[10px] font-mono text-stone-400 flex items-center gap-1">
          <Globe className="w-3 h-3 text-amber-500" />
          Cổng thông tin BH-EDU
        </span>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md bg-white dark:bg-[#14120E] border border-stone-200 dark:border-stone-800 rounded-2xl sm:rounded-3xl shadow-xl p-4 sm:p-8 space-y-4 sm:space-y-6">
        {/* Header & Logo */}
        <div className="text-center space-y-2 sm:space-y-3">
          <Link href="/" title="Về Trang giới thiệu" className="inline-block group">
            <div className="relative inline-flex items-center justify-center w-14 h-14 sm:w-20 sm:h-20 rounded-2xl sm:rounded-3xl bg-gradient-to-b from-amber-500/10 via-amber-500/5 to-transparent dark:from-amber-500/15 dark:via-white/5 dark:to-transparent border border-amber-500/25 dark:border-amber-500/30 shadow-xl shadow-amber-500/20 group-hover:shadow-amber-500/35 group-hover:scale-105 group-hover:border-amber-500/40 transition-all duration-300 p-2 backdrop-blur-md">
              <Image
                src="/logo.png"
                alt="BH-EDU Logo"
                width={60}
                height={60}
                className="object-contain w-full h-full drop-shadow-[0_4px_10px_rgba(217,119,6,0.35)]"
                priority
              />
            </div>
          </Link>

          <div className="space-y-0.5 sm:space-y-1">
            <span className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-[0.2em] text-amber-700 dark:text-amber-400 bg-amber-500/10 dark:bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/20">
              TRUNG TÂM GIÁO DỤC BÙI HOÀNG
            </span>
            <h1 className="!text-2xl sm:!text-3xl !leading-tight font-black tracking-tight text-stone-950 dark:text-white pt-0.5">
              Đăng Nhập BH-EDU
            </h1>
            <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400">
              Hệ thống Quản lý & Học tập Trực tuyến
            </p>
          </div>
        </div>

        {/* Alert messages */}
        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex items-start gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-semibold animate-in fade-in duration-200">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span>{error}</span>
            </div>
          </div>
        )}

        {message && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex items-start gap-2.5 text-emerald-700 dark:text-emerald-300 text-xs font-semibold animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span>{message}</span>
            </div>
          </div>
        )}

        {/* Standard Multi-Identifier Login Form */}
        <form onSubmit={handleStandardSignIn} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-identifier"
              className="block text-xs font-bold text-stone-700 dark:text-stone-300"
            >
              Tên đăng nhập / Mã định danh
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Mã HS / Mã GV / SĐT / Email cá nhân..."
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-stone-50 dark:bg-[#1C1A16] border border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 text-xs font-semibold placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
                autoCapitalize="off"
                autoCorrect="off"
              />
            </div>
            <p className="text-[10px] text-stone-400 dark:text-stone-500">
              Nhập Mã học sinh (VD: HS2026...), Mã giáo viên, SĐT hoặc Email cá nhân đã đăng ký.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-stone-700 dark:text-stone-300"
              >
                Mật khẩu
              </label>
              <Link
                href="/forgot-password"
                className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu của bạn..."
                className="w-full h-11 pl-10 pr-12 rounded-xl bg-stone-50 dark:bg-[#1C1A16] border border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 text-xs font-semibold placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-stone-950 font-black text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? 'Đang xác thực...' : 'Đăng nhập vào hệ thống'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Google Sign In Divider */}
        <div className="relative flex items-center justify-center">
          <div className="border-t border-stone-200 dark:border-stone-800 w-full" />
          <span className="bg-white dark:bg-[#14120E] px-3 text-[10px] font-bold uppercase tracking-wider text-stone-400 shrink-0">
            Hoặc tiếp tục với
          </span>
          <div className="border-t border-stone-200 dark:border-stone-800 w-full" />
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          className="w-full h-11 rounded-xl bg-stone-50 dark:bg-[#1C1A16] hover:bg-stone-100 dark:hover:bg-[#25221D] text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-800 text-xs font-bold flex items-center justify-center gap-2.5 transition-all shadow-xs cursor-pointer disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#EA4335"
              d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"
            />
            <path
              fill="#4285F4"
              d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"
            />
            <path
              fill="#FBBC05"
              d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z"
            />
            <path
              fill="#34A853"
              d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z"
            />
          </svg>
          <span>{googleLoading ? 'Đang kết nối Google...' : 'Đăng nhập nhanh bằng Google'}</span>
        </button>

        {/* Footer Navigation */}
        <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 text-center space-y-2">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Chưa có tài khoản?{' '}
            <Link
              href="/signup"
              className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
            >
              Đăng ký Phụ huynh / Kích hoạt học sinh
            </Link>
          </p>

          <p className="text-[10px] text-stone-400 dark:text-stone-500">
            © {new Date().getFullYear()} Trung tâm Giáo dục Bùi Hoàng (BH-EDU).
          </p>
        </div>
      </div>
    </div>
  );
}
