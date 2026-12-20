import React, { useMemo, useState } from 'react';
import { Image as ImageIcon, ScanLine, X } from 'lucide-react';
import { formatINR } from '../services/storageService';
import { LedgerTransaction, PartyTransfer, SalesReceipt } from '../types/erp';
import { ScanHint } from '../types/scan';
import { buildPartyLedger, formatShortTimestamp } from '../utils/bankLedger';

interface PartyLedgerModalProps {
  open: boolean;
  partyName: string;
  partyType: 'customer' | 'supplier';
  currentBalance: number;
  transactions: LedgerTransaction[];
  receipts: SalesReceipt[];
  partyTransfers: PartyTransfer[];
  onClose: () => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

export const PartyLedgerModal: React.FC<PartyLedgerModalProps> = ({
  open,
  partyName,
  partyType,
  currentBalance,
  transactions,
  receipts,
  partyTransfers,
  onClose,
  onOpenScanner,
}) => {
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);

  const rows = useMemo(
    () =>
      buildPartyLedger({
        partyName,
        partyType,
        currentBalance,
        transactions,
        receipts,
        partyTransfers,
      }),
    [partyName, partyType, currentBalance, transactions, receipts, partyTransfers]
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          debit: acc.debit + r.debit,
          credit: acc.credit + r.credit,
        }),
        { debit: 0, credit: 0 }
      ),
    [rows]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${partyName} Ledger`}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              {partyName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {partyType === 'customer' ? 'Customer Ledger (Receivable)' : 'Supplier Ledger (Payable)'}{' '}
              · Live Closing Balance:{' '}
              <span
                className={`font-mono font-bold ${
                  partyType === 'customer'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatINR(currentBalance)}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenScanner && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanner(partyType === 'customer' ? 'sale_invoice' : 'purchase');
                }}
                className="h-9 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ScanLine className="w-3.5 h-3.5" />
                <span>Scan Document</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ledger"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] text-xs shrink-0">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">
              {partyType === 'customer' ? 'Total Billed (Dr)' : 'Total Paid / Adjusted (Dr)'}
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatINR(totals.debit)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">
              {partyType === 'customer' ? 'Total Received / Adjusted (Cr)' : 'Total Credit Bills (Cr)'}
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatINR(totals.credit)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-slate-500 dark:text-slate-400 block">Closing Balance</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                partyType === 'customer'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatINR(currentBalance)}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {rows.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No vouchers or To (Transfer) entries found for {partyName} yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Voucher</th>
                  <th className="py-2.5 px-4">Particulars</th>
                  <th className="py-2.5 px-4 text-right">Debit</th>
                  <th className="py-2.5 px-4 text-right">Credit</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                  <th className="py-2.5 px-3 text-center">Doc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                          row.voucherType === 'To (Transfer)'
                            ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.voucherType}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {row.title}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {row.details}
                        {row.updatedAt && (
                          <span className="ml-2 text-cyan-600 dark:text-cyan-400">
                            · Edited {formatShortTimestamp(row.updatedAt)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {row.debit > 0 ? formatINR(row.debit) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {row.credit > 0 ? formatINR(row.credit) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-cyan-300 whitespace-nowrap">
                      {formatINR(row.runningBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {row.attachmentBase64 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImg({
                              src: row.attachmentBase64!,
                              title: row.attachmentName || row.title,
                            })
                          }
                          title="View scanned document"
                          className="p-1 rounded text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                        >
                          <ImageIcon className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {previewImg && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full bg-white dark:bg-[#111827] border border-slate-700 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {previewImg.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImg.src}
              alt={previewImg.title}
              className="w-full max-h-[70vh] object-contain rounded-lg border border-slate-800 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
