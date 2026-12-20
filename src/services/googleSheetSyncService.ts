import {
  BusinessProfile,
  GoogleSheetSyncConfig,
  InventoryItem,
  LedgerTransaction,
  PartyRecord,
  StaffRecord,
  StockDamageRecord,
} from '../types/erp';

const SHEET_SYNC_STORAGE_KEY = 'vyapardesk_google_sheet_sync_v1';

export const DEFAULT_GOOGLE_SHEET_CONFIG: GoogleSheetSyncConfig = {
  webAppUrl: '',
  autoSyncOnSave: false,
  lastSyncedAt: '',
};

export interface SheetSyncPayload {
  syncedAt: string;
  businessName: string;
  businessProfile: Omit<BusinessProfile, 'ownerSignatureBase64'>;
  sales: LedgerTransaction[];
  purchases: LedgerTransaction[];
  expenses: LedgerTransaction[];
  income: LedgerTransaction[];
  stock: Array<{
    sku: string;
    barcode: string;
    name: string;
    category: string;
    unit: string;
    quantity: number;
    reorderLevel: number;
    purchasePrice: number;
    sellingPrice: number;
    gstPercent: number;
    batchNo: string;
    expiryDate: string;
    damagedQuantity: number;
  }>;
  damageLogs?: StockDamageRecord[];
  customers: PartyRecord[];
  staff: StaffRecord[];
}

