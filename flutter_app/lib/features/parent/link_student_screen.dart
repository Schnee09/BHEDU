/// Parent Self-Linking Screen (Kết nối với học sinh)
/// Mirrors Web /dashboard/parent/link-student
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/ui/ui_components.dart';
import '../finance/finance_screen.dart';

class LinkStudentScreen extends ConsumerStatefulWidget {
  const LinkStudentScreen({super.key});

  @override
  ConsumerState<LinkStudentScreen> createState() => _LinkStudentScreenState();
}

class _LinkStudentScreenState extends ConsumerState<LinkStudentScreen> {
  final _codeCtrl = TextEditingController();
  String _relationship = 'parent';
  bool _searching = false;
  bool _submitting = false;
  bool _submitted = false;
  String? _error;
  Map<String, dynamic>? _student;

  static const _relationships = <(String, String)>[
    ('parent', 'Bố/Mẹ'),
    ('father', 'Bố'),
    ('mother', 'Mẹ'),
    ('guardian', 'Người giám hộ'),
    ('grandparent', 'Ông/Bà'),
    ('other', 'Khác'),
  ];

  @override
  void dispose() {
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    final code = _codeCtrl.text.trim().toUpperCase();
    if (code.isEmpty) {
      setState(() => _error = 'Vui lòng nhập mã học sinh.');
      return;
    }

    setState(() {
      _searching = true;
      _error = null;
      _student = null;
    });

    try {
      final result = await ref.read(financeRepoProvider).lookupStudentByCode(code);
      if (!mounted) return;
      setState(() => _student = result);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _submit() async {
    final student = _student;
    if (student == null) return;
    final studentId = (student['id'] as String?) ?? '';
    if (studentId.isEmpty) return;

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      await ref.read(financeRepoProvider).requestParentLink(
            studentId: studentId,
            relationship: _relationship,
          );
      ref.invalidate(parentLinksProvider);
      ref.invalidate(parentChildrenProvider);
      if (!mounted) return;
      setState(() => _submitted = true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Kết nối với học sinh')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: _submitted ? _buildSubmitted(context) : _buildForm(context),
      ),
    );
  }

  Widget _buildSubmitted(BuildContext context) {
    final studentName = (_student?['full_name'] as String?) ?? 'học sinh';
    return AppCard(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: AppColors.success.withAlpha(30),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.check_circle_outline, size: 36, color: AppColors.success),
          ),
          const SizedBox(height: 16),
          const Text(
            'Đã gửi yêu cầu kết nối',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          Text(
            'Trung tâm sẽ xác minh yêu cầu kết nối với $studentName. Sau khi được duyệt, bạn có thể theo dõi điểm số, chuyên cần và học phí.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: context.textSecondary),
          ),
          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () => context.go('/dashboard'),
              child: const Text('Về Trang chủ'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildForm(BuildContext context) {
    final student = _student;
    return AppCard(
      padding: const EdgeInsets.all(18),
      child: student == null
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Nhập mã học sinh',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                Text(
                  'Sử dụng mã học sinh do trung tâm cấp (VD: HS20260001) để gửi yêu cầu kết nối.',
                  style: TextStyle(fontSize: 13, color: context.textSecondary),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _codeCtrl,
                  textCapitalization: TextCapitalization.characters,
                  decoration: const InputDecoration(
                    labelText: 'Mã học sinh',
                    hintText: 'VD: HS20260001',
                    prefixIcon: Icon(Icons.badge_outlined),
                  ),
                  onSubmitted: (_) => _lookup(),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 13)),
                ],
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton.icon(
                    onPressed: _searching ? null : _lookup,
                    icon: _searching
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.search),
                    label: Text(_searching ? 'Đang tra cứu...' : 'Tra cứu học sinh'),
                  ),
                ),
              ],
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppColors.info.withAlpha(20),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.info.withAlpha(60)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Học sinh đã tìm thấy',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                          color: AppColors.info,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        (student['full_name'] as String?) ?? 'Học sinh',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                      ),
                      if (student['student_code'] != null)
                        Text(
                          'Mã HS: ${student['student_code']}',
                          style: TextStyle(fontSize: 13, color: context.textSecondary),
                        ),
                      TextButton(
                        onPressed: () => setState(() {
                          _student = null;
                          _error = null;
                        }),
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        child: const Text('Chọn học sinh khác'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Mối quan hệ với học sinh',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _relationships.map((entry) {
                    return ChoiceChip(
                      label: Text(entry.$2),
                      selected: _relationship == entry.$1,
                      onSelected: (_) => setState(() => _relationship = entry.$1),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                Text(
                  'Yêu cầu sẽ cần trung tâm xác minh trước khi bạn xem được điểm, chuyên cần và học phí.',
                  style: TextStyle(fontSize: 12, color: context.textSecondary),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 13)),
                ],
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton.icon(
                    onPressed: _submitting ? null : _submit,
                    icon: _submitting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.link),
                    label: Text(_submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu kết nối'),
                  ),
                ),
              ],
            ),
    );
  }
}
