'use client';

import { useParams } from 'next/navigation';
import { CustomerCheckInView } from '@/components/CustomerCheckInView';

export default function CustomerTableEntryPage() {
  const params = useParams<{ slug: string }>();
  return <CustomerCheckInView initialSlug={params.slug} />;
}
