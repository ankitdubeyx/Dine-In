'use client';

import { StaffRoleLoginForm } from '@/components/StaffRoleLoginForm';

export default function AdminLoginPage() {
  return (
    <StaffRoleLoginForm
      variant="admin"
      badgeLabel="Owner & Manager Console"
      title="Admin Login"
      subtitle="Manage floor tables, billing counter, QR sheets, menu controls, and sales reports."
      icon="admin_panel_settings"
      identifierPlaceholder="owner@mogalmangalam.in or 9876543210"
      submitLabel="Enter Admin Console"
      allowedRoles={['owner', 'manager']}
      wrongRoleMessage="Admin Login is restricted to Owner and Manager accounts. Please use Kitchen Login or Waiter Login."
      getRedirectPath={() => '/staff/tables'}
    />
  );
}
