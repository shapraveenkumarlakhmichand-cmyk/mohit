import React, { useRef, useState } from 'react';
import {
  Camera,
  Download,
  Edit3,
  FileSpreadsheet,
  HardDrive,
  Paperclip,
  Plus,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportFullBackupJson,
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
  NavTabId,
  PartyRecord,
  PartyTransfer,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  SalesReceipt,
  StaffRecord,
  TransactionType,
} from '../types/erp';
import { compressReceiptImage } from '../utils/imageCompress';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';
import { ConfirmDeleteModal, DeleteDetailRow } from './ConfirmDeleteModal';
import { CustomersOrdersPanel } from './CustomersOrdersPanel';
import { PurchaseOrdersPanel } from './PurchaseOrdersPanel';
import { ReportsDashboardView } from './ReportsDashboardView';
import { ScanHint } from '../types/scan';

interface ModuleWorkspaceViewProps {
  tab: NavTabId;
  profile: BusinessProfile;
  transactions: LedgerTransaction[];
  inventory: InventoryItem[];
  customers: PartyRecord[];
  receipts?: SalesReceipt[];
  deletedInvoices?: DeletedInvoiceLog[];
  partyTransfers?: PartyTransfer[];
  bankAccounts?: BankAccount[];
  bankEntries?: BankEntry[];
  staff: StaffRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  onAddTransaction: (tx: Omit<LedgerTransaction, 'id' | 'createdAt'>) => void;
  onUpdateTransaction: (id: string, tx: Omit<LedgerTransaction, 'id' | 'createdAt'>) => void;
  onDeleteTransaction: (id: string) => void;
  onAddInventoryItem: (item: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
  onDeleteInventoryItem: (id: string) => void;
  onAddCustomer: (party: Omit<PartyRecord, 'id' | 'createdAt'>) => void;
  onUpdateCustomer: (id: string, patch: Partial<Omit<PartyRecord, 'id' | 'createdAt'>>) => void;
  onDeleteCustomer?: (id: string) => void;
  onRecordCustomerPayment: (
    customerId: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer'
  ) => { ok: boolean; error?: string };
  onAddCustomerNote: (customerId: string, text: string) => void;
  onAddStaff: (member: Omit<StaffRecord, 'id' | 'createdAt'>) => void;
  onUpdateStaff: (id: string, member: Omit<StaffRecord, 'id' | 'createdAt'>) => void;
  onAddPurchaseOrder: (
    po: Omit<PurchaseOrderRecord, 'id' | 'poNumber' | 'createdAt'>
  ) => void;
  onUpdatePurchaseOrder: (
    id: string,
    patch: Partial<Omit<PurchaseOrderRecord, 'id' | 'poNumber' | 'createdAt'>>
  ) => void;
  onUpdatePurchaseOrderStatus: (id: string, status: PurchaseOrderStatus) => void;
  onReceivePurchaseOrder: (id: string) => { ok: boolean; error?: string };
  onReturnPurchaseOrder?: (id: string) => { ok: boolean; error?: string };
  onDeletePurchaseOrder: (id: string) => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

const FIELD_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors';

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

export const ModuleWorkspaceView: React.FC<ModuleWorkspaceViewProps> = ({
  tab,
  profile,
  transactions,
  inventory,
  customers,
  receipts = [],
  deletedInvoices = [],
  partyTransfers = [],
  bankAccounts = [],
  bankEntries = [],
  staff,
  purchaseOrders,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onAddInventoryItem,
  onDeleteInventoryItem,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onRecordCustomerPayment,
  onAddCustomerNote,
  onAddStaff,
  onUpdateStaff,
  onAddPurchaseOrder,
  onUpdatePurchaseOrder,
  onUpdatePurchaseOrderStatus,
  onReceivePurchaseOrder,
  onReturnPurchaseOrder,
  onDeletePurchaseOrder,
  onOpenScanner,
}) => {
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editingTxCategory, setEditingTxCategory] = useState<LedgerTransaction['category']>();
  const [deleteTxTarget, setDeleteTxTarget] = useState<LedgerTransaction | null>(null);
  const [deleteStockTarget, setDeleteStockTarget] = useState<InventoryItem | null>(null);
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txType, setTxType] = useState<TransactionType>('sale');
  const [txParty, setTxParty] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txMode, setTxMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>('Cash');
  const [txAttachmentBase64, setTxAttachmentBase64] = useState<string | undefined>(undefined);
  const [txAttachmentName, setTxAttachmentName] = useState<string | undefined>(undefined);
  const [txAttachError, setTxAttachError] = useState<string | null>(null);
  const [previewTxAttachment, setPreviewTxAttachment] = useState<LedgerTransaction | null>(null);
  const txAttachInputRef = useRef<HTMLInputElement | null>(null);

