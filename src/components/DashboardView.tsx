import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Cloud,
  CloudOff,
  HardDrive,
  Landmark,
  Plus,
  RefreshCw,
  ScanLine,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  BankAccount,
  BankEntry,
  BusinessProfile,
  FirebaseConnectionState,
  InventoryItem,
  LedgerTransaction,
  NavTabId,
  PartyRecord,
  PartyTransfer,
} from '../types/erp';
import { computeFinancialSummary } from '../utils/bankLedger';
import { ScanHint } from '../types/scan';

interface DashboardViewProps {
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  customers: PartyRecord[];
  bankAccounts: BankAccount[];
  bankEntries: BankEntry[];
  partyTransfers: PartyTransfer[];
  firebaseStatus: FirebaseConnectionState;
  onNavigate: (tab: NavTabId) => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  transactions,
  inventory,
  customers,
  bankAccounts,
  bankEntries,
  partyTransfers,
  firebaseStatus,
  onNavigate,
  onOpenScanner,
}) => {
  const today = getTodayDateString();

  const todaysSales = transactions
    .filter((tx) => tx.date === today && tx.type === 'sale')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const todaysExpense = transactions
    .filter((tx) => tx.date === today && (tx.type === 'expense' || tx.type === 'purchase'))
    .reduce((sum, tx) => sum + tx.amount, 0);

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        bankAccounts,
        bankEntries,
        transactions,
        customers,
        partyTransfers,
      }),
    [bankAccounts, bankEntries, transactions, customers, partyTransfers]
  );

  const cashInHand = summary.cashInHand;

  const lowStockItems = inventory.filter(
    (item) => !item.isArchived && item.quantity <= item.reorderLevel
  );
  const expiredItems = inventory.filter((item) => {
    if (item.isArchived || !item.expiryDate) return false;
    return item.expiryDate < today;
  });
  const expiringSoonItems = inventory.filter((item) => {
    if (item.isArchived || !item.expiryDate || item.expiryDate < today) return false;
    const diffDays = Math.ceil(
      (new Date(item.expiryDate).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
    );
    return diffDays <= 30;
  });
  const recentTransactions = [...transactions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const profileChecks = [
    { label: 'Business Name & Contact', done: Boolean(profile.businessName && profile.phone) },
    { label: 'State & GST Number', done: Boolean(profile.state && profile.gstNumber) },
    {
      label: 'Bank Account & IFSC',
      done: Boolean(profile.bankName && profile.accountNumber && profile.ifscCode),
    },
    { label: 'UPI ID for Invoices', done: Boolean(profile.upiId) },
    { label: 'Owner Signature Image', done: Boolean(profile.ownerSignatureBase64) },
  ];
  const completedCount = profileChecks.filter((c) => c.done).length;

  return (
    <div className="space-y-6">
      {/* Header row with Connection Badges */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            {profile.businessName.trim() ? `${profile.businessName} Overview` : 'MOHIT Overview'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Daily summary for <span className="font-mono tabular-nums">{today}</span>
          </p>
        </div>

        {/* Connection Badges */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0">
            <HardDrive className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Local Backup Active</span>
          </div>
          {firebaseStatus === 'connected' ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0">
              <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Firebase: Connected (Cloud Safe)</span>
            </div>
          ) : firebaseStatus === 'connecting' ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-cyan-200 dark:border-cyan-500/30 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 text-xs font-medium whitespace-nowrap shrink-0">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span>Firebase: Connecting...</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.Settings)}
              title="Configure Firebase in Settings"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <CloudOff className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Local Backup Only</span>
            </button>
          )}
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => onOpenScanner('auto')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Scan Document</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Today&apos;s Sales
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <div>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatINR(todaysSales)}
            </p>
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.SalesBilling)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-cyan-400 hover:text-indigo-800 dark:hover:text-cyan-300 cursor-pointer"
            >
              <span>Record sale</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Today&apos;s Expense
            </span>
            <TrendingDown className="w-4 h-4 text-red-600 dark:text-rose-400 shrink-0" />
          </div>
          <div>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatINR(todaysExpense)}
            </p>
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.IncomeExpense)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-cyan-400 hover:text-indigo-800 dark:hover:text-cyan-300 cursor-pointer"
            >
              <span>Log expense</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Cash in Hand
            </span>
            <Banknote className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
          </div>
          <div>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatINR(cashInHand)}
            </p>
            <span className="mt-2 inline-block text-xs text-slate-500 dark:text-slate-400">
              Net cash ledger balance
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Low Stock Alerts
            </span>
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                lowStockItems.length > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
          </div>
          <div>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {lowStockItems.length}
            </p>
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.StockInventory)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-cyan-400 hover:text-indigo-800 dark:hover:text-cyan-300 cursor-pointer"
            >
              <span>Manage inventory</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Expiry Guardrail Alerts (shown when any product is expired or expiring within 30 days) */}
      {(expiredItems.length > 0 || expiringSoonItems.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {expiredItems.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.StockInventory)}
              className="text-left rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-rose-400 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
                  {expiredItems.length} Expired Product{expiredItems.length > 1 ? 's' : ''}
                </p>
                <p className="text-[11px] text-rose-700/80 dark:text-rose-200/80 truncate mt-0.5">
                  {expiredItems.slice(0, 3).map((i) => i.name).join(', ')}
                  {expiredItems.length > 3 ? '…' : ''}
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-600 text-white shrink-0">
                Expired
              </span>
            </button>
          )}
          {expiringSoonItems.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.StockInventory)}
              className="text-left rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-amber-400 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  {expiringSoonItems.length} Expiring Within 30 Days
                </p>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80 truncate mt-0.5">
                  {expiringSoonItems.slice(0, 3).map((i) => `${i.name} (${i.expiryDate})`).join(', ')}
                  {expiringSoonItems.length > 3 ? '…' : ''}
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500 text-slate-950 shrink-0">
                Expiring Soon
              </span>
            </button>
          )}
        </div>
      )}

      {/* Live Bank Balance & Outstanding Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate(NavTabId.BankOutstanding)}
          className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-cyan-400/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Bank A/C Balance (Live)
            </span>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-cyan-400 tabular-nums">
              {formatINR(summary.totalBankBalance)}
            </p>
            <span className="text-[11px] text-indigo-700 dark:text-cyan-400 inline-flex items-center gap-1 font-medium">
              <span>Add bank entry / passbook</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 flex items-center justify-center text-cyan-700 dark:text-cyan-400 shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(NavTabId.BankOutstanding)}
          className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-emerald-400/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              To Collect (Receivable)
            </span>
            <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(summary.receivableTotal)}
            </p>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 font-medium">
              <span>Settle customer Udhaar</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
            <ArrowDownLeft className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(NavTabId.BankOutstanding)}
          className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-rose-400/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              To Pay (Supplier Payable)
            </span>
            <p className="font-mono text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {formatINR(summary.payableTotal)}
            </p>
            <span className="text-[11px] text-rose-700 dark:text-rose-400 inline-flex items-center gap-1 font-medium">
              <span>Pay pending bills</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-700 dark:text-rose-400 shrink-0">
            <ArrowUpRight className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Main Content Grid: Recent Entries + Business Profile Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Daily Entries */}
        <div className="lg:col-span-8 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Recent Ledger Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sales, purchases, and cashbook entries stored locally
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.SalesBilling)}
              className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Sale</span>
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No entries recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Add a sale, purchase, or expense from the sidebar modules to see today&apos;s totals update in real time.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate(NavTabId.SalesBilling)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Open Sales &amp; Billing
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(NavTabId.IncomeExpense)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Open Income &amp; Expense
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Party / Particulars</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {recentTransactions.map((tx) => {
                    const isInflow = tx.type === 'sale' || tx.type === 'income';
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium capitalize text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {tx.type}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">
                          <div className="font-medium truncate max-w-[220px]">
                            {tx.partyName || tx.description}
                          </div>
                          {tx.partyName && tx.description && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {tx.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {tx.paymentMode}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            isInflow
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-rose-400'
                          }`}
                        >
                          {isInflow ? '+' : '-'}
                          {formatINR(tx.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Business Profile Readiness Panel */}
        <div className="lg:col-span-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Business Profile Setup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {completedCount} of {profileChecks.length} items configured
              </p>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800">
            {profileChecks.map((check) => (
              <li
                key={check.label}
                className="py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span
                  className={
                    check.done
                      ? 'text-slate-900 dark:text-slate-100 font-medium'
                      : 'text-slate-600 dark:text-slate-400'
                  }
                >
                  {check.label}
                </span>
                {check.done ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap">
                    Pending
                  </span>
                )}
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => onNavigate(NavTabId.Settings)}
            className="w-full h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
          >
            {completedCount === profileChecks.length
              ? 'Review Business Settings'
              : 'Complete Business Settings'}
          </button>
        </div>
      </div>
    </div>
  );
};
