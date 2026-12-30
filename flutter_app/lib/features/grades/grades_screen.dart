/// Grades Screen - full Vietnamese UI synced with Web API (/api/grades, /api/reports/grades)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../data/models/class_model.dart';
import '../../data/models/grade_model.dart';
import '../../data/repositories/classes_repository.dart';
import '../../data/repositories/grades_repository.dart';
import '../../shared/providers/auth_provider.dart';
import '../finance/finance_screen.dart';
import 'grade_entry_screen.dart';

/// Grades repository provider
final gradesRepositoryProvider = Provider<GradesRepository>((ref) {
  return GradesRepository();
});

/// Current semester filter ('Tất cả', 'HK1', 'HK2')
final semesterFilterProvider = StateProvider<String>((ref) => 'Tất cả');

/// Student grades provider
final studentGradesProvider = FutureProvider.family<Map<String, List<GradeModel>>, String>((ref, studentId) async {
  final repo = ref.watch(gradesRepositoryProvider);
  final semester = ref.watch(semesterFilterProvider);
  if (studentId.isEmpty) return {};
  return repo.getGradesGroupedBySubject(
    studentId: studentId,
    semester: semester == 'Tất cả' ? null : semester,
  );
});

/// Average grade provider
final averageGradeProvider = FutureProvider.family<double, String>((ref, studentId) async {
  final repo = ref.watch(gradesRepositoryProvider);
  final semester = ref.watch(semesterFilterProvider);
  if (studentId.isEmpty) return 0;
  return repo.calculateAverage(
    studentId: studentId,
    semester: semester == 'Tất cả' ? null : semester,
  );
});

final gradesClassesProvider = FutureProvider<List<ClassModel>>((ref) async {
  return ClassesRepository().getClasses();
});

class GradesScreen extends ConsumerWidget {
  const GradesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    final role = profile?.role ?? UserRole.student;
    final isStudent = role == UserRole.student;
    final isParent = role == UserRole.parent;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: Text(
          isStudent
              ? 'Bảng điểm của tôi'
              : isParent
                  ? 'Bảng điểm của con'
                  : 'Điểm số',
        ),
      ),
      body: isStudent
          ? _StudentGradesView(studentId: profile?.id ?? '')
          : isParent
              ? const _ParentGradesView()
              : const _StaffGradesView(),
    );
  }
}

class _ParentGradesView extends ConsumerWidget {
  const _ParentGradesView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final childrenAsync = ref.watch(parentChildrenProvider);
    final selectedId = ref.watch(selectedChildIdProvider);

    return childrenAsync.when(
      data: (children) {
        if (children.isEmpty) {
          return const _EmptyState(message: 'Chưa có học sinh nào được liên kết.');
        }
        final activeId = children.any((c) => c.studentId == selectedId)
            ? selectedId!
            : children.first.studentId;
        return Column(
          children: [
            if (children.length > 1)
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Row(
                  children: children.map((child) {
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(child.fullName),
                        selected: child.studentId == activeId,
                        onSelected: (_) {
                          ref.read(selectedChildIdProvider.notifier).state = child.studentId;
                        },
                      ),
                    );
                  }).toList(),
                ),
              ),
            Expanded(child: _StudentGradesView(studentId: activeId)),
          ],
        );
      },
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Không thể tải danh sách con: $e')),
    );
  }
}

class _StudentGradesView extends ConsumerWidget {
  final String studentId;

  const _StudentGradesView({required this.studentId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final semester = ref.watch(semesterFilterProvider);
    final gradesAsync = ref.watch(studentGradesProvider(studentId));
    final averageAsync = ref.watch(averageGradeProvider(studentId));

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(studentGradesProvider(studentId));
        ref.invalidate(averageGradeProvider(studentId));
      },
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 8,
              children: ['Tất cả', 'HK1', 'HK2'].map((s) {
                return ChoiceChip(
                  label: Text(s == 'HK1' ? 'Học kỳ 1' : s == 'HK2' ? 'Học kỳ 2' : 'Tất cả'),
                  selected: semester == s,
                  onSelected: (_) => ref.read(semesterFilterProvider.notifier).state = s,
                );
              }).toList(),
            ),
            const SizedBox(height: 16),
            averageAsync.when(
              data: (average) => _AverageCard(average: average),
              loading: () => const SizedBox(height: 100, child: Center(child: CircularProgressIndicator())),
              error: (e, _) => Text('Lỗi tính điểm TB: $e', style: const TextStyle(color: AppColors.error)),
            ),
            const SizedBox(height: 24),
            Text(
              'Điểm theo môn học',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: context.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            gradesAsync.when(
              data: (grouped) => grouped.isEmpty
                  ? const _EmptyState(message: 'Chưa có dữ liệu điểm số cho kỳ đã chọn')
                  : Column(
                      children: grouped.entries
                          .map(
                            (entry) => _SubjectGradesCard(
                              subjectName: entry.key,
                              grades: entry.value,
                            ),
                          )
                          .toList(),
                    ),
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Text('Lỗi tải điểm: $e', style: const TextStyle(color: AppColors.error)),
            ),
          ],
        ),
      ),
    );
  }
}

