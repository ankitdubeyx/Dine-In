'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { saveStaffAuth } from '@/lib/storage';
import type { StaffProfile } from '@/lib/types';

export default function StaffLoginPage() {
  const router = useRouter();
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

      saveStaffAuth({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        staff: res.staff,
      });

      if (res.staff.role === 'kitchen') {
        router.push('/staff/orders');
      } else {
        router.push('/staff/tables');
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Invalid credentials',
      );
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-7 border border-outline-variant shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]">
              restaurant_menu
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold text-on-surface">
            Staff &amp; Kitchen Portal
          </h1>
          <p className="text-sm text-on-surface-variant">
            Sign in with your email or Indian mobile number
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="staff-identifier"
              className="block text-xs font-semibold text-on-surface mb-1.5"
            >
              Email or Mobile Number
            </label>
            <input
              id="staff-identifier"
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="owner@spicegarden.in or 9876543210"
              className="w-full h-12 px-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label
              htmlFor="staff-password"
              className="block text-xs font-semibold text-on-surface mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="staff-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-12 pl-3.5 pr-12 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-[20px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="staff-slug"
              className="block text-xs font-semibold text-on-surface-variant mb-1.5"
            >
              Restaurant Slug (Optional)
            </label>
            <input
              id="staff-slug"
              type="text"
              value={restaurantSlug}
              onChange={(e) => setRestaurantSlug(e.target.value)}
              placeholder="e.g. spice-garden"
              className="w-full h-11 px-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-lg bg-primary hover:bg-primary-container disabled:opacity-60 text-on-primary font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            <span className="material-symbols-outlined text-[18px]">
              arrow_forward
            </span>
          </button>
        </form>
      </div>
    </main>
  );
}
