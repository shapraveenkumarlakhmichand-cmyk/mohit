import {
  BankAccount,
  BankEntry,
  BusinessProfile,
  CrmLeadRecord,
  DeletedInvoiceLog,
  InventoryItem,
  LedgerTransaction,
  PartyRecord,
  PartyTransfer,
  PurchaseOrderRecord,
  QuotationRecord,
  SalesReceipt,
  StaffRecord,
  StockDamageRecord,
} from '../types/erp';

const KEYS = {
  BUSINESS_PROFILE: 'vyapardesk_business_profile_v1',
  TRANSACTIONS: 'vyapardesk_transactions_v1',
  INVENTORY: 'vyapardesk_inventory_v1',
  DAMAGE_LOGS: 'vyapardesk_damage_logs_v1',
  RECEIPTS: 'vyapardesk_receipts_v1',
  DELETED_INVOICES: 'vyapardesk_deleted_invoices_v1',
  CUSTOMERS: 'vyapardesk_customers_v1',
  STAFF: 'vyapardesk_staff_v1',
  QUOTATIONS: 'vyapardesk_quotations_v1',
  PURCHASE_ORDERS: 'vyapardesk_purchase_orders_v1',
  CRM_LEADS: 'vyapardesk_crm_leads_v1',
  BANK_ACCOUNTS: 'vyapardesk_bank_accounts_v1',
  BANK_ENTRIES: 'vyapardesk_bank_entries_v1',
  PARTY_TRANSFERS: 'vyapardesk_party_transfers_v1',
  LAST_BACKUP: 'vyapardesk_last_backup_v1',
} as const;

