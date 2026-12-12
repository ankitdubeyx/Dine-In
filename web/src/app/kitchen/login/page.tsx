'use client';

import { StaffRoleLoginForm } from '@/components/StaffRoleLoginForm';

export default function KitchenLoginPage() {
  return (
    <StaffRoleLoginForm
      variant="kitchen"
      badgeLabel="Kitchen Display System"
      title="Kitchen Login"
      subtitle="Live incoming order queue, prep status updates, sound alerts, and KOT tickets."
      icon="soup_kitchen"
      identifierPlaceholder="kitchen@spicegarden.in or 9876543213"
      submitLabel="Open Kitchen Display"
      allowedRoles={['kitchen']}
      wrongRoleMessage="Kitchen Login is for kitchen staff accounts (e.g. kitchen@spicegarden.in). Owners and managers should sign in at Admin Login."
      getRedirectPath={() => '/staff/orders'}
    />
  );
}
