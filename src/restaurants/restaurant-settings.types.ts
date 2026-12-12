export type SessionOpenMode = 'first_scan_pending' | 'staff_only';

export interface RestaurantTimings {
  openTime?: string | null;
  closeTime?: string | null;
  daysOpen?: number[];
}

export interface DpdpComplianceSettings {
  retentionDays: number;
  privacyPolicyText: string | null;
  termsText: string | null;
  cancellationNote: string | null;
  grievanceContactName: string | null;
  grievanceContactEmail: string | null;
  grievanceContactPhone: string | null;
}

export interface RestaurantSettings {
  defaultGstRate: number;
  serviceChargeEnabled: boolean;
  serviceChargePercent: number;
  pricesIncludeTax: boolean;
  sessionOpenMode: SessionOpenMode;
  rotateTokenOnClose: boolean;
  timings: RestaurantTimings;
  googleReviewUrl: string | null;
  dpdp: DpdpComplianceSettings;
}

export const DEFAULT_RESTAURANT_SETTINGS: RestaurantSettings = {
  defaultGstRate: 5,
  serviceChargeEnabled: false,
  serviceChargePercent: 0,
  pricesIncludeTax: false,
  sessionOpenMode: 'first_scan_pending',
  rotateTokenOnClose: false,
  timings: {
    openTime: null,
    closeTime: null,
    daysOpen: [0, 1, 2, 3, 4, 5, 6],
  },
  googleReviewUrl: null,
  dpdp: {
    retentionDays: 90,
    privacyPolicyText: null,
    termsText: null,
    cancellationNote:
      'Orders once accepted by the kitchen cannot be cancelled. Counter staff can adjust billing disputes before payment.',
    grievanceContactName: null,
    grievanceContactEmail: null,
    grievanceContactPhone: null,
  },
};

export function mergeRestaurantSettings(
  raw: unknown,
  patch?: Partial<RestaurantSettings>,
): RestaurantSettings {
  const base = (raw && typeof raw === 'object' ? raw : {}) as Partial<RestaurantSettings>;
  return {
    ...DEFAULT_RESTAURANT_SETTINGS,
    ...base,
    ...patch,
    timings: {
      ...DEFAULT_RESTAURANT_SETTINGS.timings,
      ...(base.timings ?? {}),
      ...(patch?.timings ?? {}),
    },
    dpdp: {
      ...DEFAULT_RESTAURANT_SETTINGS.dpdp,
      ...(base.dpdp ?? {}),
      ...(patch?.dpdp ?? {}),
    },
  };
}
