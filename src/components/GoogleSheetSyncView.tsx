import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  HardDrive,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  Upload,
  X,
} from 'lucide-react';
import {
  BackupSummary,
  buildFullBackupBundle,
  formatBackupTimestamp,
  FullBackupBundle,
  getBackupFilename,
  getLastManualBackupAt,
  parseAndValidateBackupFile,
  recordManualBackupTimestamp,
} from '../services/backupRestoreService';
import {
  buildSheetSyncPayload,
  GOOGLE_APPS_SCRIPT_SNIPPET,
  isValidAppsScriptUrl,
  syncAllDataToGoogleSheet,
} from '../services/googleSheetSyncService';
import {
  exportTransactionsCsv,
  formatINR,
  getTodayDateString,
} from '../services/storageService';
import {
  BusinessProfile,
  GoogleSheetSyncConfig,
  InventoryItem,
  LedgerTransaction,
  PartyRecord,
  StaffRecord,
  StockDamageRecord,
} from '../types/erp';

interface GoogleSheetSyncViewProps {
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  customers: PartyRecord[];
  staff: StaffRecord[];
  damageLogs?: StockDamageRecord[];
  sheetConfig: GoogleSheetSyncConfig;
  firebaseStatus?: 'not-configured' | 'connecting' | 'connected' | 'error';
  onUpdateSheetConfig: (next: GoogleSheetSyncConfig) => void;
  onRestoreBackup?: (
    bundle: FullBackupBundle
  ) => Promise<{ ok: boolean; syncedToCloud?: boolean; error?: string }>;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const GoogleSheetSyncView: React.FC<GoogleSheetSyncViewProps> = ({
  profile,
  transactions,
  inventory,
  customers,
  staff,
  damageLogs = [],
  sheetConfig,
  firebaseStatus = 'not-configured',
  onUpdateSheetConfig,
  onRestoreBackup,
}) => {
  const [urlInput, setUrlInput] = useState(sheetConfig.webAppUrl);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastManualBackupAt());
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    bundle: FullBackupBundle;
    summary: BackupSummary;
  } | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const restoreInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setUrlInput(sheetConfig.webAppUrl);
  }, [sheetConfig.webAppUrl]);

  const salesCount = transactions.filter((t) => t.type === 'sale').length;
  const purchaseCount = transactions.filter((t) => t.type === 'purchase').length;
  const expenseCount = transactions.filter((t) => t.type === 'expense').length;

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const trimmed = urlInput.trim();
    if (trimmed && !isValidAppsScriptUrl(trimmed)) {
      setErrorMessage('Please enter a valid Web App URL starting with https://');
      return;
    }

    onUpdateSheetConfig({
      ...sheetConfig,
      webAppUrl: trimmed,
    });
    setStatusMessage(trimmed ? 'Google Apps Script URL saved locally.' : 'Google Sheet URL cleared.');
  };

  const handleToggleAutoSync = () => {
    setErrorMessage(null);
    const nextAuto = !sheetConfig.autoSyncOnSave;
    onUpdateSheetConfig({
      ...sheetConfig,
      webAppUrl: urlInput.trim(),
      autoSyncOnSave: nextAuto,
    });
    setStatusMessage(
      nextAuto
        ? 'Auto-Sync on Save enabled. Changes will post automatically to your Google Sheet.'
        : 'Auto-Sync on Save turned off.'
    );
  };

  const handleSyncNow = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    const targetUrl = urlInput.trim() || sheetConfig.webAppUrl.trim();
    if (!isValidAppsScriptUrl(targetUrl)) {
      setErrorMessage('Save a valid Google Apps Script Web App URL before syncing.');
      return;
    }

    setIsSyncing(true);
    const payload = buildSheetSyncPayload({
      profile,
      transactions,
      inventory,
      customers,
      staff,
      damageLogs,
    });

    const result = await syncAllDataToGoogleSheet(targetUrl, payload);
    setIsSyncing(false);

    if (!result.ok) {
      setErrorMessage(result.error || 'Failed to sync to Google Sheet.');
      return;
    }

    const syncedAt = result.syncedAt || new Date().toISOString();
    onUpdateSheetConfig({
      ...sheetConfig,
      webAppUrl: targetUrl,
      lastSyncedAt: syncedAt,
    });
    setStatusMessage(result.note || 'All data synced to Google Sheet.');
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_SNIPPET);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setErrorMessage('Clipboard access blocked. Please select and copy the script manually.');
    }
  };

  const salesTotal = transactions
    .filter((t) => t.type === 'sale')
    .reduce((sum, t) => sum + t.amount, 0);
  const purchaseTotal = transactions
    .filter((t) => t.type === 'purchase')
    .reduce((sum, t) => sum + t.amount, 0);
  const expenseTotal = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);
  const receivableTotal = customers.reduce((sum, c) => sum + Math.max(0, c.balance || 0), 0);
  const brandName = profile.businessName.trim() || 'MOHIT';

  const whatsappSummaryText = [
    `*${brandName} — Business Summary*`,
    `Date: ${getTodayDateString()}`,
    '',
    `Total Sales: ${formatINR(salesTotal)} (${salesCount} entries)`,
    `Total Purchases: ${formatINR(purchaseTotal)} (${purchaseCount} entries)`,
    `Total Expenses: ${formatINR(expenseTotal)} (${expenseCount} entries)`,
    `Receivables (Customers): ${formatINR(receivableTotal)}`,
    `Active Stock Items: ${inventory.filter((i) => !i.isArchived).length}`,
    `Parties / Customers: ${customers.length}`,
  ].join('\n');

  const handleDownloadJsonBackup = () => {
    const bundle = buildFullBackupBundle();
    triggerDownload(
      getBackupFilename(),
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8;'
    );
    setLastBackupAt(recordManualBackupTimestamp());
    setErrorMessage(null);
    setStatusMessage('Full JSON backup downloaded. Copy it to your Pendrive or Google Drive.');
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseAndValidateBackupFile(content);
      if (!parsed.ok) {
        setErrorMessage(parsed.error);
        return;
      }
      setPendingRestore({
        filename: file.name,
        bundle: parsed.bundle,
        summary: parsed.summary,
      });
    };
    reader.onerror = () => setErrorMessage('Could not read the selected JSON backup file.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !onRestoreBackup) return;
    setIsRestoring(true);
    setErrorMessage(null);
    const res = await onRestoreBackup(pendingRestore.bundle);
    setIsRestoring(false);
    const name = pendingRestore.summary.businessName;
    setPendingRestore(null);
    if (!res.ok) {
      setErrorMessage(res.error || 'Failed to restore backup file.');
      return;
    }
    setStatusMessage(
      res.syncedToCloud
        ? `Backup restored (${name}) and synced to Firebase Firestore.`
        : `Backup restored (${name}) locally.`
    );
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(whatsappSummaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setErrorMessage('Clipboard blocked. Use the WhatsApp Share button instead.');
    }
  };

  const isSheetConfigured = isValidAppsScriptUrl(sheetConfig.webAppUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Backup, Sync &amp; Sharing Hub
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Google Sheet Webhook sync, Pendrive/Local JSON export &amp; import, CSV, and WhatsApp summaries.
          </p>
        </div>
      </div>

      {/* Quick Multi-Channel Sync Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                firebaseStatus === 'connected'
                  ? 'text-emerald-500'
                  : firebaseStatus === 'connecting'
                    ? 'text-amber-400'
                    : 'text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Firebase Cloud</p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {firebaseStatus === 'connected'
                  ? 'Connected & Syncing'
                  : firebaseStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Local Storage Only'}
              </p>
            </div>
          </div>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              firebaseStatus === 'connected'
                ? 'bg-emerald-500'
                : firebaseStatus === 'connecting'
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
            }`}
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet
              className={`w-4 h-4 shrink-0 ${
                isSheetConfigured ? 'text-emerald-500' : 'text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Google Drive / Sheet
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {sheetConfig.lastSyncedAt
                  ? `Synced ${new Date(sheetConfig.lastSyncedAt).toLocaleString()}`
                  : isSheetConfigured
                    ? 'URL Ready · Not Synced Yet'
                    : 'Not Configured'}
              </p>
            </div>
          </div>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              isSheetConfigured ? 'bg-emerald-500' : 'bg-slate-500'
            }`}
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive
              className={`w-4 h-4 shrink-0 ${lastBackupAt ? 'text-cyan-400' : 'text-slate-400'}`}
            />
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pendrive / Local JSON
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lastBackupAt ? formatBackupTimestamp(lastBackupAt) : 'Not Exported Yet'}
              </p>
            </div>
          </div>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              lastBackupAt ? 'bg-cyan-400' : 'bg-amber-500'
            }`}
          />
        </div>
      </div>

      {/* Live Google Apps Script Sync Panel */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Free Google Apps Script Sync
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Posts Sales, Purchases, Expenses, Stock, Customers, and Staff straight to your spreadsheet.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={sheetConfig.autoSyncOnSave}
            onClick={handleToggleAutoSync}
            className="inline-flex items-center gap-2.5 self-start md:self-auto px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors hover:border-slate-300 dark:hover:border-slate-600"
          >
            <span
              className={`w-8 h-4.5 rounded-full relative transition-colors ${
                sheetConfig.autoSyncOnSave
                  ? 'bg-emerald-500'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                  sheetConfig.autoSyncOnSave ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </span>
            <span>Auto-Sync on Save</span>
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
        )}

        <form onSubmit={handleSaveUrl} className="space-y-3">
          <label
            htmlFor="apps-script-url"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Google Apps Script Web App URL
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="apps-script-url"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Save className="w-3.5 h-3.5 text-cyan-500" />
              <span>Save URL</span>
            </button>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isSyncing ? 'Syncing...' : 'Sync All Data to Google Sheet Now'}</span>
            </button>
          </div>
        </form>

        {/* Payload Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          {[
            { label: 'Sales', count: salesCount },
            { label: 'Purchases', count: purchaseCount },
            { label: 'Expenses', count: expenseCount },
            { label: 'Stock Items', count: inventory.length },
            { label: 'Customers', count: customers.length },
            { label: 'Staff', count: staff.length },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stat.count}
              </span>
            </div>
          ))}
        </div>

        {/* 4-Step Setup Guide + Copyable Apps Script */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                2-Minute Free Setup Guide
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Works 100% free with your own Google Sheet — no API keys or paid connectors needed.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto transition-colors"
            >
              {copiedScript ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied Script</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Copy Apps Script Code</span>
                </>
              )}
            </button>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <li className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-indigo-700 dark:text-cyan-400 block mb-1">
                1. Open Apps Script
              </span>
              Open a new Google Sheet, then click{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Extensions → Apps Script
              </span>
              .
            </li>
            <li className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-indigo-700 dark:text-cyan-400 block mb-1">
                2. Paste &amp; Save
              </span>
              Replace any existing code with the snippet below and press Save.
            </li>
            <li className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-indigo-700 dark:text-cyan-400 block mb-1">
                3. Deploy as Web App
              </span>
              Click{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Deploy → New deployment → Web app
              </span>
              . Set access to <span className="font-medium">Anyone</span>.
            </li>
            <li className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-indigo-700 dark:text-cyan-400 block mb-1">
                4. Paste URL &amp; Sync
              </span>
              Copy the Web App URL, paste it above, and click{' '}
              <span className="font-medium">Sync All Data</span>.
            </li>
          </ol>

          <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-4 text-[11.5px] font-mono overflow-x-auto max-h-64 leading-relaxed">
            <code>{GOOGLE_APPS_SCRIPT_SNIPPET}</code>
          </pre>
        </div>
      </section>

      {/* Multi-Channel Offline Backup, Restore & WhatsApp Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Pendrive / Local JSON
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Export or import full ERP backup with preview counts before overwrite.
              </p>
            </div>
          </div>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleRestoreFileChange}
            className="sr-only"
          />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Export Full JSON Backup</span>
            </button>
            {onRestoreBackup && (
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4 text-cyan-500" />
                <span>Import &amp; Preview Backup (.json)</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                WhatsApp Summary Share
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Share formatted sales, expense, and party receivable totals in one click.
              </p>
            </div>
          </div>
          <pre className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] text-[10.5px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-28 overflow-y-auto leading-relaxed">
            {whatsappSummaryText}
          </pre>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedSummary ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(whatsappSummaryText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-cyan-400 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Spreadsheet CSV Export
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Import directly into Google Sheets or Excel with zero paid connectors.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `business-transactions-${getTodayDateString()}.csv`,
                exportTransactionsCsv(transactions),
                'text/csv;charset=utf-8;'
              )
            }
            className="w-full h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>Export Ledger CSV</span>
          </button>
        </div>
      </div>

      {/* Validated JSON Import Preview Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hub-restore-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f1623] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="hub-restore-title" className="text-base font-bold text-slate-100">
                  Confirm JSON Backup Restore
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  File: {pendingRestore.filename}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                aria-label="Cancel restore"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Business</span>
                <span className="font-semibold text-slate-100">
                  {pendingRestore.summary.businessName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Backup Date</span>
                <span className="font-mono text-slate-200">
                  {formatBackupTimestamp(pendingRestore.summary.exportedAt)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">Bills</span>
                  <span className="text-slate-100">{pendingRestore.summary.billsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Ledger</span>
                  <span className="text-slate-100">{pendingRestore.summary.transactionsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Stock</span>
                  <span className="text-slate-100">{pendingRestore.summary.inventoryCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Parties</span>
                  <span className="text-slate-100">{pendingRestore.summary.customersCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Staff</span>
                  <span className="text-slate-100">{pendingRestore.summary.staffCount}</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-amber-300">
              This will replace current local data
              {firebaseStatus === 'connected' ? ' and sync the restored backup to Firebase' : ''}.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="h-10 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => void handleConfirmRestore()}
                className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {isRestoring ? 'Restoring...' : 'Confirm & Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
