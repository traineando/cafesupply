export interface ProductVariant {
  name: string;
  options?: string[];
  optionPrices?: Record<string, number>;
  price?: number;
}

export interface ProductCombination {
  id: string;
  selections: Record<string, string>;
  price: number;
  originalPrice?: number;
  sku?: string;
  ean?: string;
  stock?: number;
  enabled?: boolean;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  image: string;
  description?: string;
  variants?: ProductVariant[];
  combinations?: ProductCombination[];
  sku?: string;
}

export interface CartItem extends Product {
  cartId: string;
  quantity: number;
  selectedVariants?: Record<string, string>;
}

export interface VariantType {
  id: string;
  name: string;
  options: string[];
}

export interface Order {
  id: string;
  date: string;
  subtotal: number;
  shipping: number;
  total: number;
  items: CartItem[];
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  deliveryAddress?: string;
  billingAddress?: string;
  paymentMethod?: 'bizum' | 'transfer' | 'cod' | 'paypal' | 'card';
  status: string;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded';
}

export interface UserProfile {
  uid: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  deliveryAddress?: string;
  billingAddress?: string;
  role: 'client' | 'admin';
  updatedAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  orderId: string;
  title: string;
  message: string;
  status: string;
  read: boolean;
  createdAt: string;
}
