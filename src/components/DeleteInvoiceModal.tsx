import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { formatINR } from '../services/storageService';
import { SalesReceipt } from '../types/erp';

interface DeleteInvoiceModalProps {
  receipt: SalesReceipt | null;
  onCancel: () => void;
  onConfirmDelete: (receipt: SalesReceipt, reason: string) => void;
}

export const DeleteInvoiceModal: React.FC<DeleteInvoiceModalProps> = ({
  receipt,
  onCancel,
  onConfirmDelete,
}) => {
  const [reason, setReason] = useState('');

  if (!receipt) return null;

  const isCredit = receipt.paymentMode === 'Credit';
  const stockCount = receipt.items.filter((i) => !i.itemId.startsWith('custom_')).length;
  const totalQty = receipt.items
    .filter((i) => !i.itemId.startsWith('custom_'))
    .reduce((sum, i) => sum + (i.quantity || 0), 0);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmDelete(receipt, reason.trim());
    setReason('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-invoice-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/80 dark:bg-black/85 backdrop-blur-[2px]"
      onClick={() => {
        setReason('');
        onCancel();
      }}
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-500/40 rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-rose-50/70 dark:bg-rose-500/10">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/40 flex items-center justify-center text-rose-700 dark:text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="delete-invoice-title"
                className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
              >
                Delete Invoice?
              </h2>
              <p className="text-[11.5px] text-rose-700 dark:text-rose-300 mt-0.5">
                This will safely reverse its stock and accounting entries.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReason('');
              onCancel();
            }}
            aria-label="Cancel delete invoice"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Invoice No.</span>
              <span className="font-mono font-bold text-indigo-700 dark:text-cyan-400">
                {receipt.invoiceNumber}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Party / Customer</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                {receipt.partyName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Date &amp; Mode</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {receipt.date} · {receipt.paymentMode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300 font-medium">Total Amount</span>
              <span className="font-mono text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {formatINR(receipt.grandTotal)}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3 text-[11.5px] text-amber-900 dark:text-amber-200 space-y-1.5">
            <p className="font-semibold">Automatic reversals that will happen:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>
                {receipt.isReturned
                  ? 'Stock was already restored when this invoice was returned (no double-restock).'
                  : stockCount > 0
                    ? `Restore ${totalQty} unit(s) across ${stockCount} stock item(s) back to Inventory.`
                    : 'Custom/non-stock items only (no stock adjustment needed).'}
              </li>
              <li>
                {isCredit
                  ? `Reduce ${receipt.partyName}'s Udhaar / Receivable balance by ${formatINR(receipt.grandTotal)}.`
                  : `Remove linked ${receipt.paymentMode} receipt entry from Cash/Bank passbook and Ledger.`}
              </li>
              <li>
                Save a compact entry in <strong>Deleted Invoices</strong> log (excluded from Sales, P&amp;L &amp; Balance Sheet).
              </li>
            </ul>
          </div>

          <div>
            <label
              htmlFor="delete-invoice-reason"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              Reason / Note (Optional)
            </label>
            <input
              id="delete-invoice-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Duplicate bill, wrong rate, customer cancelled"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setReason('');
                onCancel();
              }}
              className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Confirm Delete</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
