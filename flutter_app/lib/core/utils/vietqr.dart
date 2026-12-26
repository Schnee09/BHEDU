/// Pure Dart EMVCo / NAPAS 247 VietQR Payload Generator
/// Zero third-party network calls: generates scannable VietQR strings locally.
library;

const Map<String, String> _bankBinByKeyword = {
  'vietcombank': '970436',
  'vcb': '970436',
  'vietinbank': '970415',
  'icb': '970415',
  'bidv': '970418',
  'agribank': '970405',
  'techcombank': '970407',
  'tcb': '970407',
  'mbbank': '970422',
  'mb': '970422',
  'acb': '970416',
  'vpbank': '970432',
  'tpbank': '970423',
  'sacombank': '970403',
  'stb': '970403',
  'hdbank': '970437',
  'vib': '970441',
  'shb': '970443',
  'ocb': '970448',
  'msb': '970426',
  'seabank': '970440',
  'eximbank': '970431',
  'lienviet': '970449',
  'lpbank': '970449',
  'namabank': '970428',
  'abbank': '970425',
  'scb': '970429',
  'pvcombank': '970412',
  'bacabank': '970409',
  'vietcapital': '970454',
  'bvbank': '970454',
  'cake': '546034',
  'ubank': '546035',
  'timo': '963388',
};

const Map<String, String> _viCharMap = {
  'à': 'a', 'á': 'a', 'ạ': 'a', 'ả': 'a', 'ã': 'a',
  'â': 'a', 'ầ': 'a', 'ấ': 'a', 'ậ': 'a', 'ẩ': 'a', 'ẫ': 'a',
  'ă': 'a', 'ằ': 'a', 'ắ': 'a', 'ặ': 'a', 'ẳ': 'a', 'ẵ': 'a',
  'è': 'e', 'é': 'e', 'ẹ': 'e', 'ẻ': 'e', 'ẽ': 'e',
  'ê': 'e', 'ề': 'e', 'ế': 'e', 'ệ': 'e', 'ể': 'e', 'ễ': 'e',
  'ì': 'i', 'í': 'i', 'ị': 'i', 'ỉ': 'i', 'ĩ': 'i',
  'ò': 'o', 'ó': 'o', 'ọ': 'o', 'ỏ': 'o', 'õ': 'o',
  'ô': 'o', 'ồ': 'o', 'ố': 'o', 'ộ': 'o', 'ổ': 'o', 'ỗ': 'o',
  'ơ': 'o', 'ờ': 'o', 'ớ': 'o', 'ợ': 'o', 'ở': 'o', 'ỡ': 'o',
  'ù': 'u', 'ú': 'u', 'ụ': 'u', 'ủ': 'u', 'ũ': 'u',
  'ư': 'u', 'ừ': 'u', 'ứ': 'u', 'ự': 'u', 'ử': 'u', 'ữ': 'u',
  'ỳ': 'y', 'ý': 'y', 'ỵ': 'y', 'ỷ': 'y', 'ỹ': 'y',
  'đ': 'd',
  'À': 'A', 'Á': 'A', 'Ạ': 'A', 'Ả': 'A', 'Ã': 'A',
  'Â': 'A', 'Ầ': 'A', 'Ấ': 'A', 'Ậ': 'A', 'Ẩ': 'A', 'Ẫ': 'A',
  'Ă': 'A', 'Ằ': 'A', 'Ắ': 'A', 'Ặ': 'A', 'Ẳ': 'A', 'Ẵ': 'A',
  'È': 'E', 'É': 'E', 'Ẹ': 'E', 'Ẻ': 'E', 'Ẽ': 'E',
  'Ê': 'E', 'Ề': 'E', 'Ế': 'E', 'Ệ': 'E', 'Ể': 'E', 'Ễ': 'E',
  'Ì': 'I', 'Í': 'I', 'Ị': 'I', 'Ỉ': 'I', 'Ĩ': 'I',
  'Ò': 'O', 'Ó': 'O', 'Ọ': 'O', 'Ỏ': 'O', 'Õ': 'O',
  'Ô': 'O', 'Ồ': 'O', 'Ố': 'O', 'Ộ': 'O', 'Ổ': 'O', 'Ỗ': 'O',
  'Ơ': 'O', 'Ờ': 'O', 'Ớ': 'O', 'Ợ': 'O', 'Ở': 'O', 'Ỡ': 'O',
  'Ù': 'U', 'Ú': 'U', 'Ụ': 'U', 'Ủ': 'U', 'Ũ': 'U',
  'Ư': 'U', 'Ừ': 'U', 'Ứ': 'U', 'Ự': 'U', 'Ử': 'U', 'Ữ': 'U',
  'Ỳ': 'Y', 'Ý': 'Y', 'Ỵ': 'Y', 'Ỷ': 'Y', 'Ỹ': 'Y',
  'Đ': 'D',
};

