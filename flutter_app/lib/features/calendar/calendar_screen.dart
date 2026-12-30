/// Calendar Screen - real attendance calendar synced with Web API for all roles
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:table_calendar/table_calendar.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../../shared/providers/auth_provider.dart';
import '../attendance/attendance_screen.dart';
import '../finance/finance_screen.dart';

/// Selected day provider
final selectedDayProvider = StateProvider<DateTime>((ref) => DateTime.now());

/// Calendar events provider (real /api/calendar events + bounded attendance overlay for students/parents)
final calendarEventsProvider = FutureProvider<Map<DateTime, List<CalendarEvent>>>((ref) async {
  final profile = ref.watch(authNotifierProvider).value;
  if (profile == null) return {};

  final Map<DateTime, List<CalendarEvent>> events = {};

  // 1. Fetch real center calendar events (holidays, exams, center events)
  try {
    final api = ref.read(webApiClientProvider);
    final res = await api.getJson('/api/calendar', queryParameters: {'all': 'true'});
    final data = (res['data'] as Map<String, dynamic>?) ?? const {};
    final rawEvents = (data['events'] as List? ?? const []).whereType<Map<String, dynamic>>();

    for (final ev in rawEvents) {
      final startRaw = (ev['start_date'] ?? '').toString();
      final start = DateTime.tryParse(startRaw);
      if (start == null) continue;
      final end = DateTime.tryParse((ev['end_date'] ?? startRaw).toString()) ?? start;
      final evTypeStr = (ev['event_type'] ?? '').toString().toLowerCase();
      final mappedType = evTypeStr.contains('holiday')
          ? EventType.holiday
          : (evTypeStr.contains('exam') || evTypeStr.contains('test')
              ? EventType.exam
              : EventType.holiday);
      final title = (ev['title'] ?? 'Sự kiện trung tâm').toString();
      final desc = [
        if ((ev['start_time']?.toString() ?? '').isNotEmpty) ev['start_time'].toString().substring(0, 5),
        if ((ev['description']?.toString() ?? '').isNotEmpty) ev['description'].toString(),
      ].join(' • ');

      var day = DateTime(start.year, start.month, start.day);
      final lastDay = DateTime(end.year, end.month, end.day);
      var guard = 0;
      while (!day.isAfter(lastDay) && guard < 31) {
        events.putIfAbsent(day, () => []).add(
              CalendarEvent(
                type: mappedType,
                label: title,
                description: desc.isNotEmpty ? desc : null,
              ),
            );
        day = day.add(const Duration(days: 1));
        guard += 1;
      }
    }
  } catch (_) {}

  // 2. Overlay personal attendance history for Students and Parents (bounded +/- 60 days)
  if (profile.isStudent || profile.isParent) {
    final repo = ref.watch(attendanceRepositoryProvider);
    String? studentId;

    if (profile.isStudent) {
      studentId = profile.id;
    } else if (profile.isParent) {
      final children = await ref.watch(parentChildrenProvider.future);
      if (children.isEmpty) return events;
      final selectedId = ref.watch(selectedChildIdProvider);
      studentId = children.any((c) => c.studentId == selectedId)
          ? selectedId!
          : children.first.studentId;
    }

    final now = DateTime.now();
    final dateFrom = DateFormat('yyyy-MM-dd').format(now.subtract(const Duration(days: 60)));
    final dateTo = DateFormat('yyyy-MM-dd').format(now.add(const Duration(days: 7)));

    try {
      final result = await repo.getAttendanceRecords(
        studentId: studentId,
        dateFrom: dateFrom,
        dateTo: dateTo,
        limit: 100,
      );

      for (final record in result.records) {
        final date = DateTime.tryParse(record.date);
        if (date == null) continue;
        final normalizedDate = DateTime(date.year, date.month, date.day);

        events.putIfAbsent(normalizedDate, () => []).add(
              CalendarEvent(
                type: _mapStatusToEventType(record.status),
                label: record.status.labelVi,
                description: [
                  if (record.className != null) record.className!,
                  if (record.notes != null && record.notes!.isNotEmpty) record.notes!,
                ].join(' • '),
                classId: record.classId,
              ),
            );
      }
    } catch (_) {}
  }

  return events;
});

