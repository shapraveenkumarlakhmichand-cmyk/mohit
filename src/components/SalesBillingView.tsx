import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Edit3,
  History,
  LayoutGrid,
  ListOrdered,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  BusinessProfile,
  CartItem,
  DeletedInvoiceLog,
  InventoryItem,
  LedgerTransaction,
  NavTabId,
  PartyRecord,
  SalesReceipt,
} from '../types/erp';
import { compressReceiptImage } from '../utils/imageCompress';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';
import { CatalogueView } from './CatalogueView';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DeleteInvoiceModal } from './DeleteInvoiceModal';
import { ReceiptModal } from './ReceiptModal';
import { ScanHint } from '../types/scan';

interface SalesBillingViewProps {
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  customers: PartyRecord[];
  receipts: SalesReceipt[];
  deletedInvoices: DeletedInvoiceLog[];
  cart: CartItem[];
  onAddToCart: (item: InventoryItem) => { ok: boolean; error?: string };
  onAddCustomCartItem: (custom: {
    name: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    gstPercent?: number;
    hsnCode?: string;
  }) => void;
  onUpdateCartQuantity: (itemId: string, nextQty: number) => { ok: boolean; error?: string };
  onUpdateCartItem: (
    itemId: string,
    patch: {
      quantity?: number;
      unitPrice?: number;
      unit?: string;
      gstPercent?: number;
      hsnCode?: string;
    }
  ) => { ok: boolean; error?: string };
  onRemoveFromCart: (itemId: string) => void;
  onClearCart: () => void;
  onCheckoutCart: (details: {
    customerId?: string;
    partyName: string;
    paymentMode: 'Cash' | 'UPI' | 'Credit';
    showGstDetails?: boolean;
  }) => { ok: boolean; error?: string; receipt?: SalesReceipt };
  onAddTransaction: (tx: Omit<LedgerTransaction, 'id' | 'createdAt'>) => void;
  onUpdateTransaction: (id: string, tx: Omit<LedgerTransaction, 'id' | 'createdAt'>) => void;
  onDeleteTransaction: (id: string) => void;
  onUpdateReceipt: (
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
  ) => { ok: boolean; error?: string; receipt?: SalesReceipt };
  onReturnReceipt: (receiptId: string) => { ok: boolean; error?: string };
  onDeleteReceipt: (receiptId: string, reason?: string) => { ok: boolean; error?: string };
  onNavigate: (tab: NavTabId) => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

const FIELD_CLASS =
  'w-full h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors';

export const SalesBillingView: React.FC<SalesBillingViewProps> = ({
  profile,
  transactions,
  inventory,
  customers,
  receipts,
  deletedInvoices,
  cart,
  onAddToCart,
  onAddCustomCartItem,
  onUpdateCartQuantity,
  onUpdateCartItem,
  onRemoveFromCart,
  onClearCart,
  onCheckoutCart,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onUpdateReceipt,
  onReturnReceipt,
  onDeleteReceipt,
  onNavigate,
  onOpenScanner,
}) => {
  const [viewMode, setViewMode] = useState<'catalogue' | 'invoices' | 'register'>('catalogue');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceModeFilter, setInvoiceModeFilter] = useState<string>('All');
  const [reprintReceipt, setReprintReceipt] = useState<SalesReceipt | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesReceipt | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<LedgerTransaction | null>(null);
  const [showDeletedLog, setShowDeletedLog] = useState(false);
  const [invoiceNotice, setInvoiceNotice] = useState<string | null>(null);

  // Edit saved A6 Invoice modal state
  const [editingReceipt, setEditingReceipt] = useState<SalesReceipt | null>(null);
  const [editInvDate, setEditInvDate] = useState('');
  const [editInvParty, setEditInvParty] = useState('');
  const [editInvMode, setEditInvMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>('Cash');
  const [editInvGst, setEditInvGst] = useState(false);
  const [editInvItems, setEditInvItems] = useState<CartItem[]>([]);
  const [previewInvoiceAttachment, setPreviewInvoiceAttachment] = useState<SalesReceipt | null>(
    null
  );
  const [attachingReceiptTarget, setAttachingReceiptTarget] = useState<SalesReceipt | null>(null);
  const invoiceAttachInputRef = useRef<HTMLInputElement | null>(null);

  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txParty, setTxParty] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txMode, setTxMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>('Cash');

