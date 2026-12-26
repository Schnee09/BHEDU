/// App Router with GoRouter
library;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../config/theme.dart';
import '../core/constants/app_constants.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/forgot_password_screen.dart';
import '../features/finance/finance_screen.dart';
// import '../features/search/search_screen.dart'; // Unused
import '../features/admin/announcements_screen.dart';
import '../features/admin/audit_logs_screen.dart';
import '../features/admin/parent_links_screen.dart';
import '../features/admin/users_management_screen.dart';
import '../features/attendance/attendance_screen.dart';
import '../features/attendance/attendance_marking_screen.dart';
import '../features/attendance/qr_scanner_screen.dart';
import '../features/calendar/calendar_screen.dart';
import '../features/classes/classes_screen.dart';
import '../features/classes/class_detail_screen.dart';
import '../features/dashboard/dashboard_screen.dart';
import '../features/enrollments/enrollments_screen.dart';
import '../features/grades/grades_screen.dart';
import '../features/grades/grade_entry_screen.dart';
import '../features/help/help_guide_screen.dart';
import '../features/notifications/notifications_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/reception/reception_screen.dart';
import '../features/reports/reports_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/students/monthly_slip_screen.dart';
import '../features/students/students_screen.dart';
import '../features/students/student_detail_screen.dart';
import '../features/timetable/timetable_screen.dart';
import '../features/tutoring/tutoring_screen.dart';
import '../shared/providers/auth_provider.dart';

final _shellNavigatorKey = GlobalKey<NavigatorState>();

