export type StaffRole = 'owner' | 'manager' | 'waiter' | 'kitchen';
export type VegTag = 'veg' | 'non_veg' | 'egg';
export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'served'
  | 'rejected'
  | 'cancelled';
export type TableSessionStatus =
  | 'pending'
  | 'active'
  | 'bill_requested'
  | 'paid'
  | 'closed';
export type TableLiveStatus =
  | 'free'
  | 'pending_session'
  | 'pending_orders'
  | 'occupied'
  | 'bill_requested'
  | 'paid';
export type BillStatus = 'open' | 'requested' | 'paid' | 'closed';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'due';

export interface RestaurantPublicInfo {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  gstin: string | null;
  fssaiNumber: string | null;
  phone: string | null;
  logoUrl: string | null;
  isOpen: boolean;
  acceptingOrders: boolean;
  currentlyWithinTimings: boolean;
  googleReviewUrl: string | null;
  compliance: {
    privacyPolicyText: string | null;
    termsText: string | null;
    cancellationNote: string | null;
    grievanceContactName: string | null;
    grievanceContactEmail: string | null;
    grievanceContactPhone: string | null;
  };
}

export interface QrScanResponse {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    fssaiNumber: string | null;
    isOpen: boolean;
    acceptingOrders: boolean;
    currentlyWithinTimings: boolean;
    googleReviewUrl: string | null;
  };
  table: {
    id: string;
    number: string;
    name: string | null;
    capacity: number;
  };
  session: {
    id: string;
    status: TableSessionStatus;
    sessionToken: string;
    openedAt: string;
    canOrder: boolean;
  } | null;
  message?: string;
}

export interface MenuVariant {
  id: string;
  menuItemId: string;
  name: string;
  priceDelta: number;
  priceDeltaPaise: number;
  absolutePrice: number | null;
  absolutePricePaise: number | null;
  isAvailable: boolean;
  sortOrder: number;
}

export interface MenuAddon {
  id: string;
  menuItemId: string;
  groupName: string | null;
  name: string;
  price: number;
  pricePaise: number;
  maxSelect: number | null;
  isAvailable: boolean;
  sortOrder: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  pricePaise: number;
  imageUrl: string | null;
  isVeg: boolean;
  vegTag: VegTag;
  supportsSpiceLevel: boolean;
  spiceLevels: string[];
  isAvailable: boolean;
  gstRate: number | null;
  variants: MenuVariant[];
  addons: MenuAddon[];
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive?: boolean;
  items: MenuItem[];
}

export interface PublicMenuResponse {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    isOpen: boolean;
    acceptingOrders: boolean;
  };
  categories: MenuCategory[];
}

export interface CartItem {
  cartKey: string;
  menuItemId: string;
  itemName: string;
  vegTag: VegTag;
  basePrice: number;
  variantId?: string;
  variantName?: string;
  addonIds: string[];
  addonNames: string[];
  unitPrice: number;
  quantity: number;
  spiceLevel?: string;
  notes?: string;
}

export interface OrderItemResponse {
  id: string;
  menuItemId: string | null;
  itemName: string;
  variantName: string | null;
  addonNames: string[];
  unitPrice?: number;
  quantity: number;
  lineTotal?: number;
  gstRate?: number;
  spiceLevel: string | null;
  notes: string | null;
  isVoided: boolean;
}

export interface OrderResponse {
  id: string;
  restaurantId: string;
  sessionId: string;
  roundNumber: number;
  status: OrderStatus;
  placedBy: 'customer' | 'staff';
  notes: string | null;
  rejectionReason: string | null;
  subtotal?: number;
  items: OrderItemResponse[];
  tableId?: string;
  tableNumber?: string;
  createdAt: string;
}

export interface BillResponse {
  id: string;
  restaurantId: string;
  sessionId: string;
  invoiceNumber: string | null;
  status: BillStatus;
  pricesIncludeTax: boolean;
  tableLabel: string;
  restaurant: {
    name: string;
    address: string | null;
    gstin: string | null;
    fssaiNumber: string | null;
    phone: string | null;
  };
  items: Array<{
    orderItemId: string;
    orderId: string;
    itemName: string;
    variantName: string | null;
    addonNames: string[];
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    gstRate: number;
  }>;
  menuTotal: number;
  subtotal: number;
  grossDiscount: number;
  discount: number;
  discountReason: string | null;
  serviceCharge: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  paidAmount: number;
  balanceDue: number;
  payments: Array<{
    id: string;
    method: PaymentMethod;
    amount: number;
    reference: string | null;
    paidAt: string;
  }>;
  paidAt: string | null;
}

export interface BillListItem {
  id: string;
  restaurantId: string;
  sessionId: string;
  tableNumber: string;
  invoiceNumber: string | null;
  status: BillStatus;
  subtotal: number;
  discount: number;
  serviceCharge: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  paidAt: string | null;
  createdAt: string;
  payments: Array<{
    id: string;
    method: PaymentMethod;
    amount: number;
    reference: string | null;
    paidAt: string;
  }>;
}

export interface StaffProfile {
  id: string;
  restaurantId: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: StaffRole;
}

export interface TableRecord {
  id: string;
  restaurantId: string;
  number: string;
  name: string | null;
  capacity: number;
  qrToken: string;
  qrUrl: string;
  isActive: boolean;
  currentSessionId: string | null;
  liveStatus: TableLiveStatus;
  currentSession: {
    id: string;
    status: TableSessionStatus;
    openedAt: string;
    pendingOrdersCount: number;
  } | null;
}

export interface ReportSummaryResponse {
  groupBy: 'day' | 'week' | 'month';
  billsCount: number;
  totalRevenue: number;
  totalSubtotal: number;
  totalTax: number;
  totalDiscount: number;
  totalServiceCharge: number;
  averageOrderValue: number;
  paymentSplit: {
    cash: number;
    upi: number;
    card: number;
    due: number;
  };
  reviewsCount: number;
  averageRating: number | null;
  series: Array<{
    period: string;
    billsCount: number;
    revenue: number;
    subtotal: number;
    tax: number;
    discount: number;
  }>;
}

export interface TopItemRow {
  itemName: string;
  quantitySold: number;
  revenue: number;
}