String _stripVietnamese(String input) {
  final buffer = StringBuffer();
  for (final codeUnit in input.runes) {
    final ch = String.fromCharCode(codeUnit);
    buffer.write(_viCharMap[ch] ?? ch);
  }
  return buffer.toString();
}

String _tlv(String id, String value) {
  final len = value.length.toString().padLeft(2, '0');
  return '$id$len$value';
}

String? resolveBankBin(String? bankNameOrBin) {
  if (bankNameOrBin == null) return null;
  final trimmed = bankNameOrBin.trim();
  if (trimmed.isEmpty) return null;
  if (RegExp(r'^\d{6}$').hasMatch(trimmed)) return trimmed;

  final normalized = _stripVietnamese(trimmed)
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]'), '');

  for (final entry in _bankBinByKeyword.entries) {
    if (normalized.contains(entry.key)) {
      return entry.value;
    }
  }
  return null;
}

String sanitizeVietQrDescription(String raw, {int maxLength = 50}) {
  final ascii = _stripVietnamese(raw)
      .replaceAll(RegExp(r'[^A-Za-z0-9\s\-_]'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  if (ascii.length <= maxLength) return ascii;
  return ascii.substring(0, maxLength).trim();
}

String buildTuitionTransferMemo({
  required String invoiceNumber,
  String? studentCode,
  String? studentName,
}) {
  final parts = <String>[
    'HP',
    invoiceNumber.trim(),
    if (studentCode != null && studentCode.trim().isNotEmpty) studentCode.trim(),
    if (studentName != null && studentName.trim().isNotEmpty) studentName.trim(),
  ];
  return sanitizeVietQrDescription(parts.join(' '), maxLength: 50);
}

String computeCrc16Ccitt(String payload) {
  var crc = 0xFFFF;
  for (final byte in payload.codeUnits) {
    crc ^= (byte << 8) & 0xFFFF;
    for (var bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) != 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toRadixString(16).toUpperCase().padLeft(4, '0');
}

String? buildVietQrPayload({
  required String? bankNameOrBin,
  required String? accountNumber,
  double? amount,
  String? description,
}) {
  final bin = resolveBankBin(bankNameOrBin);
  final acct = (accountNumber ?? '').replaceAll(RegExp(r'\s+'), '').trim();
  if (bin == null || acct.isEmpty) return null;

  final roundedAmount = (amount != null && amount > 0) ? amount.round() : 0;
  final isDynamic = roundedAmount > 0;

  final beneficiary = _tlv('00', bin) + _tlv('01', acct);
  final merchantAccountInfo = _tlv(
    '38',
    _tlv('00', 'A000000727') + _tlv('01', beneficiary) + _tlv('02', 'QRIBFTTA'),
  );

  final buffer = StringBuffer()
    ..write(_tlv('00', '01'))
    ..write(_tlv('01', isDynamic ? '12' : '11'))
    ..write(merchantAccountInfo)
    ..write(_tlv('53', '704'));

  if (isDynamic) {
    buffer.write(_tlv('54', roundedAmount.toString()));
  }

  buffer.write(_tlv('58', 'VN'));

  final cleanDesc = description != null ? sanitizeVietQrDescription(description) : '';
  if (cleanDesc.isNotEmpty) {
    buffer.write(_tlv('62', _tlv('08', cleanDesc)));
  }

  final withoutCrc = '${buffer.toString()}6304';
  return '$withoutCrc${computeCrc16Ccitt(withoutCrc)}';
}