EventType _mapStatusToEventType(AttendanceStatus status) {
  switch (status) {
    case AttendanceStatus.present:
      return EventType.present;
    case AttendanceStatus.absent:
      return EventType.absent;
    case AttendanceStatus.late:
      return EventType.late;
    case AttendanceStatus.excused:
      return EventType.excused;
  }
}

enum EventType { present, absent, late, excused, holiday, exam }

class CalendarEvent {
  final EventType type;
  final String label;
  final String? description;
  final String? classId;

  CalendarEvent({
    required this.type,
    required this.label,
    this.description,
    this.classId,
  });

  Color get color {
    switch (type) {
      case EventType.present:
        return AppColors.present;
      case EventType.absent:
        return AppColors.absent;
      case EventType.late:
        return AppColors.late;
      case EventType.excused:
        return AppColors.excused;
      case EventType.holiday:
        return AppColors.info;
      case EventType.exam:
        return AppColors.error;
    }
  }

  IconData get icon {
    switch (type) {
      case EventType.present:
        return Icons.check_circle;
      case EventType.absent:
        return Icons.cancel;
      case EventType.late:
        return Icons.schedule;
      case EventType.excused:
        return Icons.info;
      case EventType.holiday:
        return Icons.celebration;
      case EventType.exam:
        return Icons.quiz;
    }
  }
}

class CalendarScreen extends ConsumerWidget {
  const CalendarScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    final selectedDay = ref.watch(selectedDayProvider);
    final eventsAsync = ref.watch(calendarEventsProvider);

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Lịch chuyên cần'),
        actions: [
          IconButton(
            icon: const Icon(Icons.today),
            tooltip: 'Hôm nay',
            onPressed: () {
              ref.read(selectedDayProvider.notifier).state = DateTime.now();
            },
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Tải lại',
            onPressed: () => ref.invalidate(calendarEventsProvider),
          ),
        ],
      ),
      body: Column(
        children: [
          if (profile?.isParent == true) const _ParentCalendarChildSelector(),
          eventsAsync.when(
            data: (events) => _CalendarWidget(
              selectedDay: selectedDay,
              events: events,
              onDaySelected: (day) => ref.read(selectedDayProvider.notifier).state = day,
            ),
            loading: () => const SizedBox(
              height: 320,
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (e, _) => Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  Text('Không thể tải dữ liệu lịch: $e', textAlign: TextAlign.center),
                  const SizedBox(height: 8),
                  OutlinedButton(
                    onPressed: () => ref.invalidate(calendarEventsProvider),
                    child: const Text('Thử lại'),
                  ),
                ],
              ),
            ),
          ),
          Divider(height: 1, color: context.borderSubtle),
          Expanded(
            child: _DayEventsPanel(
              selectedDay: selectedDay,
              eventsAsync: eventsAsync,
            ),
          ),
        ],
      ),
    );
  }
}

class _ParentCalendarChildSelector extends ConsumerWidget {
  const _ParentCalendarChildSelector();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final children = ref.watch(parentChildrenProvider).value ?? const [];
    final selectedId = ref.watch(selectedChildIdProvider);
    if (children.length <= 1) return const SizedBox.shrink();

