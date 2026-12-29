/// Tutoring Management Screen (Quản lý Học kèm)
/// Backed by Web API: GET /api/tutor/students (aggregated from timetable_slots)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class TutoringScreen extends ConsumerStatefulWidget {
  const TutoringScreen({super.key});

  @override
  ConsumerState<TutoringScreen> createState() => _TutoringScreenState();
}

class _TutoringScreenState extends ConsumerState<TutoringScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _students = [];

  @override
  void initState() {
    super.initState();
    _loadStudents();
  }

  Future<void> _loadStudents() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(webApiClientProvider)
          .getJson('/api/tutor/students');
      final raw = res['data'] ?? [];
      final list = (raw is List ? raw : const [])
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _students = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Học kèm 1-1'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadStudents),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadStudents,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null)
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        _error!,
                        style: const TextStyle(color: AppColors.error),
                      ),
                    )
                  else if (_students.isEmpty)
                    const AppCard(
                      padding: EdgeInsets.all(24),
                      child: Center(
                        child: Text(
                          'Hiện chưa có học sinh học kèm nào được xếp lịch.',
                        ),
                      ),
                    )
                  else
                    ..._students.map((s) {
                      final studentId = (s['student_id'] ?? '').toString();
                      final name = (s['full_name'] ?? 'Học sinh').toString();
                      final code = (s['student_code'] ?? '').toString();
                      final sessionsToday =
                          (s['sessions_today'] as num?)?.toInt() ?? 0;
                      final sessionsTotal =
                          (s['sessions_total'] as num?)?.toInt() ?? 0;
                      final days =
                          (s['days'] as List?)
                              ?.map((e) => e.toString())
                              .toList() ??
                          const <String>[];
                      final slots =
                          (s['slots'] as List?)
                              ?.whereType<Map<String, dynamic>>()
                              .toList() ??
                          const <Map<String, dynamic>>[];

                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: AppCard(
                          onTap: studentId.isNotEmpty
                              ? () => context.push('/students/$studentId')
                              : null,
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      name,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                  if (sessionsToday > 0)
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3,
                                      ),
                                      decoration: BoxDecoration(
                                        color: AppColors.primary.withAlpha(30),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: const Text(
                                        'Hôm nay',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.bold,
                                          color: AppColors.primary,
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                              if (code.isNotEmpty)
                                Padding(
                                  padding: const EdgeInsets.only(top: 2),
                                  child: Text(
                                    code,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: context.textSecondary,
                                    ),
                                  ),
                                ),
                              if (days.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 4,
                                  children: days
                                      .map(
                                        (day) => Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 3,
                                          ),
                                          decoration: BoxDecoration(
                                            color: AppColors.primary.withAlpha(
                                              22,
                                            ),
                                            borderRadius: BorderRadius.circular(
                                              8,
                                            ),
                                          ),
                                          child: Text(
                                            day,
                                            style: const TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.bold,
                                              color: AppColors.primary,
                                            ),
                                          ),
                                        ),
                                      )
                                      .toList(),
                                ),
                              ],
                              if (slots.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                ...slots.take(3).map((slot) {
                                  final start = (slot['start_time'] ?? '')
                                      .toString();
                                  final end = (slot['end_time'] ?? '')
                                      .toString();
                                  final subject = (slot['subject_name'] ?? '')
                                      .toString();
                                  final shortStart = start.length >= 5
                                      ? start.substring(0, 5)
                                      : start;
                                  final shortEnd = end.length >= 5
                                      ? end.substring(0, 5)
                                      : end;
                                  return Text(
                                    '• $shortStart - $shortEnd${subject.isNotEmpty ? ' • $subject' : ''}',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: context.textSecondary,
                                    ),
                                  );
                                }),
                              ],
                              const SizedBox(height: 6),
                              Text(
                                '$sessionsTotal buổi/tuần',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                ],
              ),
            ),
    );
  }
}
