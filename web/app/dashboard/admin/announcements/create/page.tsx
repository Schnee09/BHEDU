import { AnnouncementForm } from '../_components/AnnouncementForm';
import PageGuard from '@/components/PageGuard';

export default function CreateAnnouncementPage() {
  return (
    <PageGuard permissions="announcements.manage">
      <AnnouncementForm />
    </PageGuard>
  );
}
