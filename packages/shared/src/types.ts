export type Role = 'owner' | 'employee';
export type MovementType = 'sale' | 'restock' | 'damage' | 'loss' | 'adjustment';
export type SaleStatus = 'completed' | 'cancelled' | 'refunded';

export type Product = {
  id: string;
  storeId: string;
  spuCode: string;
  name: string;
  category?: string;
  sku?: string;
  imageUrl?: string;
  description?: string;
  costPrice: number;
  salePrice: number;
  stock: number;
  minStock: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Sale = {
  id: string;
  storeId: string;
  userId: string;
  totalAmount: number;
  currency: string;
  paymentMethod?: string;
  paymentReference?: string;
  customerName?: string;
  customerPhone?: string;
  status: SaleStatus;
  createdAt: string;
  syncedAt?: string;
  deviceId?: string;
};

export type SaleItem = {
  id: string;
  saleId: string;
  productId?: string;
  variantId?: string;
  productNameSnapshot: string;
  priceSnapshot: number;
  quantity: number;
  subtotal: number;
};

export type StockMovement = {
  id: string;
  storeId: string;
  productId: string;
  variantId?: string;
  movementType: MovementType;
  quantityChange: number;
  reason?: string;
  userId?: string;
  referenceId?: string;
  createdAt: string;
  syncedAt?: string;
};

export type Device = {
  id: string;
  storeId: string;
  deviceName?: string;
  publicKey?: string;
  lastSeenAt?: string;
  isActive: boolean;
};

export type SyncEvent = {
  id: string;
  storeId: string;
  entityType: string;
  entityId: string;
  action: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
};
