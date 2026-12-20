export const POSTGREST_PAGE_SIZE = 1000;

export interface PostgrestPageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Fetch every row from a Supabase/PostgREST query by paging with `.range(from, to)`.
 * PostgREST silently caps single responses (commonly at 1,000 rows), so aggregations
 * and full-set ID lookups must page until a short page is returned.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PostgrestPageResult<T>>,
  pageSize: number = POSTGREST_PAGE_SIZE
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new Error('pageSize must be a positive integer');
  }

  const rows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) {
      throw new Error(error.message);
    }

    const page = data || [];
    rows.push(...page);

    if (page.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return rows;
}