    final activeId = children.any((c) => c.studentId == selectedId)
        ? selectedId!
        : children.first.studentId;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
      child: Row(
        children: children.map((child) {
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(child.fullName),
              selected: child.studentId == activeId,
              onSelected: (_) {
                ref.read(selectedChildIdProvider.notifier).state = child.studentId;
                ref.invalidate(calendarEventsProvider);
              },
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _CalendarWidget extends StatelessWidget {
  final DateTime selectedDay;
  final Map<DateTime, List<CalendarEvent>> events;
  final ValueChanged<DateTime> onDaySelected;

  const _CalendarWidget({
    required this.selectedDay,
    required this.events,
    required this.onDaySelected,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      color: context.surfaceCard,
      child: TableCalendar(
        locale: 'vi',
        firstDay: DateTime.now().subtract(const Duration(days: 365)),
        lastDay: DateTime.now().add(const Duration(days: 365)),
        focusedDay: selectedDay,
        selectedDayPredicate: (day) => isSameDay(day, selectedDay),
        onDaySelected: (selected, focused) => onDaySelected(selected),
        calendarFormat: CalendarFormat.month,
        startingDayOfWeek: StartingDayOfWeek.monday,
        headerStyle: const HeaderStyle(
          formatButtonVisible: false,
          titleCentered: true,
          titleTextStyle: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
        ),
        calendarStyle: CalendarStyle(
          todayDecoration: BoxDecoration(
            color: AppColors.primary.withAlpha(50),
            shape: BoxShape.circle,
          ),
          selectedDecoration: const BoxDecoration(
            color: AppColors.primary,
            shape: BoxShape.circle,
          ),
          markerDecoration: const BoxDecoration(
            color: AppColors.success,
            shape: BoxShape.circle,
          ),
        ),
        eventLoader: (day) {
          final normalizedDay = DateTime(day.year, day.month, day.day);
          return events[normalizedDay] ?? [];
        },
        calendarBuilders: CalendarBuilders(
          markerBuilder: (context, date, eventsList) {
            if (eventsList.isEmpty) return null;
            return Positioned(
              bottom: 2,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: eventsList.take(3).map((e) {
                  final ev = e as CalendarEvent;
                  return Container(
                    width: 6,
                    height: 6,
                    margin: const EdgeInsets.symmetric(horizontal: 1),
                    decoration: BoxDecoration(
                      color: ev.color,
                      shape: BoxShape.circle,
                    ),
                  );
                }).toList(),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _DayEventsPanel extends StatelessWidget {
  final DateTime selectedDay;
  final AsyncValue<Map<DateTime, List<CalendarEvent>>> eventsAsync;

  const _DayEventsPanel({
    required this.selectedDay,
    required this.eventsAsync,
  });

  @override
  Widget build(BuildContext context) {
    final normalizedDay = DateTime(selectedDay.year, selectedDay.month, selectedDay.day);
    final dayEvents = eventsAsync.value?[normalizedDay] ?? [];

    return Container(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            DateFormat('EEEE, d MMMM y', 'vi').format(selectedDay),
            style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 16,
              color: context.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          if (dayEvents.isEmpty)
            Expanded(
              child: Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Icon(Icons.event_available, size: 48, color: AppColors.textMuted),
                    const SizedBox(height: 8),
                    Text(
                      'Không có dữ liệu điểm danh trong ngày này',
                      style: TextStyle(color: context.textSecondary),
                    ),
                  ],
                ),
              ),
            )
          else
            Expanded(
              child: ListView.builder(
                itemCount: dayEvents.length,
                itemBuilder: (context, index) {
                  final event = dayEvents[index];
                  return Card(
                    color: context.surfaceCard,
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: event.color.withAlpha(30),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Icon(event.icon, color: event.color),
                      ),
                      title: Text(
                        event.label,
                        style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary),
                      ),
                      subtitle: event.description != null && event.description!.isNotEmpty
                          ? Text(event.description!, style: TextStyle(color: context.textSecondary, fontSize: 12))
                          : null,
                      trailing: event.classId != null ? const Icon(Icons.chevron_right, size: 20) : null,
                      onTap: event.classId != null
                          ? () => context.push('/classes/${event.classId!}')
                          : null,
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}
