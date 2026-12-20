import {
  getStoredCredentials,
  restoreOwnerCredentials,
  StoredCredentials,
} from './authService';
import {
  getSavedFirebaseConfig,
  isFirebaseConfigComplete,
  normalizeFirebaseConfig,
  saveFirebaseConfigToStorage,
} from './firebaseSyncService';
import {
  getGoogleSheetConfig,
  saveGoogleSheetConfig,
} from './googleSheetSyncService';
import {
  DEFAULT_BUSINESS_PROFILE,
  getBankAccounts,
  getBankEntries,
  getBusinessProfile,
  getCrmLeads,
  getCustomers,
  getDamageLogs,
  getDeletedInvoices,
  getInventory,
  getPartyTransfers,
  getPurchaseOrders,
  getQuotations,
  getReceipts,
  getStaff,
  getTransactions,
  saveBankAccounts,
  saveBankEntries,
  saveBusinessProfile,
  saveCrmLeads,
  saveCustomers,
  saveDamageLogs,
  saveDeletedInvoices,
  saveInventory,
  savePartyTransfers,
  savePurchaseOrders,
  saveQuotations,
  saveReceipts,
  saveStaff,
  saveTransactions,
} from './storageService';
import {
  BankAccount,
  BankEntry,
  BusinessProfile,
  CrmLeadRecord,
  DeletedInvoiceLog,
  FirebaseWebConfig,
  GoogleSheetSyncConfig,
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

const LAST_MANUAL_BACKUP_KEY = 'vyapardesk_last_manual_backup_v1';

export interface FullBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  app: string;
  businessProfile: BusinessProfile;
  ownerCredentials?: StoredCredentials;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  damageLogs: StockDamageRecord[];
  receipts: SalesReceipt[];
  deletedInvoices?: DeletedInvoiceLog[];
  customers: PartyRecord[];
  staff: StaffRecord[];
  quotations?: QuotationRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  crmLeads?: CrmLeadRecord[];
  bankAccounts?: BankAccount[];
  bankEntries?: BankEntry[];
  partyTransfers?: PartyTransfer[];
  firebaseConfig?: FirebaseWebConfig;
  googleSheetConfig?: GoogleSheetSyncConfig;
}

export interface BackupSummary {
  businessName: string;
  exportedAt: string;
  inventoryCount: number;
  customersCount: number;
  billsCount: number;
  transactionsCount: number;
  staffCount: number;
  damageLogsCount: number;
  hasSignature: boolean;
  hasLoginCredentials: boolean;
  hasFirebaseConfig: boolean;
  hasGoogleSheetConfig: boolean;
}

export function getLastManualBackupAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_MANUAL_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function recordManualBackupTimestamp(): string {
  const nowIso = new Date().toISOString();
  try {
    window.localStorage.setItem(LAST_MANUAL_BACKUP_KEY, nowIso);
  } catch {
    // Ignore storage errors
  }
  return nowIso;
}

export function formatBackupTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function getBackupFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `BusinessBackup_${y}-${m}-${d}_${hh}-${mm}.json`;
}

export function buildFullBackupBundle(): FullBackupBundle {
  const businessProfile = getBusinessProfile();
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    app: businessProfile.businessName.trim() || 'MOHIT',
    businessProfile,
    ownerCredentials: getStoredCredentials(),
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
    firebaseConfig: getSavedFirebaseConfig(),
    googleSheetConfig: getGoogleSheetConfig(),
  };
}

