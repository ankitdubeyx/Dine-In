'use client';

import { StaffRoleLoginForm } from '@/components/StaffRoleLoginForm';

export default function StaffLoginPage() {
  return (
    <StaffRoleLoginForm
      variant="staff"
      badgeLabel="Floor & Waiter Portal"
      title="Staff Login"
      subtitle="Sign in with your email or Indian mobile number to manage tables and orders."
      icon="badge"
      identifierPlaceholder="waiter@spicegarden.in or 9876543212"
      submitLabel="Sign In"
      allowedRoles={['owner', 'manager', 'waiter', 'kitchen']}
      wrongRoleMessage="Account role is not permitted here."
      getRedirectPath={(role) =>
        role === 'kitchen' ? '/staff/orders' : '/staff/tables'
      }
    />
  );
}
