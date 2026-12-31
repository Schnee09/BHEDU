/// Timetable Screen - Real weekly schedule from Web API (/api/timetable/my & /api/timetable/all)
/// Supports parent multi-child filtering & teacher/admin create/edit/delete slots.
/// Note: BH-EDU uses day_of_week: 0 = Thứ 2 (Monday) .. 6 = Chủ nhật (Sunday)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/providers/customization_provider.dart';
import '../../core/services/cache_service.dart';
import '../../core/services/web_api_client.dart';
import '../../shared/providers/auth_provider.dart';
import '../../shared/widgets/glass_container.dart';
import '../finance/finance_screen.dart';
import '../requests/quick_leave_sheet.dart';

/// Current week offset provider (0 = this week)
final weekOffsetProvider = StateProvider<int>((ref) => 0);

/// Selected day index (0 = Mon .. 6 = Sun)
final selectedTimetableDayProvider = StateProvider<int>((ref) => DateTime.now().weekday - 1);

/// Whether management views all center slots vs personal slots
final timetableViewAllProvider = StateProvider<bool>((ref) => false);

/// Selected child ID for parents with multiple linked children (null = all)
final selectedTimetableChildIdProvider = StateProvider<String?>((ref) => null);

String _mondayOfWeek(int weekOffset) {
  final now = DateTime.now();
  final monday = DateTime(now.year, now.month, now.day).subtract(Duration(days: now.weekday - 1));
  final target = monday.add(Duration(days: weekOffset * 7));
  return DateFormat('yyyy-MM-dd').format(target);
}

final timetableSlotsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final weekOffset = ref.watch(weekOffsetProvider);
  final viewAll = ref.watch(timetableViewAllProvider);
  final selectedChildId = ref.watch(selectedTimetableChildIdProvider);
  final profile = ref.watch(authNotifierProvider).value;
  final weekStart = _mondayOfWeek(weekOffset);
  final api = ref.watch(webApiClientProvider);

  final canViewAll = profile?.isManagement == true;
  final scope = (canViewAll && viewAll) ? 'all' : 'my';
  final endpoint = scope == 'all' ? '/api/timetable/all' : '/api/timetable/my';
  final queryParams = <String, String>{
    'week_start_date': weekStart,
    if (profile?.isParent == true && selectedChildId != null && selectedChildId.isNotEmpty)
      'student_id': selectedChildId,
  };
  final cacheSuffix =
      (profile?.isParent == true && selectedChildId != null && selectedChildId.isNotEmpty)
          ? '_$selectedChildId'
          : '';
  final cacheKey = '${CacheKeys.timetable}_${weekStart}_$scope$cacheSuffix';

  try {
    final json = await api.getJson(endpoint, queryParameters: queryParams);
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    final rawSlots = data['slots'] ?? json['slots'];
    final slots = rawSlots is List
        ? rawSlots.whereType<Map<String, dynamic>>().toList()
        : const <Map<String, dynamic>>[];
    await CacheService.saveList(cacheKey, slots);
    await CacheService.updateLastSync();
    ref.read(timetableOfflineCacheProvider.notifier).state = false;
    return slots;
  } on WebApiException catch (e) {
    if (e.statusCode == 0) {
      final cached = CacheService.getList(cacheKey);
      if (cached != null) {
        ref.read(timetableOfflineCacheProvider.notifier).state = true;
        return cached;
      }
    }
    rethrow;
  }
});

class TimetableScreen extends ConsumerWidget {
  const TimetableScreen({super.key});