  const salesTransactions = transactions.filter((t) => t.type === 'sale');

  const filteredReceipts = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return receipts.filter((r) => {
      if (invoiceModeFilter !== 'All' && r.paymentMode !== invoiceModeFilter) return false;
      if (!q) return true;
      return (
        r.invoiceNumber.toLowerCase().includes(q) ||
        r.partyName.toLowerCase().includes(q) ||
        r.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [receipts, invoiceSearch, invoiceModeFilter]);

  const resetSaleForm = () => {
    setEditingSaleId(null);
    setTxDate(getTodayDateString());
    setTxParty('');
    setTxDesc('');
    setTxAmount('');
    setTxMode('Cash');
  };

  const handleManualSale = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number(txAmount);
    if (!parsedAmount || parsedAmount <= 0) return;
    const payload: Omit<LedgerTransaction, 'id' | 'createdAt'> = {
      date: txDate || getTodayDateString(),
      type: 'sale',
      partyName: txParty.trim() || 'Walk-in Cash Customer',
      description: txDesc.trim(),
      amount: parsedAmount,
      paymentMode: txMode,
    };
    if (editingSaleId) {
      onUpdateTransaction(editingSaleId, payload);
    } else {
      onAddTransaction(payload);
    }
    resetSaleForm();
  };

  const openEditInvoiceModal = (r: SalesReceipt) => {
    setEditingReceipt(r);
    setEditInvDate(r.date);
    setEditInvParty(r.partyName);
    setEditInvMode(r.paymentMode);
    setEditInvGst(Boolean(r.showGstDetails));
    setEditInvItems(r.items.map((item) => ({ ...item })));
  };

  const handleSaveEditedInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReceipt) return;
    const validItems = editInvItems.filter((i) => i.name.trim() && i.quantity > 0);
    if (validItems.length === 0) return;
    const res = onUpdateReceipt(editingReceipt.id, {
      date: editInvDate,
      partyName: editInvParty,
      partyGstin: editingReceipt.partyGstin,
      partyCity: editingReceipt.partyCity,
      paymentMode: editInvMode,
      showGstDetails: editInvGst,
      items: validItems,
    });
    if (res.ok) {
      setInvoiceNotice(
        `Updated invoice ${editingReceipt.invoiceNumber}. Stock, customer Udhaar, and ledger synced.`
      );
      window.setTimeout(() => setInvoiceNotice(null), 4500);
      setEditingReceipt(null);
    }
  };

  const handleInvoiceAttachmentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = attachingReceiptTarget;
    e.target.value = '';
    setAttachingReceiptTarget(null);
    if (!file || !target) return;
    const res = await compressReceiptImage(file);
    if (!res.ok) {
      setInvoiceNotice(res.error);
      window.setTimeout(() => setInvoiceNotice(null), 4000);
      return;
    }
    const upd = onUpdateReceipt(target.id, {
      date: target.date,
      partyName: target.partyName,
      partyGstin: target.partyGstin,
      partyCity: target.partyCity,
      paymentMode: target.paymentMode,
      showGstDetails: Boolean(target.showGstDetails),
      items: target.items,
      attachmentBase64: res.dataUrl,
      attachmentName: res.name,
    });
    if (upd.ok) {
      setInvoiceNotice(`Attached compressed bill photo to ${target.invoiceNumber}.`);
      window.setTimeout(() => setInvoiceNotice(null), 3500);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={invoiceAttachInputRef}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        onChange={(e) => void handleInvoiceAttachmentFile(e)}
        className="sr-only"
      />
      <AttachmentPreviewModal
        attachment={
          previewInvoiceAttachment?.attachmentBase64
            ? {
                src: previewInvoiceAttachment.attachmentBase64,
                name: previewInvoiceAttachment.attachmentName,
                title: `${previewInvoiceAttachment.invoiceNumber} — ${previewInvoiceAttachment.partyName}`,
                subtitle: `${previewInvoiceAttachment.date} · ${formatINR(previewInvoiceAttachment.grandTotal)}`,
              }
            : null
        }
        onClose={() => setPreviewInvoiceAttachment(null)}
        onDelete={
          previewInvoiceAttachment
            ? () => {
                const target = previewInvoiceAttachment;
                onUpdateReceipt(target.id, {
                  date: target.date,
                  partyName: target.partyName,
                  partyGstin: target.partyGstin,
                  partyCity: target.partyCity,
                  paymentMode: target.paymentMode,
                  showGstDetails: Boolean(target.showGstDetails),
                  items: target.items,
                  attachmentBase64: null,
                  attachmentName: null,
                });
                setPreviewInvoiceAttachment(null);
                setInvoiceNotice(`Removed attachment from ${target.invoiceNumber}.`);
                window.setTimeout(() => setInvoiceNotice(null), 3500);
              }
            : undefined
        }
      />
      <ReceiptModal
        receipt={reprintReceipt}
        profile={profile}
        onDeleteReceipt={(r) => setDeleteTarget(r)}
        onClose={() => setReprintReceipt(null)}
      />

      <DeleteInvoiceModal
        receipt={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirmDelete={(r, reason) => {
          const res = onDeleteReceipt(r.id, reason);
          if (res.ok) {
            if (reprintReceipt?.id === r.id) setReprintReceipt(null);
            if (editingReceipt?.id === r.id) setEditingReceipt(null);
            setInvoiceNotice(
              `Deleted invoice ${r.invoiceNumber} (${r.partyName}). Stock, customer balance, and linked Cash/Bank entries reversed.`
            );
            window.setTimeout(() => setInvoiceNotice(null), 5500);
          }
          setDeleteTarget(null);
        }}
      />

      {/* Header with Catalogue Grid View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Sales &amp; Billing (POS)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Direct bulk Qty &amp; Rate editing, barcode scanning, invoice reprint, and A6 print preview.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('catalogue')}
            className={`h-10 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'catalogue'
                ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>POS Grid</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('invoices')}
            className={`h-10 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'invoices'
                ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Invoices ({receipts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('register')}
            className={`h-10 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'register'
                ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>Register ({salesTransactions.length})</span>
          </button>
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => onOpenScanner(viewMode === 'register' ? 'sale' : 'sale_invoice')}
              className="h-10 px-3.5 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ml-1"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Scan Bill</span>
            </button>
          )}
        </div>
      </div>

      {viewMode === 'catalogue' ? (
        <CatalogueView
          compactHeader
          autoFocusSearch
          profile={profile}
          inventory={inventory}
          customers={customers}
          cart={cart}
          onAddToCart={onAddToCart}
          onAddCustomCartItem={onAddCustomCartItem}
          onUpdateCartQuantity={onUpdateCartQuantity}
          onUpdateCartItem={onUpdateCartItem}
          onRemoveFromCart={onRemoveFromCart}
          onClearCart={onClearCart}
          onCheckoutCart={onCheckoutCart}
          onDeleteReceipt={onDeleteReceipt}
          onNavigate={onNavigate}
        />
      ) : viewMode === 'invoices' ? (
        <div className="space-y-4">
          {invoiceNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
            >
              {invoiceNotice}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="Search invoice no, customer, or item..."
                className={`${FIELD_CLASS} pl-9`}
              />
            </div>
            <select
              value={invoiceModeFilter}
              onChange={(e) => setInvoiceModeFilter(e.target.value)}
              className={`${FIELD_CLASS} sm:w-44`}
            >
              <option value="All">All Modes</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Credit">Credit</option>
            </select>
            <button
              type="button"
              onClick={() => setShowDeletedLog((prev) => !prev)}
              className={`h-11 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                showDeletedLog
                  ? 'border-rose-400 dark:border-rose-500/60 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Deleted Log ({deletedInvoices.length})</span>
            </button>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredReceipts.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No saved A6 invoices found yet. Bills created in POS Grid or converted from Quotations appear here for reprint and returns.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Invoice No</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Items</th>
                      <th className="py-2.5 px-4">Mode</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {filteredReceipts.map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-indigo-700 dark:text-cyan-400 whitespace-nowrap">
                          {r.invoiceNumber}
                          {r.isReturned && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[10px] font-sans">
                              Returned
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {r.date}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {r.partyName}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-[200px] truncate">
                          {r.items.map((i) => `${i.name} (${i.quantity})`).join(', ')}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {r.paymentMode}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatINR(r.grandTotal)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {r.attachmentBase64 ? (
                              <button
                                type="button"
                                onClick={() => setPreviewInvoiceAttachment(r)}
                                title="View / Download attached receipt"
                                className="h-8 px-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Paperclip className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setAttachingReceiptTarget(r);
                                  window.setTimeout(() => invoiceAttachInputRef.current?.click(), 0);
                                }}
                                title="Attach bill / delivery challan photo"
                                className="h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-cyan-400 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReprintReceipt(r)}
                              className="h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>A6</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditInvoiceModal(r)}
                              title="Edit invoice"
                              className="h-8 px-2.5 rounded-md border border-indigo-300 dark:border-cyan-500/40 bg-indigo-50 dark:bg-cyan-500/10 text-indigo-800 dark:text-cyan-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            {!r.isReturned && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onReturnReceipt(r.id);
                                  if (res.ok) {
                                    setInvoiceNotice(
                                      `Credit Note recorded for ${r.invoiceNumber}. Stock restored & ledger adjusted.`
                                    );
                                    window.setTimeout(() => setInvoiceNotice(null), 4500);
                                  }
                                }}
                                title="Return items & restock inventory"
                                className="h-8 px-2.5 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Return</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Delete invoice & reverse stock/balance"
                              aria-label={`Delete invoice ${r.invoiceNumber}`}
                              className="h-8 px-2.5 rounded-md border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {showDeletedLog && (
            <div className="bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-500/30 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-rose-50/50 dark:bg-rose-500/5">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Deleted Invoices Audit Log ({deletedInvoices.length})
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Read-only safety log. Excluded from Sales, Dashboard KPIs, P&amp;L, and Balance Sheet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeletedLog(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Close deleted log"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {deletedInvoices.length === 0 ? (
                <div className="py-8 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No invoices have been deleted.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Invoice No</th>
                        <th className="py-2.5 px-4">Bill Date</th>
                        <th className="py-2.5 px-4">Party</th>
                        <th className="py-2.5 px-4">Mode</th>
                        <th className="py-2.5 px-4">Reversal / Reason</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                        <th className="py-2.5 px-4 whitespace-nowrap">Deleted At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {deletedInvoices.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 px-4 font-mono font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap line-through">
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
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                            <div>
                              {log.reversedStockItems > 0
                                ? `Stock +${log.reversedStockItems} item(s)`
                                : log.wasReturned
                                  ? 'Already restocked on return'
                                  : 'No stock delta'}
                              {log.reversedCustomerDue > 0
                                ? ` · Due -${formatINR(log.reversedCustomerDue)}`
                                : ''}
                              {log.removedTransactionsCount > 0
                                ? ` · ${log.removedTransactionsCount} ledger row(s) removed`
                                : ''}
                            </div>
                            {log.reason && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                                Reason: {log.reason}
                              </div>
                            )}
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
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleManualSale}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                value={txParty}
                onChange={(e) => setTxParty(e.target.value)}
                placeholder="Walk-in Cash Customer"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes / Items
              </label>
              <input
                type="text"
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Invoice particulars"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={txMode}
                onChange={(e) =>
                  setTxMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit')
                }
                className={FIELD_CLASS}
              >
                <option value="Cash" className="bg-white dark:bg-[#111827]">
                  Cash
                </option>
                <option value="UPI" className="bg-white dark:bg-[#111827]">
                  UPI
                </option>
                <option value="Bank Transfer" className="bg-white dark:bg-[#111827]">
                  Bank Transfer
                </option>
                <option value="Credit" className="bg-white dark:bg-[#111827]">
                  Credit
                </option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Amount (INR)
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{editingSaleId ? 'Save' : 'Add Sale'}</span>
              </button>
              {editingSaleId && (
                <button
                  type="button"
                  onClick={resetSaleForm}
                  aria-label="Cancel edit"
                  className="h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {salesTransactions.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No sales bills recorded yet. Use the Catalogue Grid or form above to record a sale.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Particulars</th>
                      <th className="py-2.5 px-4">Mode</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {salesTransactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {tx.partyName}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-[260px] truncate">
                          {tx.description || 'Direct sale'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {tx.paymentMode}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatINR(tx.amount)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSaleId(tx.id);
                                setTxDate(tx.date);
                                setTxParty(tx.partyName);
                                setTxDesc(tx.description || '');
                                setTxAmount(String(tx.amount));
                                setTxMode(tx.paymentMode);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              aria-label="Edit sale"
                              className="p-1.5 rounded text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-cyan-400 hover:bg-indigo-50 dark:hover:bg-cyan-500/15 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTxTarget(tx)}
                              aria-label="Delete sale"
                              className="p-1.5 rounded text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Saved Invoice Modal */}
      {editingReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSaveEditedInvoice}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Edit Invoice {editingReceipt.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Changes automatically sync stock quantities, customer Udhaar, and the sales ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReceipt(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={editInvDate}
                  onChange={(e) => setEditInvDate(e.target.value)}
                  className={`${FIELD_CLASS} h-10 font-mono`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  required
                  value={editInvParty}
                  onChange={(e) => setEditInvParty(e.target.value)}
                  className={`${FIELD_CLASS} h-10`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Payment Mode
                </label>
                <select
                  value={editInvMode}
                  onChange={(e) =>
                    setEditInvMode(
                      e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'
                    )
                  }
                  className={`${FIELD_CLASS} h-10`}
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editInvGst}
                onChange={(e) => setEditInvGst(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span>Show GST % / HSN on this invoice</span>
            </label>

            <div className="space-y-2">
              {editInvItems.map((it, idx) => (
                <div
                  key={`${it.itemId}_${idx}`}
                  className="grid grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-2.5"
                >
                  <input
                    type="text"
                    required
                    value={it.name}
                    onChange={(e) =>
                      setEditInvItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                      )
                    }
                    placeholder="Item name"
                    className="col-span-4 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
                  />
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={it.quantity}
                    onChange={(e) =>
                      setEditInvItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    placeholder="Qty"
                    className="col-span-2 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={it.unit}
                    onChange={(e) =>
                      setEditInvItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                      )
                    }
                    placeholder="Unit"
                    className="col-span-2 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
                  />
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={it.unitPrice}
                    onChange={(e) =>
                      setEditInvItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unitPrice: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    placeholder="Rate"
                    className="col-span-2 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-mono"
                  />
                  {editInvGst && (
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={it.gstPercent || 0}
                      onChange={(e) =>
                        setEditInvItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, gstPercent: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      title="GST %"
                      className="col-span-1 h-9 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-mono"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setEditInvItems((prev) => prev.filter((_, i) => i !== idx))}
                    className={`${editInvGst ? 'col-span-1' : 'col-span-2'} h-9 flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer`}
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEditInvItems((prev) => [
                    ...prev,
                    {
                      itemId: `custom_${Date.now()}`,
                      sku: 'CUSTOM',
                      name: '',
                      unit: 'Pcs',
                      unitPrice: 0,
                      gstPercent: 0,
                      quantity: 1,
                    },
                  ])
                }
                className="text-xs font-medium text-indigo-600 dark:text-cyan-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Line Item</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                New Total:{' '}
                <strong className="font-mono text-sm text-slate-900 dark:text-emerald-400">
                  {formatINR(
                    editInvItems.reduce((sum, i) => {
                      const base = (i.quantity || 0) * (i.unitPrice || 0);
                      return sum + base + (editInvGst ? (base * (i.gstPercent || 0)) / 100 : 0);
                    }, 0)
                  )}
                </strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingReceipt(null)}
                  className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Invoice
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {deleteTxTarget && (
        <ConfirmDeleteModal
          open
          title="Delete Sales Entry"
          subtitle={deleteTxTarget.partyName}
          details={[
            { label: 'Date', value: deleteTxTarget.date, mono: true },
            { label: 'Particulars', value: deleteTxTarget.description || 'Direct sale' },
            { label: 'Payment Mode', value: deleteTxTarget.paymentMode },
            { label: 'Amount', value: formatINR(deleteTxTarget.amount), mono: true, highlight: 'emerald' },
          ]}
          warnings={[
            deleteTxTarget.paymentMode === 'Credit'
              ? 'Removes this Credit sale from Dashboard Sales, P&L, and Balance Sheet.'
              : `Removes this ${deleteTxTarget.paymentMode} sale and adjusts your live Cash/Bank balance immediately.`,
            'Synced to localStorage and connected Firebase Firestore.',
          ]}
          confirmLabel="Delete Sales Entry"
          onClose={() => setDeleteTxTarget(null)}
          onConfirm={() => {
            onDeleteTransaction(deleteTxTarget.id);
            setDeleteTxTarget(null);
          }}
        />
      )}
    </div>
  );
};
