import { canLeaveAttendanceScope, getAttendanceClassId } from '../navigation';

describe('getAttendanceClassId', () => {
  it.each([
    ['classId=class-1', 'class-1'],
    ['class=class-2', 'class-2'],
    ['class_id=class-3', 'class-3'],
  ])('reads supported attendance links from %s', (query, expected) => {
    expect(getAttendanceClassId(new URLSearchParams(query))).toBe(expected);
  });

  it('prefers the canonical classId parameter', () => {
    expect(getAttendanceClassId(new URLSearchParams('classId=current&class=legacy'))).toBe(
      'current'
    );
  });
});

describe('canLeaveAttendanceScope', () => {
  it('does not prompt when there are no pending changes', () => {
    const confirmDiscard = jest.fn(() => false);
    expect(canLeaveAttendanceScope(false, confirmDiscard)).toBe(true);
    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it('uses the confirmation result when changes are pending', () => {
    expect(canLeaveAttendanceScope(true, () => true)).toBe(true);
    expect(canLeaveAttendanceScope(true, () => false)).toBe(false);
  });
});
