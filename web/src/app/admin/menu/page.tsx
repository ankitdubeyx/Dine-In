'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { StaffHeader } from '@/components/StaffHeader';
import { VegBadge } from '@/components/VegBadge';
import { ApiError, apiFetch } from '@/lib/api';
import { formatInr, getStaffAuth } from '@/lib/storage';
import type {
  MenuAddon,
  MenuCategory,
  MenuItem,
  MenuVariant,
  StaffProfile,
  VegTag,
} from '@/lib/types';

export default function AdminMenuPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [search, setSearch] = useState('');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Category Modal
  const [showAddCat, setShowAddCat] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSort, setCatSort] = useState('1');

  // Create / Edit Item Modal
  const [itemModalMode, setItemModalMode] = useState<'create' | 'edit' | null>(
    null,
  );
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemVegTag, setItemVegTag] = useState<VegTag>('veg');
  const [itemGstRate, setItemGstRate] = useState('');
  const [itemSpice, setItemSpice] = useState(false);
  const [itemAvailable, setItemAvailable] = useState(true);
  const [savingItem, setSavingItem] = useState(false);

  // Variant / Addon Inline Forms inside Edit Modal
  const [varName, setVarName] = useState('');
  const [varDelta, setVarDelta] = useState('0');
  const [addonName, setAddonName] = useState('');
  const [addonPrice, setAddonPrice] = useState('');

  const loadMenu = useCallback(async () => {
    try {
      const data = await apiFetch<MenuCategory[]>('/menu', {
        useStaffAuth: true,
      });
      setCategories(data);
      const drafts: Record<string, string> = {};
      data.forEach((cat) => {
        cat.items.forEach((item) => {
          drafts[item.id] = String(item.price);
        });
      });
      setPriceDrafts(drafts);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/admin/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load menu');
    }
  }, [router]);

  useEffect(() => {
    const auth = getStaffAuth();
    if (!auth) {
      router.push('/admin/login');
      return;
    }
    if (auth.staff.role === 'kitchen') {
      router.replace('/kitchen');
      return;
    }
    if (auth.staff.role !== 'owner' && auth.staff.role !== 'manager') {
      router.replace('/staff/tables');
      return;
    }
    setStaff(auth.staff);
    void loadMenu();
  }, [router, loadMenu]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            (i.description ?? '').toLowerCase().includes(q) ||
            cat.name.toLowerCase().includes(q),
        ),
      }))
      .filter((c) => c.items.length > 0 || c.name.toLowerCase().includes(q));
  }, [categories, search]);

  const handleSaveQuickPrice = async (item: MenuItem) => {
    const parsed = Number(priceDrafts[item.id]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError(`Enter a valid price for ${item.name}`);
      return;
    }
    setSavingPriceId(item.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/menu/items/${item.id}`, {
        method: 'PATCH',
        useStaffAuth: true,
        body: JSON.stringify({ price: parsed }),
      });
      setNotice(`Updated price of ${item.name} to ${formatInr(parsed)}`);
      await loadMenu();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Price update failed');
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleToggleStock = async (item: MenuItem) => {
    setError(null);
    try {
      await apiFetch(`/menu/items/${item.id}/availability`, {
        method: 'PATCH',
        useStaffAuth: true,
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      await loadMenu();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle stock');
    }
  };

  const handleToggleCategoryActive = async (cat: MenuCategory) => {
    setError(null);
    try {
      await apiFetch(`/menu/categories/${cat.id}`, {
        method: 'PATCH',
        useStaffAuth: true,
        body: JSON.stringify({ isActive: !(cat.isActive ?? true) }),
      });
      await loadMenu();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to update category',
      );
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setError(null);
    try {
      await apiFetch('/menu/categories', {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({
          name: catName.trim(),
          description: catDesc.trim() || undefined,
          sortOrder: Number(catSort) || categories.length + 1,
        }),
      });
      setShowAddCat(false);
      setCatName('');
      setCatDesc('');
      setNotice(`Category "${catName.trim()}" added.`);
      await loadMenu();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to create category',
      );
    }
  };

  const handleDeleteCategory = async (cat: MenuCategory) => {
    if (
      !window.confirm(
        `Delete category "${cat.name}" and its ${cat.items.length} items?`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await apiFetch(`/menu/categories/${cat.id}`, {
        method: 'DELETE',
        useStaffAuth: true,
      });
      setNotice(`Deleted category "${cat.name}".`);
      await loadMenu();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to delete category',
      );
    }
  };

  const openCreateItemModal = (defaultCatId?: string) => {
    setEditingItem(null);
    setItemCategoryId(defaultCatId ?? categories[0]?.id ?? '');
    setItemName('');
    setItemDesc('');
    setItemPrice('');
    setItemVegTag('veg');
    setItemGstRate('');
    setItemSpice(false);
    setItemAvailable(true);
    setItemModalMode('create');
  };

  const openEditItemModal = (item: MenuItem) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId);
    setItemName(item.name);
    setItemDesc(item.description ?? '');
    setItemPrice(String(item.price));
    setItemVegTag(item.vegTag);
    setItemGstRate(item.gstRate !== null ? String(item.gstRate) : '');
    setItemSpice(item.supportsSpiceLevel);
    setItemAvailable(item.isAvailable);
    setVarName('');
    setVarDelta('0');
    setAddonName('');
    setAddonPrice('');
    setItemModalMode('edit');
  };

  const handleSaveItemModal = async (e: FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(itemPrice);
    if (!itemCategoryId || !itemName.trim() || !Number.isFinite(parsedPrice)) {
      setError('Category, item name, and valid price are required.');
      return;
    }

    setSavingItem(true);
    setError(null);
    try {
      const payload = {
        categoryId: itemCategoryId,
        name: itemName.trim(),
        description: itemDesc.trim() || null,
        price: parsedPrice,
        vegTag: itemVegTag,
        supportsSpiceLevel: itemSpice,
        isAvailable: itemAvailable,
        gstRate:
          itemGstRate.trim() !== '' && Number.isFinite(Number(itemGstRate))
            ? Number(itemGstRate)
            : null,
      };

      if (itemModalMode === 'create') {
        await apiFetch('/menu/items', {
          method: 'POST',
          useStaffAuth: true,
          body: JSON.stringify({
            ...payload,
            description: itemDesc.trim() || undefined,
          }),
        });
        setNotice(`Added dish "${itemName.trim()}".`);
      } else if (editingItem) {
        await apiFetch(`/menu/items/${editingItem.id}`, {
          method: 'PATCH',
          useStaffAuth: true,
          body: JSON.stringify(payload),
        });
        setNotice(`Updated "${itemName.trim()}".`);
      }

      setItemModalMode(null);
      setEditingItem(null);
      await loadMenu();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save item');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Remove "${item.name}" from the menu?`)) return;
    setError(null);
    try {
      await apiFetch(`/menu/items/${item.id}`, {
        method: 'DELETE',
        useStaffAuth: true,
      });
      setNotice(`Removed "${item.name}".`);
      if (editingItem?.id === item.id) {
        setItemModalMode(null);
        setEditingItem(null);
      }
      await loadMenu();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete item');
    }
  };

  const syncEditingItemFromServer = async (itemId: string) => {
    const fresh = await apiFetch<MenuCategory[]>('/menu', {
      useStaffAuth: true,
    });
    setCategories(fresh);
    const updated =
      fresh.flatMap((c) => c.items).find((i) => i.id === itemId) ?? null;
    setEditingItem(updated);
  };

  const handleAddVariant = async () => {
    if (!editingItem || !varName.trim()) return;
    const delta = Number(varDelta);
    if (!Number.isFinite(delta)) return;
    try {
      await apiFetch(`/menu/items/${editingItem.id}/variants`, {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({ name: varName.trim(), priceDelta: delta }),
      });
      setVarName('');
      setVarDelta('0');
      await syncEditingItemFromServer(editingItem.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add variant');
    }
  };

  const handleDeleteVariant = async (v: MenuVariant) => {
    if (!editingItem) return;
    await apiFetch(`/menu/variants/${v.id}`, {
      method: 'DELETE',
      useStaffAuth: true,
    });
    await syncEditingItemFromServer(editingItem.id);
  };

  const handleAddAddon = async () => {
    if (!editingItem || !addonName.trim()) return;
    const price = Number(addonPrice);
    if (!Number.isFinite(price) || price < 0) return;
    try {
      await apiFetch(`/menu/items/${editingItem.id}/addons`, {
        method: 'POST',
        useStaffAuth: true,
        body: JSON.stringify({ name: addonName.trim(), price }),
      });
      setAddonName('');
      setAddonPrice('');
      await syncEditingItemFromServer(editingItem.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add addon');
    }
  };

  const handleDeleteAddon = async (a: MenuAddon) => {
    if (!editingItem) return;
    await apiFetch(`/menu/addons/${a.id}`, {
      method: 'DELETE',
      useStaffAuth: true,
    });
    await syncEditingItemFromServer(editingItem.id);
  };

  const totalItemsCount = categories.reduce((s, c) => s + c.items.length, 0);

  return (
    <div className="min-h-screen bg-background">
      <StaffHeader activeRoute="admin-menu" staff={staff} />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Menu &amp; Prices Manager
            </h1>
            <p className="text-sm text-on-surface-variant">
              Edit dish prices inline, add or remove items, and manage portions &amp;
              addons ({categories.length} categories, {totalItemsCount} items)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddCat(true)}
              className="min-h-[42px] px-4 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface text-xs font-semibold flex items-center gap-1.5 hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]">
                create_new_folder
              </span>
              Add Category
            </button>
            <button
              type="button"
              disabled={categories.length === 0}
              onClick={() => openCreateItemModal()}
              className="min-h-[42px] px-4 rounded-xl bg-primary hover:bg-primary-container disabled:opacity-50 text-on-primary text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              Add Dish
            </button>
          </div>
        </div>

        <div className="relative max-w-md">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-[20px]">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu items or categories..."
            className="w-full h-11 pl-11 pr-4 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-sm font-medium">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-secondary-fixed text-on-secondary-fixed text-sm font-medium">
            {notice}
          </div>
        )}

        {filteredCategories.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-10 border border-outline-variant text-center space-y-3">
            <p className="text-sm text-on-surface-variant">
              No categories or dishes found.
            </p>
            <button
              type="button"
              onClick={() => setShowAddCat(true)}
              className="min-h-[42px] px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold"
            >
              Create First Category
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredCategories.map((cat) => {
              const isActive = cat.isActive ?? true;
              return (
                <section
                  key={cat.id}
                  className="bg-surface-container-lowest rounded-2xl border border-outline-variant/80 shadow-sm overflow-hidden"
                >
                  <div className="px-5 py-4 bg-surface-container-low border-b border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-on-surface">
                          {cat.name}
                        </h2>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant tabular-nums">
                          {cat.items.length} items
                        </span>
                        {!isActive && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-error-container text-on-error-container">
                            Hidden
                          </span>
                        )}
                      </div>
                      {cat.description && (
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          {cat.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCreateItemModal(cat.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          add
                        </span>
                        Add Item
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleCategoryActive(cat)}
                        className="min-h-[36px] px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-semibold text-on-surface"
                      >
                        {isActive ? 'Hide Category' : 'Show Category'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCategory(cat)}
                        className="min-h-[36px] px-3 rounded-lg border border-error/30 text-xs font-semibold text-error hover:bg-error-container/40"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {cat.items.length === 0 ? (
                    <p className="px-5 py-6 text-xs text-on-surface-variant">
                      No items in this category yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-outline-variant/50">
                      {cat.items.map((item) => {
                        const draft = priceDrafts[item.id] ?? String(item.price);
                        const priceChanged = Number(draft) !== item.price;

                        return (
                          <div
                            key={item.id}
                            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex-1 min-w-[220px] space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <VegBadge vegTag={item.vegTag} />
                                <span className="font-display text-sm font-bold text-on-surface">
                                  {item.name}
                                </span>
                                {!item.isAvailable && (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-error-container text-on-error-container">
                                    Out of Stock
                                  </span>
                                )}
                              </div>
                              {item.description && (
                                <p className="text-xs text-on-surface-variant line-clamp-1">
                                  {item.description}
                                </p>
                              )}
                              {(item.variants.length > 0 ||
                                item.addons.length > 0) && (
                                <p className="text-[11px] text-outline">
                                  {item.variants.length > 0
                                    ? `Variants: ${item.variants
                                        .map((v) => v.name)
                                        .join(', ')}`
                                    : ''}
                                  {item.variants.length > 0 &&
                                  item.addons.length > 0
                                    ? ' • '
                                    : ''}
                                  {item.addons.length > 0
                                    ? `Addons: ${item.addons
                                        .map((a) => `${a.name} (+₹${a.price})`)
                                        .join(', ')}`
                                    : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {/* Inline Price Editor */}
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-on-surface-variant">
                                  ₹
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={`Price for ${item.name}`}
                                  value={draft}
                                  onChange={(e) =>
                                    setPriceDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  className="w-24 h-9 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-bold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                                />
                                {priceChanged && (
                                  <button
                                    type="button"
                                    disabled={savingPriceId === item.id}
                                    onClick={() => void handleSaveQuickPrice(item)}
                                    className="h-9 px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                                  >
                                    {savingPriceId === item.id ? '...' : 'Save ₹'}
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => void handleToggleStock(item)}
                                className={`h-9 px-3 rounded-lg text-xs font-semibold ${
                                  item.isAvailable
                                    ? 'bg-secondary-fixed text-on-secondary-fixed'
                                    : 'bg-error-container text-on-error-container'
                                }`}
                              >
                                {item.isAvailable ? 'In Stock' : 'Out'}
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditItemModal(item)}
                                className="h-9 px-3 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container"
                              >
                                Edit Details
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDeleteItem(item)}
                                className="h-9 px-3 rounded-lg border border-error/30 text-xs font-semibold text-error hover:bg-error-container/40"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Add Category Modal */}
      {showAddCat && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center px-4">
          <form
            onSubmit={handleCreateCategory}
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant space-y-4"
          >
            <h3 className="font-display text-lg font-bold">New Menu Category</h3>
            <input
              type="text"
              required
              placeholder="Category Name (e.g. Momos, Tandoor, Shakes)"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
            />
            <input
              type="text"
              placeholder="Description (optional)"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
            />
            <input
              type="number"
              min="0"
              placeholder="Display order"
              value={catSort}
              onChange={(e) => setCatSort(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCat(false)}
                className="min-h-[40px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Create Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Item Modal */}
      {itemModalMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-4 py-6 overflow-y-auto">
          <div className="w-full max-w-xl bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant space-y-5 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-on-surface">
                {itemModalMode === 'create'
                  ? 'Add New Menu Item'
                  : `Edit ${editingItem?.name ?? 'Item'}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setItemModalMode(null);
                  setEditingItem(null);
                }}
                className="w-9 h-9 rounded-lg hover:bg-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveItemModal} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Category
                  </label>
                  <select
                    value={itemCategoryId}
                    onChange={(e) => setItemCategoryId(e.target.value)}
                    required
                    className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Dietary Tag
                  </label>
                  <select
                    value={itemVegTag}
                    onChange={(e) => setItemVegTag(e.target.value as VegTag)}
                    className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm"
                  >
                    <option value="veg">Veg</option>
                    <option value="egg">Egg</option>
                    <option value="non_veg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Dish Name
                  </label>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Paneer Tikka"
                    className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Base Price (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder="240"
                    className="w-full h-11 px-3.5 rounded-lg border border-outline-variant text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  placeholder="Short dish description..."
                  className="w-full p-3 rounded-lg border border-outline-variant text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    GST % Override (optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    step="0.01"
                    value={itemGstRate}
                    onChange={(e) => setItemGstRate(e.target.value)}
                    placeholder="Default 5"
                    className="w-full h-10 px-3 rounded-lg border border-outline-variant text-sm tabular-nums"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemSpice}
                    onChange={(e) => setItemSpice(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  Spice level option
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemAvailable}
                    onChange={(e) => setItemAvailable(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  In Stock
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setItemModalMode(null);
                    setEditingItem(null);
                  }}
                  className="min-h-[42px] px-4 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="min-h-[42px] px-5 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  {savingItem
                    ? 'Saving...'
                    : itemModalMode === 'create'
                      ? 'Add Dish'
                      : 'Save Changes'}
                </button>
              </div>
            </form>

            {itemModalMode === 'edit' && editingItem && (
              <div className="pt-4 border-t border-outline-variant/60 space-y-4">
                {/* Variants */}
                <div className="space-y-2">
                  <h4 className="font-display text-sm font-bold">
                    Portion Variants (e.g. Half / Full)
                  </h4>
                  {editingItem.variants.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {editingItem.variants.map((v) => (
                        <span
                          key={v.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-xs font-medium"
                        >
                          {v.name} (+₹{v.priceDelta})
                          <button
                            type="button"
                            onClick={() => void handleDeleteVariant(v)}
                            className="text-error font-bold ml-1"
                            aria-label={`Remove variant ${v.name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Variant name (e.g. Full)"
                      value={varName}
                      onChange={(e) => setVarName(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-lg border border-outline-variant text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="+₹ Extra"
                      value={varDelta}
                      onChange={(e) => setVarDelta(e.target.value)}
                      className="w-24 h-10 px-3 rounded-lg border border-outline-variant text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddVariant()}
                      className="h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold hover:bg-surface-variant"
                    >
                      Add Variant
                    </button>
                  </div>
                </div>

                {/* Addons */}
                <div className="space-y-2">
                  <h4 className="font-display text-sm font-bold">
                    Add-ons (e.g. Extra Cheese / Dip)
                  </h4>
                  {editingItem.addons.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {editingItem.addons.map((a) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-xs font-medium"
                        >
                          {a.name} (+₹{a.price})
                          <button
                            type="button"
                            onClick={() => void handleDeleteAddon(a)}
                            className="text-error font-bold ml-1"
                            aria-label={`Remove addon ${a.name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Addon name"
                      value={addonName}
                      onChange={(e) => setAddonName(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-lg border border-outline-variant text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Price ₹"
                      value={addonPrice}
                      onChange={(e) => setAddonPrice(e.target.value)}
                      className="w-24 h-10 px-3 rounded-lg border border-outline-variant text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddAddon()}
                      className="h-10 px-3 rounded-lg bg-surface-container text-xs font-semibold hover:bg-surface-variant"
                    >
                      Add Addon
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
