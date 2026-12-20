import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Moon, RefreshCw, ScanLine, Shield, Sun, Wifi, WifiOff, X } from 'lucide-react';
import { BankOutstandingView } from './components/BankOutstandingView';
import { CatalogueView } from './components/CatalogueView';
import { DashboardView } from './components/DashboardView';
import { DocumentScannerModal } from './components/DocumentScannerModal';
import { GoogleSheetSyncView } from './components/GoogleSheetSyncView';
import { LoginScreen } from './components/LoginScreen';
import { ModuleWorkspaceView } from './components/ModuleWorkspaceView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuotationsCrmView } from './components/QuotationsCrmView';
import { SalesBillingView } from './components/SalesBillingView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StockInventoryView } from './components/StockInventoryView';
import { SIDEBAR_NAV_ITEMS } from './constants/erpConstants';
import { computeGstBreakdown } from './utils/gstUtils';
import { useInactivityLogout } from './hooks/useInactivityLogout';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTheme } from './hooks/useTheme';
import {
  clearOwnerSession,
  getActiveSession,
  getStoredCredentials,
  resetOwnerCredentialsToDefault,
  restoreOwnerCredentials,
  StoredCredentials,
} from './services/authService';
import {
  applyFullBackupRestore,
  FullBackupBundle,
} from './services/backupRestoreService';
import {
  clearFirebaseConfig,
  CloudDatasetKey,
  CloudDatasetMap,
  EMPTY_FIREBASE_CONFIG,
  getSavedFirebaseConfig,
  initializeFirebaseFromConfig,
  isFirebaseConfigComplete,
  isFirestoreActive,
  loadAllDatasetsFromFirestore,
  normalizeFirebaseConfig,
  pushAllDatasetsToFirestore,
  saveFirebaseConfigToStorage,
  writeDatasetToFirestore,
} from './services/firebaseSyncService';
import {
  buildSheetSyncPayload,
  clearGoogleSheetConfig,
  DEFAULT_GOOGLE_SHEET_CONFIG,
  getGoogleSheetConfig,
  isValidAppsScriptUrl,
  saveGoogleSheetConfig,
  syncAllDataToGoogleSheet,
} from './services/googleSheetSyncService';
import {
  DEFAULT_BUSINESS_PROFILE,
  formatINR,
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
  getTodayDateString,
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
} from './services/storageService';
import {
  AuthSession,
  BankAccount,
  BankEntry,
  BusinessProfile,
  CartItem,
  CrmLeadRecord,
  CrmLeadStage,
  DeletedInvoiceLog,
  FirebaseConnectionState,
  FirebaseWebConfig,
  GoogleSheetSyncConfig,
  InventoryItem,
  LedgerTransaction,
  NavTabId,
  PartyRecord,
  PartyTransfer,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  QuotationRecord,
  QuotationStatus,
  SalesReceipt,
  StaffRecord,
  StockDamageRecord,
} from './types/erp';
import { ScannedDocumentPayload, ScanHint } from './types/scan';
import { getPrimaryBankAccount } from './utils/bankLedger';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [initialAuth] = useState(() => getActiveSession());
  const [session, setSession] = useState<AuthSession | null>(initialAuth.session);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(
    initialAuth.timedOut ? 'Logged out due to 1 hour of inactivity' : null
  );

  const [activeTab, setActiveTab] = useState<NavTabId>(NavTabId.Dashboard);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [profile, setProfile] = useState<BusinessProfile>(() => getBusinessProfile());
  const [transactions, setTransactions] = useState<LedgerTransaction[]>(() => getTransactions());
  const [inventory, setInventory] = useState<InventoryItem[]>(() => getInventory());
  const [damageLogs, setDamageLogs] = useState<StockDamageRecord[]>(() => getDamageLogs());
  const [receipts, setReceipts] = useState<SalesReceipt[]>(() => getReceipts());
  const [deletedInvoices, setDeletedInvoices] = useState<DeletedInvoiceLog[]>(() =>
    getDeletedInvoices()
  );
  const [customers, setCustomers] = useState<PartyRecord[]>(() => getCustomers());
  const [staff, setStaff] = useState<StaffRecord[]>(() => getStaff());
  const [quotations, setQuotations] = useState<QuotationRecord[]>(() => getQuotations());
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    getPurchaseOrders()
  );
  const [crmLeads, setCrmLeads] = useState<CrmLeadRecord[]>(() => getCrmLeads());
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(() => getBankAccounts());
  const [bankEntries, setBankEntries] = useState<BankEntry[]>(() => getBankEntries());
  const [partyTransfers, setPartyTransfers] = useState<PartyTransfer[]>(() => getPartyTransfers());
  const [cart, setCart] = useState<CartItem[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerHint, setScannerHint] = useState<ScanHint>('auto');
  const [scanToast, setScanToast] = useState<string | null>(null);

  const openScanner = useCallback((hint: ScanHint = 'auto') => {
    setScannerHint(hint);
    setScannerOpen(true);
  }, []);

  const showScanToast = useCallback((msg: string) => {
    setScanToast(msg);
    window.setTimeout(() => {
      setScanToast((prev) => (prev === msg ? null : prev));
    }, 5500);
  }, []);

  const knownSuppliers = useMemo(() => {
    const map = new Map<string, string>();
    transactions.forEach((t) => {
      if (t.type === 'purchase' && t.partyName.trim()) {
        map.set(t.partyName.trim().toLowerCase(), t.partyName.trim());
      }
    });
    purchaseOrders.forEach((po) => {
      if (po.supplierName.trim()) {
        map.set(po.supplierName.trim().toLowerCase(), po.supplierName.trim());
      }
    });
    partyTransfers.forEach((tr) => {
      if (tr.toSupplierName.trim()) {
        map.set(tr.toSupplierName.trim().toLowerCase(), tr.toSupplierName.trim());
      }
    });
    return Array.from(map.values());
  }, [transactions, purchaseOrders, partyTransfers]);

  const [firebaseConfig, setFirebaseConfig] = useState<FirebaseWebConfig>(() =>
    getSavedFirebaseConfig()
  );
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseConnectionState>(() =>
    isFirebaseConfigComplete(getSavedFirebaseConfig()) ? 'connecting' : 'not-configured'
  );
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [sheetConfig, setSheetConfig] = useState<GoogleSheetSyncConfig>(() =>
    getGoogleSheetConfig()
  );
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const isOnline = useOnlineStatus();
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const wasOfflineRef = useRef(false);

  // Keep latest snapshot ref for background Google Sheet auto-sync
  const latestWorkspaceRef = useRef({
    profile,
    transactions,
    inventory,
    customers,
    staff,
    damageLogs,
    sheetConfig,
  });

  useEffect(() => {
    latestWorkspaceRef.current = {
      profile,
      transactions,
      inventory,
      customers,
      staff,
      damageLogs,
      sheetConfig,
    };
  }, [profile, transactions, inventory, customers, staff, damageLogs, sheetConfig]);

  // Auto-sync pending localStorage state to Firebase Firestore whenever back online
  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current && isFirestoreActive()) {
      wasOfflineRef.current = false;
      setIsAutoSyncing(true);
      void pushAllDatasetsToFirestore({
        businessProfile: profile,
        ownerCredentials: getStoredCredentials(),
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
      }).finally(() => {
        window.setTimeout(() => setIsAutoSyncing(false), 600);
      });
    }
  }, [
    isOnline,
    profile,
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
  ]);

  const displayBrandName = profile.businessName.trim() || 'MOHIT';

  useEffect(() => {
    document.title = `${displayBrandName} — Business Management Workspace`;
  }, [displayBrandName]);

  const hydrateFromFirestore = useCallback(async () => {
    const cloudResult = await loadAllDatasetsFromFirestore();
    if (!cloudResult.ok || !cloudResult.data) {
      return;
    }

    const cloud = cloudResult.data;
    const missingInCloud: Partial<CloudDatasetMap> = {};

    if (cloud.businessProfile && typeof cloud.businessProfile === 'object') {
      saveBusinessProfile(cloud.businessProfile);
      setProfile(getBusinessProfile());
    } else {
      const localProfile = getBusinessProfile();
      if (localProfile.businessName || localProfile.updatedAt) {
        missingInCloud.businessProfile = localProfile;
      }
    }

    if (
      cloud.ownerCredentials &&
      typeof cloud.ownerCredentials === 'object' &&
      cloud.ownerCredentials.username &&
      cloud.ownerCredentials.password
    ) {
      restoreOwnerCredentials(cloud.ownerCredentials);
    } else {
      const localCreds = getStoredCredentials();
      if (localCreds.isCustom) {
        missingInCloud.ownerCredentials = localCreds;
      }
    }

    if (Array.isArray(cloud.transactions)) {
      saveTransactions(cloud.transactions);
      setTransactions(cloud.transactions);
    } else {
      const localTx = getTransactions();
      if (localTx.length > 0) missingInCloud.transactions = localTx;
    }

    if (Array.isArray(cloud.inventory)) {
      saveInventory(cloud.inventory);
      setInventory(cloud.inventory);
    } else {
      const localInv = getInventory();
      if (localInv.length > 0) missingInCloud.inventory = localInv;
    }

    if (Array.isArray(cloud.damageLogs)) {
      saveDamageLogs(cloud.damageLogs);
      setDamageLogs(cloud.damageLogs);
    } else {
      const localDmg = getDamageLogs();
      if (localDmg.length > 0) missingInCloud.damageLogs = localDmg;
    }

    if (Array.isArray(cloud.receipts)) {
      saveReceipts(cloud.receipts);
      setReceipts(cloud.receipts);
    } else {
      const localRcpt = getReceipts();
      if (localRcpt.length > 0) missingInCloud.receipts = localRcpt;
    }

    if (Array.isArray(cloud.deletedInvoices)) {
      saveDeletedInvoices(cloud.deletedInvoices);
      setDeletedInvoices(cloud.deletedInvoices);
    } else {
      const localDeleted = getDeletedInvoices();
      if (localDeleted.length > 0) missingInCloud.deletedInvoices = localDeleted;
    }

    if (Array.isArray(cloud.customers)) {
      saveCustomers(cloud.customers);
      setCustomers(cloud.customers);
    } else {
      const localCust = getCustomers();
      if (localCust.length > 0) missingInCloud.customers = localCust;
    }

    if (Array.isArray(cloud.staff)) {
      saveStaff(cloud.staff);
      setStaff(cloud.staff);
    } else {
      const localStaff = getStaff();
      if (localStaff.length > 0) missingInCloud.staff = localStaff;
    }

    if (Array.isArray(cloud.quotations)) {
      saveQuotations(cloud.quotations);
      setQuotations(cloud.quotations);
    } else {
      const localQuotes = getQuotations();
      if (localQuotes.length > 0) missingInCloud.quotations = localQuotes;
    }

    if (Array.isArray(cloud.purchaseOrders)) {
      savePurchaseOrders(cloud.purchaseOrders);
      setPurchaseOrders(cloud.purchaseOrders);
    } else {
      const localPos = getPurchaseOrders();
      if (localPos.length > 0) missingInCloud.purchaseOrders = localPos;
    }

    if (Array.isArray(cloud.crmLeads)) {
      saveCrmLeads(cloud.crmLeads);
      setCrmLeads(cloud.crmLeads);
    } else {
      const localLeads = getCrmLeads();
      if (localLeads.length > 0) missingInCloud.crmLeads = localLeads;
    }

    if (Array.isArray(cloud.bankAccounts)) {
      saveBankAccounts(cloud.bankAccounts);
      setBankAccounts(cloud.bankAccounts);
    } else {
      const localAccounts = getBankAccounts();
      if (localAccounts.length > 0) missingInCloud.bankAccounts = localAccounts;
    }

    if (Array.isArray(cloud.bankEntries)) {
      saveBankEntries(cloud.bankEntries);
      setBankEntries(cloud.bankEntries);
    } else {
      const localEntries = getBankEntries();
      if (localEntries.length > 0) missingInCloud.bankEntries = localEntries;
    }

    if (Array.isArray(cloud.partyTransfers)) {
      savePartyTransfers(cloud.partyTransfers);
      setPartyTransfers(cloud.partyTransfers);
    } else {
      const localTransfers = getPartyTransfers();
      if (localTransfers.length > 0) missingInCloud.partyTransfers = localTransfers;
    }

    if (Object.keys(cloud).length > 0) {
      setWorkspaceRevision((prev) => prev + 1);
    }

    // Seed Firestore with any existing local Phase 1 datasets not yet present in cloud
    const missingKeys = Object.keys(missingInCloud) as CloudDatasetKey[];
    if (missingKeys.length > 0) {
      await Promise.all(
        missingKeys.map((k) =>
          writeDatasetToFirestore(k, missingInCloud[k] as CloudDatasetMap[typeof k])
        )
      );
    }
  }, []);

  // Initialize Firebase Firestore on startup if config is saved in localStorage
  useEffect(() => {
    let cancelled = false;
    const saved = getSavedFirebaseConfig();
    if (!isFirebaseConfigComplete(saved)) {
      setFirebaseStatus('not-configured');
      setFirebaseError(null);
      return;
    }

    const connectOnStartup = async () => {
      setFirebaseStatus('connecting');
      const res = await initializeFirebaseFromConfig(saved);
      if (cancelled) return;

      if (res.ok) {
        setFirebaseStatus('connected');
        setFirebaseError(null);
        await hydrateFromFirestore();
      } else {
        setFirebaseStatus('error');
        setFirebaseError(res.error || 'Could not reach Firebase Firestore.');
      }
    };

    void connectOnStartup();
    return () => {
      cancelled = true;
    };
  }, [hydrateFromFirestore]);

  const handleUpdateSheetConfig = useCallback((next: GoogleSheetSyncConfig) => {
    setSheetConfig(next);
    saveGoogleSheetConfig(next);
  }, []);

  const triggerAutoSheetSync = useCallback(
    (overrides: {
      profile?: BusinessProfile;
      transactions?: LedgerTransaction[];
      inventory?: InventoryItem[];
      customers?: PartyRecord[];
      staff?: StaffRecord[];
      damageLogs?: StockDamageRecord[];
    }) => {
      const current = latestWorkspaceRef.current;
      const cfg = current.sheetConfig;
      if (!cfg.autoSyncOnSave || !isValidAppsScriptUrl(cfg.webAppUrl)) return;

      const payload = buildSheetSyncPayload({
        profile: overrides.profile ?? current.profile,
        transactions: overrides.transactions ?? current.transactions,
        inventory: overrides.inventory ?? current.inventory,
        customers: overrides.customers ?? current.customers,
        staff: overrides.staff ?? current.staff,
        damageLogs: overrides.damageLogs ?? current.damageLogs,
      });

      void syncAllDataToGoogleSheet(cfg.webAppUrl, payload).then((res) => {
        if (res.ok && res.syncedAt) {
          const updatedCfg: GoogleSheetSyncConfig = {
            ...latestWorkspaceRef.current.sheetConfig,
            lastSyncedAt: res.syncedAt,
          };
          setSheetConfig(updatedCfg);
          saveGoogleSheetConfig(updatedCfg);
        }
      });
    },
    []
  );

  // Unified save helper: writes synchronously to localStorage AND asynchronously to Firestore
  const syncDataset = useCallback(
    <K extends CloudDatasetKey>(key: K, value: CloudDatasetMap[K]) => {
      if (isFirestoreActive()) {
        void writeDatasetToFirestore(key, value);
      }
    },
    []
  );

  const handleSaveFirebaseConfig = async (
    rawConfig: FirebaseWebConfig
  ): Promise<{ ok: boolean; error?: string }> => {
    const clean = normalizeFirebaseConfig(rawConfig);
    saveFirebaseConfigToStorage(clean);
    setFirebaseConfig(clean);

    if (!isFirebaseConfigComplete(clean)) {
      setFirebaseStatus('not-configured');
      setFirebaseError('API Key, Project ID, and App ID are required.');
      return { ok: false, error: 'API Key, Project ID, and App ID are required.' };
    }

    setFirebaseStatus('connecting');
    setFirebaseError(null);
    const res = await initializeFirebaseFromConfig(clean);

    if (!res.ok) {
      setFirebaseStatus('error');
      const errMsg = res.error || 'Failed to connect to Firebase Firestore.';
      setFirebaseError(errMsg);
      return { ok: false, error: errMsg };
    }

    setFirebaseStatus('connected');
    setFirebaseError(null);

    // Check if cloud already has data; otherwise push current local workspace up
    const cloudCheck = await loadAllDatasetsFromFirestore();
    if (cloudCheck.ok && cloudCheck.data && Object.keys(cloudCheck.data).length > 0) {
      await hydrateFromFirestore();
    } else {
      await pushAllDatasetsToFirestore({
        businessProfile: profile,
        ownerCredentials: getStoredCredentials(),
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
      });
    }

    return { ok: true };
  };

  const handleClearFirebaseConfig = async () => {
    await clearFirebaseConfig();
    setFirebaseConfig({
      apiKey: '',
      authDomain: '',
      projectId: '',
      storageBucket: '',
      messagingSenderId: '',
      appId: '',
    });
    setFirebaseStatus('not-configured');
    setFirebaseError(null);
  };

  const handleRestoreBackup = async (
    bundle: FullBackupBundle
  ): Promise<{ ok: boolean; syncedToCloud?: boolean; error?: string }> => {
    const applied = applyFullBackupRestore(bundle);
    if (!applied.ok) {
      return { ok: false, error: applied.error };
    }

    const nextProfile = getBusinessProfile();
    const nextTransactions = getTransactions();
    const nextInventory = getInventory();
    const nextDamageLogs = getDamageLogs();
    const nextReceipts = getReceipts();
    const nextDeletedInvoices = getDeletedInvoices();
    const nextCustomers = getCustomers();
    const nextStaff = getStaff();
    const nextQuotations = getQuotations();
    const nextPurchaseOrders = getPurchaseOrders();
    const nextCrmLeads = getCrmLeads();
    const nextBankAccounts = getBankAccounts();
    const nextBankEntries = getBankEntries();
    const nextPartyTransfers = getPartyTransfers();
    const nextSheetConfig = getGoogleSheetConfig();
    const nextFirebaseConfig = getSavedFirebaseConfig();

    setProfile(nextProfile);
    setTransactions(nextTransactions);
    setInventory(nextInventory);
    setDamageLogs(nextDamageLogs);
    setReceipts(nextReceipts);
    setDeletedInvoices(nextDeletedInvoices);
    setCustomers(nextCustomers);
    setStaff(nextStaff);
    setQuotations(nextQuotations);
    setPurchaseOrders(nextPurchaseOrders);
    setCrmLeads(nextCrmLeads);
    setBankAccounts(nextBankAccounts);
    setBankEntries(nextBankEntries);
    setPartyTransfers(nextPartyTransfers);
    setSheetConfig(nextSheetConfig);
    setFirebaseConfig(nextFirebaseConfig);
    setCart([]);
    setWorkspaceRevision((prev) => prev + 1);

    let syncedToCloud = false;
    if (isFirebaseConfigComplete(nextFirebaseConfig)) {
      setFirebaseStatus('connecting');
      const fbInit = await initializeFirebaseFromConfig(nextFirebaseConfig);
      if (fbInit.ok) {
        setFirebaseStatus('connected');
        setFirebaseError(null);
        const pushRes = await pushAllDatasetsToFirestore({
          businessProfile: nextProfile,
          ownerCredentials: getStoredCredentials(),
          transactions: nextTransactions,
          inventory: nextInventory,
          damageLogs: nextDamageLogs,
          receipts: nextReceipts,
          deletedInvoices: nextDeletedInvoices,
          customers: nextCustomers,
          staff: nextStaff,
          quotations: nextQuotations,
          purchaseOrders: nextPurchaseOrders,
          crmLeads: nextCrmLeads,
          bankAccounts: nextBankAccounts,
          bankEntries: nextBankEntries,
          partyTransfers: nextPartyTransfers,
        });
        syncedToCloud = pushRes.ok;
      } else {
        setFirebaseStatus('error');
        setFirebaseError(fbInit.error || 'Could not reach Firebase Firestore.');
      }
    } else if (isFirestoreActive()) {
      const pushRes = await pushAllDatasetsToFirestore({
        businessProfile: nextProfile,
        ownerCredentials: getStoredCredentials(),
        transactions: nextTransactions,
        inventory: nextInventory,
        damageLogs: nextDamageLogs,
        receipts: nextReceipts,
        deletedInvoices: nextDeletedInvoices,
        customers: nextCustomers,
        staff: nextStaff,
        quotations: nextQuotations,
        purchaseOrders: nextPurchaseOrders,
        crmLeads: nextCrmLeads,
        bankAccounts: nextBankAccounts,
        bankEntries: nextBankEntries,
        partyTransfers: nextPartyTransfers,
      });
      syncedToCloud = pushRes.ok;
    } else {
      setFirebaseStatus('not-configured');
      setFirebaseError(null);
    }

    return { ok: true, syncedToCloud };
  };

  const handleLogout = useCallback((notice?: string) => {
    clearOwnerSession();
    setSession(null);
    setIsMobileSidebarOpen(false);
    if (notice) {
      setLogoutNotice(notice);
    } else {
      setLogoutNotice(null);
    }
  }, []);

  // Automatically log out after 60 minutes (1 hour) of no mouse, click, scroll, or keypress activity
  useInactivityLogout(Boolean(session), handleLogout);

  const handleSaveProfile = (updated: BusinessProfile): boolean => {
    const ok = saveBusinessProfile(updated);
    if (ok) {
      const savedProfile = getBusinessProfile();
      setProfile(savedProfile);
      syncDataset('businessProfile', savedProfile);
      triggerAutoSheetSync({ profile: savedProfile });
    }
    return ok;
  };

  const handleCredentialsUpdated = useCallback(
    (creds: StoredCredentials) => {
      syncDataset('ownerCredentials', creds);
    },
    [syncDataset]
  );

  const handleAddTransaction = (tx: Omit<LedgerTransaction, 'id' | 'createdAt'>) => {
    const newItem: LedgerTransaction = {
      ...tx,
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [newItem, ...transactions];
    setTransactions(next);
    saveTransactions(next);
    syncDataset('transactions', next);
    triggerAutoSheetSync({ transactions: next });
  };

  const handleUpdateTransaction = (
    id: string,
    patch: Omit<LedgerTransaction, 'id' | 'createdAt'>
  ) => {
    const oldTx = transactions.find((t) => t.id === id);
    const nowIso = new Date().toISOString();
    const next = transactions.map((t) =>
      t.id === id
        ? {
            ...t,
            ...patch,
            category: patch.category ?? t.category,
            attachmentBase64: patch.attachmentBase64 ?? t.attachmentBase64,
            attachmentName: patch.attachmentName ?? t.attachmentName,
            updatedAt: nowIso,
          }
        : t
    );
    setTransactions(next);
    saveTransactions(next);
    syncDataset('transactions', next);

    // If a customer receipt amount changes, atomically adjust that customer's balance
    let nextCustomers = customers;
    if (oldTx && oldTx.category === 'customer_receipt' && oldTx.amount !== patch.amount) {
      const delta = Number((oldTx.amount - patch.amount).toFixed(2));
      const matched = customers.find(
        (c) => c.name.trim().toLowerCase() === oldTx.partyName.trim().toLowerCase()
      );
      if (matched) {
        nextCustomers = customers.map((c) =>
          c.id === matched.id
            ? {
                ...c,
                balance: Math.max(0, Number(((c.balance || 0) + delta).toFixed(2))),
                updatedAt: nowIso,
              }
            : c
        );
        setCustomers(nextCustomers);
        saveCustomers(nextCustomers);
        syncDataset('customers', nextCustomers);
      }
    }

    triggerAutoSheetSync({ transactions: next, customers: nextCustomers });
  };

  const handleDeleteTransaction = (id: string) => {
    const target = transactions.find((t) => t.id === id);
    if (!target) return;

    const nowIso = new Date().toISOString();
    let nextInventory = inventory;
    let inventoryChanged = false;
    let nextCustomers = customers;
    let customersChanged = false;
    let nextReceipts = receipts;
    let receiptsChanged = false;
    let nextPurchaseOrders = purchaseOrders;
    let posChanged = false;

    const isCreditNote =
      target.category === 'credit_return' ||
      target.description.startsWith('Sales Return / Credit Note for ');
    const isDebitNote =
      target.category === 'debit_return' ||
      target.description.startsWith('Purchase Return / Debit Note for ');

    // 1. Reverse Credit Note (Sales Return): re-deduct returned stock, unmark invoice, restore Credit customer due
    if (isCreditNote) {
      const refInvoice =
        target.linkedRef ||
        target.description.replace(/^Sales Return \/ Credit Note for\s+/i, '').split(' · ')[0]?.trim();
      const matchedReceipt = refInvoice
        ? receipts.find((r) => r.invoiceNumber === refInvoice)
        : undefined;

      const itemsToDeduct = target.linkedItems?.length
        ? target.linkedItems
        : matchedReceipt?.items || [];

      if (itemsToDeduct.length > 0 && (!matchedReceipt || matchedReceipt.isReturned)) {
        const deductMap = new Map<string, number>();
        for (const item of itemsToDeduct) {
          if (!item.itemId || item.itemId.startsWith('custom_')) continue;
          deductMap.set(
            item.itemId,
            Number(((deductMap.get(item.itemId) || 0) + (item.quantity || 0)).toFixed(2))
          );
        }
        if (deductMap.size > 0) {
          nextInventory = nextInventory.map((stockItem) => {
            const qty = deductMap.get(stockItem.id);
            if (!qty) return stockItem;
            inventoryChanged = true;
            return {
              ...stockItem,
              quantity: profile.allowNegativeStock
                ? Number((stockItem.quantity - qty).toFixed(2))
                : Math.max(0, Number((stockItem.quantity - qty).toFixed(2))),
              updatedAt: nowIso,
            };
          });
        }
      }

      if (matchedReceipt && matchedReceipt.isReturned) {
        nextReceipts = receipts.map((r) =>
          r.id === matchedReceipt.id ? { ...r, isReturned: false, returnedAt: undefined } : r
        );
        receiptsChanged = true;
      }

      if (target.paymentMode === 'Credit' && target.amount > 0) {
        const key = target.partyName.trim().toLowerCase();
        nextCustomers = customers.map((c) => {
          if (c.name.trim().toLowerCase() !== key) return c;
          customersChanged = true;
          return {
            ...c,
            balance: Number(((c.balance || 0) + target.amount).toFixed(2)),
            updatedAt: nowIso,
            notes: [
              {
                id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: `Credit Note deleted${refInvoice ? ` (${refInvoice})` : ''} — restored due ₹${target.amount.toFixed(2)}.`,
                createdAt: nowIso,
              },
              ...(c.notes || []),
            ],
          };
        });
      }
    }

    // 2. Reverse Debit Note (Purchase Return): re-add returned stock, unmark PO; supplier payable restores automatically
    else if (isDebitNote) {
      const refPo =
        target.linkedRef ||
        target.description.replace(/^Purchase Return \/ Debit Note for\s+/i, '').split(' · ')[0]?.trim();
      const matchedPo = refPo ? purchaseOrders.find((p) => p.poNumber === refPo) : undefined;

      const itemsToRestore = target.linkedItems?.length
        ? target.linkedItems
        : matchedPo?.items || [];

      if (itemsToRestore.length > 0 && (!matchedPo || matchedPo.isReturned)) {
        const restoreMap = new Map<string, number>();
        for (const item of itemsToRestore) {
          if (!item.itemId) continue;
          restoreMap.set(
            item.itemId,
            Number(((restoreMap.get(item.itemId) || 0) + (item.quantity || 0)).toFixed(2))
          );
        }
        if (restoreMap.size > 0) {
          nextInventory = nextInventory.map((stockItem) => {
            const qty = restoreMap.get(stockItem.id);
            if (!qty) return stockItem;
            inventoryChanged = true;
            return {
              ...stockItem,
              quantity: Number((stockItem.quantity + qty).toFixed(2)),
              updatedAt: nowIso,
            };
          });
        }
      }

      if (matchedPo && matchedPo.isReturned) {
        nextPurchaseOrders = purchaseOrders.map((p) =>
          p.id === matchedPo.id ? { ...p, isReturned: false, returnedAt: undefined } : p
        );
        posChanged = true;
      }
    }

    // 3. Reverse Purchase Bill linked to a Received PO
    else if (target.type === 'purchase') {
      const poPrefix =
        target.linkedRef ||
        (target.description.startsWith('PO-') ? target.description.split(' · ')[0]?.trim() : '');
      const matchedPo = poPrefix
        ? purchaseOrders.find((p) => p.poNumber === poPrefix && p.status === 'Received')
        : undefined;
      const itemsToDeduct = target.linkedItems?.length
        ? target.linkedItems
        : matchedPo && !matchedPo.isReturned
          ? matchedPo.items
          : [];

      if (itemsToDeduct.length > 0) {
        const deductMap = new Map<string, number>();
        for (const item of itemsToDeduct) {
          if (!item.itemId) continue;
          deductMap.set(
            item.itemId,
            Number(((deductMap.get(item.itemId) || 0) + (item.quantity || 0)).toFixed(2))
          );
        }
        if (deductMap.size > 0) {
          nextInventory = nextInventory.map((stockItem) => {
            const qty = deductMap.get(stockItem.id);
            if (!qty) return stockItem;
            inventoryChanged = true;
            return {
              ...stockItem,
              quantity: profile.allowNegativeStock
                ? Number((stockItem.quantity - qty).toFixed(2))
                : Math.max(0, Number((stockItem.quantity - qty).toFixed(2))),
              updatedAt: nowIso,
            };
          });
        }
      }
      if (matchedPo) {
        nextPurchaseOrders = purchaseOrders.map((p) =>
          p.id === matchedPo.id
            ? { ...p, status: 'Ordered' as PurchaseOrderStatus, receivedAt: undefined, isReturned: false, returnedAt: undefined }
            : p
        );
        posChanged = true;
      }
    }

    // 4. Reverse Customer Receipt (Udhaar Payment): restore customer receivable balance
    else if (target.category === 'customer_receipt' && target.amount > 0) {
      const key = target.partyName.trim().toLowerCase();
      nextCustomers = customers.map((c) => {
        if (c.name.trim().toLowerCase() !== key) return c;
        customersChanged = true;
        return {
          ...c,
          balance: Number(((c.balance || 0) + target.amount).toFixed(2)),
          updatedAt: nowIso,
        };
      });
    }

    const next = transactions.filter((t) => t.id !== id);
    setTransactions(next);
    saveTransactions(next);
    syncDataset('transactions', next);

    if (inventoryChanged) {
      setInventory(nextInventory);
      saveInventory(nextInventory);
      syncDataset('inventory', nextInventory);
    }
    if (customersChanged) {
      setCustomers(nextCustomers);
      saveCustomers(nextCustomers);
      syncDataset('customers', nextCustomers);
    }
    if (receiptsChanged) {
      setReceipts(nextReceipts);
      saveReceipts(nextReceipts);
      syncDataset('receipts', nextReceipts);
    }
    if (posChanged) {
      setPurchaseOrders(nextPurchaseOrders);
      savePurchaseOrders(nextPurchaseOrders);
      syncDataset('purchaseOrders', nextPurchaseOrders);
    }

    triggerAutoSheetSync({
      transactions: next,
      ...(inventoryChanged ? { inventory: nextInventory } : {}),
      ...(customersChanged ? { customers: nextCustomers } : {}),
    });
  };

  const handleAddInventoryItem = (item: Omit<InventoryItem, 'id' | 'updatedAt'>) => {
    const newItem: InventoryItem = {
      ...item,
      id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      updatedAt: new Date().toISOString(),
    };
    const next = [newItem, ...inventory];
    setInventory(next);
    saveInventory(next);
    syncDataset('inventory', next);
    triggerAutoSheetSync({ inventory: next });
  };

  const handleUpdateInventoryItem = (
    id: string,
    updated: Omit<InventoryItem, 'id' | 'updatedAt'>
  ) => {
    const next = inventory.map((item) =>
      item.id === id
        ? {
            ...updated,
            id,
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    setInventory(next);
    saveInventory(next);
    syncDataset('inventory', next);
    triggerAutoSheetSync({ inventory: next });
  };

  const handleDeleteInventoryItem = (id: string) => {
    const next = inventory.filter((i) => i.id !== id);
    setInventory(next);
    saveInventory(next);
    setCart((prev) => prev.filter((c) => c.itemId !== id));
    syncDataset('inventory', next);
    triggerAutoSheetSync({ inventory: next });
  };

  const handleArchiveInventoryItem = (id: string, archived: boolean) => {
    const next = inventory.map((i) =>
      i.id === id ? { ...i, isArchived: archived, updatedAt: new Date().toISOString() } : i
    );
    setInventory(next);
    saveInventory(next);
    if (archived) {
      setCart((prev) => prev.filter((c) => c.itemId !== id));
    }
    syncDataset('inventory', next);
    triggerAutoSheetSync({ inventory: next });
  };

  const handleDeleteStockDamage = (id: string) => {
    const target = damageLogs.find((d) => d.id === id);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const nextInventory = inventory.map((item) =>
      item.id === target.itemId
        ? {
            ...item,
            quantity: Number((item.quantity + target.quantity).toFixed(2)),
            damagedQuantity: Math.max(
              0,
              Number(((item.damagedQuantity || 0) - target.quantity).toFixed(2))
            ),
            updatedAt: nowIso,
          }
        : item
    );
    const nextLogs = damageLogs.filter((d) => d.id !== id);
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);
    setDamageLogs(nextLogs);
    saveDamageLogs(nextLogs);
    syncDataset('damageLogs', nextLogs);
    triggerAutoSheetSync({ inventory: nextInventory, damageLogs: nextLogs });
  };

  const handleLogStockDamage = (entry: {
    itemId: string;
    quantity: number;
    reason: string;
  }): { ok: boolean; error?: string } => {
    const target = inventory.find((i) => i.id === entry.itemId);
    if (!target) {
      return { ok: false, error: 'Selected product was not found.' };
    }
    if (!profile.allowNegativeStock && entry.quantity > target.quantity) {
      return {
        ok: false,
        error: `Cannot deduct ${entry.quantity} ${target.unit}; only ${target.quantity} ${target.unit} in stock.`,
      };
    }

    const nextInventory = inventory.map((item) =>
      item.id === entry.itemId
        ? {
            ...item,
            quantity: profile.allowNegativeStock
              ? item.quantity - entry.quantity
              : Math.max(0, item.quantity - entry.quantity),
            damagedQuantity: Number(((item.damagedQuantity || 0) + entry.quantity).toFixed(2)),
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    const newLog: StockDamageRecord = {
      id: `dmg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      itemId: target.id,
      itemName: target.name,
      sku: target.sku,
      quantity: entry.quantity,
      reason: entry.reason,
      date: getTodayDateString(),
      createdAt: new Date().toISOString(),
    };
    const nextLogs = [newLog, ...damageLogs];
    setDamageLogs(nextLogs);
    saveDamageLogs(nextLogs);
    syncDataset('damageLogs', nextLogs);
    triggerAutoSheetSync({ inventory: nextInventory, damageLogs: nextLogs });
    return { ok: true };
  };

  const handleUpdateStockDamage = (
    id: string,
    patch: { itemId: string; quantity: number; reason: string; date?: string }
  ): { ok: boolean; error?: string } => {
    const oldLog = damageLogs.find((d) => d.id === id);
    if (!oldLog) return { ok: false, error: 'Stock adjustment record not found.' };
    const newItem = inventory.find((i) => i.id === patch.itemId);
    if (!newItem) return { ok: false, error: 'Selected product was not found.' };
    const cleanQty = Number(patch.quantity);
    if (!cleanQty || cleanQty <= 0) return { ok: false, error: 'Quantity must be greater than 0.' };

    // Revert old deduction & damagedQuantity, then apply new deduction atomically
    const nowIso = new Date().toISOString();
    const reverted = inventory.map((item) =>
      item.id === oldLog.itemId
        ? {
            ...item,
            quantity: Number((item.quantity + oldLog.quantity).toFixed(2)),
            damagedQuantity: Math.max(
              0,
              Number(((item.damagedQuantity || 0) - oldLog.quantity).toFixed(2))
            ),
          }
        : item
    );
    const targetAfterRevert = reverted.find((i) => i.id === patch.itemId)!;
    if (!profile.allowNegativeStock && cleanQty > targetAfterRevert.quantity) {
      return {
        ok: false,
        error: `Cannot deduct ${cleanQty} ${newItem.unit}; only ${targetAfterRevert.quantity} ${newItem.unit} available.`,
      };
    }

    const nextInventory = reverted.map((item) =>
      item.id === patch.itemId
        ? {
            ...item,
            quantity: profile.allowNegativeStock
              ? Number((item.quantity - cleanQty).toFixed(2))
              : Math.max(0, Number((item.quantity - cleanQty).toFixed(2))),
            damagedQuantity: Number(((item.damagedQuantity || 0) + cleanQty).toFixed(2)),
            updatedAt: nowIso,
          }
        : item
    );
    const nextLogs = damageLogs.map((d) =>
      d.id === id
        ? {
            ...d,
            itemId: newItem.id,
            itemName: newItem.name,
            sku: newItem.sku,
            quantity: cleanQty,
            reason: patch.reason.trim() || d.reason,
            date: patch.date || d.date,
            updatedAt: nowIso,
          }
        : d
    );
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);
    setDamageLogs(nextLogs);
    saveDamageLogs(nextLogs);
    syncDataset('damageLogs', nextLogs);
    triggerAutoSheetSync({ inventory: nextInventory, damageLogs: nextLogs });
    return { ok: true };
  };

  const handleAddCustomer = (party: Omit<PartyRecord, 'id' | 'createdAt'>) => {
    const newParty: PartyRecord = {
      ...party,
      id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [newParty, ...customers];
    setCustomers(next);
    saveCustomers(next);
    syncDataset('customers', next);
    triggerAutoSheetSync({ customers: next });
  };

  const handleUpdateCustomer = (
    id: string,
    patch: Partial<Omit<PartyRecord, 'id' | 'createdAt'>>
  ) => {
    const next = customers.map((c) =>
      c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
    );
    setCustomers(next);
    saveCustomers(next);
    syncDataset('customers', next);
    triggerAutoSheetSync({ customers: next });
  };

  const handleDeleteCustomer = (id: string) => {
    const next = customers.filter((c) => c.id !== id);
    setCustomers(next);
    saveCustomers(next);
    syncDataset('customers', next);
    triggerAutoSheetSync({ customers: next });
  };

  const handleAddStaff = (member: Omit<StaffRecord, 'id' | 'createdAt'>) => {
    const newStaff: StaffRecord = {
      ...member,
      id: `stf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [newStaff, ...staff];
    setStaff(next);
    saveStaff(next);
    syncDataset('staff', next);
    triggerAutoSheetSync({ staff: next });
  };

  const handleUpdateStaff = (
    id: string,
    patch: Omit<StaffRecord, 'id' | 'createdAt'>
  ) => {
    const next = staff.map((s) =>
      s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
    );
    setStaff(next);
    saveStaff(next);
    syncDataset('staff', next);
    triggerAutoSheetSync({ staff: next });
  };

  // Odoo Customer Udhaar settlement & Follow-up Notes (Chatter)
  const handleRecordCustomerPayment = (
    customerId: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer'
  ): { ok: boolean; error?: string } => {
    const target = customers.find((c) => c.id === customerId);
    if (!target) return { ok: false, error: 'Customer not found.' };
    const cleanAmt = Number(amount);
    if (!cleanAmt || cleanAmt <= 0) return { ok: false, error: 'Invalid payment amount.' };

    const nextCustomers = customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            balance: Number(Math.max(0, c.balance - cleanAmt).toFixed(2)),
            notes: [
              {
                id: `note_${Date.now()}`,
                text: `Received payment of ₹${cleanAmt.toFixed(2)} via ${mode}.`,
                createdAt: new Date().toISOString(),
              },
              ...(c.notes || []),
            ],
          }
        : c
    );
    setCustomers(nextCustomers);
    saveCustomers(nextCustomers);
    syncDataset('customers', nextCustomers);

    const paymentTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: getTodayDateString(),
      type: 'income',
      partyName: target.name,
      description: `Udhaar payment received (${mode})`,
      amount: cleanAmt,
      paymentMode: mode,
      createdAt: new Date().toISOString(),
    };
    const nextTransactions = [paymentTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);
    triggerAutoSheetSync({ customers: nextCustomers, transactions: nextTransactions });
    return { ok: true };
  };

  const handleAddCustomerNote = (customerId: string, text: string) => {
    const nextCustomers = customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            notes: [
              {
                id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text,
                createdAt: new Date().toISOString(),
              },
              ...(c.notes || []),
            ],
          }
        : c
    );
    setCustomers(nextCustomers);
    saveCustomers(nextCustomers);
    syncDataset('customers', nextCustomers);
  };

  // Odoo Invoice Credit Note / Return (restocks inventory & adjusts ledger)
  const handleReturnReceipt = (receiptId: string): { ok: boolean; error?: string } => {
    const target = receipts.find((r) => r.id === receiptId);
    if (!target || target.isReturned) {
      return { ok: false, error: 'Invoice not found or already returned.' };
    }

    const nowIso = new Date().toISOString();
    const nextInventory = inventory.map((stockItem) => {
      const returned = target.items.find((i) => i.itemId === stockItem.id);
      if (!returned) return stockItem;
      return {
        ...stockItem,
        quantity: Number((stockItem.quantity + returned.quantity).toFixed(2)),
        updatedAt: nowIso,
      };
    });
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    const nextReceipts = receipts.map((r) =>
      r.id === receiptId ? { ...r, isReturned: true, returnedAt: nowIso } : r
    );
    setReceipts(nextReceipts);
    saveReceipts(nextReceipts);
    syncDataset('receipts', nextReceipts);

    // Reverse Credit customer balance when returning a Credit invoice
    let nextCustomers = customers;
    if (target.paymentMode === 'Credit' && target.grandTotal > 0) {
      const partyKey = target.partyName.trim().toLowerCase();
      nextCustomers = customers.map((c) => {
        if (c.name.trim().toLowerCase() !== partyKey) return c;
        return {
          ...c,
          balance: Math.max(0, Number(((c.balance || 0) - target.grandTotal).toFixed(2))),
          updatedAt: nowIso,
          notes: [
            {
              id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              text: `Sales Return / Credit Note for ${target.invoiceNumber} — ₹${target.grandTotal.toFixed(2)} adjusted.`,
              createdAt: nowIso,
            },
            ...(c.notes || []),
          ],
        };
      });
      setCustomers(nextCustomers);
      saveCustomers(nextCustomers);
      syncDataset('customers', nextCustomers);
    }

    const refundTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: getTodayDateString(),
      type: 'expense',
      partyName: target.partyName,
      description: `Sales Return / Credit Note for ${target.invoiceNumber}`,
      amount: target.grandTotal,
      paymentMode: target.paymentMode === 'Credit' ? 'Credit' : target.paymentMode,
      category: 'credit_return',
      linkedRef: target.invoiceNumber,
      linkedItems: target.items
        .filter((i) => i.itemId && !i.itemId.startsWith('custom_'))
        .map((i) => ({ itemId: i.itemId, quantity: i.quantity, name: i.name })),
      createdAt: nowIso,
    };
    const nextTransactions = [refundTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);
    triggerAutoSheetSync({
      inventory: nextInventory,
      transactions: nextTransactions,
      customers: nextCustomers,
    });
    return { ok: true };
  };

  // Collision-safe invoice numbering across active & deleted invoices
  const generateNextInvoiceNumber = (todayStr: string): string => {
    const prefix = `INV-${todayStr.replace(/-/g, '')}-`;
    let maxSeq = 0;
    const scanNumbers = [
      ...receipts.map((r) => r.invoiceNumber),
      ...deletedInvoices.map((d) => d.invoiceNumber),
    ];
    for (const num of scanNumbers) {
      if (num.startsWith(prefix)) {
        const parsed = Number.parseInt(num.slice(prefix.length), 10);
        if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  };

  // Safe Delete Invoice: reverses Stock (unless already returned), Customer Udhaar, and linked Cash/Bank Ledger rows
  const handleDeleteReceipt = (
    receiptId: string,
    reason?: string
  ): { ok: boolean; error?: string; log?: DeletedInvoiceLog } => {
    const target = receipts.find((r) => r.id === receiptId);
    if (!target) return { ok: false, error: 'Invoice not found.' };

    const nowIso = new Date().toISOString();

    // 1. Restore sold item quantities back into Stock (respects edit history & avoids double-restock if already returned)
    let nextInventory = inventory;
    let reversedStockItems = 0;
    if (!target.isReturned) {
      const restoreByItemId = new Map<string, number>();
      for (const item of target.items) {
        if (!item.itemId || item.itemId.startsWith('custom_')) continue;
        restoreByItemId.set(
          item.itemId,
          Number(((restoreByItemId.get(item.itemId) || 0) + (item.quantity || 0)).toFixed(2))
        );
      }
      if (restoreByItemId.size > 0) {
        nextInventory = inventory.map((stockItem) => {
          const addBack = restoreByItemId.get(stockItem.id);
          if (!addBack) return stockItem;
          reversedStockItems += 1;
          return {
            ...stockItem,
            quantity: Number((stockItem.quantity + addBack).toFixed(2)),
            updatedAt: nowIso,
          };
        });
        if (reversedStockItems > 0) {
          setInventory(nextInventory);
          saveInventory(nextInventory);
          syncDataset('inventory', nextInventory);
        }
      }
    }

    // 2. Reverse Customer Udhaar / Receivable balance if this invoice was Credit
    let nextCustomers = customers;
    let reversedCustomerDue = 0;
    if (target.paymentMode === 'Credit' && target.grandTotal > 0) {
      const partyKey = target.partyName.trim().toLowerCase();
      nextCustomers = customers.map((c) => {
        if (c.name.trim().toLowerCase() !== partyKey) return c;
        const currBal = c.balance || 0;
        const nextBal = Math.max(0, Number((currBal - target.grandTotal).toFixed(2)));
        const delta = Number((currBal - nextBal).toFixed(2));
        if (delta > 0) reversedCustomerDue += delta;
        return {
          ...c,
          balance: nextBal,
          updatedAt: nowIso,
          notes: [
            {
              id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              text: `Deleted invoice ${target.invoiceNumber} — ₹${target.grandTotal.toFixed(2)} reversed${reason ? ` (${reason})` : ''}.`,
              createdAt: nowIso,
            },
            ...(c.notes || []),
          ],
        };
      });
      if (reversedCustomerDue > 0 || nextCustomers.some((c, i) => c !== customers[i])) {
        setCustomers(nextCustomers);
        saveCustomers(nextCustomers);
        syncDataset('customers', nextCustomers);
      }
    }

    // 3. Remove linked Sale & Cash/Bank/UPI receipt ledger rows (and any Sales Return credit note for this exact invoice)
    const invNo = target.invoiceNumber;
    const isLinkedSaleTx = (tx: LedgerTransaction) =>
      tx.type === 'sale' &&
      (tx.description === invNo ||
        tx.description.startsWith(`${invNo} `) ||
        tx.description.startsWith(`${invNo}·`));
    const isLinkedReturnTx = (tx: LedgerTransaction) =>
      tx.description === `Sales Return / Credit Note for ${invNo}` ||
      tx.description.startsWith(`Sales Return / Credit Note for ${invNo} `);

    const nextTransactions = transactions.filter(
      (tx) => !isLinkedSaleTx(tx) && !isLinkedReturnTx(tx)
    );
    const removedTransactionsCount = transactions.length - nextTransactions.length;
    if (removedTransactionsCount > 0) {
      setTransactions(nextTransactions);
      saveTransactions(nextTransactions);
      syncDataset('transactions', nextTransactions);
    }

    // 4. Remove invoice from active receipts
    const nextReceipts = receipts.filter((r) => r.id !== receiptId);
    setReceipts(nextReceipts);
    saveReceipts(nextReceipts);
    syncDataset('receipts', nextReceipts);

    // 5. Append compact audit entry to Deleted Invoices log (zero heavy image data, excluded from Sales/P&L/BS)
    const logEntry: DeletedInvoiceLog = {
      id: `del_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      originalReceiptId: target.id,
      invoiceNumber: target.invoiceNumber,
      date: target.date,
      partyName: target.partyName,
      paymentMode: target.paymentMode,
      grandTotal: target.grandTotal,
      itemsSummary: target.items
        .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
        .join(', '),
      wasReturned: target.isReturned,
      reversedStockItems,
      reversedCustomerDue: Number(reversedCustomerDue.toFixed(2)),
      removedTransactionsCount,
      deletedAt: nowIso,
      reason: reason?.trim() || undefined,
      attachmentName: target.attachmentName,
    };
    const nextDeletedInvoices = [logEntry, ...deletedInvoices];
    setDeletedInvoices(nextDeletedInvoices);
    saveDeletedInvoices(nextDeletedInvoices);
    syncDataset('deletedInvoices', nextDeletedInvoices);

    triggerAutoSheetSync({
      inventory: nextInventory,
      customers: nextCustomers,
      transactions: nextTransactions,
    });

    return { ok: true, log: logEntry };
  };

  const handleUpdateReceipt = (
    receiptId: string,
    updated: {
      date: string;
      partyName: string;
      partyGstin?: string;
      partyCity?: string;
      paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
      showGstDetails: boolean;
      items: CartItem[];
      attachmentBase64?: string | null;
      attachmentName?: string | null;
    }
  ): { ok: boolean; error?: string; receipt?: SalesReceipt } => {
    const oldReceipt = receipts.find((r) => r.id === receiptId);
    if (!oldReceipt) return { ok: false, error: 'Invoice not found.' };
    if (updated.items.length === 0) {
      return { ok: false, error: 'Invoice must contain at least one item.' };
    }

    const applyGst = updated.showGstDetails;
    let subtotal = 0;
    let gstTotal = 0;
    const normalizedItems: CartItem[] = updated.items.map((item) => {
      const effectiveGst = applyGst ? item.gstPercent || 0 : 0;
      const base = item.unitPrice * item.quantity;
      const gst = (base * effectiveGst) / 100;
      subtotal += base;
      gstTotal += gst;
      return {
        ...item,
        gstPercent: effectiveGst,
        hsnCode: applyGst ? item.hsnCode : undefined,
      };
    });
    const grandTotal = Number((subtotal + gstTotal).toFixed(2));
    const hasAnyGstInfo =
      applyGst &&
      (Boolean(profile.gstNumber.trim()) ||
        Boolean(updated.partyGstin?.trim()) ||
        normalizedItems.some((i) => i.gstPercent > 0 || Boolean(i.hsnCode?.trim())));

    const resolvedPartyName = updated.partyName.trim() || oldReceipt.partyName;
    const matchedCust = customers.find(
      (c) => c.name.trim().toLowerCase() === resolvedPartyName.toLowerCase()
    );
    const resolvedPartyState = matchedCust?.state || oldReceipt.partyState;
    const gstBreak = computeGstBreakdown({
      businessState: profile.state,
      partyState: resolvedPartyState,
      gstTotal: Number(gstTotal.toFixed(2)),
      enabled: applyGst && gstTotal > 0,
    });

    const nextReceipt: SalesReceipt = {
      ...oldReceipt,
      date: updated.date || oldReceipt.date,
      partyName: resolvedPartyName,
      partyGstin: applyGst ? updated.partyGstin?.trim() || undefined : undefined,
      partyCity: updated.partyCity?.trim() || undefined,
      partyState: resolvedPartyState,
      taxMode: gstBreak.mode,
      cgstTotal: gstBreak.cgstAmount,
      sgstTotal: gstBreak.sgstAmount,
      igstTotal: gstBreak.igstAmount,
      paymentMode: updated.paymentMode,
      items: normalizedItems,
      subtotal: Number(subtotal.toFixed(2)),
      gstTotal: Number(gstTotal.toFixed(2)),
      grandTotal,
      showGstDetails: hasAnyGstInfo,
      attachmentBase64:
        updated.attachmentBase64 === null
          ? undefined
          : (updated.attachmentBase64 ?? oldReceipt.attachmentBase64),
      attachmentName:
        updated.attachmentName === null
          ? undefined
          : (updated.attachmentName ?? oldReceipt.attachmentName),
      updatedAt: new Date().toISOString(),
    };

    // Reconcile inventory delta for active (non-returned) invoices
    let nextInventory = inventory;
    if (!oldReceipt.isReturned) {
      const deltaByItemId = new Map<string, number>();
      for (const oldItem of oldReceipt.items) {
        if (oldItem.itemId.startsWith('custom_')) continue;
        deltaByItemId.set(
          oldItem.itemId,
          (deltaByItemId.get(oldItem.itemId) || 0) + oldItem.quantity
        );
      }
      for (const newItem of normalizedItems) {
        if (newItem.itemId.startsWith('custom_')) continue;
        deltaByItemId.set(
          newItem.itemId,
          (deltaByItemId.get(newItem.itemId) || 0) - newItem.quantity
        );
      }
      if (deltaByItemId.size > 0) {
        nextInventory = inventory.map((stockItem) => {
          const delta = deltaByItemId.get(stockItem.id);
          if (!delta) return stockItem;
          return {
            ...stockItem,
            quantity: Number((stockItem.quantity + delta).toFixed(2)),
            updatedAt: new Date().toISOString(),
          };
        });
        setInventory(nextInventory);
        saveInventory(nextInventory);
        syncDataset('inventory', nextInventory);
      }
    }

    // Reconcile Customer Udhaar balance if Credit mode changed/edited
    let nextCustomers = customers;
    const oldWasCredit = oldReceipt.paymentMode === 'Credit';
    const newIsCredit = nextReceipt.paymentMode === 'Credit';
    if (oldWasCredit || newIsCredit) {
      const oldKey = oldReceipt.partyName.trim().toLowerCase();
      const newKey = nextReceipt.partyName.trim().toLowerCase();
      nextCustomers = customers.map((c) => {
        const key = c.name.trim().toLowerCase();
        let bal = c.balance || 0;
        if (oldWasCredit && key === oldKey) bal -= oldReceipt.grandTotal;
        if (newIsCredit && key === newKey) bal += nextReceipt.grandTotal;
        if (bal !== (c.balance || 0)) {
          return { ...c, balance: Number(Math.max(0, bal).toFixed(2)) };
        }
        return c;
      });
      setCustomers(nextCustomers);
      saveCustomers(nextCustomers);
      syncDataset('customers', nextCustomers);
    }

    const nextReceipts = receipts.map((r) => (r.id === receiptId ? nextReceipt : r));
    setReceipts(nextReceipts);
    saveReceipts(nextReceipts);
    syncDataset('receipts', nextReceipts);

    // Sync matching sales ledger entry if present
    const summaryDescription = `${nextReceipt.invoiceNumber} · ${normalizedItems
      .map((item) => `${item.name} (${item.quantity} ${item.unit})`)
      .join(', ')}`;
    let touchedTx = false;
    const nextTransactions = transactions.map((tx) => {
      if (tx.type === 'sale' && tx.description.startsWith(oldReceipt.invoiceNumber)) {
        touchedTx = true;
        return {
          ...tx,
          date: nextReceipt.date,
          partyName: nextReceipt.partyName,
          description: summaryDescription,
          amount: nextReceipt.grandTotal,
          paymentMode: nextReceipt.paymentMode,
        };
      }
      return tx;
    });
    if (touchedTx) {
      setTransactions(nextTransactions);
      saveTransactions(nextTransactions);
      syncDataset('transactions', nextTransactions);
    }

    triggerAutoSheetSync({
      inventory: nextInventory,
      customers: nextCustomers,
      transactions: touchedTx ? nextTransactions : transactions,
    });
    return { ok: true, receipt: nextReceipt };
  };

  // Odoo Quotations & 1-Click Convert to Invoice
  const handleAddQuotation = (
    quote: Omit<QuotationRecord, 'id' | 'quoteNumber' | 'createdAt'>
  ) => {
    const todayStr = getTodayDateString();
    const quoteNumber = `QT-${todayStr.replace(/-/g, '')}-${String(quotations.length + 1).padStart(3, '0')}`;
    const newQuote: QuotationRecord = {
      ...quote,
      id: `qt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      quoteNumber,
      createdAt: new Date().toISOString(),
    };
    const next = [newQuote, ...quotations];
    setQuotations(next);
    saveQuotations(next);
    syncDataset('quotations', next);
  };

  const handleUpdateQuotation = (
    id: string,
    patch: Omit<QuotationRecord, 'id' | 'quoteNumber' | 'createdAt'>
  ) => {
    const next = quotations.map((q) =>
      q.id === id ? { ...q, ...patch, updatedAt: new Date().toISOString() } : q
    );
    setQuotations(next);
    saveQuotations(next);
    syncDataset('quotations', next);
  };

  const handleUpdateQuotationStatus = (id: string, status: QuotationStatus) => {
    const next = quotations.map((q) => (q.id === id ? { ...q, status } : q));
    setQuotations(next);
    saveQuotations(next);
    syncDataset('quotations', next);
  };

  const handleDeleteQuotation = (id: string) => {
    const next = quotations.filter((q) => q.id !== id);
    setQuotations(next);
    saveQuotations(next);
    syncDataset('quotations', next);
  };

  const handleConvertQuotationToInvoice = (
    quoteId: string,
    paymentMode: 'Cash' | 'UPI' | 'Credit'
  ): { ok: boolean; error?: string; receipt?: SalesReceipt } => {
    const q = quotations.find((item) => item.id === quoteId);
    if (!q) return { ok: false, error: 'Quotation not found.' };
    if (q.status === 'Invoiced') return { ok: false, error: 'Already converted to invoice.' };

    const allowNegative = Boolean(profile.allowNegativeStock);
    if (!allowNegative) {
      for (const line of q.items) {
        if (line.itemId.startsWith('custom_')) continue;
        const stock = inventory.find((s) => s.id === line.itemId);
        if (stock && line.quantity > stock.quantity) {
          return {
            ok: false,
            error: `Insufficient stock for ${line.name} (Available: ${stock.quantity} ${stock.unit}).`,
          };
        }
      }
    }

    const nextInventory = inventory.map((stockItem) => {
      const sold = q.items.find((i) => i.itemId === stockItem.id);
      if (!sold) return stockItem;
      return {
        ...stockItem,
        quantity: allowNegative
          ? stockItem.quantity - sold.quantity
          : Math.max(0, stockItem.quantity - sold.quantity),
        updatedAt: new Date().toISOString(),
      };
    });
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    let updatedCustomers = customers;
    if (paymentMode === 'Credit' && q.customerId) {
      updatedCustomers = customers.map((c) =>
        c.id === q.customerId
          ? { ...c, balance: Number((c.balance + q.grandTotal).toFixed(2)) }
          : c
      );
      setCustomers(updatedCustomers);
      saveCustomers(updatedCustomers);
      syncDataset('customers', updatedCustomers);
    }

    const now = new Date();
    const todayStr = getTodayDateString();
    const invoiceNumber = generateNextInvoiceNumber(todayStr);
    const qCust = customers.find(
      (c) =>
        (q.customerId && c.id === q.customerId) ||
        c.name.trim().toLowerCase() === q.partyName.trim().toLowerCase()
    );
    const qGstBreak = computeGstBreakdown({
      businessState: profile.state,
      partyState: qCust?.state,
      gstTotal: q.gstTotal,
      enabled: q.showGstDetails && q.gstTotal > 0,
    });
    const receipt: SalesReceipt = {
      id: `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      invoiceNumber,
      date: todayStr,
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      partyName: q.partyName,
      partyGstin: q.partyGstin,
      partyCity: qCust?.city,
      partyState: qCust?.state,
      taxMode: qGstBreak.mode,
      cgstTotal: qGstBreak.cgstAmount,
      sgstTotal: qGstBreak.sgstAmount,
      igstTotal: qGstBreak.igstAmount,
      paymentMode,
      items: q.items,
      subtotal: q.subtotal,
      gstTotal: q.gstTotal,
      grandTotal: q.grandTotal,
      showGstDetails: q.showGstDetails,
      createdAt: now.toISOString(),
    };
    const nextReceipts = [receipt, ...receipts];
    setReceipts(nextReceipts);
    saveReceipts(nextReceipts);
    syncDataset('receipts', nextReceipts);

    const newTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: todayStr,
      type: 'sale',
      partyName: q.partyName,
      description: `${invoiceNumber} (from ${q.quoteNumber}) · ${q.items.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', ')}`,
      amount: q.grandTotal,
      paymentMode,
      createdAt: now.toISOString(),
    };
    const nextTransactions = [newTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);

    const nextQuotes = quotations.map((item) =>
      item.id === quoteId
        ? { ...item, status: 'Invoiced' as QuotationStatus, linkedInvoiceNumber: invoiceNumber }
        : item
    );
    setQuotations(nextQuotes);
    saveQuotations(nextQuotes);
    syncDataset('quotations', nextQuotes);

    triggerAutoSheetSync({
      inventory: nextInventory,
      customers: updatedCustomers,
      transactions: nextTransactions,
    });
    return { ok: true, receipt };
  };

  // Odoo Purchase Orders (Auto Stock-In on Receive)
  const handleAddPurchaseOrder = (
    po: Omit<PurchaseOrderRecord, 'id' | 'poNumber' | 'createdAt'>
  ) => {
    const todayStr = getTodayDateString();
    const poNumber = `PO-${todayStr.replace(/-/g, '')}-${String(purchaseOrders.length + 1).padStart(3, '0')}`;
    const newPo: PurchaseOrderRecord = {
      ...po,
      id: `po_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      poNumber,
      createdAt: new Date().toISOString(),
    };
    const next = [newPo, ...purchaseOrders];
    setPurchaseOrders(next);
    savePurchaseOrders(next);
    syncDataset('purchaseOrders', next);
  };

  const handleUpdatePurchaseOrder = (
    id: string,
    patch: Partial<Omit<PurchaseOrderRecord, 'id' | 'poNumber' | 'createdAt'>>
  ) => {
    const next = purchaseOrders.map((po) =>
      po.id === id ? { ...po, ...patch, updatedAt: new Date().toISOString() } : po
    );
    setPurchaseOrders(next);
    savePurchaseOrders(next);
    syncDataset('purchaseOrders', next);
  };

  const handleUpdatePurchaseOrderStatus = (id: string, status: PurchaseOrderStatus) => {
    const next = purchaseOrders.map((po) => (po.id === id ? { ...po, status } : po));
    setPurchaseOrders(next);
    savePurchaseOrders(next);
    syncDataset('purchaseOrders', next);
  };

  const handleReceivePurchaseOrder = (id: string): { ok: boolean; error?: string } => {
    const target = purchaseOrders.find((p) => p.id === id);
    if (!target || target.status === 'Received') {
      return { ok: false, error: 'Purchase Order not found or already received.' };
    }

    const nextInventory = inventory.map((stockItem) => {
      const incoming = target.items.find((i) => i.itemId === stockItem.id);
      if (!incoming) return stockItem;
      return {
        ...stockItem,
        quantity: stockItem.quantity + incoming.quantity,
        purchasePrice: incoming.unitCost > 0 ? incoming.unitCost : stockItem.purchasePrice,
        updatedAt: new Date().toISOString(),
      };
    });
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    const nextPos = purchaseOrders.map((p) =>
      p.id === id
        ? { ...p, status: 'Received' as PurchaseOrderStatus, receivedAt: new Date().toISOString() }
        : p
    );
    setPurchaseOrders(nextPos);
    savePurchaseOrders(nextPos);
    syncDataset('purchaseOrders', nextPos);

    const nowIso = new Date().toISOString();
    const purchaseTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: getTodayDateString(),
      type: 'purchase',
      partyName: target.supplierName,
      description: `${target.poNumber} · ${target.items.map((i) => `${i.name} (+${i.quantity} ${i.unit})`).join(', ')}`,
      amount: target.totalAmount,
      paymentMode: target.paymentMode,
      linkedRef: target.poNumber,
      linkedItems: target.items.map((i) => ({ itemId: i.itemId, quantity: i.quantity, name: i.name })),
      createdAt: nowIso,
    };
    const nextTransactions = [purchaseTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);
    triggerAutoSheetSync({ inventory: nextInventory, transactions: nextTransactions });
    return { ok: true };
  };

  // Purchase Return / Debit Note: deducts received stock & reduces supplier payable (or refunds Cash/Bank)
  const handleReturnPurchaseOrder = (id: string): { ok: boolean; error?: string } => {
    const target = purchaseOrders.find((p) => p.id === id);
    if (!target || target.status !== 'Received' || target.isReturned) {
      return { ok: false, error: 'Only received Purchase Orders that are not yet returned can issue a Debit Note.' };
    }
    const nowIso = new Date().toISOString();
    const nextInventory = inventory.map((stockItem) => {
      const incoming = target.items.find((i) => i.itemId === stockItem.id);
      if (!incoming) return stockItem;
      return {
        ...stockItem,
        quantity: profile.allowNegativeStock
          ? Number((stockItem.quantity - incoming.quantity).toFixed(2))
          : Math.max(0, Number((stockItem.quantity - incoming.quantity).toFixed(2))),
        updatedAt: nowIso,
      };
    });
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    const nextPos = purchaseOrders.map((p) =>
      p.id === id ? { ...p, isReturned: true, returnedAt: nowIso } : p
    );
    setPurchaseOrders(nextPos);
    savePurchaseOrders(nextPos);
    syncDataset('purchaseOrders', nextPos);

    const debitTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: getTodayDateString(),
      type: 'income',
      partyName: target.supplierName,
      description: `Purchase Return / Debit Note for ${target.poNumber}`,
      amount: target.totalAmount,
      paymentMode: target.paymentMode,
      category: 'debit_return',
      linkedRef: target.poNumber,
      linkedItems: target.items.map((i) => ({ itemId: i.itemId, quantity: i.quantity, name: i.name })),
      createdAt: nowIso,
    };
    const nextTransactions = [debitTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);
    triggerAutoSheetSync({ inventory: nextInventory, transactions: nextTransactions });
    return { ok: true };
  };

  const handleDeletePurchaseOrder = (id: string) => {
    const target = purchaseOrders.find((p) => p.id === id);
    if (!target) return;
    const nowIso = new Date().toISOString();

    let nextInventory = inventory;
    let inventoryChanged = false;
    let nextTransactions = transactions;
    let txChanged = false;

    if (target.status === 'Received') {
      // Only deduct stock if PO hasn't already been returned via Debit Note
      if (!target.isReturned) {
        const deductMap = new Map<string, number>();
        for (const item of target.items) {
          if (!item.itemId) continue;
          deductMap.set(
            item.itemId,
            Number(((deductMap.get(item.itemId) || 0) + (item.quantity || 0)).toFixed(2))
          );
        }
        if (deductMap.size > 0) {
          nextInventory = inventory.map((stockItem) => {
            const qty = deductMap.get(stockItem.id);
            if (!qty) return stockItem;
            inventoryChanged = true;
            return {
              ...stockItem,
              quantity: profile.allowNegativeStock
                ? Number((stockItem.quantity - qty).toFixed(2))
                : Math.max(0, Number((stockItem.quantity - qty).toFixed(2))),
              updatedAt: nowIso,
            };
          });
        }
      }

      // Remove linked purchase & debit note ledger transactions
      const poNo = target.poNumber;
      nextTransactions = transactions.filter((tx) => {
        const isLinkedPurchase =
          tx.type === 'purchase' &&
          (tx.linkedRef === poNo || tx.description.startsWith(`${poNo} ·`));
        const isLinkedDebitNote =
          (tx.category === 'debit_return' ||
            tx.description.startsWith('Purchase Return / Debit Note for ')) &&
          (tx.linkedRef === poNo || tx.description.includes(poNo));
        return !isLinkedPurchase && !isLinkedDebitNote;
      });
      txChanged = nextTransactions.length !== transactions.length;
    }

    const next = purchaseOrders.filter((p) => p.id !== id);
    setPurchaseOrders(next);
    savePurchaseOrders(next);
    syncDataset('purchaseOrders', next);

    if (inventoryChanged) {
      setInventory(nextInventory);
      saveInventory(nextInventory);
      syncDataset('inventory', nextInventory);
    }
    if (txChanged) {
      setTransactions(nextTransactions);
      saveTransactions(nextTransactions);
      syncDataset('transactions', nextTransactions);
    }
    if (inventoryChanged || txChanged) {
      triggerAutoSheetSync({
        ...(inventoryChanged ? { inventory: nextInventory } : {}),
        ...(txChanged ? { transactions: nextTransactions } : {}),
      });
    }
  };

  // Safe Danger Zone: Format / Clear All Data Entries (keeps profile, signature, login, cloud configs intact)
  const handleFormatDataEntries = async (options: { keepStockMaster: boolean }) => {
    const emptyTx: LedgerTransaction[] = [];
    const emptyReceipts: SalesReceipt[] = [];
    const emptyDeleted: DeletedInvoiceLog[] = [];
    const emptyDamage: StockDamageRecord[] = [];
    const emptyQuotes: QuotationRecord[] = [];
    const emptyPos: PurchaseOrderRecord[] = [];
    const emptyLeads: CrmLeadRecord[] = [];
    const emptyBankAccs: BankAccount[] = [];
    const emptyBankEntries: BankEntry[] = [];
    const emptyTransfers: PartyTransfer[] = [];
    const emptyCustomers: PartyRecord[] = [];
    const emptyStaff: StaffRecord[] = [];
    const nextInventory: InventoryItem[] = options.keepStockMaster ? inventory : [];

    setTransactions(emptyTx);
    setReceipts(emptyReceipts);
    setDeletedInvoices(emptyDeleted);
    setDamageLogs(emptyDamage);
    setQuotations(emptyQuotes);
    setPurchaseOrders(emptyPos);
    setCrmLeads(emptyLeads);
    setBankAccounts(emptyBankAccs);
    setBankEntries(emptyBankEntries);
    setPartyTransfers(emptyTransfers);
    setCustomers(emptyCustomers);
    setStaff(emptyStaff);
    if (!options.keepStockMaster) setInventory(nextInventory);
    setCart([]);

    saveTransactions(emptyTx);
    saveReceipts(emptyReceipts);
    saveDeletedInvoices(emptyDeleted);
    saveDamageLogs(emptyDamage);
    saveQuotations(emptyQuotes);
    savePurchaseOrders(emptyPos);
    saveCrmLeads(emptyLeads);
    saveBankAccounts(emptyBankAccs);
    saveBankEntries(emptyBankEntries);
    savePartyTransfers(emptyTransfers);
    saveCustomers(emptyCustomers);
    saveStaff(emptyStaff);
    if (!options.keepStockMaster) saveInventory(nextInventory);

    // Explicitly write empty arrays to Firestore so reload does NOT re-seed stale local data
    if (isFirestoreActive()) {
      const tasks: Promise<unknown>[] = [
        writeDatasetToFirestore('transactions', emptyTx),
        writeDatasetToFirestore('receipts', emptyReceipts),
        writeDatasetToFirestore('deletedInvoices', emptyDeleted),
        writeDatasetToFirestore('damageLogs', emptyDamage),
        writeDatasetToFirestore('quotations', emptyQuotes),
        writeDatasetToFirestore('purchaseOrders', emptyPos),
        writeDatasetToFirestore('crmLeads', emptyLeads),
        writeDatasetToFirestore('bankAccounts', emptyBankAccs),
        writeDatasetToFirestore('bankEntries', emptyBankEntries),
        writeDatasetToFirestore('partyTransfers', emptyTransfers),
        writeDatasetToFirestore('customers', emptyCustomers),
        writeDatasetToFirestore('staff', emptyStaff),
      ];
      if (!options.keepStockMaster) {
        tasks.push(writeDatasetToFirestore('inventory', nextInventory));
      }
      await Promise.all(tasks);
    }

    setWorkspaceRevision((r) => r + 1);
    triggerAutoSheetSync({
      transactions: emptyTx,
      inventory: nextInventory,
      customers: emptyCustomers,
      staff: emptyStaff,
    });
  };

  // Optional separate Factory Reset Everything (clears entries + resets profile, signature, login, configs)
  const handleFactoryReset = async () => {
    await handleFormatDataEntries({ keepStockMaster: false });

    const blankProfile: BusinessProfile = {
      ...DEFAULT_BUSINESS_PROFILE,
      updatedAt: new Date().toISOString(),
    };
    setProfile(blankProfile);
    saveBusinessProfile(blankProfile);

    if (isFirestoreActive()) {
      await Promise.all([
        writeDatasetToFirestore('businessProfile', blankProfile),
      ]);
    }

    clearGoogleSheetConfig();
    setSheetConfig({ ...DEFAULT_GOOGLE_SHEET_CONFIG });

    await clearFirebaseConfig();
    setFirebaseConfig({ ...EMPTY_FIREBASE_CONFIG });
    setFirebaseStatus('not-configured');
    setFirebaseError(null);

    resetOwnerCredentialsToDefault();
    setSession(null);
    setActiveTab(NavTabId.Dashboard);
    setWorkspaceRevision((r) => r + 1);
  };

  // Odoo CRM Leads Pipeline
  const handleAddCrmLead = (lead: Omit<CrmLeadRecord, 'id' | 'createdAt'>) => {
    const newLead: CrmLeadRecord = {
      ...lead,
      id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [newLead, ...crmLeads];
    setCrmLeads(next);
    saveCrmLeads(next);
    syncDataset('crmLeads', next);
  };

  const handleUpdateCrmLead = (
    id: string,
    patch: Partial<Omit<CrmLeadRecord, 'id' | 'createdAt'>>
  ) => {
    const next = crmLeads.map((l) => (l.id === id ? { ...l, ...patch } : l));
    setCrmLeads(next);
    saveCrmLeads(next);
    syncDataset('crmLeads', next);
  };

  const handleUpdateCrmLeadStage = (id: string, stage: CrmLeadStage) => {
    const next = crmLeads.map((l) => (l.id === id ? { ...l, stage } : l));
    setCrmLeads(next);
    saveCrmLeads(next);
    syncDataset('crmLeads', next);
  };

  const handleDeleteCrmLead = (id: string) => {
    const next = crmLeads.filter((l) => l.id !== id);
    setCrmLeads(next);
    saveCrmLeads(next);
    syncDataset('crmLeads', next);
  };

  // Bank Accounts, Quick Entries & Supplier Payable Settlements
  const handleAddBankAccount = (account: Omit<BankAccount, 'id' | 'createdAt'>) => {
    const newAccount: BankAccount = {
      ...account,
      id: `bank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [...bankAccounts, newAccount];
    setBankAccounts(next);
    saveBankAccounts(next);
    syncDataset('bankAccounts', next);
  };

  const handleUpdateBankAccount = (
    id: string,
    patch: Omit<BankAccount, 'id' | 'createdAt'>
  ) => {
    const next = bankAccounts.map((a) =>
      a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
    );
    setBankAccounts(next);
    saveBankAccounts(next);
    syncDataset('bankAccounts', next);
  };

  const handleSetDefaultBankAccount = (id: string) => {
    const next = bankAccounts.map((a) => ({ ...a, isDefault: a.id === id }));
    setBankAccounts(next);
    saveBankAccounts(next);
    syncDataset('bankAccounts', next);
  };

  const handleDeleteBankAccount = (id: string) => {
    const next = bankAccounts.filter((a) => a.id !== id);
    setBankAccounts(next);
    saveBankAccounts(next);
    syncDataset('bankAccounts', next);
  };

  const handleAddBankEntry = (entry: Omit<BankEntry, 'id' | 'createdAt'>) => {
    const newEntry: BankEntry = {
      ...entry,
      id: `bke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [newEntry, ...bankEntries];
    setBankEntries(next);
    saveBankEntries(next);
    syncDataset('bankEntries', next);
  };

  const handleUpdateBankEntry = (
    id: string,
    patch: Omit<BankEntry, 'id' | 'createdAt'>
  ) => {
    const next = bankEntries.map((e) =>
      e.id === id
        ? {
            ...e,
            ...patch,
            attachmentBase64: patch.attachmentBase64 ?? e.attachmentBase64,
            attachmentName: patch.attachmentName ?? e.attachmentName,
            updatedAt: new Date().toISOString(),
          }
        : e
    );
    setBankEntries(next);
    saveBankEntries(next);
    syncDataset('bankEntries', next);
  };

  const handleDeleteBankEntry = (id: string) => {
    const next = bankEntries.filter((e) => e.id !== id);
    setBankEntries(next);
    saveBankEntries(next);
    syncDataset('bankEntries', next);
  };

  // Party-to-Party Adjustment Voucher: To (Transfer)
  const handleAddPartyTransfer = (input: {
    date: string;
    fromCustomerId: string;
    toSupplierName: string;
    amount: number;
    hasBankLeg?: boolean;
    bankLegMode?: 'Bank Transfer' | 'UPI' | 'Cash';
    reference?: string;
    notes?: string;
  }): { ok: boolean; error?: string } => {
    const customer = customers.find((c) => c.id === input.fromCustomerId);
    if (!customer) return { ok: false, error: 'Selected customer was not found.' };
    const cleanSupplier = input.toSupplierName.trim();
    if (!cleanSupplier) return { ok: false, error: 'Supplier name is required.' };
    const cleanAmt = Number(input.amount);
    if (!cleanAmt || cleanAmt <= 0) return { ok: false, error: 'Invalid transfer amount.' };

    const currentDue = Math.max(0, customer.balance || 0);
    const appliedToCustomer = Number(Math.min(currentDue, cleanAmt).toFixed(2));
    const nextBalance = Number(Math.max(0, currentDue - cleanAmt).toFixed(2));
    const nowIso = new Date().toISOString();

    const newTransfer: PartyTransfer = {
      id: `ptr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: input.date || getTodayDateString(),
      fromCustomerId: customer.id,
      fromCustomerName: customer.name,
      toSupplierName: cleanSupplier,
      amount: Number(cleanAmt.toFixed(2)),
      appliedToCustomer,
      hasBankLeg: Boolean(input.hasBankLeg),
      bankLegMode: input.hasBankLeg ? input.bankLegMode || 'Bank Transfer' : undefined,
      reference: input.reference?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      createdAt: nowIso,
    };

    const nextTransfers = [newTransfer, ...partyTransfers];
    setPartyTransfers(nextTransfers);
    savePartyTransfers(nextTransfers);
    syncDataset('partyTransfers', nextTransfers);

    const nextCustomers = customers.map((c) =>
      c.id === customer.id
        ? {
            ...c,
            balance: nextBalance,
            updatedAt: nowIso,
            notes: [
              {
                id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: `From ${customer.name} To (Transfer) ${cleanSupplier}: ₹${cleanAmt.toFixed(2)}${
                  input.reference ? ` (Ref: ${input.reference})` : ''
                }.`,
                createdAt: nowIso,
              },
              ...(c.notes || []),
            ],
          }
        : c
    );
    setCustomers(nextCustomers);
    saveCustomers(nextCustomers);
    syncDataset('customers', nextCustomers);
    triggerAutoSheetSync({ customers: nextCustomers });
    return { ok: true };
  };

  const handleUpdatePartyTransfer = (
    id: string,
    input: {
      date: string;
      fromCustomerId: string;
      toSupplierName: string;
      amount: number;
      hasBankLeg?: boolean;
      bankLegMode?: 'Bank Transfer' | 'UPI' | 'Cash';
      reference?: string;
      notes?: string;
    }
  ): { ok: boolean; error?: string } => {
    const oldTransfer = partyTransfers.find((t) => t.id === id);
    if (!oldTransfer) return { ok: false, error: 'To (Transfer) entry not found.' };

    const newCustomer = customers.find((c) => c.id === input.fromCustomerId);
    if (!newCustomer) return { ok: false, error: 'Selected customer was not found.' };
    const cleanSupplier = input.toSupplierName.trim();
    if (!cleanSupplier) return { ok: false, error: 'Supplier name is required.' };
    const cleanAmt = Number(input.amount);
    if (!cleanAmt || cleanAmt <= 0) return { ok: false, error: 'Invalid transfer amount.' };

    const restoreOld =
      typeof oldTransfer.appliedToCustomer === 'number'
        ? oldTransfer.appliedToCustomer
        : oldTransfer.amount;

    // Step 1: revert old customer deduction
    const revertedCustomers = customers.map((c) =>
      c.id === oldTransfer.fromCustomerId
        ? { ...c, balance: Number(((c.balance || 0) + restoreOld).toFixed(2)) }
        : c
    );

    // Step 2: apply new customer deduction against updated balance
    const targetAfterRevert = revertedCustomers.find((c) => c.id === newCustomer.id)!;
    const dueNow = Math.max(0, targetAfterRevert.balance || 0);
    const appliedToCustomer = Number(Math.min(dueNow, cleanAmt).toFixed(2));
    const finalBalance = Number(Math.max(0, dueNow - cleanAmt).toFixed(2));
    const nowIso = new Date().toISOString();

    const nextCustomers = revertedCustomers.map((c) =>
      c.id === newCustomer.id
        ? {
            ...c,
            balance: finalBalance,
            updatedAt: nowIso,
            notes: [
              {
                id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: `Edited To (Transfer) — From ${newCustomer.name} To (Transfer) ${cleanSupplier}: ₹${cleanAmt.toFixed(2)}${
                  input.reference ? ` (Ref: ${input.reference})` : ''
                }.`,
                createdAt: nowIso,
              },
              ...(c.notes || []),
            ],
          }
        : c
    );

    const nextTransfers = partyTransfers.map((t) =>
      t.id === id
        ? {
            ...t,
            date: input.date || t.date,
            fromCustomerId: newCustomer.id,
            fromCustomerName: newCustomer.name,
            toSupplierName: cleanSupplier,
            amount: Number(cleanAmt.toFixed(2)),
            appliedToCustomer,
            hasBankLeg: Boolean(input.hasBankLeg),
            bankLegMode: input.hasBankLeg ? input.bankLegMode || 'Bank Transfer' : undefined,
            reference: input.reference?.trim() || undefined,
            notes: input.notes?.trim() || undefined,
            updatedAt: nowIso,
          }
        : t
    );

    setPartyTransfers(nextTransfers);
    savePartyTransfers(nextTransfers);
    syncDataset('partyTransfers', nextTransfers);
    setCustomers(nextCustomers);
    saveCustomers(nextCustomers);
    syncDataset('customers', nextCustomers);
    triggerAutoSheetSync({ customers: nextCustomers });
    return { ok: true };
  };

  const handleDeletePartyTransfer = (id: string) => {
    const target = partyTransfers.find((t) => t.id === id);
    if (!target) return;

    const nextTransfers = partyTransfers.filter((t) => t.id !== id);
    setPartyTransfers(nextTransfers);
    savePartyTransfers(nextTransfers);
    syncDataset('partyTransfers', nextTransfers);

    const restoreAmt =
      typeof target.appliedToCustomer === 'number' ? target.appliedToCustomer : target.amount;
    if (restoreAmt > 0) {
      const nextCustomers = customers.map((c) =>
        c.id === target.fromCustomerId
          ? {
              ...c,
              balance: Number(((c.balance || 0) + restoreAmt).toFixed(2)),
              notes: [
                {
                  id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  text: `Reversed To (Transfer) of ₹${target.amount.toFixed(2)} (From ${target.fromCustomerName} To (Transfer) ${target.toSupplierName}, +₹${restoreAmt.toFixed(2)} restored).`,
                  createdAt: new Date().toISOString(),
                },
                ...(c.notes || []),
              ],
            }
          : c
      );
      setCustomers(nextCustomers);
      saveCustomers(nextCustomers);
      syncDataset('customers', nextCustomers);
      triggerAutoSheetSync({ customers: nextCustomers });
    }
  };

  const handleRecordSupplierPayment = (
    supplierName: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer',
    reference?: string
  ): { ok: boolean; error?: string } => {
    const cleanAmt = Number(amount);
    if (!cleanAmt || cleanAmt <= 0) return { ok: false, error: 'Invalid payment amount.' };
    const tx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: getTodayDateString(),
      type: 'expense',
      category: 'supplier_payment',
      partyName: supplierName,
      description: `Supplier outstanding paid (${mode})${reference ? ` · Ref: ${reference}` : ''}`,
      amount: cleanAmt,
      paymentMode: mode,
      createdAt: new Date().toISOString(),
    };
    const nextTransactions = [tx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);
    triggerAutoSheetSync({ transactions: nextTransactions });
    return { ok: true };
  };

  const handlePromoteLeadToCustomer = (lead: CrmLeadRecord) => {
    handleAddCustomer({
      name: lead.companyName || lead.contactName,
      phone: lead.phone,
      city: lead.city || '',
      gstin: '',
      balance: 0,
      notes: lead.notes
        ? [{ id: `note_${Date.now()}`, text: `CRM Lead: ${lead.notes}`, createdAt: new Date().toISOString() }]
        : [],
    });
  };

  // Cart & Negative Stock Protection handlers
  const handleAddToCart = (item: InventoryItem): { ok: boolean; error?: string } => {
    const allowNegative = Boolean(profile.allowNegativeStock);
    if (!allowNegative && item.quantity <= 0) {
      return { ok: false, error: `${item.name} is currently Out of Stock.` };
    }
    const existing = cart.find((c) => c.itemId === item.id);
    if (existing) {
      if (!allowNegative && existing.quantity + 1 > item.quantity) {
        return {
          ok: false,
          error: `Negative stock blocked: only ${item.quantity} ${item.unit} available for ${item.name}.`,
        };
      }
      setCart((prev) =>
        prev.map((c) => (c.itemId === item.id ? { ...c, quantity: c.quantity + 1 } : c))
      );
      return { ok: true };
    }

    setCart((prev) => [
      ...prev,
      {
        itemId: item.id,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        category: item.category,
        unit: item.unit,
        unitPrice: item.unitPrice,
        gstPercent: item.gstPercent ?? 0,
        hsnCode: item.hsnCode,
        quantity: 1,
        photoUrl: item.photoUrl,
      },
    ]);
    return { ok: true };
  };

  const handleAddToCartWithQty = (
    item: InventoryItem,
    rawQty: number
  ): { ok: boolean; error?: string } => {
    const addQty = Number(rawQty);
    if (!Number.isFinite(addQty) || addQty <= 0) {
      return { ok: false, error: 'Quantity must be greater than 0.' };
    }
    const allowNegative = Boolean(profile.allowNegativeStock);
    if (!allowNegative && item.quantity <= 0) {
      return { ok: false, error: `${item.name} is currently Out of Stock.` };
    }
    const existing = cart.find((c) => c.itemId === item.id);
    if (existing) {
      const nextQty = Number((existing.quantity + addQty).toFixed(2));
      if (!allowNegative && nextQty > item.quantity) {
        return {
          ok: false,
          error: `Negative stock blocked: only ${item.quantity} ${item.unit} available for ${item.name} (in cart: ${existing.quantity}).`,
        };
      }
      setCart((prev) =>
        prev.map((c) => (c.itemId === item.id ? { ...c, quantity: nextQty } : c))
      );
      return { ok: true };
    }
    if (!allowNegative && addQty > item.quantity) {
      return {
        ok: false,
        error: `Negative stock blocked: only ${item.quantity} ${item.unit} available for ${item.name}.`,
      };
    }
    setCart((prev) => [
      ...prev,
      {
        itemId: item.id,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        category: item.category,
        unit: item.unit,
        unitPrice: item.unitPrice,
        gstPercent: item.gstPercent ?? 0,
        hsnCode: item.hsnCode,
        quantity: addQty,
        photoUrl: item.photoUrl,
      },
    ]);
    return { ok: true };
  };

  const handleAddCustomCartItem = (custom: {
    name: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    gstPercent?: number;
    hsnCode?: string;
  }) => {
    const cleanName = custom.name.trim();
    if (!cleanName) return;
    const qty = custom.quantity > 0 ? custom.quantity : 1;
    const rate = custom.unitPrice >= 0 ? custom.unitPrice : 0;
    const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setCart((prev) => [
      ...prev,
      {
        itemId: id,
        sku: 'CUSTOM',
        name: cleanName,
        unit: custom.unit.trim() || 'Pcs',
        unitPrice: rate,
        gstPercent: custom.gstPercent ?? 0,
        hsnCode: custom.hsnCode?.trim() || undefined,
        quantity: qty,
      },
    ]);
  };

  const handleUpdateCartQuantity = (
    itemId: string,
    nextQty: number
  ): { ok: boolean; error?: string } => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.itemId !== itemId));
      return { ok: true };
    }
    const isCustom = itemId.startsWith('custom_');
    const stockItem = isCustom ? undefined : inventory.find((i) => i.id === itemId);
    if (!isCustom && !stockItem) {
      return { ok: false, error: 'Product no longer exists in stock.' };
    }
    if (stockItem && !profile.allowNegativeStock && nextQty > stockItem.quantity) {
      return {
        ok: false,
        error: `Negative stock blocked: maximum ${stockItem.quantity} ${stockItem.unit} available.`,
      };
    }
    setCart((prev) =>
      prev.map((c) => (c.itemId === itemId ? { ...c, quantity: nextQty } : c))
    );
    return { ok: true };
  };

  const handleUpdateCartItem = (
    itemId: string,
    patch: {
      quantity?: number;
      unitPrice?: number;
      unit?: string;
      gstPercent?: number;
      hsnCode?: string;
    }
  ): { ok: boolean; error?: string } => {
    const isCustom = itemId.startsWith('custom_');
    const stockItem = isCustom ? undefined : inventory.find((i) => i.id === itemId);
    if (!isCustom && !stockItem) {
      return { ok: false, error: 'Product no longer exists in stock.' };
    }
    if (
      patch.quantity !== undefined &&
      stockItem &&
      !profile.allowNegativeStock &&
      patch.quantity > stockItem.quantity
    ) {
      return {
        ok: false,
        error: `Negative stock blocked: maximum ${stockItem.quantity} ${stockItem.unit} available.`,
      };
    }
    setCart((prev) =>
      prev.map((c) =>
        c.itemId === itemId
          ? {
              ...c,
              ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
              ...(patch.unitPrice !== undefined ? { unitPrice: Math.max(0, patch.unitPrice) } : {}),
              ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
              ...(patch.gstPercent !== undefined
                ? { gstPercent: Math.max(0, patch.gstPercent) }
                : {}),
              ...(patch.hsnCode !== undefined ? { hsnCode: patch.hsnCode } : {}),
            }
          : c
      )
    );
    return { ok: true };
  };

  const handleRemoveFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.itemId !== itemId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handleCheckoutCart = (details: {
    customerId?: string;
    partyName: string;
    paymentMode: 'Cash' | 'UPI' | 'Credit';
    showGstDetails?: boolean;
  }): { ok: boolean; error?: string; receipt?: SalesReceipt } => {
    if (cart.length === 0) {
      return { ok: false, error: 'Cart is empty.' };
    }

    const allowNegative = Boolean(profile.allowNegativeStock);
    for (const cartItem of cart) {
      if (cartItem.quantity <= 0) {
        return { ok: false, error: `Quantity for ${cartItem.name} must be greater than 0.` };
      }
      if (cartItem.itemId.startsWith('custom_')) continue;
      const stockItem = inventory.find((i) => i.id === cartItem.itemId);
      if (!stockItem) {
        return { ok: false, error: `${cartItem.name} is missing from stock.` };
      }
      if (!allowNegative && cartItem.quantity > stockItem.quantity) {
        return {
          ok: false,
          error: `Insufficient stock for ${cartItem.name}. Available: ${stockItem.quantity}.`,
        };
      }
    }

    const applyGst = details.showGstDetails !== false;
    let subtotal = 0;
    let gstTotal = 0;
    const normalizedItems: CartItem[] = cart.map((item) => {
      const effectiveGst = applyGst ? item.gstPercent || 0 : 0;
      const base = item.unitPrice * item.quantity;
      const gst = (base * effectiveGst) / 100;
      subtotal += base;
      gstTotal += gst;
      return {
        ...item,
        gstPercent: effectiveGst,
        hsnCode: applyGst ? item.hsnCode : undefined,
      };
    });
    const grandTotal = Number((subtotal + gstTotal).toFixed(2));

    // Deduct stock quantities for inventory items
    const nextInventory = inventory.map((stockItem) => {
      const sold = cart.find((c) => c.itemId === stockItem.id);
      if (!sold) return stockItem;
      const updatedQty = allowNegative
        ? stockItem.quantity - sold.quantity
        : Math.max(0, stockItem.quantity - sold.quantity);
      return {
        ...stockItem,
        quantity: updatedQty,
        updatedAt: new Date().toISOString(),
      };
    });
    setInventory(nextInventory);
    saveInventory(nextInventory);
    syncDataset('inventory', nextInventory);

    // If Credit / Udhaar, add balance to the selected customer
    const matchedCustomer = details.customerId
      ? customers.find((c) => c.id === details.customerId)
      : undefined;

    let updatedCustomers = customers;
    if (details.paymentMode === 'Credit' && matchedCustomer) {
      updatedCustomers = customers.map((c) =>
        c.id === matchedCustomer.id
          ? { ...c, balance: Number((c.balance + grandTotal).toFixed(2)) }
          : c
      );
      setCustomers(updatedCustomers);
      saveCustomers(updatedCustomers);
      syncDataset('customers', updatedCustomers);
    }

    const now = new Date();
    const todayStr = getTodayDateString();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const invoiceNumber = generateNextInvoiceNumber(todayStr);

    const hasAnyGstInfo =
      applyGst &&
      (Boolean(profile.gstNumber.trim()) ||
        Boolean(matchedCustomer?.gstin?.trim()) ||
        normalizedItems.some((i) => i.gstPercent > 0 || Boolean(i.hsnCode?.trim())));

    const checkoutGstBreak = computeGstBreakdown({
      businessState: profile.state,
      partyState: matchedCustomer?.state,
      gstTotal: Number(gstTotal.toFixed(2)),
      enabled: applyGst && gstTotal > 0,
    });

    const receipt: SalesReceipt = {
      id: `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      invoiceNumber,
      date: todayStr,
      time: timeStr,
      partyName: details.partyName,
      partyGstin: applyGst ? matchedCustomer?.gstin : undefined,
      partyCity: matchedCustomer?.city,
      partyState: matchedCustomer?.state,
      taxMode: checkoutGstBreak.mode,
      cgstTotal: checkoutGstBreak.cgstAmount,
      sgstTotal: checkoutGstBreak.sgstAmount,
      igstTotal: checkoutGstBreak.igstAmount,
      paymentMode: details.paymentMode,
      items: normalizedItems,
      subtotal: Number(subtotal.toFixed(2)),
      gstTotal: Number(gstTotal.toFixed(2)),
      grandTotal,
      showGstDetails: hasAnyGstInfo,
      createdAt: now.toISOString(),
    };

    const nextReceipts = [receipt, ...receipts];
    setReceipts(nextReceipts);
    saveReceipts(nextReceipts);
    syncDataset('receipts', nextReceipts);

    const summaryDescription = `${invoiceNumber} · ${cart
      .map((item) => `${item.name} (${item.quantity} ${item.unit})`)
      .join(', ')}`;

    const newSaleTx: LedgerTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: todayStr,
      type: 'sale',
      partyName: details.partyName,
      description: summaryDescription,
      amount: grandTotal,
      paymentMode: details.paymentMode,
      createdAt: now.toISOString(),
    };
    const nextTransactions = [newSaleTx, ...transactions];
    setTransactions(nextTransactions);
    saveTransactions(nextTransactions);
    syncDataset('transactions', nextTransactions);

    triggerAutoSheetSync({
      transactions: nextTransactions,
      inventory: nextInventory,
      customers: updatedCustomers,
    });

    setCart([]);
    return { ok: true, receipt };
  };

  const handleConfirmScannedDocument = (
    payload: ScannedDocumentPayload
  ): { ok: boolean; message?: string; error?: string } => {
    const cleanParty = payload.partyName.trim();
    const now = new Date();
    const docDate = payload.date || getTodayDateString();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const amount = Number((payload.amount || 0).toFixed(2));
    const refTag = payload.invoiceNumber || payload.reference;

    const findCustomerByName = (name: string) => {
      const lower = name.trim().toLowerCase();
      if (!lower) return undefined;
      return (
        customers.find((c) => c.name.trim().toLowerCase() === lower) ||
        customers.find(
          (c) =>
            c.name.trim().toLowerCase().includes(lower) ||
            lower.includes(c.name.trim().toLowerCase())
        )
      );
    };

    const ensureCustomer = (
      name: string,
      balanceDelta: number
    ): { customer: PartyRecord | null; nextCustomers: PartyRecord[]; created: boolean } => {
      const existing = findCustomerByName(name);
      if (existing) {
        if (
          balanceDelta === 0 &&
          (existing.phone || !payload.partyPhone) &&
          (existing.gstin || !payload.partyGstin) &&
          (existing.city || !payload.partyCity)
        ) {
          return { customer: existing, nextCustomers: customers, created: false };
        }
        const updated: PartyRecord = {
          ...existing,
          phone: existing.phone || payload.partyPhone,
          gstin: existing.gstin || payload.partyGstin,
          city: existing.city || payload.partyCity,
          balance: Math.max(0, Number((existing.balance + balanceDelta).toFixed(2))),
        };
        const nextCustomers = customers.map((c) => (c.id === existing.id ? updated : c));
        return { customer: updated, nextCustomers, created: false };
      }

      if (!payload.autoCreateParty && payload.documentType !== 'customer') {
        return { customer: null, nextCustomers: customers, created: false };
      }

      const newCust: PartyRecord = {
        id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: name.trim(),
        phone: payload.partyPhone || '',
        gstin: payload.partyGstin || '',
        city: payload.partyCity || '',
        balance: Math.max(0, Number(balanceDelta.toFixed(2))),
        createdAt: now.toISOString(),
      };
      return { customer: newCust, nextCustomers: [newCust, ...customers], created: true };
    };

    if (payload.documentType === 'customer') {
      const { customer, nextCustomers, created } = ensureCustomer(cleanParty, amount);
      setCustomers(nextCustomers);
      saveCustomers(nextCustomers);
      syncDataset('customers', nextCustomers);
      triggerAutoSheetSync({ customers: nextCustomers });
      setActiveTab(NavTabId.CustomersOrders);
      showScanToast(
        created
          ? `Added new customer "${customer?.name}" from scanned document.`
          : `Updated existing customer "${customer?.name}".`
      );
      return { ok: true };
    }

    if (payload.documentType === 'crm_lead') {
      handleAddCrmLead({
        title: payload.description || `Inquiry from ${cleanParty}`,
        companyName: cleanParty,
        contactName: cleanParty,
        phone: payload.partyPhone || '',
        city: payload.partyCity || '',
        expectedValue: amount,
        notes: payload.summary || (refTag ? `Ref: ${refTag}` : ''),
        stage: 'New',
      });
      setActiveTab(NavTabId.Quotations);
      showScanToast(`Added CRM lead for "${cleanParty}" (${formatINR(amount)}).`);
      return { ok: true };
    }

    if (payload.documentType === 'bank_deposit' || payload.documentType === 'bank_withdrawal') {
      const primary = getPrimaryBankAccount(bankAccounts);
      const kind = payload.documentType === 'bank_deposit' ? 'deposit' : 'withdrawal';
      handleAddBankEntry({
        accountId: primary?.id || 'primary_bank',
        date: docDate,
        kind,
        partyName: cleanParty || (kind === 'deposit' ? 'Bank Deposit' : 'Bank Withdrawal'),
        reference: refTag || undefined,
        notes: payload.description || payload.summary || undefined,
        amount,
        linkedPurpose: 'general',
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
      });
      setActiveTab(NavTabId.BankOutstanding);
      showScanToast(
        `Saved bank ${kind === 'deposit' ? 'Money In' : 'Money Out'} of ${formatINR(amount)} for ${cleanParty || 'Bank'}.`
      );
      return { ok: true };
    }

    if (payload.documentType === 'party_transfer') {
      const suppName = payload.toSupplierName.trim();
      if (!suppName) {
        return { ok: false, error: 'Please specify the supplier receiving the transfer.' };
      }
      const { customer, nextCustomers, created } = ensureCustomer(cleanParty, 0);
      if (!customer) {
        return {
          ok: false,
          error: 'Customer not found. Enable "Auto-add to Customers" to record this transfer.',
        };
      }
      const appliedToCustomer = Number(Math.min(Math.max(0, customer.balance), amount).toFixed(2));
      const updatedCustomers = nextCustomers.map((c) =>
        c.id === customer.id
          ? { ...c, balance: Number(Math.max(0, c.balance - appliedToCustomer).toFixed(2)) }
          : c
      );
      const newTransfer: PartyTransfer = {
        id: `pt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: docDate,
        fromCustomerId: customer.id,
        fromCustomerName: customer.name,
        toSupplierName: suppName,
        amount,
        appliedToCustomer,
        reference: refTag || undefined,
        notes: payload.description || 'Scanned To (Transfer) receipt',
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
        createdAt: now.toISOString(),
      };
      const nextTransfers = [newTransfer, ...partyTransfers];
      setCustomers(updatedCustomers);
      saveCustomers(updatedCustomers);
      syncDataset('customers', updatedCustomers);
      setPartyTransfers(nextTransfers);
      savePartyTransfers(nextTransfers);
      syncDataset('partyTransfers', nextTransfers);
      triggerAutoSheetSync({ customers: updatedCustomers });
      setActiveTab(NavTabId.BankOutstanding);
      showScanToast(
        `Transfer of ${formatINR(amount)} saved: ${customer.name}${created ? ' (new party)' : ''} → ${suppName}.`
      );
      return { ok: true };
    }

    if (payload.documentType === 'purchase_order') {
      const poItems =
        payload.items.length > 0
          ? payload.items.map((it) => {
              const matchedInv = inventory.find(
                (inv) => inv.name.trim().toLowerCase() === it.name.trim().toLowerCase()
              );
              return {
                itemId:
                  matchedInv?.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                sku: matchedInv?.sku || 'SCAN',
                name: it.name,
                unit: it.unit || 'Pcs',
                quantity: it.quantity,
                unitCost: it.rate,
              };
            })
          : [
              {
                itemId: `custom_${Date.now()}`,
                sku: 'SCAN',
                name: payload.description || `Scanned PO (${refTag || docDate})`,
                unit: 'Bill',
                quantity: 1,
                unitCost: amount,
              },
            ];
      handleAddPurchaseOrder({
        date: docDate,
        supplierName: cleanParty,
        supplierPhone: payload.partyPhone || undefined,
        paymentMode: payload.paymentMode,
        items: poItems,
        totalAmount: amount,
        notes: payload.description || (refTag ? `Ref: ${refTag}` : undefined),
        status: 'Ordered',
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
      });
      setActiveTab(NavTabId.Purchase);
      showScanToast(`Created Purchase Order for ${cleanParty} (${formatINR(amount)}).`);
      return { ok: true };
    }

    if (payload.documentType === 'quotation') {
      const { customer, nextCustomers } = ensureCustomer(cleanParty, 0);
      if (nextCustomers !== customers) {
        setCustomers(nextCustomers);
        saveCustomers(nextCustomers);
        syncDataset('customers', nextCustomers);
      }
      const qItems: CartItem[] =
        payload.items.length > 0
          ? payload.items.map((it, idx) => ({
              itemId: `scan_${Date.now()}_${idx}`,
              sku: 'SCAN',
              name: it.name,
              unit: it.unit || 'Pcs',
              unitPrice: it.rate,
              gstPercent: it.gstPercent || 0,
              hsnCode: it.hsnCode,
              quantity: it.quantity,
            }))
          : [
              {
                itemId: `scan_${Date.now()}`,
                sku: 'SCAN',
                name: payload.description || 'Scanned Quotation Item',
                unit: 'Lot',
                unitPrice: amount,
                gstPercent: 0,
                quantity: 1,
              },
            ];
      const sub = qItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      const gst = qItems.reduce((s, i) => s + (i.quantity * i.unitPrice * i.gstPercent) / 100, 0);
      handleAddQuotation({
        date: docDate,
        validUntil: docDate,
        customerId: customer?.id,
        partyName: customer?.name || cleanParty,
        partyGstin: payload.partyGstin || customer?.gstin || undefined,
        partyPhone: payload.partyPhone || customer?.phone || undefined,
        items: qItems,
        subtotal: Number(sub.toFixed(2)),
        gstTotal: Number(gst.toFixed(2)),
        grandTotal: amount || Number((sub + gst).toFixed(2)),
        showGstDetails: Boolean(payload.partyGstin || qItems.some((i) => i.gstPercent > 0)),
        notes: payload.description || undefined,
        status: 'Draft',
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
      });
      setActiveTab(NavTabId.Quotations);
      showScanToast(`Saved Quotation for ${customer?.name || cleanParty} (${formatINR(amount)}).`);
      return { ok: true };
    }

    if (payload.documentType === 'sale_invoice') {
      const creditDelta = payload.paymentMode === 'Credit' ? amount : 0;
      const { customer, nextCustomers, created } = ensureCustomer(cleanParty, creditDelta);
      if (nextCustomers !== customers) {
        setCustomers(nextCustomers);
        saveCustomers(nextCustomers);
        syncDataset('customers', nextCustomers);
      }

      const invoiceItems: CartItem[] =
        payload.items.length > 0
          ? payload.items.map((it, idx) => {
              const matchedInv = inventory.find(
                (inv) => inv.name.trim().toLowerCase() === it.name.trim().toLowerCase()
              );
              return {
                itemId: matchedInv?.id || `scan_${Date.now()}_${idx}`,
                sku: matchedInv?.sku || 'SCAN',
                barcode: matchedInv?.barcode,
                name: it.name,
                category: matchedInv?.category,
                unit: it.unit || matchedInv?.unit || 'Pcs',
                unitPrice: it.rate,
                gstPercent: it.gstPercent || 0,
                hsnCode: it.hsnCode || matchedInv?.hsnCode,
                quantity: it.quantity,
              };
            })
          : [
              {
                itemId: `scan_${Date.now()}`,
                sku: 'SCAN',
                name: payload.description || 'Scanned Bill Total',
                unit: 'Bill',
                unitPrice: amount,
                gstPercent: 0,
                quantity: 1,
              },
            ];

      let nextInventory = inventory;
      if (payload.items.length > 0) {
        const deductMap = new Map<string, number>();
        invoiceItems.forEach((ci) => {
          if (!ci.itemId.startsWith('scan_')) {
            deductMap.set(ci.itemId, (deductMap.get(ci.itemId) || 0) + ci.quantity);
          }
        });
        if (deductMap.size > 0) {
          nextInventory = inventory.map((inv) => {
            const qty = deductMap.get(inv.id);
            if (!qty) return inv;
            return {
              ...inv,
              quantity: Math.max(0, Number((inv.quantity - qty).toFixed(2))),
              updatedAt: now.toISOString(),
            };
          });
          setInventory(nextInventory);
          saveInventory(nextInventory);
          syncDataset('inventory', nextInventory);
        }
      }

      const sub = invoiceItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      const gst = invoiceItems.reduce(
        (s, i) => s + (i.quantity * i.unitPrice * i.gstPercent) / 100,
        0
      );
      const finalTotal = amount > 0 ? amount : Number((sub + gst).toFixed(2));
      const invNum = refTag || generateNextInvoiceNumber(docDate);
      const newReceipt: SalesReceipt = {
        id: `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        invoiceNumber: invNum,
        date: docDate,
        time: timeStr,
        partyName: customer?.name || cleanParty,
        partyGstin: payload.partyGstin || customer?.gstin || undefined,
        partyCity: payload.partyCity || customer?.city || undefined,
        paymentMode: payload.paymentMode,
        items: invoiceItems,
        subtotal: Number(sub.toFixed(2)),
        gstTotal: Number(gst.toFixed(2)),
        grandTotal: finalTotal,
        showGstDetails: Boolean(
          payload.partyGstin || invoiceItems.some((i) => i.gstPercent > 0 || i.hsnCode)
        ),
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
        createdAt: now.toISOString(),
      };
      const nextReceipts = [newReceipt, ...receipts];
      setReceipts(nextReceipts);
      saveReceipts(nextReceipts);
      syncDataset('receipts', nextReceipts);

      const newTx: LedgerTransaction = {
        id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: docDate,
        type: 'sale',
        partyName: customer?.name || cleanParty,
        description: `${invNum} · ${payload.description || invoiceItems.map((i) => i.name).join(', ')}`,
        amount: finalTotal,
        paymentMode: payload.paymentMode,
        category: 'general',
        attachmentBase64: payload.attachmentBase64,
        attachmentName: payload.attachmentName,
        createdAt: now.toISOString(),
      };
      const nextTx = [newTx, ...transactions];
      setTransactions(nextTx);
      saveTransactions(nextTx);
      syncDataset('transactions', nextTx);
      triggerAutoSheetSync({
        transactions: nextTx,
        inventory: nextInventory,
        customers: nextCustomers,
      });

      setActiveTab(NavTabId.SalesBilling);
      showScanToast(
        `Scanned Sales Invoice ${invNum} saved for ${customer?.name || cleanParty}${created ? ' (new party added)' : ''} — ${formatINR(finalTotal)}.`
      );
      return { ok: true };
    }

    // Standard Ledger Voucher: sale, purchase, expense, income
    const ledgerType =
      payload.documentType === 'sale' ||
      payload.documentType === 'purchase' ||
      payload.documentType === 'income' ||
      payload.documentType === 'expense'
        ? payload.documentType
        : 'purchase';

    let finalPartyName = cleanParty;
    if (ledgerType === 'sale') {
      const creditDelta = payload.paymentMode === 'Credit' ? amount : 0;
      const { customer, nextCustomers } = ensureCustomer(cleanParty, creditDelta);
      if (customer) finalPartyName = customer.name;
      if (nextCustomers !== customers) {
        setCustomers(nextCustomers);
        saveCustomers(nextCustomers);
        syncDataset('customers', nextCustomers);
      }
    }

    const descParts = [refTag ? `Ref: ${refTag}` : '', payload.description || payload.summary]
      .filter(Boolean)
      .join(' · ');

    handleAddTransaction({
      date: docDate,
      type: ledgerType,
      partyName: finalPartyName,
      description: descParts || `Scanned ${ledgerType} bill`,
      amount,
      paymentMode: payload.paymentMode,
      category: 'general',
      attachmentBase64: payload.attachmentBase64,
      attachmentName: payload.attachmentName,
    });

    if (ledgerType === 'purchase') setActiveTab(NavTabId.Purchase);
    else if (ledgerType === 'sale') setActiveTab(NavTabId.SalesBilling);
    else setActiveTab(NavTabId.IncomeExpense);

    showScanToast(
      `Saved ${ledgerType} voucher of ${formatINR(amount)} for ${finalPartyName}.`
    );
    return { ok: true };
  };

  if (!session) {
    return (
      <LoginScreen
        onLoginSuccess={(nextSession) => {
          setSession(nextSession);
          setActiveTab(NavTabId.Dashboard);
        }}
        logoutNotice={logoutNotice}
        onDismissNotice={() => setLogoutNotice(null)}
        businessName={profile.businessName}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const currentNav = SIDEBAR_NAV_ITEMS.find((item) => item.id === activeTab);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-slate-50 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        businessName={profile.businessName}
        onLogout={() => handleLogout()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="h-16 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Open navigation sidebar"
              className="lg:hidden w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap truncate max-w-[200px]">
                {displayBrandName}
              </span>
              <span
                className="text-slate-300 dark:text-slate-700 hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-50 truncate">
                {currentNav?.label ?? 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-medium whitespace-nowrap ${
                !isOnline
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                  : isAutoSyncing || firebaseStatus === 'connecting'
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
              title={
                !isOnline
                  ? 'Offline Mode — Changes saved locally & will sync when online'
                  : isAutoSyncing || firebaseStatus === 'connecting'
                    ? 'Syncing with cloud...'
                    : 'Online — LocalStorage & Cloud Ready'
              }
            >
              {!isOnline ? (
                <>
                  <WifiOff className="w-3 h-3" />
                  <span>Offline</span>
                </>
              ) : isAutoSyncing || firebaseStatus === 'connecting' ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Syncing</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3 h-3" />
                  <span>Online</span>
                </>
              )}
            </span>
            <PWAInstallButton />
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap mr-1">
              <Shield className="w-3.5 h-3.5 text-slate-400 dark:text-cyan-400" />
              <span>{session.displayName}</span>
            </div>
            <button
              type="button"
              onClick={() => openScanner('auto')}
              className="h-9 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Scan Doc</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab(NavTabId.Settings)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Business Settings
            </button>
          </div>
        </header>

        {scanToast && (
          <div
            role="status"
            className="mx-4 sm:mx-6 mt-4 rounded-xl border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3"
          >
            <span>{scanToast}</span>
            <button
              type="button"
              onClick={() => setScanToast(null)}
              className="cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === NavTabId.Dashboard && (
            <DashboardView
              profile={profile}
              transactions={transactions}
              inventory={inventory}
              customers={customers}
              bankAccounts={bankAccounts}
              bankEntries={bankEntries}
              partyTransfers={partyTransfers}
              firebaseStatus={firebaseStatus}
              onNavigate={setActiveTab}
              onOpenScanner={openScanner}
            />
          )}

          {activeTab === NavTabId.SalesBilling && (
            <SalesBillingView
              profile={profile}
              transactions={transactions}
              inventory={inventory}
              customers={customers}
              receipts={receipts}
              deletedInvoices={deletedInvoices}
              cart={cart}
              onAddToCart={handleAddToCart}
              onAddCustomCartItem={handleAddCustomCartItem}
              onUpdateCartQuantity={handleUpdateCartQuantity}
              onUpdateCartItem={handleUpdateCartItem}
              onRemoveFromCart={handleRemoveFromCart}
              onClearCart={handleClearCart}
              onCheckoutCart={handleCheckoutCart}
              onAddTransaction={handleAddTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onUpdateReceipt={handleUpdateReceipt}
              onReturnReceipt={handleReturnReceipt}
              onDeleteReceipt={handleDeleteReceipt}
              onNavigate={setActiveTab}
              onOpenScanner={openScanner}
            />
          )}

          {activeTab === NavTabId.Quotations && (
            <QuotationsCrmView
              profile={profile}
              inventory={inventory}
              customers={customers}
              quotations={quotations}
              crmLeads={crmLeads}
              onAddQuotation={handleAddQuotation}
              onUpdateQuotation={handleUpdateQuotation}
              onUpdateQuotationStatus={handleUpdateQuotationStatus}
              onDeleteQuotation={handleDeleteQuotation}
              onConvertQuotationToInvoice={handleConvertQuotationToInvoice}
              onAddCrmLead={handleAddCrmLead}
              onUpdateCrmLead={handleUpdateCrmLead}
              onUpdateCrmLeadStage={handleUpdateCrmLeadStage}
              onDeleteCrmLead={handleDeleteCrmLead}
              onPromoteLeadToCustomer={handlePromoteLeadToCustomer}
              onOpenScanner={openScanner}
            />
          )}

          {activeTab === NavTabId.Catalogue && (
            <CatalogueView
              profile={profile}
              inventory={inventory}
              customers={customers}
              cart={cart}
              onAddToCart={handleAddToCart}
              onAddToCartWithQty={handleAddToCartWithQty}
              onAddCustomCartItem={handleAddCustomCartItem}
              onUpdateCartQuantity={handleUpdateCartQuantity}
              onUpdateCartItem={handleUpdateCartItem}
              onRemoveFromCart={handleRemoveFromCart}
              onClearCart={handleClearCart}
              onCheckoutCart={handleCheckoutCart}
              onDeleteReceipt={handleDeleteReceipt}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === NavTabId.StockInventory && (
            <StockInventoryView
              inventory={inventory}
              damageLogs={damageLogs}
              receipts={receipts}
              quotations={quotations}
              purchaseOrders={purchaseOrders}
              onAddInventoryItem={handleAddInventoryItem}
              onUpdateInventoryItem={handleUpdateInventoryItem}
              onDeleteInventoryItem={handleDeleteInventoryItem}
              onArchiveInventoryItem={handleArchiveInventoryItem}
              onLogStockDamage={handleLogStockDamage}
              onUpdateStockDamage={handleUpdateStockDamage}
              onDeleteStockDamage={handleDeleteStockDamage}
              onQuickAddToBill={handleAddToCart}
            />
          )}

          {activeTab === NavTabId.GoogleSheetSync && (
            <GoogleSheetSyncView
              profile={profile}
              transactions={transactions}
              inventory={inventory}
              customers={customers}
              staff={staff}
              damageLogs={damageLogs}
              sheetConfig={sheetConfig}
              firebaseStatus={firebaseStatus}
              onUpdateSheetConfig={handleUpdateSheetConfig}
              onRestoreBackup={handleRestoreBackup}
            />
          )}

          {activeTab === NavTabId.Settings && (
            <SettingsView
              profile={profile}
              onSaveProfile={handleSaveProfile}
              onBusinessNameChange={(name) =>
                setProfile((prev) => ({ ...prev, businessName: name }))
              }
              onCredentialsUpdated={handleCredentialsUpdated}
              firebaseConfig={firebaseConfig}
              firebaseStatus={firebaseStatus}
              firebaseError={firebaseError}
              onSaveFirebaseConfig={handleSaveFirebaseConfig}
              onClearFirebaseConfig={handleClearFirebaseConfig}
              onRestoreBackup={handleRestoreBackup}
              onFormatDataEntries={handleFormatDataEntries}
              onFactoryReset={handleFactoryReset}
              resetCounts={{
                receipts: receipts.length,
                deletedInvoices: deletedInvoices.length,
                transactions: transactions.length,
                purchaseOrders: purchaseOrders.length,
                quotations: quotations.length,
                partyTransfers: partyTransfers.length,
                bankAccounts: bankAccounts.length,
                bankEntries: bankEntries.length,
                customers: customers.length,
                inventory: inventory.length,
                damageLogs: damageLogs.length,
                crmLeads: crmLeads.length,
                staff: staff.length,
              }}
              workspaceRevision={workspaceRevision}
            />
          )}

          {activeTab === NavTabId.BankOutstanding && (
            <BankOutstandingView
              profile={profile}
              bankAccounts={bankAccounts}
              bankEntries={bankEntries}
              transactions={transactions}
              customers={customers}
              receipts={receipts}
              purchaseOrders={purchaseOrders}
              quotations={quotations}
              partyTransfers={partyTransfers}
              onAddBankAccount={handleAddBankAccount}
              onUpdateBankAccount={handleUpdateBankAccount}
              onSetDefaultBankAccount={handleSetDefaultBankAccount}
              onDeleteBankAccount={handleDeleteBankAccount}
              onAddBankEntry={handleAddBankEntry}
              onUpdateBankEntry={handleUpdateBankEntry}
              onDeleteBankEntry={handleDeleteBankEntry}
              onAddPartyTransfer={handleAddPartyTransfer}
              onUpdatePartyTransfer={handleUpdatePartyTransfer}
              onDeletePartyTransfer={handleDeletePartyTransfer}
              onUpdateTransaction={handleUpdateTransaction}
              onRecordCustomerPayment={handleRecordCustomerPayment}
              onRecordSupplierPayment={handleRecordSupplierPayment}
              onOpenScanner={openScanner}
            />
          )}

          {activeTab !== NavTabId.Dashboard &&
            activeTab !== NavTabId.SalesBilling &&
            activeTab !== NavTabId.Quotations &&
            activeTab !== NavTabId.Catalogue &&
            activeTab !== NavTabId.StockInventory &&
            activeTab !== NavTabId.BankOutstanding &&
            activeTab !== NavTabId.GoogleSheetSync &&
            activeTab !== NavTabId.Settings && (
              <ModuleWorkspaceView
                tab={activeTab}
                profile={profile}
                transactions={transactions}
                inventory={inventory}
                customers={customers}
                receipts={receipts}
                deletedInvoices={deletedInvoices}
                partyTransfers={partyTransfers}
                bankAccounts={bankAccounts}
                bankEntries={bankEntries}
                staff={staff}
                purchaseOrders={purchaseOrders}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onAddInventoryItem={handleAddInventoryItem}
                onDeleteInventoryItem={handleDeleteInventoryItem}
                onAddCustomer={handleAddCustomer}
                onUpdateCustomer={handleUpdateCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onRecordCustomerPayment={handleRecordCustomerPayment}
                onAddCustomerNote={handleAddCustomerNote}
                onAddStaff={handleAddStaff}
                onUpdateStaff={handleUpdateStaff}
                onAddPurchaseOrder={handleAddPurchaseOrder}
                onUpdatePurchaseOrder={handleUpdatePurchaseOrder}
                onUpdatePurchaseOrderStatus={handleUpdatePurchaseOrderStatus}
                onReceivePurchaseOrder={handleReceivePurchaseOrder}
                onReturnPurchaseOrder={handleReturnPurchaseOrder}
                onDeletePurchaseOrder={handleDeletePurchaseOrder}
                onOpenScanner={openScanner}
              />
            )}
        </main>
      </div>

      <DocumentScannerModal
        open={scannerOpen}
        hint={scannerHint}
        businessName={profile.businessName}
        customers={customers}
        knownSuppliers={knownSuppliers}
        inventory={inventory}
        onClose={() => setScannerOpen(false)}
        onConfirm={handleConfirmScannedDocument}
      />
    </div>
  );
}
