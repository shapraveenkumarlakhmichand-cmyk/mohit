export enum NavTabId {
  Dashboard = 'dashboard',
  SalesBilling = 'sales-billing',
  Quotations = 'quotations',
  Catalogue = 'catalogue',
  Purchase = 'purchase',
  CustomersOrders = 'customers-orders',
  StockInventory = 'stock-inventory',
  IncomeExpense = 'income-expense',
  BankOutstanding = 'bank-outstanding',
  StaffWages = 'staff-wages',
  Reports = 'reports',
  GoogleSheetSync = 'google-sheet-sync',
  Settings = 'settings',
}

export interface BusinessProfile {
  businessName: string;
  phone: string;
  email: string;
  address: string;
  state: string;
  gstNumber: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  accountHolderName: string;
  upiId: string;
  ownerSignatureBase64: string;
  allowNegativeStock?: boolean;
  updatedAt: string;
}

export interface AuthSession {
  username: string;
  displayName: string;
  role: 'owner';
  authProvider: 'local-demo' | 'firebase';
  loggedInAt: number;
  lastActivityAt: number;
}

export type TransactionType = 'sale' | 'purchase' | 'income' | 'expense';

export interface LedgerTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  partyName: string;
  description: string;
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  category?: 'general' | 'customer_receipt' | 'supplier_payment' | 'credit_return' | 'debit_return';
  linkedRef?: string;
  linkedItems?: Array<{ itemId: string; quantity: number; name?: string }>;
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  category?: string;
  unit: string;
  quantity: number;
  reorderLevel: number;
  purchasePrice?: number;
  unitPrice: number; // Selling Price
  gstPercent?: number;
  hsnCode?: string;
  batchNo?: string;
  expiryDate?: string; // YYYY-MM-DD
  damagedQuantity?: number;
  photoUrl?: string;
  isArchived?: boolean;
  updatedAt: string;
}

export interface StockDamageRecord {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  quantity: number;
  reason: string;
  date: string;
  updatedAt?: string;
  createdAt: string;
}

export interface CartItem {
  itemId: string;
  sku: string;
  barcode?: string;
  name: string;
  category?: string;
  unit: string;
  unitPrice: number;
  gstPercent: number;
  hsnCode?: string;
  quantity: number;
  photoUrl?: string;
}

export interface PartyNote {
  id: string;
  text: string;
  createdAt: string;
}

export type PartyType = 'Customer' | 'Supplier' | 'Both';
export type OrderTrackingStatus = 'Pending' | 'Packed' | 'Dispatched' | 'Delivered';

export interface PartyRecord {
  id: string;
  name: string;
  partyType?: PartyType;
  phone: string;
  email?: string;
  address?: string;
  gstin: string;
  city: string;
  state?: string;
  openingBalance?: number;
  openingBalanceType?: 'Dr' | 'Cr';
  balance: number;
  creditLimit?: number;
  orderStatus?: OrderTrackingStatus;
  orderNotes?: string;
  orderFollowUpDate?: string;
  notes?: PartyNote[];
  updatedAt?: string;
  createdAt: string;
}

export interface StaffRecord {
  id: string;
  name: string;
  role: string;
  phone: string;
  monthlyWage: number;
  status: 'Active' | 'On Leave';
  updatedAt?: string;
  createdAt: string;
}

export interface SalesReceipt {
  id: string;
  invoiceNumber: string;
  date: string;
  time: string;
  partyName: string;
  partyGstin?: string;
  partyCity?: string;
  partyState?: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  items: CartItem[];
  subtotal: number;
  gstTotal: number;
  taxMode?: 'cgst-sgst' | 'igst' | 'none';
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  grandTotal: number;
  showGstDetails?: boolean;
  isReturned?: boolean;
  returnedAt?: string;
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface DeletedInvoiceLog {
  id: string;
  originalReceiptId: string;
  invoiceNumber: string;
  date: string;
  partyName: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  grandTotal: number;
  itemsSummary: string;
  wasReturned?: boolean;
  reversedStockItems: number;
  reversedCustomerDue: number;
  removedTransactionsCount: number;
  deletedAt: string;
  reason?: string;
  attachmentName?: string;
}

export type QuotationStatus = 'Draft' | 'Sent' | 'Confirmed' | 'Invoiced' | 'Cancelled';

export interface QuotationRecord {
  id: string;
  quoteNumber: string;
  date: string;
  validUntil: string;
  customerId?: string;
  partyName: string;
  partyGstin?: string;
  partyPhone?: string;
  items: CartItem[];
  subtotal: number;
  gstTotal: number;
  grandTotal: number;
  showGstDetails?: boolean;
  notes?: string;
  status: QuotationStatus;
  linkedInvoiceNumber?: string;
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}

export type PurchaseOrderStatus = 'RFQ' | 'Ordered' | 'Received' | 'Cancelled';

export interface PurchaseOrderItem {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
}

export interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  date: string;
  expectedDate?: string;
  supplierName: string;
  supplierPhone?: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  items: PurchaseOrderItem[];
  totalAmount: number;
  notes?: string;
  status: PurchaseOrderStatus;
  receivedAt?: string;
  isReturned?: boolean;
  returnedAt?: string;
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}

export type CrmLeadStage = 'New' | 'Qualified' | 'Proposal' | 'Won' | 'Lost';

export interface CrmLeadRecord {
  id: string;
  title: string;
  companyName: string;
  contactName: string;
  phone: string;
  city?: string;
  expectedValue: number;
  nextFollowUp?: string;
  notes?: string;
  stage: CrmLeadStage;
  createdAt: string;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export type FirebaseConnectionState =
  | 'not-configured'
  | 'connecting'
  | 'connected'
  | 'error';

export interface GoogleSheetSyncConfig {
  webAppUrl: string;
  autoSyncOnSave: boolean;
  lastSyncedAt: string;
}

export interface BankAccount {
  id: string;
  accountName: string; // e.g., "SBI Current A/C"
  bankName: string;
  accountNumber: string; // Last 4 or full
  ifscCode?: string;
  openingBalance: number;
  isDefault?: boolean;
  updatedAt?: string;
  createdAt: string;
}

export type BankEntryKind = 'deposit' | 'withdrawal' | 'cash_to_bank' | 'bank_to_cash';

export interface BankEntry {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  kind: BankEntryKind;
  partyName: string;
  reference?: string; // UTR / Cheque No
  notes?: string;
  amount: number;
  linkedPurpose?: 'general' | 'customer_receipt' | 'supplier_payment';
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface PartyTransfer {
  id: string;
  date: string; // YYYY-MM-DD
  fromCustomerId: string;
  fromCustomerName: string; // Customer C
  toSupplierName: string; // Supplier A
  amount: number;
  appliedToCustomer: number; // Exact deduction made from customer.balance for clean undo
  hasBankLeg?: boolean;
  bankLegMode?: 'Bank Transfer' | 'UPI' | 'Cash';
  reference?: string; // UTR / Ref No
  notes?: string;
  attachmentBase64?: string;
  attachmentName?: string;
  updatedAt?: string;
  createdAt: string;
}