/// Router provider
final routerProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authNotifierProvider);

  return GoRouter(
    initialLocation: '/login',
    debugLogDiagnostics: kDebugMode,
    redirect: (context, state) {
      final isLoggedIn = authState.value != null;
      final isLoggingIn = state.matchedLocation == '/login';

      // If not logged in, redirect to login
      if (!isLoggedIn && !isLoggingIn) {
        return '/login';
      }

      // If logged in but on login page, redirect to dashboard
      if (isLoggedIn && isLoggingIn) {
        return '/dashboard';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        name: 'login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/forgot-password',
        name: 'forgot-password',
        builder: (context, state) => const ForgotPasswordScreen(),
      ),

      // Dashboard shell with bottom navigation
      ShellRoute(
        navigatorKey: _shellNavigatorKey,
        builder: (context, state, child) => DashboardShell(child: child),
        routes: [
          GoRoute(
            path: '/dashboard',
            name: 'dashboard',
            builder: (context, state) => const DashboardScreen(),
          ),
          GoRoute(
            path: '/attendance',
            name: 'attendance',
            builder: (context, state) => const AttendanceScreen(),
          ),
          GoRoute(
            path: '/grades',
            name: 'grades',
            builder: (context, state) => const GradesScreen(),
          ),
          GoRoute(
            path: '/students',
            name: 'students',
            builder: (context, state) => const StudentsScreen(),
            routes: [
              GoRoute(
                path: ':id',
                name: 'student-detail',
                builder: (context, state) =>
                    StudentDetailScreen(studentId: state.pathParameters['id']!),
                routes: [
                  GoRoute(
                    path: 'monthly-report',
                    name: 'student-monthly-report',
                    builder: (context, state) =>
                        MonthlySlipScreen(studentId: state.pathParameters['id']!),
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/classes',
            name: 'classes',
            builder: (context, state) => const ClassesScreen(),
            routes: [
              GoRoute(
                path: ':id',
                name: 'class-detail',
                builder: (context, state) =>
                    ClassDetailScreen(classId: state.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/timetable',
            name: 'timetable',
            builder: (context, state) => const TimetableScreen(),
          ),
          GoRoute(
            path: '/qr-scanner',
            name: 'qr-scanner',
            builder: (context, state) =>
                QRScannerScreen(classId: state.uri.queryParameters['classId']),
          ),
          GoRoute(
            path: '/attendance-marking',
            name: 'attendance-marking',
            builder: (context, state) => AttendanceMarkingScreen(
              classId: state.uri.queryParameters['classId'] ?? '',
              className: state.uri.queryParameters['className'] ?? 'Class',
            ),
          ),
          GoRoute(
            path: '/grade-entry',
            name: 'grade-entry',
            builder: (context, state) => GradeEntryScreen(
              classId: state.uri.queryParameters['classId'] ?? '',
              className: state.uri.queryParameters['className'] ?? 'Class',
              subjectId: state.uri.queryParameters['subjectId'],
            ),
          ),
          GoRoute(
            path: '/finance',
            name: 'finance',
            builder: (context, state) => const FinanceScreen(),
          ),
          GoRoute(
            path: '/reception',
            name: 'reception',
            builder: (context, state) => const ReceptionScreen(),
          ),
          GoRoute(
            path: '/enrollments',
            name: 'enrollments',
            builder: (context, state) => const EnrollmentsScreen(),
          ),
          GoRoute(
            path: '/tutoring',
            name: 'tutoring',
            builder: (context, state) => const TutoringScreen(),
          ),
          GoRoute(
            path: '/users',
            name: 'users',
            builder: (context, state) => const UsersManagementScreen(),
          ),
          GoRoute(
            path: '/parent-links',
            name: 'parent-links',
            builder: (context, state) => const ParentLinksScreen(),
          ),
          GoRoute(
            path: '/announcements',
            name: 'announcements',
            builder: (context, state) => const AnnouncementsScreen(),
          ),
          GoRoute(
            path: '/audit',
            name: 'audit',
            builder: (context, state) => const AuditLogsScreen(),
          ),
          GoRoute(
            path: '/help',
            name: 'help',
            builder: (context, state) => const HelpGuideScreen(),
          ),
          GoRoute(
            path: '/notifications',
            name: 'notifications',
            builder: (context, state) => const NotificationsScreen(),
          ),
          GoRoute(
            path: '/calendar',
            name: 'calendar',
            builder: (context, state) => const CalendarScreen(),
          ),
          GoRoute(
            path: '/reports',
            name: 'reports',
            builder: (context, state) => const ReportsScreen(),
          ),
          GoRoute(
            path: '/settings',
            name: 'settings',
            builder: (context, state) => const SettingsScreen(),
          ),
          GoRoute(
            path: '/profile',
            name: 'profile',
            builder: (context, state) => const ProfileScreen(),
          ),
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(
      backgroundColor: AppColors.background,
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 64, color: AppColors.error),
            const SizedBox(height: 16),
            Text(
              'Không tìm thấy trang',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            Text(
              state.uri.toString(),
              style: TextStyle(color: AppColors.textSecondary),
            ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: () => context.go('/dashboard'),
              child: const Text('Về Trang chủ'),
            ),
          ],
        ),
      ),
    ),
  );
});

/// Dashboard shell with bottom navigation
class DashboardShell extends ConsumerWidget {
  final Widget child;

  const DashboardShell({super.key, required this.child});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    final navItems = _getNavItems(profile?.role ?? UserRole.student);
    final currentIndex = _calculateSelectedIndex(context, navItems);

    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: currentIndex,
        onDestinationSelected: (index) {
          final item = navItems[index];
          context.goNamed(item.route);
        },
        destinations: navItems
            .map(
              (item) => NavigationDestination(
                icon: Icon(item.icon),
                selectedIcon: Icon(item.selectedIcon),
                label: item.label,
              ),
            )
            .toList(),
      ),
    );
  }

  int _calculateSelectedIndex(BuildContext context, List<_NavItem> navItems) {
    final location = GoRouterState.of(context).matchedLocation;
    final idx = navItems.indexWhere((item) => location.startsWith(item.pathPrefix));
    return idx >= 0 ? idx : 0;
  }

  List<_NavItem> _getNavItems(UserRole role) {
    if (role == UserRole.parent) {
      return [
        _NavItem(
          icon: Icons.dashboard_outlined,
          selectedIcon: Icons.dashboard,
          label: 'Trang chủ',
          route: 'dashboard',
          pathPrefix: '/dashboard',
        ),
        _NavItem(
          icon: Icons.account_balance_wallet_outlined,
          selectedIcon: Icons.account_balance_wallet,
          label: 'Học phí',
          route: 'finance',
          pathPrefix: '/finance',
        ),
        _NavItem(
          icon: Icons.schedule_outlined,
          selectedIcon: Icons.schedule,
          label: 'Lịch học',
          route: 'timetable',
          pathPrefix: '/timetable',
        ),
        _NavItem(
          icon: Icons.person_outlined,
          selectedIcon: Icons.person,
          label: 'Tài khoản',
          route: 'profile',
          pathPrefix: '/profile',
        ),
      ];
    }

    if (role.isManagement) {
      return [
        _NavItem(
          icon: Icons.dashboard_outlined,
          selectedIcon: Icons.dashboard,
          label: 'Trang chủ',
          route: 'dashboard',
          pathPrefix: '/dashboard',
        ),
        _NavItem(
          icon: Icons.people_outlined,
          selectedIcon: Icons.people,
          label: 'Học sinh',
          route: 'students',
          pathPrefix: '/students',
        ),
        _NavItem(
          icon: Icons.class_outlined,
          selectedIcon: Icons.class_,
          label: 'Lớp học',
          route: 'classes',
          pathPrefix: '/classes',
        ),
        _NavItem(
          icon: Icons.account_balance_wallet_outlined,
          selectedIcon: Icons.account_balance_wallet,
          label: 'Học phí',
          route: 'finance',
          pathPrefix: '/finance',
        ),
        _NavItem(
          icon: Icons.person_outlined,
          selectedIcon: Icons.person,
          label: 'Tài khoản',
          route: 'profile',
          pathPrefix: '/profile',
        ),
      ];
    }

    if (role.isTeaching) {
      return [
        _NavItem(
          icon: Icons.dashboard_outlined,
          selectedIcon: Icons.dashboard,
          label: 'Trang chủ',
          route: 'dashboard',
          pathPrefix: '/dashboard',
        ),
        _NavItem(
          icon: Icons.calendar_today_outlined,
          selectedIcon: Icons.calendar_today,
          label: 'Điểm danh',
          route: 'attendance',
          pathPrefix: '/attendance',
        ),
        _NavItem(
          icon: Icons.class_outlined,
          selectedIcon: Icons.class_,
          label: 'Lớp dạy',
          route: 'classes',
          pathPrefix: '/classes',
        ),
        _NavItem(
          icon: Icons.schedule_outlined,
          selectedIcon: Icons.schedule,
          label: 'Lịch dạy',
          route: 'timetable',
          pathPrefix: '/timetable',
        ),
        _NavItem(
          icon: Icons.person_outlined,
          selectedIcon: Icons.person,
          label: 'Tài khoản',
          route: 'profile',
          pathPrefix: '/profile',
        ),
      ];
    }

    // Student
    return [
      _NavItem(
        icon: Icons.dashboard_outlined,
        selectedIcon: Icons.dashboard,
        label: 'Trang chủ',
        route: 'dashboard',
        pathPrefix: '/dashboard',
      ),
      _NavItem(
        icon: Icons.grade_outlined,
        selectedIcon: Icons.grade,
        label: 'Điểm số',
        route: 'grades',
        pathPrefix: '/grades',
      ),
      _NavItem(
        icon: Icons.schedule_outlined,
        selectedIcon: Icons.schedule,
        label: 'Lịch học',
        route: 'timetable',
        pathPrefix: '/timetable',
      ),
      _NavItem(
        icon: Icons.person_outlined,
        selectedIcon: Icons.person,
        label: 'Tài khoản',
        route: 'profile',
        pathPrefix: '/profile',
      ),
    ];
  }
}

class _NavItem {
  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final String route;
  final String pathPrefix;

  _NavItem({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    required this.route,
    required this.pathPrefix,
  });
}

// _PlaceholderScreen removed