class _StaffGradesView extends ConsumerStatefulWidget {
  const _StaffGradesView();

  @override
  ConsumerState<_StaffGradesView> createState() => _StaffGradesViewState();
}

class _StaffGradesViewState extends ConsumerState<_StaffGradesView> {
  String _search = '';
  String _selectedGrade = 'all';

  Future<void> _showClassStats(ClassModel cls) async {
    showModalBottomSheet(
      context: context,
      backgroundColor: context.scaffoldBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => FutureBuilder<Map<String, dynamic>>(
        future: ref.read(gradesRepositoryProvider).getClassGradeReport(cls.id),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const SizedBox(height: 220, child: Center(child: CircularProgressIndicator()));
          }
          if (snapshot.hasError) {
            return Padding(
              padding: const EdgeInsets.all(24),
              child: Text('Không thể tải thống kê điểm: ${snapshot.error}'),
            );
          }
          final data = snapshot.data ?? const {};
          final avg = (data['averageGrade'] ?? data['averageScore'] ?? data['average'] ?? data['mean'] ?? 0) as num;
          final total = (data['totalEntries'] ?? data['totalGrades'] ?? data['total'] ?? data['count'] ?? 0) as num;
          final highest = data['highestGrade'] as num?;
          final lowest = data['lowestGrade'] as num?;
          return Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Thống kê điểm - ${cls.name}',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: context.textPrimary),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    _MiniStatTile(label: 'Điểm TB', value: avg.toStringAsFixed(1), color: AppColors.primary),
                    const SizedBox(width: 10),
                    _MiniStatTile(label: 'Số đầu điểm', value: '${total.toInt()}', color: AppColors.info),
                  ],
                ),
                if (highest != null || lowest != null) ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      if (highest != null)
                        _MiniStatTile(label: 'Cao nhất', value: highest.toStringAsFixed(1), color: AppColors.success),
                      if (highest != null && lowest != null) const SizedBox(width: 10),
                      if (lowest != null)
                        _MiniStatTile(label: 'Thấp nhất', value: lowest.toStringAsFixed(1), color: AppColors.warning),
                    ],
                  ),
                ],
                const SizedBox(height: 20),
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final classesAsync = ref.watch(gradesClassesProvider);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            decoration: InputDecoration(
              hintText: 'Tìm lớp học để nhập điểm...',
              prefixIcon: const Icon(Icons.search),
              isDense: true,
              filled: true,
              fillColor: context.surfaceCard,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            ),
            onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Row(
            children: ['all', '6', '7', '8', '9', '10', '11', '12'].map((grade) {
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(grade == 'all' ? 'Tất cả khối' : 'Khối $grade'),
                  selected: _selectedGrade == grade,
                  onSelected: (_) => setState(() => _selectedGrade = grade),
                ),
              );
            }).toList(),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => ref.invalidate(gradesClassesProvider),
            child: classesAsync.when(
              data: (classes) {
                final filtered = classes.where((c) {
                  if (_selectedGrade != 'all') {
                    final matches = RegExp('^$_selectedGrade(?:[^0-9]|\$)', caseSensitive: false)
                        .hasMatch(c.name.trim());
                    if (!matches) return false;
                  }
                  if (_search.isEmpty) return true;
                  return '${c.name} ${c.subjectName ?? ''} ${c.teacherName ?? ''}'
                      .toLowerCase()
                      .contains(_search);
                }).toList();

                if (filtered.isEmpty) {
                  return const _EmptyState(message: 'Không tìm thấy lớp học phù hợp');
                }

                return ListView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  itemCount: filtered.length,
                  itemBuilder: (context, index) {
                    final cls = filtered[index];
                    return Card(
                      color: context.surfaceCard,
                      margin: const EdgeInsets.only(bottom: 10),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: context.borderSubtle),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              cls.name,
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: context.textPrimary),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              [
                                if (cls.subjectName != null) cls.subjectName!,
                                if (cls.teacherName != null) cls.teacherName!,
                                '${cls.enrolledCount ?? 0} học sinh',
                              ].join(' • '),
                              style: TextStyle(fontSize: 12, color: context.textSecondary),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: ElevatedButton.icon(
                                    onPressed: () {
                                      Navigator.push(
                                        context,
                                        MaterialPageRoute(
                                          builder: (context) => GradeEntryScreen(
                                            classId: cls.id,
                                            className: cls.name,
                                            subjectId: cls.subjectId,
                                            subjectCode: cls.subjectCode,
                                          ),
                                        ),
                                      );
                                    },
                                    icon: const Icon(Icons.edit_note, size: 18),
                                    label: const Text('Nhập điểm'),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                OutlinedButton.icon(
                                  onPressed: () => _showClassStats(cls),
                                  icon: const Icon(Icons.bar_chart, size: 18),
                                  label: const Text('Thống kê'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('Lỗi tải danh sách lớp: $e', textAlign: TextAlign.center),
                    const SizedBox(height: 8),
                    OutlinedButton(onPressed: () => ref.invalidate(gradesClassesProvider), child: const Text('Thử lại')),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _MiniStatTile extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _MiniStatTile({required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: color.withAlpha(24),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: color)),
            const SizedBox(height: 2),
            Text(label, style: TextStyle(fontSize: 12, color: context.textSecondary)),
          ],
        ),
      ),
    );
  }
}