export function triggerJsonFileDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openExternalTabSafely(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function parseAndValidateBackupFile(
  rawText: string
): { ok: true; bundle: FullBackupBundle; summary: BackupSummary } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'The selected file is not valid JSON. Please pick a valid BusinessBackup .json file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Invalid backup structure. Expected a Business Backup JSON object.',
    };
  }

  const obj = parsed as Partial<FullBackupBundle>;

  const hasKnownSection =
    'businessProfile' in obj ||
    'transactions' in obj ||
    'inventory' in obj ||
    'customers' in obj ||
    'staff' in obj ||
    'receipts' in obj;

  if (!hasKnownSection) {
    return {
      ok: false,
      error: 'This JSON file does not appear to be a backup from this Business Management App.',
    };
  }

  const businessProfile: BusinessProfile = {
    ...DEFAULT_BUSINESS_PROFILE,
    ...(obj.businessProfile && typeof obj.businessProfile === 'object' ? obj.businessProfile : {}),
  };

  const transactions = Array.isArray(obj.transactions) ? obj.transactions : [];
  const inventory = Array.isArray(obj.inventory) ? obj.inventory : [];
  const damageLogs = Array.isArray(obj.damageLogs) ? obj.damageLogs : [];
  const receipts = Array.isArray(obj.receipts) ? obj.receipts : [];
  const deletedInvoices = Array.isArray(obj.deletedInvoices) ? obj.deletedInvoices : [];
  const customers = Array.isArray(obj.customers) ? obj.customers : [];
  const staff = Array.isArray(obj.staff) ? obj.staff : [];
  const quotations = Array.isArray(obj.quotations) ? obj.quotations : [];
  const purchaseOrders = Array.isArray(obj.purchaseOrders) ? obj.purchaseOrders : [];
  const crmLeads = Array.isArray(obj.crmLeads) ? obj.crmLeads : [];
  const bankAccounts = Array.isArray(obj.bankAccounts) ? obj.bankAccounts : [];
  const bankEntries = Array.isArray(obj.bankEntries) ? obj.bankEntries : [];
  const partyTransfers = Array.isArray(obj.partyTransfers) ? obj.partyTransfers : [];

  const firebaseConfig = obj.firebaseConfig
    ? normalizeFirebaseConfig(obj.firebaseConfig)
    : undefined;

  const googleSheetConfig = obj.googleSheetConfig
    ? {
        webAppUrl: String(obj.googleSheetConfig.webAppUrl ?? '').trim(),
        autoSyncOnSave: Boolean(obj.googleSheetConfig.autoSyncOnSave),
        lastSyncedAt: String(obj.googleSheetConfig.lastSyncedAt ?? ''),
      }
    : undefined;

  const bundle: FullBackupBundle = {
    schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    app: typeof obj.app === 'string' ? obj.app : businessProfile.businessName || 'MOHIT',
    businessProfile,
    ownerCredentials: obj.ownerCredentials,
    transactions,
    inventory,
    damageLogs,
    receipts,
    deletedInvoices,
    customers,
    staff,
    quotations,
    purchaseOrders,
    crmLeads,
    bankAccounts,
    bankEntries,
    partyTransfers,
    firebaseConfig,
    googleSheetConfig,
  };

  const salesTxCount = transactions.filter((t) => t.type === 'sale').length;
  const billsCount = Math.max(receipts.length, salesTxCount);

  const summary: BackupSummary = {
    businessName: businessProfile.businessName.trim() || bundle.app || 'Business Workspace',
    exportedAt: bundle.exportedAt,
    inventoryCount: inventory.length,
    customersCount: customers.length,
    billsCount,
    transactionsCount: transactions.length,
    staffCount: staff.length,
    damageLogsCount: damageLogs.length,
    hasSignature: Boolean(businessProfile.ownerSignatureBase64),
    hasLoginCredentials: Boolean(
      obj.ownerCredentials?.username && obj.ownerCredentials?.password
    ),
    hasFirebaseConfig: Boolean(firebaseConfig && isFirebaseConfigComplete(firebaseConfig)),
    hasGoogleSheetConfig: Boolean(googleSheetConfig?.webAppUrl),
  };

  return { ok: true, bundle, summary };
}

export function applyFullBackupRestore(bundle: FullBackupBundle): { ok: boolean; error?: string } {
  try {
    const profileOk = saveBusinessProfile(bundle.businessProfile);
    const txOk = saveTransactions(bundle.transactions);
    const invOk = saveInventory(bundle.inventory);
    const dmgOk = saveDamageLogs(bundle.damageLogs);
    const rcptOk = saveReceipts(bundle.receipts);
    if (Array.isArray(bundle.deletedInvoices)) {
      saveDeletedInvoices(bundle.deletedInvoices);
    }
    const custOk = saveCustomers(bundle.customers);
    const staffOk = saveStaff(bundle.staff);
    if (Array.isArray(bundle.quotations)) {
      saveQuotations(bundle.quotations);
    }
    if (Array.isArray(bundle.purchaseOrders)) {
      savePurchaseOrders(bundle.purchaseOrders);
    }
    if (Array.isArray(bundle.crmLeads)) {
      saveCrmLeads(bundle.crmLeads);
    }
    if (Array.isArray(bundle.bankAccounts)) {
      saveBankAccounts(bundle.bankAccounts);
    }
    if (Array.isArray(bundle.bankEntries)) {
      saveBankEntries(bundle.bankEntries);
    }
    if (Array.isArray(bundle.partyTransfers)) {
      savePartyTransfers(bundle.partyTransfers);
    }

    if (bundle.ownerCredentials) {
      restoreOwnerCredentials(bundle.ownerCredentials);
    }
    if (bundle.firebaseConfig) {
      saveFirebaseConfigToStorage(bundle.firebaseConfig);
    }
    if (bundle.googleSheetConfig) {
      saveGoogleSheetConfig(bundle.googleSheetConfig);
    }

    if (!profileOk || !txOk || !invOk || !dmgOk || !rcptOk || !custOk || !staffOk) {
      return {
        ok: false,
        error: 'Browser storage quota exceeded while restoring some records.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unexpected error while writing restored backup to browser storage.',
    };
  }
}
