'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { clearStaffAuth, saveStaffAuth } from '@/lib/storage';
import type { StaffProfile, StaffRole } from '@/lib/types';

export type LoginVariant = 'admin' | 'kitchen' | 'staff';

interface VariantTheme {
  pageBg: string;
  cardBg: string;
  iconBg: string;
  badgeClass: string;
  headingText: string;
  mutedText: string;
  labelText: string;
  inputClass: string;
  eyeBtnClass: string;
  errorClass: string;
  submitClass: string;
  footerBorder: string;
  footerLink: string;
}

const VARIANT_THEMES: Record<LoginVariant, VariantTheme> = {
  admin: {
    pageBg: 'bg-background',
    cardBg: 'bg-surface-container-lowest border-outline-variant shadow-sm',
    iconBg: 'bg-primary-fixed text-primary',
    badgeClass: 'bg-primary-fixed text-on-primary-fixed-variant',
    headingText: 'text-on-surface',
    mutedText: 'text-on-surface-variant',
    labelText: 'text-on-surface',
    inputClass:
      'border-outline-variant bg-surface-container-lowest text-on-surface placeholder:text-outline focus:ring-primary',
    eyeBtnClass: 'text-on-surface-variant hover:bg-surface-container',
    errorClass: 'bg-error-container text-on-error-container',
    submitClass: 'bg-primary hover:bg-primary-container text-on-primary',
    footerBorder: 'border-outline-variant/60',
    footerLink: 'text-primary hover:underline',
  },
  kitchen: {
    pageBg: 'bg-background',
    cardBg: 'bg-surface-container-lowest border-outline-variant shadow-sm',
    iconBg: 'bg-primary-fixed text-primary',
    badgeClass: 'bg-primary-fixed text-on-primary-fixed',
    headingText: 'text-on-surface',
    mutedText: 'text-on-surface-variant',
    labelText: 'text-on-surface',
    inputClass:
      'border-outline-variant bg-surface-container-lowest text-on-surface placeholder:text-outline focus:ring-primary',
    eyeBtnClass: 'text-on-surface-variant hover:bg-surface-container',
    errorClass: 'bg-error-container text-on-error-container',
    submitClass: 'bg-primary hover:bg-primary-container text-on-primary',
    footerBorder: 'border-outline-variant/60',
    footerLink: 'text-primary hover:underline',
  },
  staff: {
    pageBg: 'bg-background',
    cardBg: 'bg-surface-container-lowest border-outline-variant shadow-sm',
    iconBg: 'bg-primary-fixed text-primary',
    badgeClass: 'bg-surface-container text-on-surface-variant',
    headingText: 'text-on-surface',
    mutedText: 'text-on-surface-variant',
    labelText: 'text-on-surface',
    inputClass:
      'border-outline-variant bg-surface-container-lowest text-on-surface placeholder:text-outline focus:ring-primary',
    eyeBtnClass: 'text-on-surface-variant hover:bg-surface-container',
    errorClass: 'bg-error-container text-on-error-container',
    submitClass: 'bg-primary hover:bg-primary-container text-on-primary',
    footerBorder: 'border-outline-variant/60',
    footerLink: 'text-primary hover:underline',
  },
};

interface StaffRoleLoginFormProps {
  variant: LoginVariant;
  title: string;
  subtitle: string;
  badgeLabel: string;
  icon: string;
  identifierPlaceholder: string;
  submitLabel: string;
  allowedRoles: StaffRole[];
  wrongRoleMessage: string;
  getRedirectPath: (role: StaffRole) => string;
}

