import { ReactNode } from 'react';
import { AcademicBackground } from '@/components/Academic/AcademicBackground';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen relative flex flex-col overflow-y-auto bg-stone-100 dark:bg-[#0E0D0B]">
      <AcademicBackground />
      <main className="flex-1 relative z-10 flex flex-col items-center justify-center p-4 py-6">
        {children}
      </main>
    </div>
  );
}
