/// Tutoring Management Screen (Quản lý Học kèm)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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
  List<Map<String, dynamic>> _sessions = [];

  @override
  void initState() {
    super.initState();
    _loadSessions();
  }

  Future<void> _loadSessions() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson('/api/tutoring');
      final raw = res['data'] ?? res['sessions'] ?? [];
      final list = (raw is List ? raw : (raw is Map ? (raw['sessions'] as List? ?? []) : []))
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _sessions = list);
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
        title: const Text('Quản lý Học kèm'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadSessions),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadSessions,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null)
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                    )
                  else if (_sessions.isEmpty)
                    const AppCard(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('Hiện chưa có buổi học kèm nào được lên lịch.')),
                    )
                  else
                    ..._sessions.map((s) {
                      final title = (s['subject'] ?? s['title'] ?? 'Buổi học kèm').toString();
                      final status = (s['status'] ?? 'scheduled').toString();
                      final studentName = (s['student']?['full_name'] ?? '').toString();
                      final tutorName = (s['tutor']?['full_name'] ?? '').toString();
                      final date = (s['session_date'] ?? s['scheduled_at'] ?? '').toString();

                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: AppCard(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      title,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    status,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: AppColors.primary,
                                    ),
                                  ),
                                ],
                              ),
                              if (studentName.isNotEmpty)
                                Padding(
                                  padding: const EdgeInsets.only(top: 4),
                                  child: Text('Học sinh: $studentName',
                                      style: const TextStyle(fontSize: 12)),
                                ),
                              if (tutorName.isNotEmpty)
                                Text('Giáo viên kèm: $tutorName',
                                    style: const TextStyle(
                                        fontSize: 12, color: AppColors.textSecondary)),
                              if (date.isNotEmpty)
                                Text('Thời gian: $date',
                                    style: const TextStyle(
                                        fontSize: 11, color: AppColors.textSecondary)),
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
