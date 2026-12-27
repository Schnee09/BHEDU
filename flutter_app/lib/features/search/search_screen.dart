/// Search Screen - live debounced global search via Web API (/api/search) with fallback
library;

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';
import '../../data/repositories/classes_repository.dart';
import '../../data/repositories/students_repository.dart';

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  String _query = '';
  bool _loading = false;
  String? _error;
  List<Map<String, dynamic>> _students = const [];
  List<Map<String, dynamic>> _classes = const [];

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  void _onQueryChanged(String value) {
    setState(() => _query = value);
    _debounce?.cancel();
    final trimmed = value.trim();
    if (trimmed.length < 2) {
      setState(() {
        _students = const [];
        _classes = const [];
        _error = null;
        _loading = false;
      });
      return;
    }

    _debounce = Timer(const Duration(milliseconds: 350), () => _performSearch(trimmed));
  }

  Future<void> _performSearch(String q) async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      List<Map<String, dynamic>> students = const [];
      List<Map<String, dynamic>> classes = const [];

      try {
        final json = await ref.read(webApiClientProvider).getJson(
              '/api/search',
              queryParameters: {'q': q},
            );
        final rawStudents = json['students'];
        final rawClasses = json['classes'];
        students = rawStudents is List ? rawStudents.whereType<Map<String, dynamic>>().toList() : const [];
        classes = rawClasses is List ? rawClasses.whereType<Map<String, dynamic>>().toList() : const [];
      } catch (_) {
        // Fallback to role-scoped repositories
        final stuList = await StudentsRepository().searchStudents(q);
        final clsList = await ClassesRepository().getClasses();
        final lower = q.toLowerCase();
        students = stuList
            .map(
              (s) => {
                'id': s.id,
                'full_name': s.fullName,
                'subtitle': [if (s.studentCode != null) s.studentCode!, if (s.gradeLevel != null) s.gradeLevel!].join(' • '),
              },
            )
            .toList();
        classes = clsList
            .where((c) => c.name.toLowerCase().contains(lower) || (c.subjectName ?? '').toLowerCase().contains(lower))
            .map(
              (c) => {
                'id': c.id,
                'name': c.name,
                'subtitle': [if (c.subjectName != null) c.subjectName!, if (c.teacherName != null) c.teacherName!].join(' • '),
              },
            )
            .toList();
      }

      if (!mounted) return;
      setState(() {
        _students = students;
        _classes = classes;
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

  @override
  Widget build(BuildContext context) {
    final trimmed = _query.trim();
    final hasResults = _students.isNotEmpty || _classes.isNotEmpty;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: TextField(
          controller: _searchController,
          autofocus: true,
          decoration: const InputDecoration(
            hintText: 'Tìm học sinh, lớp học (tối thiểu 2 ký tự)...',
            border: InputBorder.none,
            focusedBorder: InputBorder.none,
            enabledBorder: InputBorder.none,
          ),
          onChanged: _onQueryChanged,
        ),
        actions: [
          if (_query.isNotEmpty)
            IconButton(
              icon: const Icon(Icons.clear),
              onPressed: () {
                _searchController.clear();
                _onQueryChanged('');
              },
            ),
        ],
      ),
      body: trimmed.length < 2
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.search, size: 56, color: AppColors.textMuted),
                    const SizedBox(height: 12),
                    Text(
                      'Nhập ít nhất 2 ký tự để tìm học sinh hoặc lớp học',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: context.textSecondary),
                    ),
                  ],
                ),
              ),
            )
          : _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Center(child: Text('Lỗi tìm kiếm: $_error'))
                  : !hasResults
                      ? Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.search_off, size: 56, color: AppColors.textMuted),
                              const SizedBox(height: 12),
                              Text(
                                'Không tìm thấy kết quả cho "$trimmed"',
                                style: TextStyle(color: context.textSecondary),
                              ),
                            ],
                          ),
                        )
                      : ListView(
                          padding: const EdgeInsets.all(14),
                          children: [
                            if (_students.isNotEmpty) ...[
                              SectionHeader(title: 'Học sinh (${_students.length})'),
                              const SizedBox(height: 6),
                              ..._students.map((s) {
                                final id = (s['id'] as String?) ?? '';
                                final name = (s['full_name'] as String?) ?? 'Học sinh';
                                final subtitle = (s['subtitle'] ?? s['email'] ?? '').toString();
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: AppCard(
                                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                    onTap: id.isEmpty ? null : () => context.push('/students/$id'),
                                    child: Row(
                                      children: [
                                        const CircleAvatar(
                                          backgroundColor: AppColors.student,
                                          child: Icon(Icons.person, color: Colors.white, size: 20),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(name, style: const TextStyle(fontWeight: FontWeight.bold)),
                                              if (subtitle.isNotEmpty)
                                                Text(
                                                  subtitle,
                                                  style: TextStyle(color: context.textSecondary, fontSize: 12),
                                                ),
                                            ],
                                          ),
                                        ),
                                        const Icon(Icons.chevron_right, color: AppColors.textMuted),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                              const SizedBox(height: 14),
                            ],
                            if (_classes.isNotEmpty) ...[
                              SectionHeader(title: 'Lớp học (${_classes.length})'),
                              const SizedBox(height: 6),
                              ..._classes.map((c) {
                                final id = (c['id'] as String?) ?? '';
                                final name = (c['name'] as String?) ?? 'Lớp học';
                                final subtitle = (c['subtitle'] ?? c['grade_level'] ?? '').toString();
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: AppCard(
                                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                    onTap: id.isEmpty ? null : () => context.push('/classes/$id'),
                                    child: Row(
                                      children: [
                                        const CircleAvatar(
                                          backgroundColor: AppColors.primary,
                                          child: Icon(Icons.class_, color: Colors.white, size: 20),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(name, style: const TextStyle(fontWeight: FontWeight.bold)),
                                              if (subtitle.isNotEmpty)
                                                Text(
                                                  subtitle,
                                                  style: TextStyle(color: context.textSecondary, fontSize: 12),
                                                ),
                                            ],
                                          ),
                                        ),
                                        const Icon(Icons.chevron_right, color: AppColors.textMuted),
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
