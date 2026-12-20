import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Download,
  History,
  Landmark,
  Paperclip,
  Printer,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  exportTransactionsCsv,
  formatINR,
  getTodayDateString,
} from '../services/storageService';
import {
  BankAccount,
  BankEntry,
  BusinessProfile,
  DeletedInvoiceLog,
  InventoryItem,
  LedgerTransaction,
  PartyRecord,
  PartyTransfer,
  SalesReceipt,
  StaffRecord,
} from '../types/erp';
import { buildUnifiedPassbook, computeFinancialSummary } from '../utils/bankLedger';
import { computeGstBreakdown } from '../utils/gstUtils';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';

type DateRangePreset = 'today' | 'week' | 'month' | 'all' | 'custom';

interface ReportsDashboardViewProps {
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  customers: PartyRecord[];
  staff: StaffRecord[];
  deletedInvoices: DeletedInvoiceLog[];
  partyTransfers: PartyTransfer[];
  bankAccounts?: BankAccount[];
  bankEntries?: BankEntry[];
  receipts?: SalesReceipt[];
}

function getDateBounds(
  preset: DateRangePreset,
  customFrom: string,
  customTo: string
): { from: string; to: string; label: string } {
  const today = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayStr = fmt(today);

  if (preset === 'today') {
    return { from: todayStr, to: todayStr, label: `Today (${todayStr})` };
  }
  if (preset === 'week') {
    const start = new Date(today);
    const day = start.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    start.setDate(start.getDate() + diff);
    return { from: fmt(start), to: todayStr, label: `This Week (${fmt(start)} to ${todayStr})` };
  }
  if (preset === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: fmt(start), to: todayStr, label: `This Month (${fmt(start)} to ${todayStr})` };
  }
  if (preset === 'custom') {
    const from = customFrom || '1970-01-01';
    const to = customTo || todayStr;
    return { from, to, label: `Custom (${customFrom || 'Start'} to ${customTo || 'Today'})` };
  }
  return { from: '', to: '', label: 'All Time' };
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

