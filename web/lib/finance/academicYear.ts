export interface FinanceAcademicYear {
  id: string;
  is_current: boolean;
}

export interface FinanceClassOption {
  id: string;
}

export function resolveFinanceAcademicYear(
  years: FinanceAcademicYear[],
  selectedYearOverride: string
): string {
  if (selectedYearOverride && years.some((year) => year.id === selectedYearOverride)) {
    return selectedYearOverride;
  }

  return years.find((year) => year.is_current)?.id || years[0]?.id || '';
}

export function resolveFinanceClass(
  classes: FinanceClassOption[],
  selectedClassOverride: string
): string {
  if (selectedClassOverride && classes.some((item) => item.id === selectedClassOverride)) {
    return selectedClassOverride;
  }

  return classes[0]?.id || '';
}
