import { CustomerCheckInView } from '@/components/CustomerCheckInView';

export default function CustomerLoginPage() {
  const defaultSlug =
    process.env.NEXT_PUBLIC_DEFAULT_RESTAURANT_SLUG || 'spice-garden';

  return <CustomerCheckInView initialSlug={defaultSlug} allowSlugChange />;
}
