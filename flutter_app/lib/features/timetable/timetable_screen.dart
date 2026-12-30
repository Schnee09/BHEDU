/// Timetable Screen - Real weekly schedule from Web API (/api/timetable/my & /api/timetable/all)
/// Note: BH-EDU uses day_of_week: 0 = Thứ 2 (Monday) .. 6 = Chủ nhật (Sunday)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/providers/customization_provider.dart';
import '../../core/services/cache_service.dart';
import '../../core/services/web_api_client.dart';
import '../../shared/providers/auth_provider.dart';
import '../../shared/widgets/glass_container.dart';

/// Current week offset provider (0 = this week)
final weekOffsetProvider = StateProvider<int>((ref) => 0);

/// Selected day index (0 = Mon .. 6 = Sun)
final selectedTimetableDayProvider = StateProvider<int>((ref) => DateTime.now().weekday - 1);

/// Whether management views all center slots vs personal slots
final timetableViewAllProvider = StateProvider<bool>((ref) => false);

String _mondayOfWeek(int weekOffset) {
  final now = DateTime.now();
  final monday = DateTime(now.year, now.month, now.day).subtract(Duration(days: now.weekday - 1));
  final target = monday.add(Duration(days: weekOffset * 7));
  return DateFormat('yyyy-MM-dd').format(target);
}

final timetableSlotsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final weekOffset = ref.watch(weekOffsetProvider);
  final viewAll = ref.watch(timetableViewAllProvider);
  final profile = ref.watch(authNotifierProvider).value;
  final weekStart = _mondayOfWeek(weekOffset);
  final api = ref.watch(webApiClientProvider);

  final canViewAll = profile?.isManagement == true;
  final scope = (canViewAll && viewAll) ? 'all' : 'my';
  final endpoint = scope == 'all' ? '/api/timetable/all' : '/api/timetable/my';
  final cacheKey = '${CacheKeys.timetable}_${weekStart}_$scope';

  try {
    final json = await api.getJson(endpoint, queryParameters: {'week_start_date': weekStart});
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

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final weekOffset = ref.watch(weekOffsetProvider);
    final selectedDay = ref.watch(selectedTimetableDayProvider);
    final viewAll = ref.watch(timetableViewAllProvider);
    final profile = ref.watch(authNotifierProvider).value;
    final isManagement = profile?.isManagement == true;
    final slotsAsync = ref.watch(timetableSlotsProvider);
    final weekDates = _getWeekDates(weekOffset);
    final todayIndex = DateTime.now().weekday - 1;
    final palette = ref.watch(accentColorProvider);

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
                    final daySlots = allSlots.where((s) => (s['day_of_week'] as num?)?.toInt() == selectedDay).toList()
                      ..sort(
                        (a, b) => (a['start_time'] as String? ?? '').compareTo(b['start_time'] as String? ?? ''),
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
                      padding: const EdgeInsets.all(16),
                      itemCount: daySlots.length,
                      itemBuilder: (context, index) => _ScheduleCard(slot: daySlots[index], index: index),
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

  const _ScheduleCard({required this.slot, required this.index});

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
                          child: Text(room, style: TextStyle(color: context.textSecondary, fontSize: 12), overflow: TextOverflow.ellipsis),
                        ),
                        if (teacherName != null) ...[
                          const SizedBox(width: 10),
                          const Icon(Icons.person, size: 14, color: AppColors.textMuted),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(teacherName, style: TextStyle(color: context.textSecondary, fontSize: 12), overflow: TextOverflow.ellipsis),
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
                  ],
                ),
              ),
              if (classId != null && classId.isNotEmpty)
                const Icon(Icons.chevron_right, color: AppColors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}
