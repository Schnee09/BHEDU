export interface FinanceAcademicYear {
  id: string;
  is_current: boolean;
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
