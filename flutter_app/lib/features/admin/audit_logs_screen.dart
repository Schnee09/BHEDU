/// Audit Logs Screen (Nhật ký hệ thống)
/// Backed by Web API: GET /api/admin/audit-logs
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class AuditLogsScreen extends ConsumerStatefulWidget {
  const AuditLogsScreen({super.key});

  @override
  ConsumerState<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends ConsumerState<AuditLogsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _logs = [];

  @override
  void initState() {
    super.initState();
    _loadLogs();
  }

  Future<void> _loadLogs() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/audit-logs',
        queryParameters: {'page': '1', 'limit': '40'},
      );
      final raw = res['data'] ?? res['logs'] ?? [];
      final list = (raw is List ? raw : (raw is Map ? (raw['logs'] as List? ?? []) : []))
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _logs = list);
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
        title: const Text('Nhật ký hệ thống'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadLogs),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadLogs,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null)
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                    )
                  else if (_logs.isEmpty)
                    const AppCard(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('Chưa có nhật ký thao tác nào.')),
                    )
                  else
                    ..._logs.map((log) {
                      final action = (log['action'] as String?) ?? 'Thao tác';
                      final actor = (log['user_email'] ?? log['actor_email'] ?? 'Hệ thống').toString();
                      final resource = (log['resource_type'] ?? log['entity_type'] ?? '').toString();
                      final createdAt = (log['created_at'] ?? '').toString();

                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: AppCard(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '$action${resource.isNotEmpty ? ' • $resource' : ''}',
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '$actor • $createdAt',
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppColors.textSecondary,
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
