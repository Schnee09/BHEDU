'use client';

import { Copy, QrCode, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui';
import { QRCode } from '@/components/ui/QRCode';
import { buildTuitionTransferMemo, buildVietQrPayload } from '@/lib/finance/vietqr';

export interface CenterBankInfo {
  bankName: string;
  bankBranch?: string;
  accountNumber: string;
  accountHolder: string;
}

interface VietQrModalProps {
  open: boolean;
  onClose: () => void;
  invoiceNumber: string;
  studentName: string;
  studentCode?: string | null;
  amount: number;
  bankInfo: CenterBankInfo;
}

export default function VietQrModal({
  open,
  onClose,
  invoiceNumber,
  studentName,
  studentCode,
  amount,
  bankInfo,
}: VietQrModalProps) {
  if (!open) return null;

  const memo = buildTuitionTransferMemo({
    studentCode,
    invoiceNumber,
    studentName,
  });

  const payload =
    bankInfo.bankName && bankInfo.accountNumber
      ? buildVietQrPayload({
          bankNameOrBin: bankInfo.bankName,
          accountNumber: bankInfo.accountNumber,
          amount,
          description: memo,
        })
      : null;

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Đã sao chép ${label}`);
    } catch {
      toast.error('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vietqr-modal-title"
    >
      <Card className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-stone-950 space-y-5 max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="icon-only absolute right-4 top-4 rounded-xl p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="vietqr-modal-title"
              className="text-base font-black uppercase tracking-tight text-stone-900 dark:text-white"
            >
              Chuyển khoản học phí VietQR
            </h2>
            <p className="text-xs text-stone-500">
              {studentName} · {invoiceNumber}
            </p>
          </div>
        </div>

        {payload ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 dark:border-white/10 dark:bg-stone-900/50">
            <QRCode value={payload} size={210} />
            <p className="text-xs text-center text-stone-500 dark:text-stone-400">
              Mở ứng dụng ngân hàng bất kỳ, chọn <strong>Quét mã QR</strong> để điền sẵn số tiền và
              nội dung chuyển khoản.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            Trung tâm chưa cấu hình đầy đủ tên ngân hàng hoặc số tài khoản nhận học phí trong{' '}
            <strong>Cài đặt → Thông tin chung</strong>. Bạn vẫn có thể sao chép nội dung chuyển
            khoản bên dưới.
          </div>
        )}

        <div className="space-y-2.5 rounded-2xl border border-stone-200/80 bg-white p-4 text-xs dark:border-white/10 dark:bg-stone-900/40">
          {bankInfo.bankName && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-500">Ngân hàng</span>
              <span className="font-bold text-stone-900 dark:text-white text-right">
                {bankInfo.bankName}
              </span>
            </div>
          )}
          {bankInfo.accountHolder && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-500">Chủ tài khoản</span>
              <span className="font-bold text-stone-900 dark:text-white text-right">
                {bankInfo.accountHolder}
              </span>
            </div>
          )}
          {bankInfo.accountNumber && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-500">Số tài khoản</span>
              <button
                type="button"
                onClick={() => void handleCopy(bankInfo.accountNumber, 'số tài khoản')}
                className="icon-only inline-flex items-center gap-1.5 font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <span>{bankInfo.accountNumber}</span>
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500">Số tiền cần đóng</span>
            <span className="font-black text-sm text-rose-600 dark:text-rose-400">
              ₫{Math.max(0, amount).toLocaleString('vi-VN')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-white/5">
            <span className="text-stone-500 shrink-0">Nội dung CK</span>
            <button
              type="button"
              onClick={() => void handleCopy(memo, 'nội dung chuyển khoản')}
              className="icon-only inline-flex items-center gap-1.5 font-mono font-bold text-amber-700 dark:text-amber-400 hover:underline text-right cursor-pointer"
            >
              <span className="break-all">{memo}</span>
              <Copy className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>

        <p className="text-[11px] text-stone-500 dark:text-stone-400 text-center leading-relaxed">
          Chuyển khoản trực tiếp vào tài khoản trung tâm. Biên nhận thu học phí nội bộ sẽ được cập
          nhật sau khi đối soát (không thay thế HĐĐT).
        </p>

        <div className="flex justify-end">
          <Button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-stone-900 text-white hover:bg-stone-800 dark:bg-white dark:text-stone-900 text-xs font-bold px-5"
          >
            Đóng
          </Button>
        </div>
      </Card>
    </div>
  );
}
