/// System Health Screen - diagnostics from GET /api/health
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class SystemHealthScreen extends ConsumerStatefulWidget {
  const SystemHealthScreen({super.key});

  @override
  ConsumerState<SystemHealthScreen> createState() => _SystemHealthScreenState();
}

class _SystemHealthScreenState extends ConsumerState<SystemHealthScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _data = const {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final json = await ref.read(webApiClientProvider).getJson('/api/health');
      if (!mounted) return;
      setState(() {
        _data = json;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  String _formatUptime(num? seconds) {
    if (seconds == null) return '-';
    final total = seconds.toInt();
    final hours = total ~/ 3600;
    final mins = (total % 3600) ~/ 60;
    if (hours > 0) return '${hours}g ${mins}p';
    return '${mins}p ${total % 60}s';
  }

  String _formatMb(num? bytes) {
    if (bytes == null) return '-';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  @override
  Widget build(BuildContext context) {
    final status = (_data['status'] as String?) ?? 'unknown';
    final isHealthy = status == 'ok' || status == 'healthy';
    final db = _data['database'] is Map ? _data['database'] as Map : null;
    final ext = _data['external'] is Map ? _data['external'] as Map : null;
    final sys = _data['system'] is Map ? _data['system'] as Map : null;
    final mem = sys?['memory'] is Map ? sys!['memory'] as Map : null;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Sức khỏe hệ thống'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? ListView(
                    children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          children: [
                            const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                            const SizedBox(height: 12),
                            Text('Không thể kiểm tra máy chủ: $_error', textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            ElevatedButton(onPressed: _load, child: const Text('Thử lại')),
                          ],
                        ),
                      ),
                    ],
                  )
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: (isHealthy ? AppColors.success : AppColors.warning).withAlpha(24),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: (isHealthy ? AppColors.success : AppColors.warning).withAlpha(80),
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              isHealthy ? Icons.check_circle : Icons.warning_amber_rounded,
                              size: 40,
                              color: isHealthy ? AppColors.success : AppColors.warning,
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    isHealthy ? 'Hệ thống hoạt động tốt' : 'Cảnh báo trạng thái hệ thống',
                                    style: TextStyle(
                                      fontSize: 17,
                                      fontWeight: FontWeight.bold,
                                      color: isHealthy ? AppColors.success : AppColors.warning,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Thời gian phản hồi: ${_data['duration_total_ms'] ?? '-'} ms',
                                    style: TextStyle(fontSize: 12, color: context.textSecondary),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                      if (db != null)
                        _HealthCard(
                          icon: Icons.storage,
                          title: 'Cơ sở dữ liệu (Supabase)',
                          status: (db['status'] as String?) ?? '-',
                          isHealthy: db['status'] == 'healthy',
                          details: [
                            'Độ trễ: ${db['latency_ms'] ?? '-'} ms',
                            'Kết nối: ${db['connected'] == true ? 'Ổn định' : 'Mất kết nối'}',
                            if (db['error'] != null) 'Lỗi: ${db['error']}',
                          ],
                        ),
                      if (ext != null)
                        _HealthCard(
                          icon: Icons.public,
                          title: 'Kết nối Internet / Bên ngoài',
                          status: (ext['status'] as String?) ?? '-',
                          isHealthy: ext['status'] == 'healthy',
                          details: ['Độ trễ: ${ext['latency_ms'] ?? '-'} ms'],
                        ),
                      if (sys != null)
                        _HealthCard(
                          icon: Icons.memory,
                          title: 'Máy chủ (Runtime)',
                          status: (sys['env'] as String?) ?? 'production',
                          isHealthy: true,
                          details: [
                            'Node.js: ${sys['nodeVersion'] ?? '-'}',
                            'Thời gian chạy: ${_formatUptime(sys['uptime'] as num?)}',
                            if (mem != null) 'Bộ nhớ RSS: ${_formatMb(mem['rss'] as num?)}',
                            if (mem != null) 'Heap đang dùng: ${_formatMb(mem['heapUsed'] as num?)}',
                          ],
                        ),
                    ],
                  ),
      ),
    );
  }
}

class _HealthCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String status;
  final bool isHealthy;
  final List<String> details;

  const _HealthCard({
    required this.icon,
    required this.title,
    required this.status,
    required this.isHealthy,
    required this.details,
  });

  @override
  Widget build(BuildContext context) {
    final color = isHealthy ? AppColors.success : AppColors.error;
    return Card(
      color: context.surfaceCard,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: context.borderSubtle),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: color, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(title, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: context.textPrimary)),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: color.withAlpha(24), borderRadius: BorderRadius.circular(10)),
                  child: Text(status, style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: color)),
                ),
              ],
            ),
            const SizedBox(height: 10),
            ...details.map(
              (d) => Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(d, style: TextStyle(fontSize: 13, color: context.textSecondary)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