  const [sku, setSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState('Pcs');
  const [itemQty, setItemQty] = useState('');
  const [itemReorder, setItemReorder] = useState('5');
  const [itemPrice, setItemPrice] = useState('');

  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffWage, setStaffWage] = useState('');
  const [staffStatus, setStaffStatus] = useState<'Active' | 'On Leave'>('Active');

  if (
    tab === NavTabId.SalesBilling ||
    tab === NavTabId.Purchase ||
    tab === NavTabId.IncomeExpense
  ) {
    const fixedType: TransactionType | null =
      tab === NavTabId.SalesBilling
        ? 'sale'
        : tab === NavTabId.Purchase
          ? 'purchase'
          : null;

    const effectiveType =
      fixedType ?? (txType === 'income' || txType === 'expense' ? txType : 'expense');

    const filtered = transactions.filter((t) => {
      if (tab === NavTabId.SalesBilling) return t.type === 'sale';
      if (tab === NavTabId.Purchase) return t.type === 'purchase';
      return t.type === 'income' || t.type === 'expense';
    });

    const heading =
      tab === NavTabId.SalesBilling
        ? 'Sales & Billing'
        : tab === NavTabId.Purchase
          ? 'Purchase Register'
          : 'Income & Expense Cashbook';

    const resetTxForm = () => {
      setEditingTxId(null);
      setEditingTxCategory(undefined);
      setTxDate(getTodayDateString());
      setTxParty('');
      setTxDesc('');
      setTxAmount('');
      setTxMode('Cash');
      setTxAttachmentBase64(undefined);
      setTxAttachmentName(undefined);
      setTxAttachError(null);
      if (txAttachInputRef.current) txAttachInputRef.current.value = '';
    };

    const handleTxAttachmentChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setTxAttachError(null);
      const res = await compressReceiptImage(file);
      if (!res.ok) {
        setTxAttachError(res.error);
        return;
      }
      setTxAttachmentBase64(res.dataUrl);
      setTxAttachmentName(res.name);
      e.target.value = '';
    };

    const handleAddTx = (e: React.FormEvent) => {
      e.preventDefault();
      const parsedAmount = Number(txAmount);
      if (!parsedAmount || parsedAmount <= 0) return;
      const payload: Omit<LedgerTransaction, 'id' | 'createdAt'> = {
        date: txDate || getTodayDateString(),
        type: effectiveType,
        partyName:
          txParty.trim() || (effectiveType === 'sale' ? 'Walk-in Customer' : 'General Entry'),
        description: txDesc.trim(),
        amount: parsedAmount,
        paymentMode: txMode,
        category: tab === NavTabId.IncomeExpense || editingTxId ? editingTxCategory : undefined,
        attachmentBase64: txAttachmentBase64,
        attachmentName: txAttachmentName,
      };
      if (editingTxId) {
        onUpdateTransaction(editingTxId, payload);
      } else {
        onAddTransaction(payload);
      }
      resetTxForm();
    };

