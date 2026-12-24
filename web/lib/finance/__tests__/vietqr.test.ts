import {
  buildTuitionTransferMemo,
  buildVietQrPayload,
  computeCrc16Ccitt,
  resolveBankBin,
  sanitizeVietQrDescription,
} from '@/lib/finance/vietqr';

describe('VietQR generator', () => {
  it('resolves common Vietnamese bank names and raw 6-digit BINs', () => {
    expect(resolveBankBin('Vietcombank')).toBe('970436');
    expect(resolveBankBin('Ngân hàng TMCP Kỹ Thương (Techcombank)')).toBe('970407');
    expect(resolveBankBin('MBBank')).toBe('970422');
    expect(resolveBankBin('970416')).toBe('970416');
    expect(resolveBankBin('Unknown Bank')).toBeNull();
  });

  it('sanitizes Vietnamese diacritics for bank transfer memos', () => {
    expect(sanitizeVietQrDescription('Học phí Đặng Trung Hiếu - Lớp 9T1')).toBe(
      'HOC PHI DANG TRUNG HIEU - LOP 9T1'
    );
    expect(
      buildTuitionTransferMemo({
        studentCode: 'HS20260124',
        invoiceNumber: 'INV-2026-12-001',
      })
    ).toBe('BHEDU HS20260124 INV-2026-12-001');
  });

  it('generates a valid EMVCo / NAPAS 247 VietQR string with CRC16', () => {
    const payload = buildVietQrPayload({
      bankNameOrBin: 'Vietcombank',
      accountNumber: '0123456789',
      amount: 1400000,
      description: 'BHEDU HS20260124 INV-001',
    });

    expect(payload).not.toBeNull();
    expect(payload!.startsWith('000201010212')).toBe(true);
    expect(payload).toContain('A000000727');
    expect(payload).toContain('970436');
    expect(payload).toContain('0123456789');
    expect(payload).toContain('QRIBFTTA');
    expect(payload).toContain('5303704');
    expect(payload).toContain('54071400000');
    expect(payload).toContain('5802VN');
    expect(payload).toContain('BHEDU HS20260124 INV-001');

    const body = payload!.slice(0, -4);
    const crc = payload!.slice(-4);
    expect(crc).toBe(computeCrc16Ccitt(body));
  });

  it('returns null when bank or account number is missing or invalid', () => {
    expect(buildVietQrPayload({ bankNameOrBin: '', accountNumber: '0123456789' })).toBeNull();
    expect(buildVietQrPayload({ bankNameOrBin: 'Vietcombank', accountNumber: '12' })).toBeNull();
  });
});
