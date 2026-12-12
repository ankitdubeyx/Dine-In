'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getStaffAuth } from '@/lib/storage';

export default function AdminEntryPage() {
  const router = useRouter();

  useEffect(() => {
    const auth = getStaffAuth();
    if (!auth) {
      router.replace('/admin/login');
      return;
    }
    if (auth.staff.role === 'kitchen') {
      router.replace('/kitchen');
      return;
    }
    router.replace('/staff/tables');
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-sm text-on-surface-variant">
      Opening Admin Console...
    </div>
  );
}
