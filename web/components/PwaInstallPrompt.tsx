'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X, Smartphone } from 'lucide-react';

const DISMISS_STORAGE_KEY = 'bhedu_pwa_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function isIosSafariUserAgent(userAgent: string): boolean {
  const ua = userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isSafari;
}

export function isPwaDismissedRecently(
  storedTimestamp: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!storedTimestamp) return false;
  const parsed = Number(storedTimestamp);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed < DISMISS_COOLDOWN_MS;
}

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const nav = window.navigator as Navigator & { standalone?: boolean };
    const isStandalone =
      Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches === true;

    if (isStandalone) return;

    let recentlyDismissed = false;
    try {
      recentlyDismissed = isPwaDismissedRecently(window.localStorage.getItem(DISMISS_STORAGE_KEY));
    } catch {
      recentlyDismissed = false;
    }
    if (recentlyDismissed) return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setDismissed(false);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (isIosSafariUserAgent(window.navigator.userAgent)) {
      const timer = window.setTimeout(() => {
        setShowIosGuide(true);
        setDismissed(false);
      }, 0);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.removeEventListener('appinstalled', handleAppInstalled);
      };
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosGuide(false);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDismissed(true);
      }
    } catch {
      // Ignore prompt cancellation errors
    }
    setDeferredPrompt(null);
  };

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Cài đặt ứng dụng BH-EDU"
      className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 sm:max-w-sm z-40 rounded-2xl border border-amber-300/80 dark:border-amber-500/30 bg-white/95 dark:bg-[#1C1A16]/95 backdrop-blur-md shadow-lg p-3.5 print:hidden"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
            Cài BH-EDU ra màn hình chính
          </p>
          {showIosGuide ? (
            <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-0.5 leading-snug">
              Bấm biểu tượng <Share className="inline w-3 h-3 text-amber-600 -mt-0.5" />{' '}
              <span className="font-bold">Chia sẻ</span> rồi chọn{' '}
              <span className="font-bold">Thêm vào MH chính</span> để mở nhanh như ứng dụng.
            </p>
          ) : (
            <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-0.5 leading-snug">
              Mở toàn màn hình nhanh hơn, không cần nhớ đường dẫn web.
            </p>
          )}

          {deferredPrompt && (
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleInstall}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Cài đặt ngay</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200 cursor-pointer"
              >
                Để sau
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Đóng gợi ý cài đặt ứng dụng"
          className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
