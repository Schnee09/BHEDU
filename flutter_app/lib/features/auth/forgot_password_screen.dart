/// Forgot Password Screen — connected to Web API /api/auth/request-password-reset
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _identifierController = TextEditingController();
  bool _isLoading = false;
  bool _isSuccess = false;
  String? _responseMessage;
  String? _error;

  @override
  void dispose() {
    _identifierController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(backgroundColor: Colors.transparent, elevation: 0),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: _isSuccess ? _buildSuccessView() : _buildRequestView(),
          ),
        ),
      ),
    );
  }

  Widget _buildRequestView() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.lock_reset, size: 64, color: AppColors.primary),
        const SizedBox(height: 24),
        Text(
          'Quên mật khẩu?',
          style: Theme.of(
            context,
          ).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        Text(
          'Nhập Email, Số điện thoại hoặc Mã học sinh để nhận hướng dẫn đặt lại mật khẩu.',
          style: TextStyle(color: context.textSecondary),
        ),
        const SizedBox(height: 24),
        TextField(
          controller: _identifierController,
          decoration: const InputDecoration(
            labelText: 'Email, SĐT hoặc Mã học sinh',
            hintText: 'VD: 0901234567 hoặc HS20260124',
            prefixIcon: Icon(Icons.person_outline),
          ),
          onSubmitted: (_) => _handleResetRequest(),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Text(
            _error!,
            style: const TextStyle(color: AppColors.error, fontSize: 13),
          ),
        ],
        const SizedBox(height: 24),
        SizedBox(
          width: double.infinity,
          height: 50,
          child: ElevatedButton(
            onPressed: _isLoading ? null : _handleResetRequest,
            child: _isLoading
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Gửi yêu cầu'),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          'Lưu ý: Nếu tài khoản chỉ đăng ký bằng SĐT (chưa có email cá nhân), vui lòng liên hệ lễ tân / Zalo trung tâm để được cấp mật khẩu tạm mới.',
          style: TextStyle(color: context.textSecondary, fontSize: 12),
        ),
      ],
    );
  }

  Widget _buildSuccessView() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppColors.success.withAlpha(40),
            shape: BoxShape.circle,
          ),
          child: const Icon(Icons.check, size: 48, color: AppColors.success),
        ),
        const SizedBox(height: 24),
        Text(
          'Đã tiếp nhận yêu cầu',
          style: Theme.of(
            context,
          ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        Text(
          _responseMessage ??
              'Nếu tài khoản có email hợp lệ, hướng dẫn đặt lại mật khẩu đã được gửi. Nếu không nhận được email, vui lòng liên hệ trung tâm.',
          textAlign: TextAlign.center,
          style: TextStyle(color: context.textSecondary),
        ),
        const SizedBox(height: 32),
        SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Quay lại Đăng nhập'),
          ),
        ),
      ],
    );
  }

  Future<void> _handleResetRequest() async {
    final identifier = _identifierController.text.trim();
    if (identifier.length < 3) {
      setState(() => _error = 'Vui lòng nhập Email, SĐT hoặc Mã học sinh hợp lệ.');
      return;
    }

    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final res = await ref
          .read(webApiClientProvider)
          .postJson(
            '/api/auth/request-password-reset',
            body: {'identifier': identifier},
          );
      if (!mounted) return;
      final nestedData = res['data'];
      final serverMessage =
          nestedData is Map ? (nestedData['message'] as String?) : null;
      setState(() {
        _isSuccess = true;
        _responseMessage = (serverMessage ?? (res['message'] as String?))?.trim();
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Không thể gửi yêu cầu: $e');
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }
}