export const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  businessName: '',
  phone: '',
  email: '',
  address: '',
  state: '',
  gstNumber: '',
  bankName: '',
  accountNumber: '',
  ifscCode: '',
  accountHolderName: '',
  upiId: '',
  ownerSignatureBase64: '',
  allowNegativeStock: false,
  updatedAt: '',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.localStorage.setItem(KEYS.LAST_BACKUP, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

export function getBusinessProfile(): BusinessProfile {
  return {
    ...DEFAULT_BUSINESS_PROFILE,
    ...safeRead<Partial<BusinessProfile>>(KEYS.BUSINESS_PROFILE, {}),
  };
}

export function saveBusinessProfile(profile: BusinessProfile): boolean {
  const payload: BusinessProfile = {
    ...profile,
    gstNumber: profile.gstNumber.trim().toUpperCase(),
    ifscCode: profile.ifscCode.trim().toUpperCase(),
    allowNegativeStock: Boolean(profile.allowNegativeStock),
    updatedAt: new Date().toISOString(),
  };
  return safeWrite(KEYS.BUSINESS_PROFILE, payload);
}

export function getTransactions(): LedgerTransaction[] {
  return safeRead<LedgerTransaction[]>(KEYS.TRANSACTIONS, []);
}

export function saveTransactions(items: LedgerTransaction[]): boolean {
  return safeWrite(KEYS.TRANSACTIONS, items);
}

export function getInventory(): InventoryItem[] {
  return safeRead<InventoryItem[]>(KEYS.INVENTORY, []);
}

export function saveInventory(items: InventoryItem[]): boolean {
  return safeWrite(KEYS.INVENTORY, items);
}

export function getDamageLogs(): StockDamageRecord[] {
  return safeRead<StockDamageRecord[]>(KEYS.DAMAGE_LOGS, []);
}

export function saveDamageLogs(items: StockDamageRecord[]): boolean {
  return safeWrite(KEYS.DAMAGE_LOGS, items);
}

export function getReceipts(): SalesReceipt[] {
  return safeRead<SalesReceipt[]>(KEYS.RECEIPTS, []);
}

export function saveReceipts(items: SalesReceipt[]): boolean {
  return safeWrite(KEYS.RECEIPTS, items);
}

export function getDeletedInvoices(): DeletedInvoiceLog[] {
  return safeRead<DeletedInvoiceLog[]>(KEYS.DELETED_INVOICES, []);
}

export function saveDeletedInvoices(items: DeletedInvoiceLog[]): boolean {
  return safeWrite(KEYS.DELETED_INVOICES, items);
}

export function getCustomers(): PartyRecord[] {
  return safeRead<PartyRecord[]>(KEYS.CUSTOMERS, []);
}

export function saveCustomers(items: PartyRecord[]): boolean {
  return safeWrite(KEYS.CUSTOMERS, items);
}

export function getStaff(): StaffRecord[] {
  return safeRead<StaffRecord[]>(KEYS.STAFF, []);
}

export function saveStaff(items: StaffRecord[]): boolean {
  return safeWrite(KEYS.STAFF, items);
}

export function getQuotations(): QuotationRecord[] {
  return safeRead<QuotationRecord[]>(KEYS.QUOTATIONS, []);
}

export function saveQuotations(items: QuotationRecord[]): boolean {
  return safeWrite(KEYS.QUOTATIONS, items);
}

export function getPurchaseOrders(): PurchaseOrderRecord[] {
  return safeRead<PurchaseOrderRecord[]>(KEYS.PURCHASE_ORDERS, []);
}

export function savePurchaseOrders(items: PurchaseOrderRecord[]): boolean {
  return safeWrite(KEYS.PURCHASE_ORDERS, items);
}

export function getCrmLeads(): CrmLeadRecord[] {
  return safeRead<CrmLeadRecord[]>(KEYS.CRM_LEADS, []);
}

export function saveCrmLeads(items: CrmLeadRecord[]): boolean {
  return safeWrite(KEYS.CRM_LEADS, items);
}

export function getBankAccounts(): BankAccount[] {
  return safeRead<BankAccount[]>(KEYS.BANK_ACCOUNTS, []);
}

export function saveBankAccounts(items: BankAccount[]): boolean {
  return safeWrite(KEYS.BANK_ACCOUNTS, items);
}

export function getBankEntries(): BankEntry[] {
  return safeRead<BankEntry[]>(KEYS.BANK_ENTRIES, []);
}

export function saveBankEntries(items: BankEntry[]): boolean {
  return safeWrite(KEYS.BANK_ENTRIES, items);
}

export function getPartyTransfers(): PartyTransfer[] {
  return safeRead<PartyTransfer[]>(KEYS.PARTY_TRANSFERS, []);
}

export function savePartyTransfers(items: PartyTransfer[]): boolean {
  return safeWrite(KEYS.PARTY_TRANSFERS, items);
}

export function getLastLocalBackupTime(): string | null {
  try {
    return window.localStorage.getItem(KEYS.LAST_BACKUP);
  } catch {
    return null;
  }
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function exportFullBackupJson(): string {
  const businessProfile = getBusinessProfile();
  const bundle = {
    exportedAt: new Date().toISOString(),
    app: businessProfile.businessName.trim() || 'MOHIT',
    businessProfile,
    transactions: getTransactions(),
    inventory: getInventory(),
    damageLogs: getDamageLogs(),
    receipts: getReceipts(),
    deletedInvoices: getDeletedInvoices(),
    customers: getCustomers(),
    staff: getStaff(),
    quotations: getQuotations(),
    purchaseOrders: getPurchaseOrders(),
    crmLeads: getCrmLeads(),
    bankAccounts: getBankAccounts(),
    bankEntries: getBankEntries(),
    partyTransfers: getPartyTransfers(),
  };
  return JSON.stringify(bundle, null, 2);
}

export function exportTransactionsCsv(transactions: LedgerTransaction[]): string {
  const header = ['Date', 'Type', 'Party', 'Description', 'Payment Mode', 'Amount (INR)'];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = transactions.map((tx) =>
    [tx.date, tx.type, tx.partyName, tx.description, tx.paymentMode, tx.amount.toFixed(2)]
      .map(escape)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}
