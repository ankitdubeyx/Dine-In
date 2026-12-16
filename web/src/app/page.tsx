import Link from 'next/link';

const PORTALS = [
  {
    href: '/customer/login',
    icon: 'qr_code_scanner',
    title: 'Customer Check-In',
    subtitle: 'Enter your table number to view menu, order, and pay at counter',
    badge: 'No Password Needed',
    primary: true,
  },
  {
    href: '/admin/login',
    icon: 'admin_panel_settings',
    title: 'Admin & Manager Login',
    subtitle: 'Tables, counter billing, GST discounts, QR sheets & reports',
    badge: 'Owner / Manager',
    primary: false,
  },
  {
    href: '/kitchen/login',
    icon: 'soup_kitchen',
    title: 'Kitchen Display Login',
    subtitle: 'Live KDS queue, accept orders, prep status & KOT printing',
    badge: 'Kitchen Staff',
    primary: false,
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant shadow-sm space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-24 h-24 mx-auto rounded-2xl bg-white p-1.5 border border-outline-variant/70 shadow-sm overflow-hidden">
            <img
              src="/logo.jpg"
              alt="Mogal Mangalam"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-on-surface">
            Mogal Mangalam
          </h1>
          <p className="text-sm text-on-surface-variant">
            Dine-In QR Ordering • Choose your portal
          </p>
        </div>

        <div className="space-y-3">
          {PORTALS.map((portal) => (
            <Link
              key={portal.href}
              href={portal.href}
              className={`w-full rounded-xl p-4 flex items-center gap-4 border transition-colors ${
                portal.primary
                  ? 'bg-primary hover:bg-primary-container text-on-primary border-primary'
                  : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface border-outline-variant'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center ${
                  portal.primary
                    ? 'bg-white/15 text-white'
                    : 'bg-primary-fixed text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[24px]">
                  {portal.icon}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display font-bold text-sm">
                    {portal.title}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                      portal.primary
                        ? 'bg-white/20 text-white'
                        : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    {portal.badge}
                  </span>
                </div>
                <p
                  className={`text-xs mt-0.5 ${
                    portal.primary ? 'text-white/85' : 'text-on-surface-variant'
                  }`}
                >
                  {portal.subtitle}
                </p>
              </div>
              <span className="material-symbols-outlined text-[20px] shrink-0">
                chevron_right
              </span>
            </Link>
          ))}
        </div>

        <div className="pt-2 text-center text-xs text-on-surface-variant">
          Floor waiter?{' '}
          <Link
            href="/staff/login"
            className="text-primary font-semibold hover:underline"
          >
            Sign in at General Staff Portal →
          </Link>
        </div>
      </div>
    </main>
  );
}