export function StaffRoleLoginForm({
  variant,
  title,
  subtitle,
  badgeLabel,
  icon,
  identifierPlaceholder,
  submitLabel,
  allowedRoles,
  wrongRoleMessage,
  getRedirectPath,
}: StaffRoleLoginFormProps) {
  const router = useRouter();
  const theme = VARIANT_THEMES[variant];

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        staff: StaffProfile;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          ...(restaurantSlug.trim()
            ? { restaurantSlug: restaurantSlug.trim() }
            : {}),
        }),
      });

      if (!allowedRoles.includes(res.staff.role)) {
        clearStaffAuth();
        await apiFetch('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: res.refreshToken }),
        }).catch(() => undefined);
        setError(wrongRoleMessage);
        setLoading(false);
        return;
      }

      saveStaffAuth({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        staff: res.staff,
      });

      router.push(getRedirectPath(res.staff.role));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Invalid credentials',
      );
      setLoading(false);
    }
  };

  return (
    <main
      className={`min-h-screen flex items-center justify-center px-4 py-12 ${theme.pageBg}`}
    >
      <div
        className={`w-full max-w-md rounded-2xl p-7 border space-y-6 ${theme.cardBg}`}
      >
        <div className="text-center space-y-2.5">
          <div className="flex items-center justify-center gap-2.5">
            <div className="w-12 h-12 rounded-xl bg-white border border-outline-variant/60 p-0.5 overflow-hidden flex items-center justify-center shadow-sm">
              <img
                src="/logo.jpg"
                alt="Mogal Mangalam"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${theme.iconBg}`}
            >
              <span className="material-symbols-outlined text-[22px]">{icon}</span>
            </div>
          </div>
          <div>
            <p className={`text-xs font-bold tracking-wide uppercase mb-1 ${theme.mutedText}`}>
              Mogal Mangalam
            </p>
            <span
              className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full mb-2 ${theme.badgeClass}`}
            >
              {badgeLabel}
            </span>
            <h1 className={`font-display text-2xl font-bold ${theme.headingText}`}>
              {title}
            </h1>
            <p className={`text-sm mt-1 ${theme.mutedText}`}>{subtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={`${variant}-identifier`}
              className={`block text-xs font-semibold mb-1.5 ${theme.labelText}`}
            >
              Email or Mobile Number
            </label>
            <input
              id={`${variant}-identifier`}
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={identifierPlaceholder}
              className={`w-full h-12 px-3.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${theme.inputClass}`}
            />
          </div>

          <div>
            <label
              htmlFor={`${variant}-password`}
              className={`block text-xs font-semibold mb-1.5 ${theme.labelText}`}
            >
              Password
            </label>
            <div className="relative">
              <input
                id={`${variant}-password`}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={`w-full h-12 pl-3.5 pr-12 rounded-lg border text-sm focus:outline-none focus:ring-2 ${theme.inputClass}`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Toggle password visibility"
                className={`absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center ${theme.eyeBtnClass}`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor={`${variant}-slug`}
              className={`block text-xs font-semibold mb-1.5 ${theme.mutedText}`}
            >
              Restaurant Code / Slug (Optional)
            </label>
            <input
              id={`${variant}-slug`}
              type="text"
              value={restaurantSlug}
              onChange={(e) => setRestaurantSlug(e.target.value)}
              placeholder="e.g. mogal-mangalam"
              className={`w-full h-11 px-3.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${theme.inputClass}`}
            />
          </div>

          {error && (
            <div
              className={`p-3 rounded-lg text-xs font-medium ${theme.errorClass}`}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`w-full min-h-[48px] rounded-lg disabled:opacity-60 font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${theme.submitClass}`}
          >
            <span>{loading ? 'Signing In...' : submitLabel}</span>
            <span className="material-symbols-outlined text-[18px]">
              arrow_forward
            </span>
          </button>
        </form>

        <div
          className={`pt-4 border-t flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs ${theme.footerBorder} ${theme.mutedText}`}
        >
          <Link href="/customer/login" className={theme.footerLink}>
            Customer Check-In
          </Link>
          {variant !== 'admin' && (
            <Link href="/admin/login" className={theme.footerLink}>
              Admin Login
            </Link>
          )}
          {variant !== 'kitchen' && (
            <Link href="/kitchen/login" className={theme.footerLink}>
              Kitchen Login
            </Link>
          )}
          {variant !== 'staff' && (
            <Link href="/staff/login" className={theme.footerLink}>
              Waiter / Staff
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
