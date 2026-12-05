import { resolveFinanceAcademicYear, resolveFinanceClass } from '@/lib/finance/academicYear';

const years = [
  { id: 'year-old', is_current: false },
  { id: 'year-current', is_current: true },
];

describe('resolveFinanceAcademicYear', () => {
  it('uses a valid user selection', () => {
    expect(resolveFinanceAcademicYear(years, 'year-old')).toBe('year-old');
  });

  it('defaults to the current academic year', () => {
    expect(resolveFinanceAcademicYear(years, '')).toBe('year-current');
  });

  it('falls back safely when a previous selection is no longer available', () => {
    expect(resolveFinanceAcademicYear(years, 'deleted-year')).toBe('year-current');
    expect(resolveFinanceAcademicYear([], 'deleted-year')).toBe('');
  });
});

describe('resolveFinanceClass', () => {
  const classes = [{ id: 'class-1' }, { id: 'class-2' }];

  it('keeps a valid selection and otherwise uses the first available class', () => {
    expect(resolveFinanceClass(classes, 'class-2')).toBe('class-2');
    expect(resolveFinanceClass(classes, 'deleted-class')).toBe('class-1');
    expect(resolveFinanceClass([], 'deleted-class')).toBe('');
  });
});