export const ReportsDashboardView: React.FC<ReportsDashboardViewProps> = ({
  profile,
  transactions,
  inventory,
  customers,
  staff,
  deletedInvoices,
  partyTransfers,
  bankAccounts = [],
  bankEntries = [],
  receipts = [],
}) => {
  const todayStr = getTodayDateString();
  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [customFrom, setCustomFrom] = useState(todayStr.slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(todayStr);
  const [showDeletedAudit, setShowDeletedAudit] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{
    src: string;
    name?: string;
    title?: string;
    subtitle?: string;
  } | null>(null);

  const bounds = useMemo(
    () => getDateBounds(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  const inRange = (dateStr: string) => {
    if (!bounds.from && !bounds.to) return true;
    if (bounds.from && dateStr < bounds.from) return false;
    if (bounds.to && dateStr > bounds.to) return false;
    return true;
  };

  const filteredTransactions = useMemo(
    () => transactions.filter((t) => inRange(t.date)),
    [transactions, bounds]
  );

  const filteredTransfers = useMemo(
    () => partyTransfers.filter((tr) => inRange(tr.date)),
    [partyTransfers, bounds]
  );

  const totals = useMemo(() => {
    let sales = 0;
    let purchases = 0;
    let expenses = 0;
    let otherIncome = 0;
    filteredTransactions.forEach((t) => {
      if (t.type === 'sale') sales += t.amount;
      else if (t.type === 'income') otherIncome += t.amount;
      else if (t.type === 'purchase') purchases += t.amount;
      else if (t.type === 'expense') expenses += t.amount;
    });
    const grossInflow = sales + otherIncome;
    const grossOutflow = purchases + expenses;
    const netProfit = grossInflow - grossOutflow;
    const stockValuation = inventory
      .filter((i) => !i.isArchived)
      .reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    return {
      sales,
      otherIncome,
      purchases,
      expenses,
      netProfit,
      stockValuation,
    };
  }, [filteredTransactions, inventory]);

  const financialSummary = useMemo(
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

  const recentPassbook = useMemo(() => {
    const all = buildUnifiedPassbook({
      bankAccounts,
      bankEntries,
      transactions,
      partyTransfers,
    });
    return all.filter((row) => inRange(row.date)).slice(0, 12);
  }, [bankAccounts, bankEntries, transactions, partyTransfers, bounds]);

  const filteredReceipts = useMemo(
    () => receipts.filter((r) => !r.isReturned && inRange(r.date)),
    [receipts, bounds]
  );

  const gstSummary = useMemo(() => {
    let taxableValue = 0;
    let exemptValue = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let totalGst = 0;
    let gstInvoiceCount = 0;
    let exemptInvoiceCount = 0;
    let interStateCount = 0;
    let intraStateCount = 0;

    const hsnMap = new Map<
      string,
      {
        hsnCode: string;
        gstPercent: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        totalTax: number;
        qty: number;
      }
    >();

    for (const r of filteredReceipts) {
      const gstEnabled = r.showGstDetails !== false && (r.gstTotal || 0) > 0;
      if (!gstEnabled) {
        exemptValue += r.subtotal || r.grandTotal || 0;
        exemptInvoiceCount += 1;
        continue;
      }

      gstInvoiceCount += 1;
      taxableValue += r.subtotal || 0;
      const receiptGst = Number((r.gstTotal || 0).toFixed(2));
      totalGst += receiptGst;

      const hasStoredSplit =
        typeof r.cgstTotal === 'number' ||
        typeof r.sgstTotal === 'number' ||
        typeof r.igstTotal === 'number';

      let rCgst = 0;
      let rSgst = 0;
      let rIgst = 0;
      let isInterState = false;

      if (hasStoredSplit) {
        rCgst = Number((r.cgstTotal || 0).toFixed(2));
        rSgst = Number((r.sgstTotal || 0).toFixed(2));
        rIgst = Number((r.igstTotal || 0).toFixed(2));
        isInterState = r.taxMode === 'igst' || (rIgst > 0 && rCgst === 0 && rSgst === 0);
      } else {
        const br = computeGstBreakdown({
          businessState: profile.state,
          partyState: r.partyState,
          gstTotal: receiptGst,
          enabled: true,
        });
        rCgst = br.cgstAmount;
        rSgst = br.sgstAmount;
        rIgst = br.igstAmount;
        isInterState = br.mode === 'igst';
      }

      cgstTotal += rCgst;
      sgstTotal += rSgst;
      igstTotal += rIgst;
      if (isInterState) interStateCount += 1;
      else intraStateCount += 1;

      for (const item of r.items || []) {
        const rate = Number(item.gstPercent || 0);
        if (rate <= 0) continue;
        const hsn = (item.hsnCode || '').trim() || '—';
        const key = `${hsn}__${rate}`;
        const lineTaxable = Number(((item.unitPrice || 0) * (item.quantity || 0)).toFixed(2));
        const lineTax = Number(((lineTaxable * rate) / 100).toFixed(2));
        const lineCgst = isInterState ? 0 : Number((lineTax / 2).toFixed(2));
        const lineSgst = isInterState ? 0 : Number((lineTax - lineCgst).toFixed(2));
        const lineIgst = isInterState ? lineTax : 0;

        const prev = hsnMap.get(key) || {
          hsnCode: hsn,
          gstPercent: rate,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          qty: 0,
        };
        prev.taxable += lineTaxable;
        prev.cgst += lineCgst;
        prev.sgst += lineSgst;
        prev.igst += lineIgst;
        prev.totalTax += lineTax;
        prev.qty += item.quantity || 0;
        hsnMap.set(key, prev);
      }
    }

    const hsnRows = Array.from(hsnMap.values()).sort(
      (a, b) => b.gstPercent - a.gstPercent || a.hsnCode.localeCompare(b.hsnCode)
    );

    return {
      invoiceCount: filteredReceipts.length,
      gstInvoiceCount,
      exemptInvoiceCount,
      intraStateCount,
      interStateCount,
      taxableValue: Number(taxableValue.toFixed(2)),
      exemptValue: Number(exemptValue.toFixed(2)),
      cgstTotal: Number(cgstTotal.toFixed(2)),
      sgstTotal: Number(sgstTotal.toFixed(2)),
      igstTotal: Number(igstTotal.toFixed(2)),
      totalGst: Number(totalGst.toFixed(2)),
      hsnRows,
    };
  }, [filteredReceipts, profile.state]);

  const handleExportCsv = () => {
    const suffix = preset === 'custom' ? `${customFrom}_${customTo}` : preset;
    triggerDownload(
      `erp-report-${suffix}-${todayStr}.csv`,
      exportTransactionsCsv(filteredTransactions),
      'text/csv;charset=utf-8;'
    );
  };

  const handleExportGstCsv = () => {
    const suffix = preset === 'custom' ? `${customFrom}_${customTo}` : preset;
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [
      ['Date', 'Invoice No', 'Party Name', 'Party GSTIN', 'Party State', 'Tax Mode', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total GST', 'Grand Total']
        .map(esc)
        .join(','),
    ];

    for (const r of filteredReceipts) {
      const gstEnabled = r.showGstDetails !== false && (r.gstTotal || 0) > 0;
      const hasStoredSplit =
        typeof r.cgstTotal === 'number' ||
        typeof r.sgstTotal === 'number' ||
        typeof r.igstTotal === 'number';
      let mode = 'Non-GST / Exempt';
      let cgst = 0;
      let sgst = 0;
      let igst = 0;

      if (gstEnabled) {
        if (hasStoredSplit) {
          cgst = Number((r.cgstTotal || 0).toFixed(2));
          sgst = Number((r.sgstTotal || 0).toFixed(2));
          igst = Number((r.igstTotal || 0).toFixed(2));
          mode = r.taxMode === 'igst' || (igst > 0 && cgst === 0 && sgst === 0) ? 'IGST' : 'CGST+SGST';
        } else {
          const br = computeGstBreakdown({
            businessState: profile.state,
            partyState: r.partyState,
            gstTotal: r.gstTotal,
            enabled: true,
          });
          cgst = br.cgstAmount;
          sgst = br.sgstAmount;
          igst = br.igstAmount;
          mode = br.mode === 'igst' ? 'IGST' : 'CGST+SGST';
        }
      }

      lines.push(
        [
          r.date,
          r.invoiceNumber,
          r.partyName,
          r.partyGstin || '',
          r.partyState || profile.state || '',
          mode,
          (r.subtotal || 0).toFixed(2),
          cgst.toFixed(2),
          sgst.toFixed(2),
          igst.toFixed(2),
          (gstEnabled ? r.gstTotal || 0 : 0).toFixed(2),
          (r.grandTotal || 0).toFixed(2),
        ]
          .map(esc)
          .join(',')
      );
    }

    lines.push('');
    lines.push(
      ['SUMMARY', `${gstSummary.invoiceCount} Invoices`, '', '', '', '', gstSummary.taxableValue.toFixed(2), gstSummary.cgstTotal.toFixed(2), gstSummary.sgstTotal.toFixed(2), gstSummary.igstTotal.toFixed(2), gstSummary.totalGst.toFixed(2), (gstSummary.taxableValue + gstSummary.exemptValue + gstSummary.totalGst).toFixed(2)]
        .map(esc)
        .join(',')
    );

    if (gstSummary.hsnRows.length > 0) {
      lines.push('');
      lines.push(['HSN/SAC', 'GST Rate %', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'].map(esc).join(','));
      for (const row of gstSummary.hsnRows) {
        lines.push(
          [row.hsnCode, row.gstPercent, row.qty, row.taxable.toFixed(2), row.cgst.toFixed(2), row.sgst.toFixed(2), row.igst.toFixed(2), row.totalTax.toFixed(2)]
            .map(esc)
            .join(',')
        );
      }
    }

    triggerDownload(
      `gst-summary-${suffix}-${todayStr}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div id="erp-printable-report" className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Reports &amp; Cashflow Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {profile.businessName.trim() || 'MOHIT'} · {bounds.label} · Profit/Loss, Outstandings &amp; Bank snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportGstCsv}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-500" />
            <span>Export GST CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-cyan-500" />
            <span>Export Range CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Quick Date-Range Filter Bar */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-cyan-500 shrink-0 mr-1" />
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom Range' },
            ] as { id: DateRangePreset; label: string }[]
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setPreset(btn.id)}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                preset === btn.id
                  ? 'border-cyan-500 bg-cyan-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-300 hover:border-slate-400'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              aria-label="Report start date"
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-xs text-slate-900 dark:text-slate-100"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              aria-label="Report end date"
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Sales</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatINR(totals.sales)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            + Other Income: {formatINR(totals.otherIncome)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Purchases</span>
            <TrendingDown className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatINR(totals.purchases)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Expenses: {formatINR(totals.expenses)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Net Profit / (Loss)</span>
            <Wallet className="w-4 h-4 text-cyan-500" />
          </div>
          <p
            className={`font-mono text-xl font-bold tabular-nums ${
              totals.netProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatINR(totals.netProfit)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {filteredTransactions.length} entries in range
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Cash &amp; Bank Balance</span>
            <Landmark className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="font-mono text-xl font-bold text-cyan-700 dark:text-cyan-400 tabular-nums">
            {formatINR(financialSummary.netLiquidPosition)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Cash: {formatINR(financialSummary.cashInHand)} · Bank: {formatINR(financialSummary.totalBankBalance)}
          </p>
        </div>
      </div>

      {/* Receivables, Payables & Closing Stock Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
              Total Receivables (Parties to Pay Us)
            </p>
            <p className="font-mono text-lg font-bold text-emerald-900 dark:text-emerald-200 mt-0.5 tabular-nums">
              {formatINR(financialSummary.receivableTotal)}
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
            {customers.length} parties
          </span>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-50/50 dark:bg-rose-500/10 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-rose-800 dark:text-rose-300">
              Total Payables (We Owe Suppliers)
            </p>
            <p className="font-mono text-lg font-bold text-rose-900 dark:text-rose-200 mt-0.5 tabular-nums">
              {formatINR(financialSummary.payableTotal)}
            </p>
          </div>
          <span className="text-xs font-mono text-rose-700 dark:text-rose-300">
            {financialSummary.suppliers.length} suppliers
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Closing Stock Valuation
            </p>
            <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
              {formatINR(totals.stockValuation)}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {staff.length} staff
          </span>
        </div>
      </div>

      {/* GST Summary (CGST / SGST / IGST) */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ReceiptText className="w-4 h-4 text-emerald-500 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                GST Summary — CGST / SGST / IGST
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {gstSummary.gstInvoiceCount} GST invoices ({gstSummary.intraStateCount} intra-state, {gstSummary.interStateCount} inter-state) · {gstSummary.exemptInvoiceCount} non-GST/exempt · Business State: {profile.state || 'Not set'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportGstCsv}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer print:hidden"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>CSV</span>
          </button>
        </div>

        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Taxable Value</p>
            <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
              {formatINR(gstSummary.taxableValue)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">CGST (Intra-State)</p>
            <p className="font-mono text-sm font-bold text-cyan-700 dark:text-cyan-400 mt-0.5 tabular-nums">
              {formatINR(gstSummary.cgstTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">SGST (Intra-State)</p>
            <p className="font-mono text-sm font-bold text-cyan-700 dark:text-cyan-400 mt-0.5 tabular-nums">
              {formatINR(gstSummary.sgstTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">IGST (Inter-State)</p>
            <p className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
              {formatINR(gstSummary.igstTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-3">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Total GST</p>
            <p className="font-mono text-sm font-bold text-emerald-900 dark:text-emerald-200 mt-0.5 tabular-nums">
              {formatINR(gstSummary.totalGst)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Exempt / Non-GST</p>
            <p className="font-mono text-sm font-bold text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
              {formatINR(gstSummary.exemptValue)}
            </p>
          </div>
        </div>

        {gstSummary.hsnRows.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-4">HSN / SAC</th>
                  <th className="py-2 px-4 text-right">Rate</th>
                  <th className="py-2 px-4 text-right">Qty</th>
                  <th className="py-2 px-4 text-right">Taxable</th>
                  <th className="py-2 px-4 text-right">CGST</th>
                  <th className="py-2 px-4 text-right">SGST</th>
                  <th className="py-2 px-4 text-right">IGST</th>
                  <th className="py-2 px-4 text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                {gstSummary.hsnRows.map((row) => (
                  <tr key={`${row.hsnCode}-${row.gstPercent}`}>
                    <td className="py-2 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {row.hsnCode}
                    </td>
                    <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                      {row.gstPercent}%
                    </td>
                    <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                      {row.qty}
                    </td>
                    <td className="py-2 px-4 text-right text-slate-800 dark:text-slate-200">
                      {formatINR(row.taxable)}
                    </td>
                    <td className="py-2 px-4 text-right text-cyan-700 dark:text-cyan-400">
                      {formatINR(row.cgst)}
                    </td>
                    <td className="py-2 px-4 text-right text-cyan-700 dark:text-cyan-400">
                      {formatINR(row.sgst)}
                    </td>
                    <td className="py-2 px-4 text-right text-indigo-600 dark:text-indigo-400">
                      {formatINR(row.igst)}
                    </td>
                    <td className="py-2 px-4 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatINR(row.totalTax)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Odoo-Style Mini Ledgers: Recent To (Transfer) & Bank/Outstanding Entries */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-cyan-500 shrink-0" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                Recent To (Transfer) Adjustments ({filteredTransfers.length})
              </h2>
            </div>
          </div>
          {filteredTransfers.length === 0 ? (
            <div className="py-8 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
              No To (Transfer) adjustments recorded in {bounds.label}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-4">Date</th>
                    <th className="py-2 px-4">Transfer</th>
                    <th className="py-2 px-4 text-right">Amount</th>
                    <th className="py-2 px-4 text-right">Doc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredTransfers.slice(0, 8).map((tr) => (
                    <tr key={tr.id}>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tr.date}
                      </td>
                      <td className="py-2 px-4 font-medium text-slate-800 dark:text-slate-200">
                        From {tr.fromCustomerName} To (Transfer) {tr.toSupplierName}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-cyan-600 dark:text-cyan-400 tabular-nums whitespace-nowrap">
                        {formatINR(tr.amount)}
                      </td>
                      <td className="py-2 px-4 text-right whitespace-nowrap">
                        {tr.attachmentBase64 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAttachment({
                                src: tr.attachmentBase64!,
                                name: tr.attachmentName,
                                title: `To (Transfer): ${tr.fromCustomerName} → ${tr.toSupplierName}`,
                                subtitle: `${tr.date} · ${formatINR(tr.amount)}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-cyan-500 hover:underline cursor-pointer"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-indigo-400 shrink-0" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                Recent Bank &amp; Cash Activity ({recentPassbook.length})
              </h2>
            </div>
          </div>
          {recentPassbook.length === 0 ? (
            <div className="py-8 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
              No bank or cash entries recorded in {bounds.label}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-4">Date</th>
                    <th className="py-2 px-4">Account / Details</th>
                    <th className="py-2 px-4 text-right">In / Out</th>
                    <th className="py-2 px-4 text-right">Doc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {recentPassbook.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {row.date}
                      </td>
                      <td className="py-2 px-4">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[190px]">
                          {row.partyName || row.description || row.source}
                        </p>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[190px]">
                          {row.accountLabel} · {row.source}
                        </p>
                      </td>
                      <td
                        className={`py-2 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          row.inAmount > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.inAmount > 0
                          ? `+${formatINR(row.inAmount)}`
                          : `-${formatINR(row.outAmount)}`}
                      </td>
                      <td className="py-2 px-4 text-right whitespace-nowrap">
                        {row.attachmentBase64 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAttachment({
                                src: row.attachmentBase64!,
                                name: row.attachmentName,
                                title: row.partyName || row.source,
                                subtitle: `${row.date} · ${row.accountLabel}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-cyan-500 hover:underline cursor-pointer"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Zero-Cost Deleted Invoices Audit Trail */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden print:hidden">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                Deleted Invoices Audit Log ({deletedInvoices.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Excluded from Sales, P&amp;L, and Balance Sheet calculations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDeletedAudit((prev) => !prev)}
            className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {showDeletedAudit ? 'Hide Log' : 'View Log'}
          </button>
        </div>
        {showDeletedAudit && (
          <div className="border-t border-slate-200 dark:border-slate-800">
            {deletedInvoices.length === 0 ? (
              <div className="py-8 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No deleted invoices recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Invoice No</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Party</th>
                      <th className="py-2.5 px-4">Mode</th>
                      <th className="py-2.5 px-4">Reason</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Deleted At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {deletedInvoices.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-4 font-mono font-semibold text-rose-700 dark:text-rose-400 line-through whitespace-nowrap">
                          {log.invoiceNumber}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {log.date}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                          {log.partyName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {log.paymentMode}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                          {log.reason || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatINR(log.grandTotal)}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {new Date(log.deletedAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
};
