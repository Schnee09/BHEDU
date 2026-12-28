/// BH-EDU Mobile App - Main Entry Point
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:timeago/timeago.dart' as timeago;
import 'config/supabase_config.dart';
import 'core/services/cache_service.dart';
import 'core/services/push_registration_service.dart';
import 'app/app.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  
  // Set preferred orientations
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
  ]);
  
  // Set system UI style - Adaptive Warm Light default
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
      systemNavigationBarColor: Color(0xFFFAF9F6),
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
  );
  
  // Initialize cache service
  await CacheService.init();
  
  // Initialize Vietnamese locale for intl & timeago
  await initializeDateFormatting('vi');
  timeago.setLocaleMessages('vi', timeago.ViMessages());
  timeago.setDefaultLocale('vi');
  
  // Initialize Supabase
  await initSupabase();

  // Initialize Firebase Cloud Messaging if native config files are present
  await initFirebaseIfAvailable();

  // Run app with Riverpod
  runApp(
    const ProviderScope(
      child: BHEduApp(),
    ),
  );
}
