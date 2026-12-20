import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildFullBackupBundle,
  getBackupFilename,
  recordManualBackupTimestamp,
  triggerJsonFileDownload,
} from '../services/backupRestoreService';

export interface WorkspaceResetCounts {
  receipts: number;
  deletedInvoices: number;
  transactions: number;
  purchaseOrders: number;
  quotations: number;
  partyTransfers: number;
  bankAccounts: number;
  bankEntries: number;
  customers: number;
  inventory: number;
  damageLogs: number;
  crmLeads: number;
  staff: number;
}

interface FormatDataModalProps {
  open: boolean;
  mode: 'format-entries' | 'factory-reset';
  businessName: string;
  firebaseConnected: boolean;
  counts: WorkspaceResetCounts;
  onBackupTaken: (iso: string) => void;
  onClose: () => void;
  onConfirmFormat: (options: { keepStockMaster: boolean }) => Promise<void>;
  onConfirmFactoryReset: () => Promise<void>;
}

export const FormatDataModal: React.FC<FormatDataModalProps> = ({
  open,
  mode,
  businessName,
  firebaseConnected,
  counts,
  onBackupTaken,
  onClose,
  onConfirmFormat,
  onConfirmFactoryReset,
}) => {
  const [keepStockMaster, setKeepStockMaster] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [typedWord, setTypedWord] = useState('');
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isFactory = mode === 'factory-reset';
  const requiredWord = isFactory ? 'RESET ALL' : 'RESET';
  const canConfirm = acknowledged && typedWord.trim() === requiredWord && !isBusy;

  const totalEntries =
    counts.receipts +
    counts.deletedInvoices +
    counts.transactions +
    counts.purchaseOrders +
    counts.quotations +
    counts.partyTransfers +
    counts.bankAccounts +
    counts.bankEntries +
    counts.customers +
    counts.damageLogs +
    counts.crmLeads +
    counts.staff +
    (isFactory || !keepStockMaster ? counts.inventory : 0);

  const handleDownloadBackup = () => {
    setError(null);
    try {
      const bundle = buildFullBackupBundle();
      const filename = getBackupFilename();
      triggerJsonFileDownload(filename, JSON.stringify(bundle, null, 2));
      const iso = recordManualBackupTimestamp();
      onBackupTaken(iso);
      setBackupDownloaded(true);
    } catch {
      setError('Could not download backup file. Please retry from Backup & Restore.');
    }
  };

  const handleSubmit = async () => {
    if (!canConfirm) return;
    setError(null);
    setIsBusy(true);
    try {
      if (isFactory) {
        await onConfirmFactoryReset();
      } else {
        await onConfirmFormat({ keepStockMaster });
      }
      setAcknowledged(false);
      setTypedWord('');
      setBackupDownloaded(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed. Please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleClose = () => {
    if (isBusy) return;
    setAcknowledged(false);
    setTypedWord('');
    setError(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="format-data-modal-title"
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/80 dark:bg-black/85 backdrop-blur-[1px]"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-500/40 rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-rose-50/60 dark:bg-rose-950/30">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/40 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            </div>
            <div>
              <h3
                id="format-data-modal-title"
                className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
              >
                {isFactory ? 'Factory Reset Everything' : 'Format / Clear All Data Entries'}
              </h3>
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                {isFactory
                  ? 'Wipes all entries AND resets profile, signature, login, and cloud settings.'
                  : 'Clears transaction entries while keeping your profile, signature & sync settings safe.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleClose}
            aria-label="Close reset dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* One-click Backup Recommendation */}
          <div className="rounded-lg border border-indigo-200 dark:border-cyan-500/30 bg-indigo-50/60 dark:bg-cyan-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-indigo-950 dark:text-cyan-200">
                Recommended: Take a JSON Backup First
              </p>
              <p className="text-[11px] text-indigo-800/80 dark:text-slate-300 mt-0.5">
                Save a full restore file before clearing {totalEntries} record(s).
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {backupDownloaded ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{backupDownloaded ? 'Backup Downloaded' : 'Download Backup Before Format'}</span>
            </button>
          </div>

          {/* What will be cleared vs kept */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/40 dark:bg-rose-500/5 p-3 space-y-1.5">
              <p className="font-semibold text-rose-800 dark:text-rose-300">Will Be Cleared</p>
              <ul className="space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                <li>Sales Bills ({counts.receipts}) &amp; Deleted Log ({counts.deletedInvoices})</li>
                <li>Purchases, Credit/Debit Notes, Receipts, Payments &amp; Expenses ({counts.transactions})</li>
                <li>To (Transfer) Vouchers ({counts.partyTransfers})</li>
                <li>Purchase Orders ({counts.purchaseOrders}) &amp; Quotations ({counts.quotations})</li>
                <li>Bank Accounts ({counts.bankAccounts}) &amp; Bank Entries ({counts.bankEntries})</li>
                <li>Parties / Customers ({counts.customers}), CRM ({counts.crmLeads}), Staff ({counts.staff})</li>
                <li>Stock Adjustments ({counts.damageLogs})</li>
                {isFactory || !keepStockMaster ? (
                  <li className="font-semibold text-rose-700 dark:text-rose-300">
                    Stock Master Items ({counts.inventory})
                  </li>
                ) : null}
                {isFactory && (
                  <li className="font-semibold text-rose-700 dark:text-rose-300">
                    Profile, Signature, Login, Firebase &amp; Google Sheet Config
                  </li>
                )}
              </ul>
            </div>

            <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5 p-3 space-y-1.5">
              <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                {isFactory ? 'After Factory Reset' : 'Will Stay Intact'}
              </p>
              {isFactory ? (
                <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                  <li>App returns to fresh setup state</li>
                  <li>Default demo login restored (admin / 1234)</li>
                  {firebaseConnected && (
                    <li>Connected Firestore entry documents cleared so old entries do not return</li>
                  )}
                </ul>
              ) : (
                <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                  <li>Business Profile &amp; Bank Details</li>
                  <li>Owner Signature</li>
                  <li>Login Username &amp; Password</li>
                  <li>Firebase Config &amp; Google Sheet Sync URL</li>
                  {keepStockMaster && (
                    <li className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Stock Master Items ({counts.inventory}) preserved
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>

          {!isFactory && (
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] px-3.5 py-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={keepStockMaster}
                onChange={(e) => setKeepStockMaster(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 accent-indigo-600"
              />
              <span className="text-slate-700 dark:text-slate-200">
                <strong className="font-semibold">Keep Stock Master items</strong> — preserve your{' '}
                {counts.inventory} product catalogue item(s) (quantities stay as-is) while clearing
                all vouchers, bills, and ledgers.
              </span>
            </label>
          )}

          {firebaseConnected && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Firebase is connected: matching cloud collections will also be reset to empty so
                cleared entries do not reappear on reload.
              </span>
            </div>
          )}

          {/* 2-Step Confirmation */}
          <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 accent-rose-600"
              />
              <span className="text-slate-700 dark:text-slate-200">
                {isFactory
                  ? 'I understand EVERYTHING including my profile, signature, login, and cloud settings will be permanently reset.'
                  : 'I understand all selected transaction and entry data will be permanently cleared from local storage and connected Firebase.'}
              </span>
            </label>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Type <code className="font-mono font-bold text-rose-600 dark:text-rose-400">{requiredWord}</code> to confirm:
              </label>
              <input
                type="text"
                value={typedWord}
                onChange={(e) => setTypedWord(e.target.value)}
                placeholder={requiredWord}
                autoComplete="off"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleClose}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleSubmit}
            className="h-10 px-5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {isBusy ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
            <span>
              {isBusy
                ? 'Clearing Data...'
                : isFactory
                  ? 'Confirm Factory Reset'
                  : 'Confirm Format Data'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
