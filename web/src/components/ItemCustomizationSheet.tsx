'use client';

import { useState } from 'react';
import { formatInr } from '@/lib/storage';
import type { CartItem, MenuItem } from '@/lib/types';
import { VegBadge } from './VegBadge';

interface ItemCustomizationSheetProps {
  item: MenuItem;
  initialSelection?: CartItem;
  onClose: () => void;
  onSave: (cartItem: CartItem) => void;
}

export function ItemCustomizationSheet({
  item,
  initialSelection,
  onClose,
  onSave,
}: ItemCustomizationSheetProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(
    initialSelection?.variantId ?? item.variants[0]?.id,
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>(
    initialSelection?.addonIds ?? [],
  );
  const [spiceLevel, setSpiceLevel] = useState<string | undefined>(
    initialSelection?.spiceLevel ??
      (item.supportsSpiceLevel ? item.spiceLevels[0] : undefined),
  );
  const [notes, setNotes] = useState<string>(initialSelection?.notes ?? '');
  const [quantity, setQuantity] = useState<number>(
    initialSelection?.quantity ?? 1,
  );
  const [addonError, setAddonError] = useState<string | null>(null);

  const selectedVariant = item.variants.find((v) => v.id === selectedVariantId);

  const basePrice = selectedVariant
    ? selectedVariant.absolutePrice !== null
      ? selectedVariant.absolutePrice
      : Math.max(0, item.price + selectedVariant.priceDelta)
    : item.price;

  const selectedAddons = item.addons.filter((a) =>
    selectedAddonIds.includes(a.id),
  );
  const addonsSum = selectedAddons.reduce((sum, a) => sum + a.price, 0);
  const unitPrice = basePrice + addonsSum;
  const totalPrice = unitPrice * quantity;

  const toggleAddon = (addonId: string) => {
    setAddonError(null);
    const target = item.addons.find((a) => a.id === addonId);
    if (!target) return;

    if (selectedAddonIds.includes(addonId)) {
      setSelectedAddonIds((prev) => prev.filter((id) => id !== addonId));
      return;
    }

    if (target.maxSelect !== null) {
      const groupKey = target.groupName ?? target.id;
      const sameGroupCount = item.addons.filter(
        (a) =>
          selectedAddonIds.includes(a.id) &&
          (a.groupName ?? a.id) === groupKey,
      ).length;
      if (sameGroupCount >= target.maxSelect) {
        setAddonError(
          `Maximum ${target.maxSelect} selection(s) allowed for ${target.groupName ?? target.name}`,
        );
        return;
      }
    }

    setSelectedAddonIds((prev) => [...prev, addonId]);
  };

  const handleConfirm = () => {
    const sortedAddons = [...selectedAddonIds].sort();
    const cartKey =
      initialSelection?.cartKey ??
      `${item.id}:${selectedVariantId ?? ''}:${sortedAddons.join(',')}:${spiceLevel ?? ''}:${notes.trim()}`;

    onSave({
      cartKey,
      menuItemId: item.id,
      itemName: item.name,
      vegTag: item.vegTag,
      basePrice: item.price,
      variantId: selectedVariant?.id,
      variantName: selectedVariant?.name,
      addonIds: sortedAddons,
      addonNames: selectedAddons.map((a) => a.name),
      unitPrice,
      quantity,
      spiceLevel,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-surface-container-lowest rounded-t-3xl md:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden ambient-shadow">
        <div className="px-5 py-4 border-b border-outline-variant/60 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-1">
              <VegBadge vegTag={item.vegTag} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">
                {item.name}
              </h2>
              {item.description && (
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {item.description}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {item.variants.length > 0 && (
            <section>
              <h3 className="font-display text-sm font-semibold text-on-surface mb-2">
                Portion Size
              </h3>
              <div className="divide-y divide-outline-variant/40 border border-outline-variant/60 rounded-xl overflow-hidden">
                {item.variants.map((variant) => {
                  const variantPrice =
                    variant.absolutePrice !== null
                      ? variant.absolutePrice
                      : Math.max(0, item.price + variant.priceDelta);
                  const active = selectedVariantId === variant.id;
                  return (
                    <label
                      key={variant.id}
                      className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface-container-lowest hover:bg-surface-container-low cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="variant"
                          checked={active}
                          onChange={() => setSelectedVariantId(variant.id)}
                          className="w-4 h-4 text-primary focus:ring-primary"
                        />
                        <span className="text-sm font-medium text-on-surface">
                          {variant.name}
                        </span>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-on-surface">
                        {formatInr(variantPrice)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          {item.addons.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display text-sm font-semibold text-on-surface">
                  Add-ons
                </h3>
                <span className="text-xs text-on-surface-variant">Optional</span>
              </div>
              {addonError && (
                <p className="text-xs text-error mb-2">{addonError}</p>
              )}
              <div className="divide-y divide-outline-variant/40 border border-outline-variant/60 rounded-xl overflow-hidden">
                {item.addons.map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface-container-lowest hover:bg-surface-container-low cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddon(addon.id)}
                          className="w-4 h-4 rounded text-primary focus:ring-primary"
                        />
                        <div>
                          <span className="text-sm font-medium text-on-surface block">
                            {addon.name}
                          </span>
                          {addon.groupName && (
                            <span className="text-[11px] text-on-surface-variant">
                              {addon.groupName}
                              {addon.maxSelect
                                ? ` (max ${addon.maxSelect})`
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-on-surface-variant">
                        +{formatInr(addon.price)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          {item.supportsSpiceLevel && item.spiceLevels.length > 0 && (
            <section>
              <h3 className="font-display text-sm font-semibold text-on-surface mb-2">
                Spice Level
              </h3>
              <div className="flex flex-wrap gap-2">
                {item.spiceLevels.map((lvl) => {
                  const active = spiceLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSpiceLevel(lvl)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-semibold capitalize border transition-colors ${
                        active
                          ? 'bg-on-surface text-on-primary border-on-surface'
                          : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <label
              htmlFor="item-notes"
              className="block font-display text-sm font-semibold text-on-surface mb-1.5"
            >
              Cooking Instructions (Optional)
            </label>
            <input
              id="item-notes"
              type="text"
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Less spicy, no onion"
              className="w-full h-12 px-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </section>
        </div>

        <div className="px-5 py-4 border-t border-outline-variant/60 bg-surface-container-lowest flex items-center gap-3 pb-safe">
          <div className="flex items-center border border-outline-variant rounded-lg h-12 px-1 bg-surface-container-low">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="w-10 h-10 flex items-center justify-center text-primary font-bold"
            >
              <span className="material-symbols-outlined text-[20px]">
                remove
              </span>
            </button>
            <span className="w-8 text-center font-semibold tabular-nums text-on-surface">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(50, q + 1))}
              aria-label="Increase quantity"
              className="w-10 h-10 flex items-center justify-center text-primary font-bold"
            >
              <span className="material-symbols-outlined text-[20px]">add</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[48px] rounded-lg bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm flex items-center justify-center gap-2 transition-colors tabular-nums"
          >
            <span>{initialSelection ? 'Update Item' : 'Add Item'}</span>
            <span>•</span>
            <span>{formatInr(totalPrice)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
