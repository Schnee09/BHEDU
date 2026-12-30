/// Center Announcements Screen (Bảng tin Trung tâm)
/// Backed by Web API: /api/admin/announcements
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class AnnouncementsScreen extends ConsumerStatefulWidget {
  const AnnouncementsScreen({super.key});

  @override
  ConsumerState<AnnouncementsScreen> createState() => _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends ConsumerState<AnnouncementsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = [];

  @override
  void initState() {
    super.initState();
    _loadAnnouncements();
  }

  Future<void> _loadAnnouncements() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson('/api/admin/announcements');
      final raw = res['data'] ?? res['announcements'] ?? [];
      final list = (raw is List ? raw : []).whereType<Map<String, dynamic>>().toList();
      if (mounted) setState(() => _items = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createAnnouncement() async {
    final titleCtrl = TextEditingController();
    final contentCtrl = TextEditingController();
    String selectedType = 'info';

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Đăng bản tin mới'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Tiêu đề *'),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: selectedType,
                decoration: const InputDecoration(labelText: 'Loại thông báo'),
                items: const [
                  DropdownMenuItem(value: 'info', child: Text('Thông tin chung')),
                  DropdownMenuItem(value: 'event', child: Text('Sự kiện')),
                  DropdownMenuItem(value: 'holiday', child: Text('Lịch nghỉ')),
                  DropdownMenuItem(value: 'urgent', child: Text('Khẩn cấp')),
                ],
                onChanged: (v) {
                  if (v != null) setDialogState(() => selectedType = v);
                },
              ),
              const SizedBox(height: 10),
              TextField(
                controller: contentCtrl,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Nội dung *'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Đăng ngay')),
          ],
        ),
      ),
    );

    final title = titleCtrl.text.trim();
    final content = contentCtrl.text.trim();
    titleCtrl.dispose();
    contentCtrl.dispose();
    if (ok != true || !mounted) return;
    if (title.isEmpty || content.isEmpty) return;

    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/announcements',
        body: {
          'title': title,
          'content': content,
          'type': selectedType,
          'is_published': true,
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã đăng bản tin mới!')),
        );
        await _loadAnnouncements();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi đăng tin: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bảng tin Trung tâm'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadAnnouncements),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _createAnnouncement,
        icon: const Icon(Icons.add),
        label: const Text('Đăng tin'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadAnnouncements,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null)
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                    )
                  else if (_items.isEmpty)
                    const AppCard(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('Chưa có bản tin nào.')),
                    )
                  else
                    ..._items.map((item) {
                      final title = (item['title'] as String?) ?? 'Thông báo';
                      final content = (item['content'] as String?) ?? '';
                      final published = item['is_published'] == true;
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
                                    published ? 'Đã đăng' : 'Bản nháp',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: published ? AppColors.success : context.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                              if (content.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(content, style: const TextStyle(fontSize: 13)),
                              ],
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