    const startEditTx = (tx: LedgerTransaction) => {
      setEditingTxId(tx.id);
      setEditingTxCategory(tx.category);
      setTxDate(tx.date);
      setTxType(tx.type);
      setTxParty(tx.partyName);
      setTxDesc(tx.description || '');
      setTxAmount(String(tx.amount));
      setTxMode(tx.paymentMode);
      setTxAttachmentBase64(tx.attachmentBase64);
      setTxAttachmentName(tx.attachmentName);
      setTxAttachError(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
              {heading}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Entries saved locally immediately update your Dashboard totals.
            </p>
          </div>
          {onOpenScanner && (
            <button
              type="button"
              onClick={() =>
                onOpenScanner(
                  tab === NavTabId.Purchase
                    ? 'purchase'
                    : tab === NavTabId.IncomeExpense
                      ? 'expense'
                      : 'auto'
                )
              }
              className="h-10 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ScanLine className="w-4 h-4" />
              <span>
                {tab === NavTabId.Purchase ? 'Scan Supplier Bill' : 'Scan Receipt / Voucher'}
              </span>
            </button>
          )}
        </div>

        {tab === NavTabId.Purchase && (
          <PurchaseOrdersPanel
            inventory={inventory}
            purchaseOrders={purchaseOrders}
            onAddPurchaseOrder={onAddPurchaseOrder}
            onUpdatePurchaseOrder={onUpdatePurchaseOrder}
            onUpdatePurchaseOrderStatus={onUpdatePurchaseOrderStatus}
            onReceivePurchaseOrder={onReceivePurchaseOrder}
            onReturnPurchaseOrder={onReturnPurchaseOrder}
            onDeletePurchaseOrder={onDeletePurchaseOrder}
            onOpenScanner={onOpenScanner}
          />
        )}

        <form
          onSubmit={handleAddTx}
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
          {tab === NavTabId.IncomeExpense && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Type
              </label>
              <select
                value={
                  editingTxCategory === 'credit_return'
                    ? 'credit_return'
                    : editingTxCategory === 'debit_return'
                      ? 'debit_return'
                      : effectiveType
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'credit_return') {
                    setTxType('expense');
                    setEditingTxCategory('credit_return');
                  } else if (val === 'debit_return') {
                    setTxType('income');
                    setEditingTxCategory('debit_return');
                  } else {
                    setTxType(val as TransactionType);
                    setEditingTxCategory('general');
                  }
                }}
                className={FIELD_CLASS}
              >
                <option value="expense" className="bg-white dark:bg-[#111827]">
                  Expense
                </option>
                <option value="income" className="bg-white dark:bg-[#111827]">
                  Other Income
                </option>
                <option value="credit_return" className="bg-white dark:bg-[#111827]">
                  Credit Note (Sales Return)
                </option>
                <option value="debit_return" className="bg-white dark:bg-[#111827]">
                  Debit Note (Purchase Return)
                </option>
              </select>
            </div>
          )}
          <div className={tab === NavTabId.IncomeExpense ? 'lg:col-span-1' : 'lg:col-span-2'}>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Party / Title
            </label>
            <input
              type="text"
              value={txParty}
              onChange={(e) => setTxParty(e.target.value)}
              placeholder={effectiveType === 'sale' ? 'Customer name' : 'Vendor or expense head'}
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
              className="flex-1 h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{editingTxId ? 'Save' : 'Add Entry'}</span>
            </button>
            {editingTxId && (
              <button
                type="button"
                onClick={resetTxForm}
                aria-label="Cancel edit"
                className="h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="sm:col-span-2 lg:col-span-6 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Particulars / Notes {editingTxId ? '(Editing selected voucher)' : '(Optional)'}
              </label>
              <input
                type="text"
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Bill no, item details, or remark..."
                className={FIELD_CLASS}
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={txAttachInputRef}
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                onChange={(e) => void handleTxAttachmentChange(e)}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => txAttachInputRef.current?.click()}
                className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-500" />
                <span>{txAttachmentBase64 ? 'Replace Receipt' : 'Attach Bill / Photo'}</span>
              </button>
              {txAttachmentBase64 && (
                <button
                  type="button"
                  onClick={() => {
                    setTxAttachmentBase64(undefined);
                    setTxAttachmentName(undefined);
                  }}
                  aria-label="Remove attached receipt"
                  className="h-10 px-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs font-medium cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {txAttachError && (
            <p className="sm:col-span-2 lg:col-span-6 text-xs text-rose-400">{txAttachError}</p>
          )}
          {txAttachmentBase64 && (
            <div className="sm:col-span-2 lg:col-span-6 flex items-center gap-2 text-[11px] text-emerald-400">
              <Paperclip className="w-3.5 h-3.5" />
              <span>Attached &amp; compressed: {txAttachmentName || 'receipt.jpg'}</span>
            </div>
          )}
        </form>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No entries recorded in this module yet. Use the form above to log your first record.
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
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filtered.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {tx.date}
                      </td>
                      <td className="py-2.5 px-4 text-xs capitalize text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {tx.category === 'credit_return' ||
                        tx.description.startsWith('Sales Return / Credit Note for ') ? (
                          <span className="inline-block px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                            Credit Note
                          </span>
                        ) : tx.category === 'debit_return' ||
                          tx.description.startsWith('Purchase Return / Debit Note for ') ? (
                          <span className="inline-block px-2 py-0.5 rounded border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 font-semibold text-[11px]">
                            Debit Note
                          </span>
                        ) : tx.category === 'customer_receipt' ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">Receipt</span>
                        ) : tx.category === 'supplier_payment' ? (
                          <span className="text-indigo-700 dark:text-cyan-400 font-medium">Payment</span>
                        ) : (
                          tx.type
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        <div>{tx.partyName}</div>
                        {tx.description && (
                          <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                            {tx.description}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {tx.paymentMode}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(tx.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {tx.attachmentBase64 && (
                            <button
                              type="button"
                              onClick={() => setPreviewTxAttachment(tx)}
                              aria-label="View attached receipt"
                              title="View / Download attached bill"
                              className="p-1.5 rounded text-cyan-500 hover:bg-cyan-500/15 transition-colors cursor-pointer"
                            >
                              <Paperclip className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEditTx(tx)}
                            aria-label="Edit entry"
                            title="Edit voucher"
                            className="p-1.5 rounded text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-cyan-400 hover:bg-indigo-50 dark:hover:bg-cyan-500/15 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTxTarget(tx)}
                            aria-label="Delete entry"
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

        <AttachmentPreviewModal
          attachment={
            previewTxAttachment?.attachmentBase64
              ? {
                  src: previewTxAttachment.attachmentBase64,
                  name: previewTxAttachment.attachmentName,
                  title: `${previewTxAttachment.partyName} — ${previewTxAttachment.date}`,
                  subtitle: `${previewTxAttachment.paymentMode} · ${formatINR(previewTxAttachment.amount)}`,
                }
              : null
          }
          onClose={() => setPreviewTxAttachment(null)}
          onDelete={
            previewTxAttachment
              ? () => {
                  const target = previewTxAttachment;
                  onUpdateTransaction(target.id, {
                    date: target.date,
                    type: target.type,
                    partyName: target.partyName,
                    description: target.description,
                    amount: target.amount,
                    paymentMode: target.paymentMode,
                    category: target.category,
                    attachmentBase64: undefined,
                    attachmentName: undefined,
                  });
                  setPreviewTxAttachment(null);
                }
              : undefined
          }
        />

        {deleteTxTarget && (() => {
          const isCN =
            deleteTxTarget.category === 'credit_return' ||
            deleteTxTarget.description.startsWith('Sales Return / Credit Note for ');
          const isDN =
            deleteTxTarget.category === 'debit_return' ||
            deleteTxTarget.description.startsWith('Purchase Return / Debit Note for ');
          const isPurchase = deleteTxTarget.type === 'purchase';
          const isCustReceipt = deleteTxTarget.category === 'customer_receipt';
          const isSuppPay = deleteTxTarget.category === 'supplier_payment';

          const modalTitle = isCN
            ? 'Delete Credit Note (Sales Return)'
            : isDN
              ? 'Delete Debit Note (Purchase Return)'
              : isPurchase
                ? 'Delete Purchase Bill'
                : isCustReceipt
                  ? 'Delete Customer Receipt'
                  : isSuppPay
                    ? 'Delete Supplier Payment'
                    : `Delete ${deleteTxTarget.type === 'income' ? 'Income' : 'Expense'} Entry`;

          const details: DeleteDetailRow[] = [
            { label: 'Date', value: deleteTxTarget.date, mono: true },
            { label: 'Party / Title', value: deleteTxTarget.partyName },
            { label: 'Particulars', value: deleteTxTarget.description || '—' },
            { label: 'Payment Mode', value: deleteTxTarget.paymentMode },
            { label: 'Amount', value: formatINR(deleteTxTarget.amount), mono: true, highlight: 'emerald' },
          ];

          const warnings: string[] = isCN
            ? [
                'Re-deducts any returned item quantities back out of Stock Inventory.',
                deleteTxTarget.paymentMode === 'Credit'
                  ? `Restores ${formatINR(deleteTxTarget.amount)} back to Customer Udhaar / Receivable.`
                  : `Reverses the ${deleteTxTarget.paymentMode} refund on your Cash/Bank balance.`,
                'Unmarks the linked invoice as returned so reports stay accurate.',
              ]
            : isDN
              ? [
                  'Re-adds any returned item quantities back into Stock Inventory.',
                  deleteTxTarget.paymentMode === 'Credit'
                    ? `Restores ${formatINR(deleteTxTarget.amount)} back to Supplier Payable.`
                    : `Reverses the ${deleteTxTarget.paymentMode} refund on your Cash/Bank balance.`,
                  'Unmarks the linked Purchase Order as returned.',
                ]
              : isPurchase
                ? [
                    'Deducts linked received PO stock back out of Inventory (if linked to a PO).',
                    deleteTxTarget.paymentMode === 'Credit'
                      ? `Reduces Supplier Payable for ${deleteTxTarget.partyName} by ${formatINR(deleteTxTarget.amount)}.`
                      : `Reverses the ${deleteTxTarget.paymentMode} outflow on your live Cash/Bank balance.`,
                  ]
                : isCustReceipt
                  ? [
                      `Restores ${formatINR(deleteTxTarget.amount)} back to ${deleteTxTarget.partyName}'s receivable balance.`,
                      `Adjusts your live ${deleteTxTarget.paymentMode} Cash/Bank balance.`,
                    ]
                  : isSuppPay
                    ? [
                        `Restores ${formatINR(deleteTxTarget.amount)} back to ${deleteTxTarget.partyName}'s payable balance.`,
                        `Adjusts your live ${deleteTxTarget.paymentMode} Cash/Bank balance.`,
                      ]
                    : [
                        `Reverses this ${deleteTxTarget.paymentMode} entry from Cash/Bank balance, Dashboard, P&L, and Balance Sheet.`,
                      ];

          warnings.push('Change syncs immediately to localStorage and connected Firebase Firestore.');

          return (
            <ConfirmDeleteModal
              open
              title={modalTitle}
              subtitle={deleteTxTarget.partyName}
              details={details}
              warnings={warnings}
              confirmLabel="Delete & Reverse"
              onClose={() => setDeleteTxTarget(null)}
              onConfirm={() => {
                onDeleteTransaction(deleteTxTarget.id);
                setDeleteTxTarget(null);
              }}
            />
          );
        })()}
      </div>
    );
  }

  if (tab === NavTabId.StockInventory) {
    const handleAddItem = (e: React.FormEvent) => {
      e.preventDefault();
      if (!itemName.trim()) return;
      onAddInventoryItem({
        sku: sku.trim().toUpperCase() || `SKU-${inventory.length + 101}`,
        name: itemName.trim(),
        unit: itemUnit.trim() || 'Pcs',
        quantity: Number(itemQty) || 0,
        reorderLevel: Number(itemReorder) || 0,
        unitPrice: Number(itemPrice) || 0,
      });
      setSku('');
      setItemName('');
      setItemQty('');
      setItemPrice('');
    };

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Stock &amp; Inventory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Items at or below their reorder level automatically trigger Dashboard Low Stock Alerts.
          </p>
        </div>

        <form
          onSubmit={handleAddItem}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              SKU
            </label>
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="SKU-101"
              className={`${FIELD_CLASS} font-mono uppercase`}
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Item Name
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Product or material name"
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Qty ({itemUnit})
            </label>
            <input
              type="number"
              required
              min="0"
              value={itemQty}
              onChange={(e) => setItemQty(e.target.value)}
              placeholder="0"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Reorder Alert &le;
            </label>
            <input
              type="number"
              min="0"
              value={itemReorder}
              onChange={(e) => setItemReorder(e.target.value)}
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <button
              type="submit"
              className="w-full h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Stock</span>
            </button>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Unit
            </label>
            <input
              type="text"
              value={itemUnit}
              onChange={(e) => setItemUnit(e.target.value)}
              placeholder="Pcs, Kg, Box"
              className={FIELD_CLASS}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Unit Rate (INR)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              placeholder="0.00"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>
        </form>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {inventory.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No inventory items added yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-4">Item Name</th>
                    <th className="py-2.5 px-4 text-right">Stock Qty</th>
                    <th className="py-2.5 px-4 text-right">Reorder Level</th>
                    <th className="py-2.5 px-4 text-right">Unit Rate</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {inventory.map((item) => {
                    const isLow = item.quantity <= item.reorderLevel;
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {item.sku}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {item.name}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {item.reorderLevel}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(item.unitPrice)}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium">
                          <span
                            className={
                              isLow
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {isLow ? 'Low Stock' : 'In Stock'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteStockTarget(item)}
                            aria-label="Delete item"
                            className="p-1.5 rounded text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {deleteStockTarget && (
          <ConfirmDeleteModal
            open
            title="Delete Stock Item"
            subtitle={deleteStockTarget.name}
            details={[
              { label: 'SKU', value: deleteStockTarget.sku, mono: true },
              { label: 'Current Stock', value: `${deleteStockTarget.quantity} ${deleteStockTarget.unit}`, mono: true },
              { label: 'Unit Rate', value: formatINR(deleteStockTarget.unitPrice), mono: true, highlight: 'emerald' },
            ]}
            warnings={[
              'Removes this item from Stock Master, localStorage, and connected Firebase Firestore.',
            ]}
            confirmLabel="Delete Item"
            onClose={() => setDeleteStockTarget(null)}
            onConfirm={() => {
              onDeleteInventoryItem(deleteStockTarget.id);
              setDeleteStockTarget(null);
            }}
          />
        )}
      </div>
    );
  }

  if (tab === NavTabId.CustomersOrders) {
    return (
      <CustomersOrdersPanel
        profile={profile}
        customers={customers}
        transactions={transactions}
        receipts={receipts}
        partyTransfers={partyTransfers}
        onAddCustomer={onAddCustomer}
        onUpdateCustomer={onUpdateCustomer}
        onDeleteCustomer={onDeleteCustomer}
        onRecordCustomerPayment={onRecordCustomerPayment}
        onAddCustomerNote={onAddCustomerNote}
        onOpenScanner={onOpenScanner}
      />
    );
  }

  if (tab === NavTabId.StaffWages) {
    const resetStaffForm = () => {
      setEditingStaffId(null);
      setStaffName('');
      setStaffRole('');
      setStaffPhone('');
      setStaffWage('');
      setStaffStatus('Active');
    };

    const handleAddStaff = (e: React.FormEvent) => {
      e.preventDefault();
      if (!staffName.trim()) return;
      const payload: Omit<StaffRecord, 'id' | 'createdAt'> = {
        name: staffName.trim(),
        role: staffRole.trim() || 'Staff',
        phone: staffPhone.trim(),
        monthlyWage: Number(staffWage) || 0,
        status: staffStatus,
      };
      if (editingStaffId) {
        onUpdateStaff(editingStaffId, payload);
      } else {
        onAddStaff(payload);
      }
      resetStaffForm();
    };

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Staff &amp; Wages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track team roles and monthly wage obligations.
          </p>
        </div>

        <form
          onSubmit={handleAddStaff}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Staff Name
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Full name"
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Role
            </label>
            <input
              type="text"
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value)}
              placeholder="Store Helper, Billing..."
              className={FIELD_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Phone
            </label>
            <input
              type="tel"
              value={staffPhone}
              onChange={(e) => setStaffPhone(e.target.value)}
              placeholder="+91..."
              className={`${FIELD_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Monthly Wage (INR)
            </label>
            <input
              type="number"
              min="0"
              value={staffWage}
              onChange={(e) => setStaffWage(e.target.value)}
              placeholder="15000"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Status
            </label>
            <select
              value={staffStatus}
              onChange={(e) => setStaffStatus(e.target.value as 'Active' | 'On Leave')}
              className={FIELD_CLASS}
            >
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
            </select>
          </div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-5 justify-end">
            {editingStaffId && (
              <button
                type="button"
                onClick={resetStaffForm}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="submit"
              className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{editingStaffId ? 'Save Changes' : 'Add Staff'}</span>
            </button>
          </div>
        </form>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {staff.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No staff records added yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Phone</th>
                    <th className="py-2.5 px-4 text-right">Monthly Wage</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {staff.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {m.name}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {m.role}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {m.phone || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(m.monthlyWage)}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {m.status}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaffId(m.id);
                            setStaffName(m.name);
                            setStaffRole(m.role);
                            setStaffPhone(m.phone);
                            setStaffWage(String(m.monthlyWage));
                            setStaffStatus(m.status);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          aria-label="Edit staff member"
                          className="p-1.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-cyan-400 hover:bg-indigo-50 dark:hover:bg-cyan-500/15 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (tab === NavTabId.Reports) {
    return (
      <ReportsDashboardView
        profile={profile}
        transactions={transactions}
        inventory={inventory}
        customers={customers}
        staff={staff}
        deletedInvoices={deletedInvoices}
        partyTransfers={partyTransfers}
        bankAccounts={bankAccounts}
        bankEntries={bankEntries}
        receipts={receipts}
      />
    );
  }

  // Google Sheet Sync & Local Backup View
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
          Google Sheet Sync &amp; Backups
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Download spreadsheet-ready CSV files or full JSON backups while Google Sheets OAuth is prepared for Phase 2.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Local Backup Export
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Download your Business Profile, Signature, Inventory, and Ledger as JSON.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `business-backup-${getTodayDateString()}.json`,
                exportFullBackupJson(),
                'application/json;charset=utf-8;'
              )
            }
            className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download Full JSON Backup</span>
          </button>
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
            className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>Export Ledger CSV for Google Sheets</span>
          </button>
        </div>
      </div>
    </div>
  );
};
