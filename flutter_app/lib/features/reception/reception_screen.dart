/// Reception Workspace Screen (Tiếp nhận học sinh)
/// Powered by Web API: GET /api/admin/reception/students?q=...
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class ReceptionScreen extends ConsumerStatefulWidget {
  const ReceptionScreen({super.key});

  @override
  ConsumerState<ReceptionScreen> createState() => _ReceptionScreenState();
}

class _ReceptionScreenState extends ConsumerState<ReceptionScreen> {
  final _searchController = TextEditingController();
  bool _loading = false;
  String? _error;
  String _searchedQuery = '';
  List<Map<String, dynamic>> _results = [];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _runSearch() async {
    final q = _searchController.text.trim();
    if (q.length < 2) {
      setState(() => _error = 'Nhập ít nhất 2 ký tự: tên, mã HS, SĐT hoặc email.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final api = ref.read(webApiClientProvider);
      final json = await api.getJson(
        '/api/admin/reception/students',
        queryParameters: {'q': q},
      );
      final data = json['data'] as Map<String, dynamic>?;
      final list = (data?['students'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) {
        setState(() {
          _results = list;
          _searchedQuery = q;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _results = [];
          _error = e.toString();
        });
      }
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final currency = NumberFormat.currency(locale: 'vi_VN', symbol: 'đ', decimalDigits: 0);

    return Scaffold(
      appBar: AppBar(title: const Text('Tiếp nhận học sinh')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Tra cứu nhanh hồ sơ, lớp học & học phí',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _searchController,
                        textInputAction: TextInputAction.search,
                        onSubmitted: (_) => _runSearch(),
                        decoration: const InputDecoration(
                          hintText: 'Tên, mã HS, SĐT hoặc email...',
                          prefixIcon: Icon(Icons.search),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: _loading ? null : _runSearch,
                      child: _loading
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Text('Tìm'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          if (_error != null)
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Text(_error!, style: const TextStyle(color: AppColors.error)),
            ),

          if (_searchedQuery.isEmpty && !_loading) ...[
            const SectionHeader(title: 'Tác vụ lễ tân nhanh'),
            const SizedBox(height: 8),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
              childAspectRatio: 1.5,
              children: [
                _ShortcutTile(
                  icon: Icons.people,
                  color: AppColors.primary,
                  title: 'Hồ sơ học sinh',
                  onTap: () => context.go('/students'),
                ),
                _ShortcutTile(
                  icon: Icons.class_,
                  color: AppColors.info,
                  title: 'Danh sách lớp',
                  onTap: () => context.go('/classes'),
                ),
                _ShortcutTile(
                  icon: Icons.account_balance_wallet,
                  color: AppColors.success,
                  title: 'Thu học phí',
                  onTap: () => context.go('/finance'),
                ),
                _ShortcutTile(
                  icon: Icons.calendar_month,
                  color: AppColors.warning,
                  title: 'Thời khóa biểu',
                  onTap: () => context.go('/timetable'),
                ),
              ],
            ),
          ],

          if (_searchedQuery.isNotEmpty && !_loading && _error == null) ...[
            Text(
              'Tìm thấy ${_results.length} hồ sơ cho "$_searchedQuery"',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
            ),
            const SizedBox(height: 10),
            if (_results.isEmpty)
              const AppCard(
                padding: EdgeInsets.all(20),
                child: Center(child: Text('Không tìm thấy học sinh phù hợp.')),
              )
            else
              ..._results.map((stu) {
                final id = stu['id'] as String? ?? '';
                final name = stu['full_name'] as String? ?? 'Học sinh';
                final code = stu['student_code'] as String? ?? '—';
                final phone = stu['phone'] as String?;
                final enrollments = (stu['active_enrollments'] as List? ?? []);
                final classNames = enrollments
                    .map((e) => (e as Map<String, dynamic>)['class']?['name'] as String?)
                    .whereType<String>()
                    .map((n) => n.split(RegExp(r'\s+[—–-]\s+')).first)
                    .toList();
                final finance = stu['finance'] as Map<String, dynamic>?;
                final outstanding = ((finance?['outstanding'] ?? 0) as num).toDouble();

                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: AppCard(
                    onTap: id.isNotEmpty ? () => context.push('/students/$id') : null,
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                name,
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                              ),
                            ),
                            Text(
                              code,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: AppColors.info,
                              ),
                            ),
                          ],
                        ),
                        if (phone != null && phone.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text('SĐT: $phone', style: const TextStyle(fontSize: 12)),
                        ],
                        if (classNames.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: classNames
                                .map(
                                  (c) => Chip(
                                    label: Text('Lớp $c', style: const TextStyle(fontSize: 11)),
                                    visualDensity: VisualDensity.compact,
                                  ),
                                )
                                .toList(),
                          ),
                        ],
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              outstanding > 0
                                  ? 'Còn nợ: ${currency.format(outstanding)}'
                                  : 'Học phí: Đã đóng đủ',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                                color: outstanding > 0 ? AppColors.error : AppColors.success,
                              ),
                            ),
                            const Icon(Icons.chevron_right, size: 18),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ],
      ),
    );
  }
}

class _ShortcutTile extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final VoidCallback onTap;

  const _ShortcutTile({
    required this.icon,
    required this.color,
    required this.title,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Icon(icon, color: color, size: 24),
          Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
          ),
        ],
      ),
    );
  }
}
