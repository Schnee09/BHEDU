/**
 * NAPAS 247 / EMVCo VietQR Payload Generator (zero external dependencies)
 * Generates standard scannable QR payload strings for all Vietnamese banking apps.
 */

const BANK_BIN_MAP: Array<{ aliases: string[]; bin: string; shortName: string }> = [
  { aliases: ['vietcombank', 'vcb', 'ngoai thuong'], bin: '970436', shortName: 'Vietcombank' },
  { aliases: ['techcombank', 'tcb', 'ky thuong'], bin: '970407', shortName: 'Techcombank' },
  { aliases: ['mbbank', 'mb', 'quan doi'], bin: '970422', shortName: 'MBBank' },
  { aliases: ['acb', 'a chau'], bin: '970416', shortName: 'ACB' },
  { aliases: ['bidv', 'dau tu va phat trien'], bin: '970418', shortName: 'BIDV' },
  { aliases: ['vietinbank', 'ctg', 'cong thuong'], bin: '970415', shortName: 'VietinBank' },
  { aliases: ['vpbank', 'vpb', 'viet nam thinh vuong'], bin: '970432', shortName: 'VPBank' },
  { aliases: ['tpbank', 'tpb', 'tien phong'], bin: '970423', shortName: 'TPBank' },
  { aliases: ['sacombank', 'stb', 'sai gon thuong tin'], bin: '970403', shortName: 'Sacombank' },
  { aliases: ['agribank', 'vbard', 'nong nghiep'], bin: '970405', shortName: 'Agribank' },
  { aliases: ['vib', 'quoc te'], bin: '970441', shortName: 'VIB' },
  { aliases: ['hdbank', 'hdb', 'phat trien tp hcm'], bin: '970437', shortName: 'HDBank' },
  { aliases: ['ocb', 'phuong dong'], bin: '970448', shortName: 'OCB' },
  { aliases: ['msb', 'hang hai'], bin: '970426', shortName: 'MSB' },
  { aliases: ['shb', 'sai gon ha noi'], bin: '970443', shortName: 'SHB' },
  { aliases: ['eximbank', 'eib', 'xuat nhap khau'], bin: '970431', shortName: 'Eximbank' },
  { aliases: ['seabank', 'dong nam a'], bin: '970440', shortName: 'SeABank' },
  {
    aliases: ['lpbank', 'lienvietpostbank', 'buu dien lien viet'],
    bin: '970449',
    shortName: 'LPBank',
  },
  { aliases: ['namabank', 'nam a'], bin: '970428', shortName: 'Nam A Bank' },
  { aliases: ['abbank', 'an binh'], bin: '970425', shortName: 'ABBANK' },
  { aliases: ['bacabank', 'bac a'], bin: '970409', shortName: 'Bac A Bank' },
  { aliases: ['scb', 'sai gon'], bin: '970429', shortName: 'SCB' },
  { aliases: ['vietbank', 'viet nam thuong tin'], bin: '970433', shortName: 'VietBank' },
];

function stripVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function resolveBankBin(bankNameOrBin?: string | null): string | null {
  const raw = (bankNameOrBin || '').trim();
  if (!raw) return null;
  if (/^\d{6}$/.test(raw)) return raw;

  const normalized = stripVietnamese(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  for (const bank of BANK_BIN_MAP) {
    if (bank.aliases.some((alias) => normalized.includes(alias))) {
      return bank.bin;
    }
  }
  return null;
}

export function sanitizeVietQrDescription(text: string, maxLength = 50): string {
  return stripVietnamese(text)
    .toUpperCase()
    .replace(/[^A-Z0-9\s\-./]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function buildTuitionTransferMemo(params: {
  studentCode?: string | null;
  invoiceNumber?: string | null;
  studentName?: string | null;
}): string {
  const parts = ['BHEDU'];
  if (params.studentCode) parts.push(params.studentCode);
  if (params.invoiceNumber) parts.push(params.invoiceNumber);
  else if (params.studentName) parts.push(params.studentName);
  return sanitizeVietQrDescription(parts.join(' '), 50);
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface VietQrParams {
  bankNameOrBin: string;
  accountNumber: string;
  amount?: number;
  description?: string;
}

/**
 * Build a NAPAS 247 (QRIBFTTA) VietQR payload string.
 * Returns null if bank BIN cannot be resolved or account number is invalid.
 */
export function buildVietQrPayload(params: VietQrParams): string | null {
  const bin = resolveBankBin(params.bankNameOrBin);
  const account = (params.accountNumber || '').replace(/\s+/g, '');
  if (!bin || !/^[A-Za-z0-9]{4,32}$/.test(account)) {
    return null;
  }

  const beneficiary = tlv('00', bin) + tlv('01', account);
  const merchantAccountInfo =
    tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  const amountVal =
    typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0
      ? String(Math.round(params.amount))
      : '';

  const cleanDesc = params.description ? sanitizeVietQrDescription(params.description, 50) : '';

  const fields = [
    tlv('00', '01'), // Payload Format Indicator
    tlv('01', amountVal ? '12' : '11'), // 12 = Dynamic (with amount), 11 = Static
    tlv('38', merchantAccountInfo), // VietQR Merchant Account Info
    tlv('53', '704'), // Currency: VND (704)
    amountVal ? tlv('54', amountVal) : '',
    tlv('58', 'VN'), // Country Code
    cleanDesc ? tlv('62', tlv('08', cleanDesc)) : '',
  ].join('');

  const payloadWithoutCrc = `${fields}6304`;
  return `${payloadWithoutCrc}${computeCrc16Ccitt(payloadWithoutCrc)}`;
}
