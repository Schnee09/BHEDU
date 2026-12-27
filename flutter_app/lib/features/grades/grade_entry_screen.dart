/// Grade Entry Screen - Vietnamese Midterm (x2) / Final (x3) entry synced with /api/grades/vietnamese-entry
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../data/repositories/grades_repository.dart';

class GradeEntryScreen extends ConsumerStatefulWidget {
  final String classId;
  final String className;
  final String? subjectId;
  final String? subjectCode;

  const GradeEntryScreen({
    super.key,
    required this.classId,
    required this.className,
    this.subjectId,
    this.subjectCode,
  });

  @override
  ConsumerState<GradeEntryScreen> createState() => _GradeEntryScreenState();
}

class _GradeEntryScreenState extends ConsumerState<GradeEntryScreen> {
  final _repo = GradesRepository();
  List<SubjectOption> _subjects = [];
  String? _selectedSubjectCode;
  String _selectedSemester = 'HK1';
  List<StudentVietnameseGradeRow> _rows = [];
  final Map<String, TextEditingController> _midControllers = {};
  final Map<String, TextEditingController> _finControllers = {};

  bool _loadingSubjects = true;
  bool _loadingRows = false;
  bool _isSaving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _initSubjects();
  }

  @override
  void dispose() {
    _disposeControllers();
    super.dispose();
  }

  void _disposeControllers() {
    for (final c in _midControllers.values) {
      c.dispose();
    }
    for (final c in _finControllers.values) {
      c.dispose();
    }
    _midControllers.clear();
    _finControllers.clear();
  }

  Future<void> _initSubjects() async {
    setState(() {
      _loadingSubjects = true;
      _error = null;
    });
    try {
      final subjects = await _repo.getSubjects();
      String? defaultCode = widget.subjectCode;
      if ((defaultCode == null || defaultCode.isEmpty) && widget.subjectId != null) {
        final match = subjects.where((s) => s.id == widget.subjectId).firstOrNull;
        defaultCode = match?.code;
      }
      if ((defaultCode == null || defaultCode.isEmpty) && subjects.isNotEmpty) {
        defaultCode = subjects.first.code;
      }

      if (!mounted) return;
      setState(() {
        _subjects = subjects;
        _selectedSubjectCode = defaultCode;
        _loadingSubjects = false;
      });
      if (_selectedSubjectCode != null && _selectedSubjectCode!.isNotEmpty) {
        await _loadRows();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Không thể tải danh sách môn học: $e';
        _loadingSubjects = false;
      });
    }
  }

  Future<void> _loadRows() async {
    final code = _selectedSubjectCode;
    if (code == null || code.isEmpty) return;

    setState(() {
      _loadingRows = true;
      _error = null;
    });
    try {
      final rows = await _repo.getVietnameseClassGrades(
        classId: widget.classId,
        subjectCode: code,
        semester: _selectedSemester,
      );
      if (!mounted) return;
      _disposeControllers();
      for (final row in rows) {
        _midControllers[row.studentId] = TextEditingController(
          text: row.midterm != null ? _formatScore(row.midterm!) : '',
        );
        _finControllers[row.studentId] = TextEditingController(
          text: row.finalScore != null ? _formatScore(row.finalScore!) : '',
        );
      }
      setState(() {
        _rows = rows;
        _loadingRows = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loadingRows = false;
      });
    }
  }

  String _formatScore(double value) {
    return value == value.roundToDouble() ? value.toInt().toString() : value.toStringAsFixed(1);
  }

  double? _parseScore(String text) {
    final cleaned = text.trim().replaceAll(',', '.');
    if (cleaned.isEmpty) return null;
    return double.tryParse(cleaned);
  }

  Future<void> _saveGrades() async {
    final code = _selectedSubjectCode;
    if (code == null || code.isEmpty || _rows.isEmpty) return;

    for (final row in _rows) {
      final midText = _midControllers[row.studentId]?.text ?? '';
      final finText = _finControllers[row.studentId]?.text ?? '';
      final mid = _parseScore(midText);
      final fin = _parseScore(finText);
      if (midText.trim().isNotEmpty && (mid == null || mid < 0 || mid > 10)) {
        _showError('Điểm Giữa kỳ của ${row.fullName} phải từ 0 đến 10');
        return;
      }
      if (finText.trim().isNotEmpty && (fin == null || fin < 0 || fin > 10)) {
        _showError('Điểm Cuối kỳ của ${row.fullName} phải từ 0 đến 10');
        return;
      }
      row.midterm = mid;
      row.finalScore = fin;
    }

    setState(() => _isSaving = true);
    try {
      final savedCount = await _repo.saveVietnameseClassGrades(
        classId: widget.classId,
        subjectCode: code,
        semester: _selectedSemester,
        rows: _rows,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Đã lưu điểm thành công ($savedCount bản ghi)!'),
            backgroundColor: AppColors.success,
          ),
        );
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) _showError('Lỗi lưu điểm: $e');
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  void _showError(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(msg), backgroundColor: AppColors.error),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: Text('Nhập điểm - ${widget.className}'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Tải lại',
            onPressed: _loadingSubjects || _loadingRows ? null : _loadRows,
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            color: context.surfaceCard,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    ChoiceChip(
                      label: const Text('Học kỳ 1'),
                      selected: _selectedSemester == 'HK1',
                      onSelected: (_) {
                        if (_selectedSemester != 'HK1') {
                          setState(() => _selectedSemester = 'HK1');
                          _loadRows();
                        }
                      },
                    ),
                    const SizedBox(width: 8),
                    ChoiceChip(
                      label: const Text('Học kỳ 2'),
                      selected: _selectedSemester == 'HK2',
                      onSelected: (_) {
                        if (_selectedSemester != 'HK2') {
                          setState(() => _selectedSemester = 'HK2');
                          _loadRows();
                        }
                      },
                    ),
                    const Spacer(),
                    const Text('Thang điểm 10', style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
                  ],
                ),
                const SizedBox(height: 10),
                if (_subjects.isNotEmpty)
                  DropdownButtonFormField<String>(
                    initialValue: _selectedSubjectCode,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Môn học',
                      isDense: true,
                      border: OutlineInputBorder(),
                    ),
                    items: _subjects
                        .map(
                          (s) => DropdownMenuItem<String>(
                            value: s.code,
                            child: Text('${s.name} (${s.code})'),
                          ),
                        )
                        .toList(),
                    onChanged: (value) {
                      if (value != null && value != _selectedSubjectCode) {
                        setState(() => _selectedSubjectCode = value);
                        _loadRows();
                      }
                    },
                  ),
              ],
            ),
          ),
          Divider(height: 1, color: context.borderSubtle),
          Expanded(
            child: (_loadingSubjects || _loadingRows)
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                              const SizedBox(height: 10),
                              Text(_error!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              ElevatedButton.icon(
                                onPressed: _subjects.isEmpty ? _initSubjects : _loadRows,
                                icon: const Icon(Icons.refresh),
                                label: const Text('Thử lại'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : _rows.isEmpty
                        ? const Center(child: Text('Lớp này hiện chưa có học sinh ghi danh'))
                        : ListView.builder(
                            padding: const EdgeInsets.all(12),
                            itemCount: _rows.length,
                            itemBuilder: (context, index) {
                              final row = _rows[index];
                              final midCtrl = _midControllers[row.studentId]!;
                              final finCtrl = _finControllers[row.studentId]!;
                              final midVal = _parseScore(midCtrl.text);
                              final finVal = _parseScore(finCtrl.text);
                              double? avg;
                              if (midVal != null && finVal != null) {
                                avg = (midVal * 2 + finVal * 3) / 5;
                              } else {
                                avg = midVal ?? finVal;
                              }

                              return Card(
                                color: context.surfaceCard,
                                margin: const EdgeInsets.only(bottom: 10),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                  side: BorderSide(color: context.borderSubtle),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          CircleAvatar(
                                            radius: 17,
                                            backgroundColor: AppColors.primary.withAlpha(24),
                                            child: Text(
                                              row.fullName.isNotEmpty ? row.fullName[0].toUpperCase() : 'H',
                                              style: const TextStyle(color: AppColors.primary, fontWeight: FontWeight.bold),
                                            ),
                                          ),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  row.fullName,
                                                  style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary),
                                                ),
                                                if (row.studentCode != null)
                                                  Text(
                                                    row.studentCode!,
                                                    style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
                                                  ),
                                              ],
                                            ),
                                          ),
                                          Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                            decoration: BoxDecoration(
                                              color: (avg == null
                                                      ? AppColors.textMuted
                                                      : avg >= 8
                                                          ? AppColors.success
                                                          : avg >= 5
                                                              ? AppColors.info
                                                              : AppColors.error)
                                                  .withAlpha(26),
                                              borderRadius: BorderRadius.circular(12),
                                            ),
                                            child: Text(
                                              avg == null ? 'ĐTB: -' : 'ĐTB: ${avg.toStringAsFixed(1)}',
                                              style: TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.bold,
                                                color: avg == null
                                                    ? AppColors.textMuted
                                                    : avg >= 8
                                                        ? AppColors.success
                                                        : avg >= 5
                                                            ? AppColors.info
                                                            : AppColors.error,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 10),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: TextField(
                                              controller: midCtrl,
                                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                              textAlign: TextAlign.center,
                                              decoration: const InputDecoration(
                                                labelText: 'Giữa kỳ (×2)',
                                                isDense: true,
                                                border: OutlineInputBorder(),
                                              ),
                                              onChanged: (_) => setState(() {}),
                                            ),
                                          ),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: TextField(
                                              controller: finCtrl,
                                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                              textAlign: TextAlign.center,
                                              decoration: const InputDecoration(
                                                labelText: 'Cuối kỳ (×3)',
                                                isDense: true,
                                                border: OutlineInputBorder(),
                                              ),
                                              onChanged: (_) => setState(() {}),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: context.surfaceCard,
          border: Border(top: BorderSide(color: context.borderSubtle)),
        ),
        child: SafeArea(
          child: ElevatedButton.icon(
            onPressed: (_isSaving || _rows.isEmpty) ? null : _saveGrades,
            icon: _isSaving
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation(Colors.white),
                    ),
                  )
                : const Icon(Icons.save),
            label: const Text('Lưu bảng điểm'),
            style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          ),
        ),
      ),
    );
  }
}
