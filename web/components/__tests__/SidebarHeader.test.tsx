import React from 'react';
import { render, screen } from '@testing-library/react';
import { SidebarHeader } from '@/components/sidebar/SidebarHeader';
import '@testing-library/jest-dom';

describe('SidebarHeader', () => {
  it('removes stale semester badge, localizes role label, and omits generic account last word from greeting', () => {
    render(
      <SidebarHeader
        profile={
          {
            id: 'owner-1',
            full_name: 'Chủ Trung Tâm',
            email: 'owner@bhedu.vn',
            role: 'owner',
          } as any
        }
        isCollapsed={false}
      />
    );

    expect(screen.queryByText('HKII-2025')).not.toBeInTheDocument();
    expect(screen.getByText('Chủ sở hữu')).toBeInTheDocument();
    expect(screen.queryByText(/^owner$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tâm!/)).not.toBeInTheDocument();
    expect(screen.getByText(/Chào buổi (sáng|chiều|tối)!/)).toBeInTheDocument();
  });

  it('greets personal names using the Vietnamese given name', () => {
    render(
      <SidebarHeader
        profile={
          {
            id: 'teacher-1',
            full_name: 'Cô Dung',
            email: 'dungc@teacher.bhedu.vn',
            role: 'teacher',
          } as any
        }
        isCollapsed={false}
      />
    );

    expect(screen.getByText('Giáo viên')).toBeInTheDocument();
    expect(screen.getByText(/Chào buổi (sáng|chiều|tối) Dung!/)).toBeInTheDocument();
  });
});