export function getGoogleSheetConfig(): GoogleSheetSyncConfig {
  try {
    const raw = window.localStorage.getItem(SHEET_SYNC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GOOGLE_SHEET_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GoogleSheetSyncConfig>;
    return {
      webAppUrl: String(parsed.webAppUrl ?? '').trim(),
      autoSyncOnSave: Boolean(parsed.autoSyncOnSave),
      lastSyncedAt: String(parsed.lastSyncedAt ?? ''),
    };
  } catch {
    return { ...DEFAULT_GOOGLE_SHEET_CONFIG };
  }
}

export function saveGoogleSheetConfig(config: GoogleSheetSyncConfig): boolean {
  try {
    const clean: GoogleSheetSyncConfig = {
      webAppUrl: config.webAppUrl.trim(),
      autoSyncOnSave: Boolean(config.autoSyncOnSave),
      lastSyncedAt: config.lastSyncedAt || '',
    };
    window.localStorage.setItem(SHEET_SYNC_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearGoogleSheetConfig(): void {
  try {
    window.localStorage.removeItem(SHEET_SYNC_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function isValidAppsScriptUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildSheetSyncPayload(input: {
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  damageLogs?: StockDamageRecord[];
  customers: PartyRecord[];
  staff: StaffRecord[];
}): SheetSyncPayload {
  const { ownerSignatureBase64: _sig, ...profileWithoutSignature } = input.profile;

  return {
    syncedAt: new Date().toISOString(),
    businessName: input.profile.businessName.trim() || 'MOHIT',
    businessProfile: profileWithoutSignature,
    sales: input.transactions.filter((t) => t.type === 'sale'),
    purchases: input.transactions.filter((t) => t.type === 'purchase'),
    expenses: input.transactions.filter((t) => t.type === 'expense'),
    income: input.transactions.filter((t) => t.type === 'income'),
    stock: input.inventory.map((item) => ({
      sku: item.sku,
      barcode: item.barcode || '',
      name: item.name,
      category: item.category || '',
      unit: item.unit,
      quantity: item.quantity,
      reorderLevel: item.reorderLevel,
      purchasePrice: item.purchasePrice ?? 0,
      sellingPrice: item.unitPrice,
      gstPercent: item.gstPercent ?? 0,
      batchNo: item.batchNo || '',
      expiryDate: item.expiryDate || '',
      damagedQuantity: item.damagedQuantity ?? 0,
    })),
    damageLogs: input.damageLogs || [],
    customers: input.customers,
    staff: input.staff,
  };
}

export async function syncAllDataToGoogleSheet(
  webAppUrl: string,
  payload: SheetSyncPayload
): Promise<{ ok: boolean; syncedAt?: string; note?: string; error?: string }> {
  const trimmedUrl = webAppUrl.trim();
  if (!isValidAppsScriptUrl(trimmedUrl)) {
    return { ok: false, error: 'Please enter a valid Google Apps Script Web App URL (https://...).' };
  }

  const body = JSON.stringify(payload);

  try {
    // Use text/plain to avoid CORS OPTIONS preflight failures on Google Apps Script Web Apps
    const response = await fetch(trimmedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body,
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Google Sheet endpoint returned HTTP ${response.status}. Check Web App deployment permissions ("Anyone").`,
      };
    }

    return {
      ok: true,
      syncedAt: payload.syncedAt,
      note: 'All records synced to Google Sheet.',
    };
  } catch {
    // Google Apps Script 302 redirects sometimes trigger CORS opaque errors in browsers even when POST succeeds.
    try {
      await fetch(trimmedUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body,
      });
      return {
        ok: true,
        syncedAt: payload.syncedAt,
        note: 'Sync request sent to Google Sheet Web App.',
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while reaching Google Sheet URL. Please verify your internet connection and URL.',
      };
    }
  }
}

export const GOOGLE_APPS_SCRIPT_SNIPPET = `function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    writeSheet(ss, 'Sales', ['Date', 'Party', 'Description', 'Payment Mode', 'Amount'], (data.sales || []).map(function(r) {
      return [r.date, r.partyName, r.description, r.paymentMode, r.amount];
    }));

    writeSheet(ss, 'Purchases', ['Date', 'Supplier', 'Description', 'Payment Mode', 'Amount'], (data.purchases || []).map(function(r) {
      return [r.date, r.partyName, r.description, r.paymentMode, r.amount];
    }));

    writeSheet(ss, 'Expenses', ['Date', 'Head', 'Description', 'Payment Mode', 'Amount'], (data.expenses || []).map(function(r) {
      return [r.date, r.partyName, r.description, r.paymentMode, r.amount];
    }));

    writeSheet(ss, 'Stock', ['SKU', 'Barcode', 'Name', 'Category', 'Qty', 'Unit', 'Purchase Price', 'Selling Price', 'GST %', 'Batch No', 'Expiry', 'Damaged Qty'], (data.stock || []).map(function(r) {
      return [r.sku, r.barcode, r.name, r.category, r.quantity, r.unit, r.purchasePrice, r.sellingPrice, r.gstPercent, r.batchNo || '', r.expiryDate, r.damagedQuantity || 0];
    }));

    writeSheet(ss, 'DamageLogs', ['Date', 'SKU', 'Item Name', 'Qty Deducted', 'Reason'], (data.damageLogs || []).map(function(r) {
      return [r.date, r.sku, r.itemName, r.quantity, r.reason];
    }));

    writeSheet(ss, 'Parties', ['Name', 'Type', 'Phone', 'Email', 'City', 'State', 'Address', 'GSTIN', 'Opening Balance', 'Dr/Cr', 'Current Balance', 'Order Status', 'Follow-Up Date', 'Order Notes'], (data.customers || []).map(function(r) {
      return [r.name, r.partyType || 'Customer', r.phone, r.email || '', r.city, r.state || '', r.address || '', r.gstin, r.openingBalance || 0, r.openingBalanceType || 'Dr', r.balance, r.orderStatus || '', r.orderFollowUpDate || '', r.orderNotes || ''];
    }));

    writeSheet(ss, 'Staff', ['Name', 'Role', 'Phone', 'Monthly Wage', 'Status'], (data.staff || []).map(function(r) {
      return [r.name, r.role, r.phone, r.monthlyWage, r.status];
    }));

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', syncedAt: data.syncedAt }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function writeSheet(ss, name, headers, rows) {
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}`;
