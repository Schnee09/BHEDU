export interface ParentLinkRecord {
  id: string;
  student_id: string;
  parent_id: string;
  status: string;
  relationship?: string;
  notes?: string | null;
  rejection_reason?: string | null;
  created_at?: string;
  student?: {
    full_name: string;
    student_code: string;
  };
}

export function getAllParentLinks(payload: unknown): ParentLinkRecord[] {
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
      typeof (link as { student_id?: unknown }).student_id === 'string'
  );
}

export function getApprovedParentLinks(payload: unknown): ParentLinkRecord[] {
  return getAllParentLinks(payload).filter((link) => link.status === 'approved');
}
