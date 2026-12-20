import { apiFetch } from '@/lib/api/client';

const MAX_API_PAGE_SIZE = 100;
const DEFAULT_MAX_PAGES = 50;
const PARALLEL_CHUNK_SIZE = 4;

export interface FetchAllPaginatedOptions<T> {
  pageSize?: number;
  maxPages?: number;
  extractItems?: (json: any) => T[];
}

function defaultExtractItems<T>(json: any): T[] {
  if (Array.isArray(json?.data?.data)) return json.data.data;
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.users)) return json.users;
  if (Array.isArray(json?.students)) return json.students;
  if (Array.isArray(json?.classes)) return json.classes;
  return [];
}

function extractTotalPages(json: any, pageSize: number): number | undefined {
  if (typeof json?.pagination?.totalPages === 'number' && json.pagination.totalPages >= 0) {
    return json.pagination.totalPages;
  }
  if (typeof json?.pagination?.total === 'number' && json.pagination.total >= 0) {
    return Math.ceil(json.pagination.total / pageSize);
  }
  if (typeof json?.total === 'number' && json.total >= 0) {
    return Math.ceil(json.total / pageSize);
  }
  return undefined;
}

function buildPageUrl(baseUrl: string, page: number, limit: number): string {
  const isAbsolute = /^https?:\/\//i.test(baseUrl);
  const url = new URL(baseUrl, isAbsolute ? undefined : 'http://localhost');
  url.searchParams.set('page', String(page));
  url.searchParams.set('limit', String(limit));
  return isAbsolute ? url.toString() : `${url.pathname}${url.search}${url.hash}`;
}

function dedupeById<T>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const id =
      item &&
      typeof item === 'object' &&
      'id' in item &&
      typeof (item as { id: unknown }).id === 'string'
        ? (item as { id: string }).id
        : null;

    if (id !== null) {
      if (seen.has(id)) continue;
      seen.add(id);
    }

    result.push(item);
  }

  return result;
}

/**
 * Fetch all items from a paginated API endpoint while respecting the server's
 * maximum `limit=100` validation constraint.
 */
export async function fetchAllPaginated<T>(
  baseUrl: string,
  options: FetchAllPaginatedOptions<T> = {}
): Promise<T[]> {
  const rawPageSize = options.pageSize ?? MAX_API_PAGE_SIZE;
  const pageSize = Math.max(1, Math.min(MAX_API_PAGE_SIZE, Math.floor(rawPageSize)));
  const maxPages = Math.max(1, Math.floor(options.maxPages ?? DEFAULT_MAX_PAGES));
  const extractItems = options.extractItems ?? defaultExtractItems<T>;

  const firstRes = await apiFetch(buildPageUrl(baseUrl, 1, pageSize));
  if (!firstRes.ok) {
    return [];
  }

  const firstJson = await firstRes.json();
  const collected: T[] = [...extractItems(firstJson)];
  const totalPages = extractTotalPages(firstJson, pageSize);

  if (typeof totalPages === 'number') {
    const targetPages = Math.min(totalPages, maxPages);
    const remainingPages: number[] = [];
    for (let page = 2; page <= targetPages; page++) {
      remainingPages.push(page);
    }

    for (let i = 0; i < remainingPages.length; i += PARALLEL_CHUNK_SIZE) {
      const chunk = remainingPages.slice(i, i + PARALLEL_CHUNK_SIZE);
      const responses = await Promise.all(
        chunk.map(async (page) => {
          const res = await apiFetch(buildPageUrl(baseUrl, page, pageSize));
          if (!res.ok) return [];
          const json = await res.json();
          return extractItems(json);
        })
      );
      for (const items of responses) {
        collected.push(...items);
      }
    }
  } else if (collected.length === pageSize) {
    for (let page = 2; page <= maxPages; page++) {
      const res = await apiFetch(buildPageUrl(baseUrl, page, pageSize));
      if (!res.ok) break;
      const json = await res.json();
      const items = extractItems(json);
      collected.push(...items);
      if (items.length < pageSize) break;
    }
  }

  return dedupeById(collected);
}