class _AverageCard extends StatelessWidget {
  final double average;

  const _AverageCard({required this.average});

  @override
  Widget build(BuildContext context) {
    final gradeColor = _getGradeColor(average);
    final gradeLabel = _getGradeLabel(average);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [gradeColor, gradeColor.withAlpha(185)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  average.toStringAsFixed(1),
                  style: const TextStyle(fontSize: 44, fontWeight: FontWeight.bold, color: Colors.white),
                ),
                const Text('Điểm trung bình', style: TextStyle(color: Colors.white70, fontSize: 15)),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
            decoration: BoxDecoration(
              color: Colors.white.withAlpha(48),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              gradeLabel,
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16),
            ),
          ),
        ],
      ),
    );
  }

  Color _getGradeColor(double score) {
    if (score >= 8.0) return AppColors.success;
    if (score >= 6.5) return AppColors.info;
    if (score >= 5.0) return AppColors.warning;
    return AppColors.error;
  }

  String _getGradeLabel(double score) {
    if (score >= 8.0) return 'Giỏi';
    if (score >= 6.5) return 'Khá';
    if (score >= 5.0) return 'Trung bình';
    return 'Cần cố gắng';
  }
}

class _SubjectGradesCard extends StatelessWidget {
  final String subjectName;
  final List<GradeModel> grades;

  const _SubjectGradesCard({required this.subjectName, required this.grades});

  @override
  Widget build(BuildContext context) {
    double totalWeighted = 0;
    int totalWeight = 0;
    for (final grade in grades) {
      totalWeighted += grade.score * grade.category.weight;
      totalWeight += grade.category.weight;
    }
    final average = totalWeight > 0 ? totalWeighted / totalWeight : 0.0;

    return Card(
      color: context.surfaceCard,
      margin: const EdgeInsets.only(bottom: 12),
      child: ExpansionTile(
        title: Text(subjectName, style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary)),
        subtitle: Text(
          'TB: ${average.toStringAsFixed(1)} • ${grades.length} đầu điểm',
          style: TextStyle(color: context.textSecondary, fontSize: 12),
        ),
        trailing: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(
            color: _getGradeColor(average).withAlpha(28),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            average.toStringAsFixed(1),
            style: TextStyle(color: _getGradeColor(average), fontWeight: FontWeight.bold),
          ),
        ),
        children: [
          ...GradeCategory.values.map((category) {
            final categoryGrades = grades.where((g) => g.category == category).toList();
            if (categoryGrades.isEmpty) return const SizedBox.shrink();

            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Row(
                children: [
                  Expanded(
                    child: Text(category.labelVi, style: TextStyle(color: context.textSecondary)),
                  ),
                  Text('×${category.weight}', style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
                  const SizedBox(width: 12),
                  ...categoryGrades.map(
                    (g) => Padding(
                      padding: const EdgeInsets.only(left: 6),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: _getGradeColor(g.score).withAlpha(28),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          g.score.toStringAsFixed(1),
                          style: TextStyle(color: _getGradeColor(g.score), fontWeight: FontWeight.w600),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            );
          }),
          const SizedBox(height: 8),
        ],
      ),
    );
  }

  Color _getGradeColor(double score) {
    if (score >= 8.0) return AppColors.success;
    if (score >= 6.5) return AppColors.info;
    if (score >= 5.0) return AppColors.warning;
    return AppColors.error;
  }
}

class _EmptyState extends StatelessWidget {
  final String message;

  const _EmptyState({required this.message});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(32),
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.grade_outlined, size: 56, color: AppColors.textMuted),
            const SizedBox(height: 12),
            Text(message, style: TextStyle(color: context.textSecondary), textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }
}
