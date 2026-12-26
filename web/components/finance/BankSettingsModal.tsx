'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Building2, Loader2, X } from 'lucide-react';
import type { CenterBankInfo } from '@/components/finance/VietQrModal';

interface BankSettingsModalProps {
  isOpen: boolean;
  initialBankInfo: CenterBankInfo;
  onClose: () => void;
  onSaved: () => void;
}

export default function BankSettingsModal({
  isOpen,
  initialBankInfo,
  onClose,
  onSaved,
}: BankSettingsModalProps) {
  if (!isOpen) return null;

  const formKey = `${initialBankInfo.bankName || ''}-${initialBankInfo.accountNumber || ''}-${initialBankInfo.accountHolder || ''}`;

  return (
    <BankSettingsForm
      key={formKey}
      initialBankInfo={initialBankInfo}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function BankSettingsForm({
  initialBankInfo,
  onClose,
  onSaved,
}: Omit<BankSettingsModalProps, 'isOpen'>) {
  const [bankName, setBankName] = useState(initialBankInfo.bankName || '');
  const [bankBranch, setBankBranch] = useState(initialBankInfo.bankBranch || '');
  const [accountNumber, setAccountNumber] = useState(initialBankInfo.accountNumber || '');
  const [accountHolder, setAccountHolder] = useState(initialBankInfo.accountHolder || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/finance/bank-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankName,
          bankBranch,
          accountNumber: accountNumber.replace(/\s+/g, ''),
          accountHolder,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Không thể lưu tài khoản ngân hàng');
        return;
      }
      toast.success('Đã lưu thông tin ngân hàng VietQR!');
      onSaved();
      onClose();
    } catch {
      toast.error('Lỗi kết nối khi lưu thông tin ngân hàng');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-[#181613] rounded-3xl w-full max-w-md border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-stone-100">
                Cài đặt tài khoản VietQR
              </h2>
              <p className="text-[11px] text-stone-500">
                Dùng chung cho mã QR hóa đơn, phiếu báo và Cổng Phụ huynh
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
              Tên ngân hàng *
            </label>
            <input
              type="text"
              required
              placeholder="VD: Vietcombank, MBBank, Techcombank, ACB..."
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
              Số tài khoản *
            </label>
            <input
              type="text"
              required
              placeholder="VD: 0123456789"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm font-mono focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
              Chủ tài khoản *
            </label>
            <input
              type="text"
              required
              placeholder="VD: TRUNG TAM GIAO DUC BUI HOANG"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
              Chi nhánh (không bắt buộc)
            </label>
            <input
              type="text"
              placeholder="VD: Chi nhánh Thủ Đức"
              value={bankBranch}
              onChange={(e) => setBankBranch(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Lưu tài khoản VietQR</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