  Future<void> _openSlotSheet(
    BuildContext context,
    WidgetRef ref, {
    Map<String, dynamic>? existingSlot,
    required int defaultDay,
  }) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _TimetableSlotSheet(
        existingSlot: existingSlot,
        defaultDay: defaultDay,
      ),
    );
    if (saved == true) {
      ref.invalidate(timetableSlotsProvider);
    }
  }

  Future<void> _confirmDeleteSlot(
    BuildContext context,
    WidgetRef ref,
    String slotId,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xóa tiết học'),
        content: const Text('Bạn có chắc chắn muốn xóa lịch học này khỏi thời khóa biểu?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(webApiClientProvider).deleteJson('/api/timetable/$slotId');
      ref.invalidate(timetableSlotsProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Đã xóa tiết học thành công'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi xóa tiết học: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final weekOffset = ref.watch(weekOffsetProvider);
    final selectedDay = ref.watch(selectedTimetableDayProvider);
    final viewAll = ref.watch(timetableViewAllProvider);
    final selectedChildId = ref.watch(selectedTimetableChildIdProvider);
    final profile = ref.watch(authNotifierProvider).value;
    final isManagement = profile?.isManagement == true;
    final isParent = profile?.isParent == true;
    // Matches `timetable.edit` permission (admin/owner/super_admin/teacher — excludes staff & tutor)
    final canEdit = profile != null &&
        (profile.isAdmin || profile.role == UserRole.teacher);
    final slotsAsync = ref.watch(timetableSlotsProvider);
    final weekDates = _getWeekDates(weekOffset);
    final todayIndex = DateTime.now().weekday - 1;
    final palette = ref.watch(accentColorProvider);
    final parentChildrenAsync = isParent ? ref.watch(parentChildrenProvider) : null;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Thời khóa biểu'),
        actions: [
          IconButton(
            icon: Icon(Icons.today, color: palette.primary),
            tooltip: 'Hôm nay',
            onPressed: () {
              ref.read(weekOffsetProvider.notifier).state = 0;
              ref.read(selectedTimetableDayProvider.notifier).state = DateTime.now().weekday - 1;
            },
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Tải lại',
            onPressed: () => ref.invalidate(timetableSlotsProvider),
          ),
        ],
      ),
      floatingActionButton: canEdit
          ? FloatingActionButton(
              onPressed: () => _openSlotSheet(context, ref, defaultDay: selectedDay),
              tooltip: 'Thêm tiết học',
              child: const Icon(Icons.add),
            )
          : null,
      body: GestureDetector(
        onHorizontalDragEnd: (details) {
          if (details.primaryVelocity != null) {
            if (details.primaryVelocity! > 300) {
              ref.read(weekOffsetProvider.notifier).state--;
            } else if (details.primaryVelocity! < -300) {
              ref.read(weekOffsetProvider.notifier).state++;
            }
          }
        },
        child: Column(
          children: [
            if (ref.watch(timetableOfflineCacheProvider))
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                color: AppColors.warning.withAlpha(32),
                child: Text(
                  'Đang xem dữ liệu lưu ngoại tuyến • ${CacheService.formatLastSync()}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.warning,
                  ),
                  textAlign: TextAlign.center,
                ),
              ),
            _WeekNavigator(
              weekDates: weekDates,
              weekOffset: weekOffset,
              onPrevious: () => ref.read(weekOffsetProvider.notifier).state--,
              onNext: () => ref.read(weekOffsetProvider.notifier).state++,
            ),
            if (isManagement)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Row(
                  children: [
                    ChoiceChip(
                      label: const Text('Toàn trung tâm'),
                      selected: viewAll,
                      onSelected: (_) => ref.read(timetableViewAllProvider.notifier).state = true,
                    ),
                    const SizedBox(width: 8),
                    ChoiceChip(
                      label: const Text('Lịch của tôi'),
                      selected: !viewAll,
                      onSelected: (_) => ref.read(timetableViewAllProvider.notifier).state = false,
                    ),
                  ],
                ),
              ),
            if (isParent && parentChildrenAsync != null)
              parentChildrenAsync.maybeWhen(
                data: (children) {
                  if (children.length <= 1) return const SizedBox.shrink();
                  return SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    child: Row(
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: const Text('Tất cả'),
                            selected: selectedChildId == null,
                            onSelected: (_) =>
                                ref.read(selectedTimetableChildIdProvider.notifier).state = null,
                          ),
                        ),
                        ...children.map(
                          (c) => Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(c.fullName),
                              selected: selectedChildId == c.studentId,
                              onSelected: (_) => ref
                                  .read(selectedTimetableChildIdProvider.notifier)
                                  .state = c.studentId,
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                },
                orElse: () => const SizedBox.shrink(),
              ),
            _DayTabs(
              weekDates: weekDates,
              todayIndex: weekOffset == 0 ? todayIndex : -1,
              selectedIndex: selectedDay,
              slotCounts: _countSlotsByDay(slotsAsync.value ?? const []),
              onSelected: (idx) => ref.read(selectedTimetableDayProvider.notifier).state = idx,
            ),
            Divider(height: 1, color: context.borderSubtle),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () async => ref.invalidate(timetableSlotsProvider),
                child: slotsAsync.when(
                  data: (allSlots) {
                    final daySlots = allSlots
                        .where((s) => (s['day_of_week'] as num?)?.toInt() == selectedDay)
                        .toList()
                      ..sort(
                        (a, b) => (a['start_time'] as String? ?? '')
                            .compareTo(b['start_time'] as String? ?? ''),
                      );

                    if (daySlots.isEmpty) {
                      return ListView(
                        children: [
                          SizedBox(height: MediaQuery.of(context).size.height * 0.16),
                          const Icon(Icons.event_available_outlined, size: 56, color: AppColors.textMuted),
                          const SizedBox(height: 12),
                          Center(
                            child: Text(
                              'Không có lịch học/dạy trong ngày này',
                              style: TextStyle(color: context.textSecondary),
                            ),
                          ),
                        ],
                      );
                    }

                    return ListView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
                      itemCount: daySlots.length,
                      itemBuilder: (context, index) {
                        final slot = daySlots[index];
                        final slotId = (slot['id'] as String?) ?? '';
                        return _ScheduleCard(
                          slot: slot,
                          index: index,
                          canEdit: canEdit && slotId.isNotEmpty,
                          canQuickLeave: isParent || profile?.isStudent == true,
                          onEdit: () => _openSlotSheet(
                            context,
                            ref,
                            existingSlot: slot,
                            defaultDay: selectedDay,
                          ),
                          onDelete: () => _confirmDeleteSlot(context, ref, slotId),
                          onQuickLeave: () async {
                            final classMap =
                                slot['class'] is Map ? slot['class'] as Map : null;
                            final subjectMap =
                                slot['subject'] is Map ? slot['subject'] as Map : null;
                            final classId =
                                (slot['class_id'] ?? classMap?['id']) as String?;
                            final className = classMap?['name'] as String?;
                            final subjectName = subjectMap?['name'] as String?;
                            final start = (slot['start_time'] as String?) ?? '';
                            final end = (slot['end_time'] as String?) ?? '';
                            final shortStart =
                                start.length >= 5 ? start.substring(0, 5) : start;
                            final shortEnd = end.length >= 5 ? end.substring(0, 5) : end;

                            String? studentId = slot['student_id'] as String?;
                            String? studentName;
                            if (studentId == null || studentId.isEmpty) {
                              if (isParent) {
                                final children =
                                    await ref.read(parentChildrenProvider.future);
                                if (children.isEmpty) {
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(
                                        content: Text(
                                          'Bạn chưa có học sinh nào được liên kết',
                                        ),
                                      ),
                                    );
                                  }
                                  return;
                                }
                                final chosen = selectedChildId != null
                                    ? children.firstWhere(
                                        (c) => c.studentId == selectedChildId,
                                        orElse: () => children.first,
                                      )
                                    : children.first;
                                studentId = chosen.studentId;
                                studentName = chosen.fullName;
                              } else {
                                studentId = profile?.id;
                                studentName = profile?.fullName;
                              }
                            }
                            if (studentId == null || studentId.isEmpty || !context.mounted) {
                              return;
                            }
                            await showQuickLeaveSheet(
                              context,
                              ref,
                              studentId: studentId,
                              studentName: studentName,
                              classId: classId,
                              className: className,
                              initialDate: weekDates[selectedDay],
                              slotSummary: [
                                if (shortStart.isNotEmpty && shortEnd.isNotEmpty)
                                  '$shortStart - $shortEnd',
                                if (subjectName != null && subjectName.isNotEmpty)
                                  subjectName,
                              ].join(' • '),
                            );
                          },
                        );
                      },
                    );
                  },
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => ListView(
                    children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          children: [
                            const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                            const SizedBox(height: 10),
                            Text('Không thể tải thời khóa biểu: $e', textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            ElevatedButton.icon(
                              onPressed: () => ref.invalidate(timetableSlotsProvider),
                              icon: const Icon(Icons.refresh),
                              label: const Text('Thử lại'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Map<int, int> _countSlotsByDay(List<Map<String, dynamic>> slots) {
    final map = <int, int>{};
    for (final s in slots) {
      final d = (s['day_of_week'] as num?)?.toInt();
      if (d != null) map[d] = (map[d] ?? 0) + 1;
    }
    return map;
  }

  List<DateTime> _getWeekDates(int weekOffset) {
    final now = DateTime.now();
    final monday = DateTime(now.year, now.month, now.day).subtract(Duration(days: now.weekday - 1));
    final offsetMonday = monday.add(Duration(days: weekOffset * 7));
    return List.generate(7, (i) => offsetMonday.add(Duration(days: i)));
  }
}

class _WeekNavigator extends StatelessWidget {
  final List<DateTime> weekDates;
  final int weekOffset;
  final VoidCallback onPrevious;
  final VoidCallback onNext;

  const _WeekNavigator({
    required this.weekDates,
    required this.weekOffset,
    required this.onPrevious,
    required this.onNext,
  });

  @override
  Widget build(BuildContext context) {
    final startDate = DateFormat('dd/MM').format(weekDates.first);
    final endDate = DateFormat('dd/MM/yyyy').format(weekDates.last);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
      color: context.surfaceCard,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          IconButton(icon: const Icon(Icons.chevron_left), onPressed: onPrevious),
          Column(
            children: [
              Text(
                '$startDate - $endDate',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: context.textPrimary),
              ),
              if (weekOffset == 0)
                const Text('Tuần này', style: TextStyle(color: AppColors.primary, fontSize: 12, fontWeight: FontWeight.w600)),
            ],
          ),
          IconButton(icon: const Icon(Icons.chevron_right), onPressed: onNext),
        ],
      ),
    );
  }
}

