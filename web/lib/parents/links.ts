export interface ParentLinkRecord {
  id: string;
  student_id: string;
  parent_id: string;
  status: string;
  relationship?: string;
  student?: {
    full_name: string;
    student_code: string;
  };
}

export function getApprovedParentLinks(payload: unknown): ParentLinkRecord[] {
  if (!payload || typeof payload !== 'object') return [];

  const response = payload as { data?: unknown; items?: unknown };
  const links = Array.isArray(response.data)
    ? response.data
    : Array.isArray(response.items)
      ? response.items
      : [];

  return links.filter(
    (link): link is ParentLinkRecord =>
      Boolean(link) &&
      typeof link === 'object' &&
      (link as { status?: unknown }).status === 'approved'
  );
}
