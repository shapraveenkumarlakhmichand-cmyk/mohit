import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import { doc, Firestore, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { StoredCredentials } from './authService';
import {
  BankAccount,
  BankEntry,
  BusinessProfile,
  CrmLeadRecord,
  DeletedInvoiceLog,
  FirebaseWebConfig,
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

const FIREBASE_CONFIG_STORAGE_KEY = 'vyapardesk_firebase_config_v1';
const FIRESTORE_COLLECTION = 'erp_workspace';
const FIREBASE_APP_NAME = 'erp_cloud_spark_instance';
const FIRESTORE_TIMEOUT_MS = 8000;

export const EMPTY_FIREBASE_CONFIG: FirebaseWebConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

export type CloudDatasetMap = {
  businessProfile: BusinessProfile;
  ownerCredentials: StoredCredentials;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  damageLogs: StockDamageRecord[];
  receipts: SalesReceipt[];
  deletedInvoices: DeletedInvoiceLog[];
  customers: PartyRecord[];
  staff: StaffRecord[];
  quotations: QuotationRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  crmLeads: CrmLeadRecord[];
  bankAccounts: BankAccount[];
  bankEntries: BankEntry[];
  partyTransfers: PartyTransfer[];
};

export type CloudDatasetKey = keyof CloudDatasetMap;

let activeApp: FirebaseApp | null = null;
let activeDb: Firestore | null = null;
let activeConfigKey: string | null = null;

function withTimeout<T>(promise: Promise<T>, timeoutMs = FIRESTORE_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Connection timed out while reaching Firestore.'));
    }, timeoutMs);

    promise
      .then((res) => {
        window.clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

export function normalizeFirebaseConfig(config: Partial<FirebaseWebConfig>): FirebaseWebConfig {
  return {
    apiKey: String(config.apiKey ?? '').trim(),
    authDomain: String(config.authDomain ?? '').trim(),
    projectId: String(config.projectId ?? '').trim(),
    storageBucket: String(config.storageBucket ?? '').trim(),
    messagingSenderId: String(config.messagingSenderId ?? '').trim(),
    appId: String(config.appId ?? '').trim(),
  };
}

export function isFirebaseConfigComplete(config: FirebaseWebConfig): boolean {
  const clean = normalizeFirebaseConfig(config);
  return Boolean(clean.apiKey && clean.projectId && clean.appId);
}

export function getSavedFirebaseConfig(): FirebaseWebConfig {
  try {
    const raw = window.localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY);
    if (!raw) return { ...EMPTY_FIREBASE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
    return normalizeFirebaseConfig(parsed);
  } catch {
    return { ...EMPTY_FIREBASE_CONFIG };
  }
}

export function saveFirebaseConfigToStorage(config: FirebaseWebConfig): boolean {
  try {
    const clean = normalizeFirebaseConfig(config);
    window.localStorage.setItem(FIREBASE_CONFIG_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export async function clearFirebaseConfig(): Promise<void> {
  try {
    window.localStorage.removeItem(FIREBASE_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  await teardownFirebaseClient();
}

export async function teardownFirebaseClient(): Promise<void> {
  activeDb = null;
  activeConfigKey = null;
  if (activeApp) {
    const appToDelete = activeApp;
    activeApp = null;
    try {
      await deleteApp(appToDelete);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function isFirestoreActive(): boolean {
  return Boolean(activeDb);
}

export async function initializeFirebaseFromConfig(
  rawConfig: FirebaseWebConfig
): Promise<{ ok: boolean; error?: string }> {
  const config = normalizeFirebaseConfig(rawConfig);

  if (!isFirebaseConfigComplete(config)) {
    await teardownFirebaseClient();
    return {
      ok: false,
      error: 'API Key, Project ID, and App ID are required to connect Firebase.',
    };
  }

  const nextSignature = JSON.stringify(config);

  try {
    if (activeApp && activeConfigKey !== nextSignature) {
      await teardownFirebaseClient();
    }

    if (!activeApp || !activeDb) {
      activeApp = initializeApp(config, `${FIREBASE_APP_NAME}_${Date.now()}`);
      activeDb = getFirestore(activeApp);
      activeConfigKey = nextSignature;
    }

    // Lightweight probe against Firestore to confirm rules/project accessibility
    const probeRef = doc(activeDb, FIRESTORE_COLLECTION, 'businessProfile');
    await withTimeout(getDoc(probeRef));

    return { ok: true };
  } catch (err) {
    await teardownFirebaseClient();
    const message =
      err instanceof Error
        ? err.message
        : 'Could not connect to Firebase Firestore. Falling back to local storage.';
    return { ok: false, error: message };
  }
}

export async function writeDatasetToFirestore<K extends CloudDatasetKey>(
  key: K,
  value: CloudDatasetMap[K]
): Promise<{ ok: boolean; error?: string }> {
  if (!activeDb) {
    return { ok: false, error: 'Firestore is not initialized.' };
  }
  try {
    // Strip any undefined optional properties because Firestore setDoc rejects undefined values
    const sanitizedPayload = JSON.parse(JSON.stringify(value)) as CloudDatasetMap[K];
    const docRef = doc(activeDb, FIRESTORE_COLLECTION, key);
    await withTimeout(
      setDoc(docRef, {
        payload: sanitizedPayload,
        updatedAt: new Date().toISOString(),
      })
    );
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Firestore write failed.';
    return { ok: false, error: message };
  }
}

export async function loadAllDatasetsFromFirestore(): Promise<{
  ok: boolean;
  data?: Partial<CloudDatasetMap>;
  error?: string;
}> {
  if (!activeDb) {
    return { ok: false, error: 'Firestore is not initialized.' };
  }

  const keys: CloudDatasetKey[] = [
    'businessProfile',
    'ownerCredentials',
    'transactions',
    'inventory',
    'damageLogs',
    'receipts',
    'deletedInvoices',
    'customers',
    'staff',
    'quotations',
    'purchaseOrders',
    'crmLeads',
    'bankAccounts',
    'bankEntries',
    'partyTransfers',
  ];

  try {
    const snapshots = await withTimeout(
      Promise.all(keys.map((k) => getDoc(doc(activeDb!, FIRESTORE_COLLECTION, k))))
    );

    const data: Partial<CloudDatasetMap> = {};
    snapshots.forEach((snap, idx) => {
      if (snap.exists()) {
        const raw = snap.data();
        if (raw && 'payload' in raw) {
          const key = keys[idx];
          (data as Record<string, unknown>)[key] = raw.payload;
        }
      }
    });

    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load data from Firestore.';
    return { ok: false, error: message };
  }
}

export async function pushAllDatasetsToFirestore(
  workspace: CloudDatasetMap
): Promise<{ ok: boolean; error?: string }> {
  if (!activeDb) {
    return { ok: false, error: 'Firestore is not initialized.' };
  }

  try {
    const keys = Object.keys(workspace) as CloudDatasetKey[];
    await withTimeout(
      Promise.all(keys.map((k) => writeDatasetToFirestore(k, workspace[k])))
    );
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to upload local workspace.';
    return { ok: false, error: message };
  }
}
