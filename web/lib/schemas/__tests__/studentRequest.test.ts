import {
  createStudentRequestSchema,
  reviewStudentRequestSchema,
  studentRequestQuerySchema,
} from '@/lib/schemas/requests/studentRequest';

const validRequest = {
  student_id: '11111111-1111-4111-8111-111111111111',
  request_type: 'leave_absence' as const,
  request_date: '2026-12-04',
  reason: 'Xin nghỉ vì bị ốm',
};

describe('student request schemas', () => {
  it('accepts a valid request', () => {
    expect(createStudentRequestSchema.parse(validRequest)).toMatchObject(validRequest);
  });

  it.each([
    { ...validRequest, request_date: '2026-02-30' },
    { ...validRequest, end_date: '2026-12-03' },
    { ...validRequest, reason: 'a'.repeat(2_001) },
    { ...validRequest, metadata: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [i, i])) },
  ])('rejects invalid request data', (request) => {
    expect(createStudentRequestSchema.safeParse(request).success).toBe(false);
  });

  it('bounds reviewer notes', () => {
    expect(
      reviewStudentRequestSchema.safeParse({
        status: 'approved',
        reviewer_note: 'a'.repeat(2_001),
      }).success
    ).toBe(false);
  });

  it('coerces valid request list pagination', () => {
    expect(studentRequestQuerySchema.parse({ limit: '25', offset: '50' })).toMatchObject({
      limit: 25,
      offset: 50,
    });
  });

  it.each([
    { limit: '0' },
    { limit: '101' },
    { offset: '-1' },
    { status: 'unknown' },
    { request_type: 'unknown' },
    { class_id: 'not-a-uuid' },
  ])('rejects invalid request list filters', (query) => {
    expect(studentRequestQuerySchema.safeParse(query).success).toBe(false);
  });
});
