import { getUserInitials } from '../names';

describe('getUserInitials', () => {
  it('computes surname + given name initials for Vietnamese names', () => {
    expect(getUserInitials({ full_name: 'Trương Ngọc Anh Thư' })).toBe('TT');
    expect(getUserInitials({ full_name: 'Nguyễn Văn Nam' })).toBe('NN');
    expect(getUserInitials({ first_name: 'Thư', last_name: 'Trương Ngọc Anh' })).toBe('TT');
  });

  it('handles single-word names and empty profiles', () => {
    expect(getUserInitials({ full_name: 'Thư' })).toBe('TH');
    expect(getUserInitials(null)).toBe('U');
    expect(getUserInitials({})).toBe('U');
  });

  it('ignores leading bracketed or parenthesized tags', () => {
    expect(getUserInitials({ full_name: '[TEST] Học sinh QA' })).toBe('HQ');
    expect(getUserInitials({ first_name: 'Quản trị', last_name: '[TEST]' })).toBe('QU');
    expect(getUserInitials({ full_name: '(Demo) Nguyễn An' })).toBe('NA');
  });
});
