/**
 * Admin Individual Assignment API
 * GET /api/admin/assignments/[id] - Get assignment details with submissions
 * PATCH /api/admin/assignments/[id] - Update assignment
 * DELETE /api/admin/assignments/[id] - Delete assignment
 */

import { NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';

type AssignmentGrade = {
  deleted_at?: string | null;
  graded_at?: string | null;
  score?: number | null;
  [key: string]: unknown;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'grades.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);
    const { id } = await context.params;

    // Get assignment with full details
    const { data: assignment, error: assignmentError } = await supabase
      .from('assignments')
      .select(
        `
        *,
        class:classes!assignments_class_id_fkey(
          id,
          name,
          code,
          grade_level,
          academic_year:academic_years(
            id,
            name,
            status
          ),
          teacher:profiles!classes_teacher_id_fkey(
            id,
            first_name,
            last_name,
            email
          )
        ),
        category:assignment_categories(
          id,
          name,
          weight
        ),
        grades:grades!grades_assignment_id_fkey(
          id,
          score,
          points_earned,
          graded_at,
          deleted_at,
          student:profiles!grades_student_id_fkey(
            id,
            full_name,
            email
          )
        )
      `
      )
      .eq('id', id)
      .single();

    if (assignmentError || !assignment) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    // Calculate statistics
    const grades = ((assignment.grades || []) as AssignmentGrade[]).filter(
      (grade) => !grade.deleted_at
    );
    const totalSubmissions = grades.length;
    const gradedSubmissions = grades.filter((grade) => grade.graded_at).length;
    const averageScore =
      grades.length > 0
        ? grades.reduce((sum, grade) => sum + (grade.score || 0), 0) / grades.length
        : 0;

    return NextResponse.json({
      success: true,
      assignment: {
        ...assignment,
        grades,
        statistics: {
          total_submissions: totalSubmissions,
          graded_submissions: gradedSubmissions,
          pending_submissions: totalSubmissions - gradedSubmissions,
          average_score: averageScore,
          total_points: assignment.max_points,
        },
      },
    });
  } catch (error) {
    console.error('Error in GET /api/admin/assignments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'grades.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);
    const { id } = await context.params;
    const body = await request.json();

    // Verify assignment exists
    const { data: existingAssignment, error: fetchError } = await supabase
      .from('assignments')
      .select('id, class_id, max_points')
      .eq('id', id)
      .single();

    if (fetchError || !existingAssignment) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    // Allowed fields to update
    const allowedFields = [
      'title',
      'description',
      'max_points',
      'due_date',
      'published',
      'category_id',
      'class_id',
    ];

    const updates: Record<string, unknown> = {};
    if (body.total_points !== undefined) {
      updates.max_points = body.total_points;
    }
    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates[field] = body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    if (
      updates.max_points !== undefined &&
      (typeof updates.max_points !== 'number' ||
        !Number.isFinite(updates.max_points) ||
        updates.max_points <= 0)
    ) {
      return NextResponse.json(
        { error: 'total_points must be a number greater than 0' },
        { status: 400 }
      );
    }

    if (updates.title !== undefined && String(updates.title).trim().length === 0) {
      return NextResponse.json({ error: 'title cannot be empty' }, { status: 400 });
    }

    // If class_id is being changed, verify it exists
    const isChangingClass =
      typeof updates.class_id === 'string' && updates.class_id !== existingAssignment.class_id;
    const isChangingPointScale =
      typeof updates.max_points === 'number' &&
      updates.max_points !== Number(existingAssignment.max_points);
    if (isChangingClass) {
      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id')
        .eq('id', updates.class_id as string)
        .single();

      if (classError || !classData) {
        return NextResponse.json({ error: 'Class not found' }, { status: 404 });
      }
    }

    if (isChangingClass || isChangingPointScale) {
      const { count: activeGradesCount, error: gradesError } = await supabase
        .from('grades')
        .select('id', { count: 'exact', head: true })
        .eq('assignment_id', id)
        .is('deleted_at', null);
      if (gradesError) {
        return NextResponse.json({ error: 'Failed to verify assignment grades' }, { status: 500 });
      }
      if (activeGradesCount && activeGradesCount > 0) {
        return NextResponse.json(
          {
            error: isChangingClass
              ? 'Cannot move an assignment that already has grades'
              : 'Cannot change the point scale of an assignment that already has grades',
          },
          { status: 409 }
        );
      }
    }

    // If category_id is being changed, verify it exists
    if (updates.category_id) {
      const { data: categoryData, error: categoryError } = await supabase
        .from('assignment_categories')
        .select('id')
        .eq('id', updates.category_id as string)
        .eq('class_id', (updates.class_id as string) || existingAssignment.class_id)
        .single();

      if (categoryError || !categoryData) {
        return NextResponse.json({ error: 'Category not found' }, { status: 404 });
      }
    }

    // Update assignment
    const { data: updatedAssignment, error: updateError } = await supabase
      .from('assignments')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating assignment:', updateError);
      return NextResponse.json({ error: 'Failed to update assignment' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      assignment: {
        ...updatedAssignment,
        total_points: updatedAssignment.max_points,
      },
    });
  } catch (error) {
    console.error('Error in PATCH /api/admin/assignments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'grades.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);
    const { id } = await context.params;

    // Check if assignment exists
    const { data: assignment, error: fetchError } = await supabase
      .from('assignments')
      .select('id, title')
      .eq('id', id)
      .single();

    if (fetchError) {
      if (fetchError.code === 'PGRST116') {
        return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
      }
      console.error('Error fetching assignment for deletion:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch assignment' }, { status: 500 });
    }
    if (!assignment) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    // Check if there are any grades
    const { count: gradesCount, error: gradesError } = await supabase
      .from('grades')
      .select('id', { count: 'exact', head: true })
      .eq('assignment_id', id)
      .is('deleted_at', null);

    if (gradesError) {
      console.error('Error checking assignment grades:', gradesError);
      return NextResponse.json({ error: 'Failed to verify assignment grades' }, { status: 500 });
    }
    if (gradesCount && gradesCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete assignment with ${gradesCount} grade(s). Consider unpublishing instead.`,
        },
        { status: 409 }
      );
    }

    // Delete the assignment
    const { data: deletedAssignment, error: deleteError } = await supabase
      .from('assignments')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (deleteError) {
      console.error('Error deleting assignment:', deleteError);
      return NextResponse.json({ error: 'Failed to delete assignment' }, { status: 500 });
    }
    if (!deletedAssignment) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: `Assignment "${assignment.title}" deleted successfully`,
    });
  } catch (error) {
    console.error('Error in DELETE /api/admin/assignments/[id]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
