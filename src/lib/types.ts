export type CurrencyCode = "INR" | "USD" | "EUR";

export type AppMode = "receipt" | "rickshaw" | "trip";

export interface Person {
  id: string;
  name: string;
  color: string;
}

export interface BillItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number; // in major currency units (e.g., rupees/dollars)
  sharedBy: string[]; // person IDs
}

export interface BillExtras {
  taxPercent: number; // e.g., GST 5% or 18%
  taxAmount?: number; // optional flat tax amount (e.g., $0.78 on mixed-tax grocery receipts)
  serviceChargePercent: number; // e.g., 10%
  tipPercent: number; // e.g., 5%
  discountAmount: number; // flat amount in major units
}

export interface TripExpense {
  id: string;
  title: string;
  amount: number; // in major units
  paidBy: string; // person ID
  splitAmong: string[]; // person IDs
  createdAt: string;
}

export interface RickshawRide {
  id: string;
  route: string;
  fare: number; // in major units
  paidBy: string; // person ID
  riders: Array<{
    personId: string;
    weight: number; // 1 = full ride, 0.5 = half-way drop, etc.
  }>;
  createdAt: string;
}

export interface SplitSnapState {
  version: 1;
  mode: AppMode;
  title: string;
  currency: CurrencyCode;
  upiId: string;
  payeeName: string;
  people: Person[];
  items: BillItem[];
  extras: BillExtras;
  tripExpenses: TripExpense[];
  rickshawRides?: RickshawRide[];
}

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: { code: "INR", symbol: "₹", label: "INR (₹)", locale: "en-IN" },
  USD: { code: "USD", symbol: "$", label: "USD ($)", locale: "en-US" },
  EUR: { code: "EUR", symbol: "€", label: "EUR (€)", locale: "en-IE" },
};

export const PERSON_COLORS = [
  "#059669", // emerald-600
  "#0284c7", // sky-600
  "#7c3aed", // violet-600
  "#d97706", // amber-600
  "#e11d48", // rose-600
  "#0d9488", // teal-600
  "#4f46e5", // indigo-600
  "#ea580c", // orange-600
];
