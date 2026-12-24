import {
  ROLE_GUIDES,
  ROLE_GUIDE_ORDER,
  resolveGuideRole,
  canBrowseAllGuides,
} from '@/lib/help/roleGuides';

describe('roleGuides', () => {
  it('maps system roles to the right guide section', () => {
    expect(resolveGuideRole('super_admin')).toBe('owner');
    expect(resolveGuideRole('admin')).toBe('owner');
    expect(resolveGuideRole('owner')).toBe('owner');
    expect(resolveGuideRole('staff')).toBe('staff');
    expect(resolveGuideRole('teacher')).toBe('teacher');
    expect(resolveGuideRole('tutor')).toBe('teacher');
    expect(resolveGuideRole('parent')).toBe('parent');
    expect(resolveGuideRole('student')).toBe('student');
    expect(resolveGuideRole(undefined)).toBe('student');
  });

  it('allows only management and staff roles to browse all role guides', () => {
    expect(canBrowseAllGuides('super_admin')).toBe(true);
    expect(canBrowseAllGuides('admin')).toBe(true);
    expect(canBrowseAllGuides('owner')).toBe(true);
    expect(canBrowseAllGuides('staff')).toBe(true);
    expect(canBrowseAllGuides('teacher')).toBe(false);
    expect(canBrowseAllGuides('parent')).toBe(false);
    expect(canBrowseAllGuides('student')).toBe(false);
  });

  it('provides valid steps, FAQs, and follows BH-EDU terminology conventions', () => {
    const forbiddenTerms = [/học viên/i, /phụ đạo/i, /lễ tân 360/i];

    for (const key of ROLE_GUIDE_ORDER) {
      const guide = ROLE_GUIDES[key];
      expect(guide.steps.length).toBeGreaterThanOrEqual(4);
      expect(guide.faqs.length).toBeGreaterThanOrEqual(2);

      for (const step of guide.steps) {
        expect(step.href.startsWith('/dashboard')).toBe(true);
        expect(step.title.trim().length).toBeGreaterThan(0);
        expect(step.description.trim().length).toBeGreaterThan(0);
      }

      const fullText = JSON.stringify(guide);
      for (const pattern of forbiddenTerms) {
        expect(fullText).not.toMatch(pattern);
      }
    }
  });
});