class _DayTabs extends StatelessWidget {
  final List<DateTime> weekDates;
  final int todayIndex;
  final int selectedIndex;
  final Map<int, int> slotCounts;
  final ValueChanged<int> onSelected;

  const _DayTabs({
    required this.weekDates,
    required this.todayIndex,
    required this.selectedIndex,
    required this.slotCounts,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

    return Container(
      height: 76,
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(
        children: List.generate(7, (index) {
          final date = weekDates[index];
          final isToday = index == todayIndex;
          final isSelected = index == selectedIndex;
          final count = slotCounts[index] ?? 0;

          return Expanded(
            child: GestureDetector(
              onTap: () => onSelected(index),
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 8),
                decoration: BoxDecoration(
                  color: isSelected
                      ? AppColors.primary
                      : isToday
                          ? AppColors.primary.withAlpha(28)
                          : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  border: isToday && !isSelected ? Border.all(color: AppColors.primary, width: 1.5) : null,
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      dayNames[index],
                      style: TextStyle(fontSize: 11, color: isSelected ? Colors.white : context.textSecondary),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${date.day}',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: isSelected
                            ? Colors.white
                            : isToday
                                ? AppColors.primary
                                : context.textPrimary,
                      ),
                    ),
                    if (count > 0)
                      Container(
                        margin: const EdgeInsets.only(top: 2),
                        width: 5,
                        height: 5,
                        decoration: BoxDecoration(
                          color: isSelected ? Colors.white : AppColors.primary,
                          shape: BoxShape.circle,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}

class _ScheduleCard extends ConsumerWidget {
  final Map<String, dynamic> slot;
  final int index;
  final bool canEdit;
  final bool canQuickLeave;
  final VoidCallback onEdit;
  final VoidCallback onDelete;
  final VoidCallback onQuickLeave;

  const _ScheduleCard({
    required this.slot,
    required this.index,
    required this.canEdit,
    required this.canQuickLeave,
    required this.onEdit,
    required this.onDelete,
    required this.onQuickLeave,
  });

  String _shortTime(String? raw) {
    if (raw == null || raw.isEmpty) return '';
    return raw.length >= 5 ? raw.substring(0, 5) : raw;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = ref.watch(accentColorProvider);
    final colors = [AppColors.info, AppColors.success, palette.primary, AppColors.warning];
    final color = colors[index % colors.length];

    final start = _shortTime(slot['start_time'] as String?);
    final end = _shortTime(slot['end_time'] as String?);
    final classMap = slot['class'] is Map ? slot['class'] as Map : null;
    final subjectMap = slot['subject'] is Map ? slot['subject'] as Map : null;
    final teacherMap = slot['teacher'] is Map ? slot['teacher'] as Map : null;
    final studentMap = slot['student'] is Map ? slot['student'] as Map : null;

    final classId = (slot['class_id'] ?? classMap?['id']) as String?;
    final className = classMap?['name'] as String?;
    final subjectName = subjectMap?['name'] as String?;
    final teacherName = teacherMap?['full_name'] as String?;
    final studentName = studentMap?['full_name'] as String?;
    final room = (slot['room'] as String?) ?? 'Chưa xếp phòng';
    final weeklyNote = slot['weekly_note'] as String?;
    final isTutoring = classId == null && studentName != null;

    final title = isTutoring
        ? 'Học kèm: $studentName${subjectName != null ? ' ($subjectName)' : ''}'
        : [if (className != null) className, if (subjectName != null) subjectName].join(' • ');

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassContainer(
        padding: const EdgeInsets.all(14),
        showGlow: false,
        child: InkWell(
          onTap: classId != null && classId.isNotEmpty ? () => context.push('/classes/$classId') : null,
          borderRadius: BorderRadius.circular(12),
          child: Row(
            children: [
              SizedBox(
                width: 54,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(start, style: TextStyle(color: palette.primary, fontSize: 14, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 2),
                    Text(end, style: const TextStyle(color: AppColors.textMuted, fontSize: 11)),
                  ],
                ),
              ),
              Container(
                width: 4,
                height: 58,
                margin: const EdgeInsets.only(right: 12),
                decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2)),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title.isNotEmpty ? title : 'Tiết học',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: context.textPrimary),
                    ),
                    const SizedBox(height: 5),
                    Row(
                      children: [
                        const Icon(Icons.room, size: 14, color: AppColors.textMuted),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            room,
                            style: TextStyle(color: context.textSecondary, fontSize: 12),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (teacherName != null) ...[
                          const SizedBox(width: 10),
                          const Icon(Icons.person, size: 14, color: AppColors.textMuted),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              teacherName,
                              style: TextStyle(color: context.textSecondary, fontSize: 12),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ],
                    ),
                    if (weeklyNote != null && weeklyNote.trim().isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: AppColors.warning.withAlpha(24),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Ghi chú tuần: $weeklyNote',
                          style: const TextStyle(fontSize: 11, color: AppColors.warning, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                    if (canQuickLeave) ...[
                      const SizedBox(height: 6),
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton.icon(
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            minimumSize: Size.zero,
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            foregroundColor: AppColors.error,
                          ),
                          onPressed: onQuickLeave,
                          icon: const Icon(Icons.event_busy_outlined, size: 15),
                          label: const Text(
                            'Xin nghỉ',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (canEdit)
                PopupMenuButton<String>(
                  icon: const Icon(Icons.more_vert, color: AppColors.textMuted),
                  onSelected: (value) {
                    if (value == 'edit') onEdit();
                    if (value == 'delete') onDelete();
                  },
                  itemBuilder: (_) => const [
                    PopupMenuItem(
                      value: 'edit',
                      child: Row(
                        children: [
                          Icon(Icons.edit_outlined, size: 18),
                          SizedBox(width: 8),
                          Text('Chỉnh sửa'),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'delete',
                      child: Row(
                        children: [
                          Icon(Icons.delete_outline, size: 18, color: AppColors.error),
                          SizedBox(width: 8),
                          Text('Xóa tiết học', style: TextStyle(color: AppColors.error)),
                        ],
                      ),
                    ),
                  ],
                )
              else if (classId != null && classId.isNotEmpty)
                const Icon(Icons.chevron_right, color: AppColors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

class _TimetableSlotSheet extends ConsumerStatefulWidget {
  final Map<String, dynamic>? existingSlot;
  final int defaultDay;

  const _TimetableSlotSheet({
    this.existingSlot,
    required this.defaultDay,
  });

  @override
  ConsumerState<_TimetableSlotSheet> createState() => _TimetableSlotSheetState();
}

class _TimetableSlotSheetState extends ConsumerState<_TimetableSlotSheet> {
  static const _dayLabels = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

  bool _loadingOptions = true;
  bool _saving = false;
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];

  String? _classId;
  String? _subjectId;
  late int _dayOfWeek;
  late TimeOfDay _startTime;
  late TimeOfDay _endTime;
  late final TextEditingController _roomCtrl;
  late final TextEditingController _notesCtrl;

  bool get _isEdit => widget.existingSlot != null;

  TimeOfDay _parseTime(String? raw, TimeOfDay fallback) {
    if (raw == null || raw.isEmpty) return fallback;
    final parts = raw.split(':');
    if (parts.length < 2) return fallback;
    final h = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    if (h == null || m == null) return fallback;
    return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
  }

  String _formatTime(TimeOfDay t) {
    final hh = t.hour.toString().padLeft(2, '0');
    final mm = t.minute.toString().padLeft(2, '0');
    return '$hh:$mm';
  }

  @override
  void initState() {
    super.initState();
    final slot = widget.existingSlot;
    final classMap = slot?['class'] is Map ? slot!['class'] as Map : null;
    final subjectMap = slot?['subject'] is Map ? slot!['subject'] as Map : null;
    _classId = (slot?['class_id'] ?? classMap?['id']) as String?;
    _subjectId = (slot?['subject_id'] ?? subjectMap?['id']) as String?;
    _dayOfWeek = (slot?['day_of_week'] as num?)?.toInt() ?? widget.defaultDay;
    _startTime = _parseTime(slot?['start_time'] as String?, const TimeOfDay(hour: 18, minute: 0));
    _endTime = _parseTime(slot?['end_time'] as String?, const TimeOfDay(hour: 19, minute: 30));
    _roomCtrl = TextEditingController(text: (slot?['room'] as String?) ?? '');
    _notesCtrl = TextEditingController(text: (slot?['notes'] as String?) ?? '');
    _loadOptions();
  }

  @override
  void dispose() {
    _roomCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadOptions() async {
    final api = ref.read(webApiClientProvider);
    try {
      final results = await Future.wait([
        api.getJson('/api/classes', queryParameters: {'limit': '100'}),
        api.getJson('/api/subjects'),
      ]);
      final rawClasses = results[0]['data'] ?? results[0]['classes'];
      final rawSubjects = results[1]['data'] ?? results[1]['subjects'];
      if (!mounted) return;
      setState(() {
        _classes = rawClasses is List
            ? rawClasses.whereType<Map<String, dynamic>>().toList()
            : const [];
        _subjects = rawSubjects is List
            ? rawSubjects.whereType<Map<String, dynamic>>().toList()
            : const [];
        if (_classId == null && !_isEdit && _classes.isNotEmpty) {
          _classId = _classes.first['id'] as String?;
        }
        _loadingOptions = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingOptions = false);
    }
  }

  Future<void> _submit() async {
    final startMinutes = _startTime.hour * 60 + _startTime.minute;
    final endMinutes = _endTime.hour * 60 + _endTime.minute;
    if (endMinutes <= startMinutes) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Giờ kết thúc phải sau giờ bắt đầu'),
          backgroundColor: AppColors.error,
        ),
      );
      return;
    }

    final isTutoringEdit = _isEdit &&
        widget.existingSlot?['class_id'] == null &&
        widget.existingSlot?['student_id'] != null;

    if (!isTutoringEdit && (_classId == null || _classId!.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Vui lòng chọn lớp học'),
          backgroundColor: AppColors.error,
        ),
      );
      return;
    }

    setState(() => _saving = true);
    final api = ref.read(webApiClientProvider);
    final body = <String, dynamic>{
      if (!isTutoringEdit && _classId != null) 'class_id': _classId,
      if (_subjectId != null && _subjectId!.isNotEmpty) 'subject_id': _subjectId,
      'day_of_week': _dayOfWeek,
      'start_time': _formatTime(_startTime),
      'end_time': _formatTime(_endTime),
      'room': _roomCtrl.text.trim().isNotEmpty ? _roomCtrl.text.trim() : null,
      'notes': _notesCtrl.text.trim().isNotEmpty ? _notesCtrl.text.trim() : null,
    };

    try {
      if (_isEdit) {
        final slotId = widget.existingSlot!['id'] as String;
        await api.putJson('/api/timetable/$slotId', body: body);
      } else {
        await api.postJson('/api/timetable', body: body);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(_isEdit ? 'Đã cập nhật tiết học!' : 'Đã thêm tiết học mới!'),
          backgroundColor: AppColors.success,
        ),
      );
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final classIds = _classes.map((c) => c['id'] as String?).whereType<String>().toSet();
    final subjectIds = _subjects.map((s) => s['id'] as String?).whereType<String>().toSet();
    final safeClassId = (_classId != null && classIds.contains(_classId)) ? _classId : null;
    final safeSubjectId = (_subjectId != null && subjectIds.contains(_subjectId)) ? _subjectId : null;
    final isTutoringEdit = _isEdit &&
        widget.existingSlot?['class_id'] == null &&
        widget.existingSlot?['student_id'] != null;

    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    _isEdit ? 'Chỉnh sửa tiết học' : 'Thêm tiết học mới',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context, false),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (_loadingOptions)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              )
            else ...[
              if (!isTutoringEdit) ...[
                DropdownButtonFormField<String>(
                  initialValue: safeClassId,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Lớp học *',
                    border: OutlineInputBorder(),
                  ),
                  items: _classes
                      .map(
                        (c) => DropdownMenuItem(
                          value: c['id'] as String?,
                          child: Text((c['name'] as String?) ?? 'Lớp học'),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setState(() => _classId = v),
                ),
                const SizedBox(height: 12),
              ],
              DropdownButtonFormField<String>(
                initialValue: safeSubjectId,
                isExpanded: true,
                decoration: const InputDecoration(
                  labelText: 'Môn học (tùy chọn)',
                  border: OutlineInputBorder(),
                ),
                items: [
                  const DropdownMenuItem(value: null, child: Text('-- Không chọn --')),
                  ..._subjects.map(
                    (s) => DropdownMenuItem(
                      value: s['id'] as String?,
                      child: Text((s['name'] as String?) ?? 'Môn học'),
                    ),
                  ),
                ],
                onChanged: (v) => setState(() => _subjectId = v),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<int>(
                initialValue: _dayOfWeek.clamp(0, 6),
                decoration: const InputDecoration(
                  labelText: 'Thứ trong tuần *',
                  border: OutlineInputBorder(),
                ),
                items: List.generate(
                  7,
                  (i) => DropdownMenuItem(value: i, child: Text(_dayLabels[i])),
                ),
                onChanged: (v) {
                  if (v != null) setState(() => _dayOfWeek = v);
                },
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: _startTime,
                        );
                        if (picked != null) setState(() => _startTime = picked);
                      },
                      icon: const Icon(Icons.access_time, size: 18),
                      label: Text('Bắt đầu: ${_formatTime(_startTime)}'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: _endTime,
                        );
                        if (picked != null) setState(() => _endTime = picked);
                      },
                      icon: const Icon(Icons.access_time_filled, size: 18),
                      label: Text('Kết thúc: ${_formatTime(_endTime)}'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _roomCtrl,
                decoration: const InputDecoration(
                  labelText: 'Phòng học',
                  hintText: 'VD: P101 hoặc Linh hoạt',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _notesCtrl,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Ghi chú (tùy chọn)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _saving ? null : _submit,
                  icon: _saving
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.save_outlined),
                  label: Text(_isEdit ? 'Lưu thay đổi' : 'Thêm tiết học'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
