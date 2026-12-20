import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  MessageCircle,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { formatINR } from '../services/storageService';
import { BusinessProfile, SalesReceipt } from '../types/erp';
import { computeGstBreakdown } from '../utils/gstUtils';

interface ReceiptModalProps {
  receipt: SalesReceipt | null;
  profile: BusinessProfile;
  isDraftPreview?: boolean;
  documentLabel?: string;
  onDeleteReceipt?: (receipt: SalesReceipt) => void;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  profile,
  isDraftPreview = false,
  documentLabel,
  onDeleteReceipt,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [showPrinterHelp, setShowPrinterHelp] = useState(false);

  if (!receipt) return null;

  const brandName = profile.businessName.trim() || 'MOHIT';
  const upiId = profile.upiId.trim();
  const upiUri = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(brandName)}&am=${receipt.grandTotal.toFixed(2)}&cu=INR`
    : '';

  const showGstSection = receipt.showGstDetails !== false;
  const firmGstin = showGstSection ? profile.gstNumber.trim() : '';
  const customerGstin = showGstSection ? receipt.partyGstin?.trim() || '' : '';
  const hasHsnColumn = showGstSection && receipt.items.some((i) => Boolean(i.hsnCode?.trim()));
  const hasGstPercentColumn =
    showGstSection && receipt.items.some((i) => (i.gstPercent || 0) > 0);
  const showGstTotals = showGstSection && receipt.gstTotal > 0;
  const gstBreak = computeGstBreakdown({
    businessState: profile.state,
    partyState: receipt.partyState,
    gstTotal: receipt.gstTotal,
    enabled: showGstTotals,
  });

  const receiptText = [
    `*${brandName}*${documentLabel ? ` — ${documentLabel}` : ''}`,
    firmGstin ? `GST No: ${firmGstin}` : '',
    `${documentLabel ? `${documentLabel} No` : 'Bill No'}: ${receipt.invoiceNumber}`,
    `Date: ${receipt.date} ${receipt.time}`,
    `Customer: ${receipt.partyName}`,
    receipt.partyState ? `State: ${receipt.partyState}` : '',
    customerGstin ? `Customer GST: ${customerGstin}` : '',
    documentLabel ? '' : `Payment: ${receipt.paymentMode}`,
    '',
    ...receipt.items.map((item, idx) => {
      const base = item.unitPrice * item.quantity;
      const effGst = showGstSection ? item.gstPercent || 0 : 0;
      const lineTotal = base + (base * effGst) / 100;
      const hsnLabel = showGstSection && item.hsnCode ? ` [HSN: ${item.hsnCode}]` : '';
      const gstLabel = effGst > 0 ? ` (+${effGst}% GST)` : '';
      return `${idx + 1}. ${item.name}${hsnLabel} — ${item.quantity} ${item.unit} × ${formatINR(item.unitPrice)}${gstLabel} = ${formatINR(lineTotal)}`;
    }),
    '',
    ...(showGstTotals
      ? [
          `Subtotal: ${formatINR(receipt.subtotal)}`,
          ...(gstBreak.mode === 'igst'
            ? [`IGST: ${formatINR(gstBreak.igstAmount)}`]
            : [
                `CGST: ${formatINR(gstBreak.cgstAmount)}`,
                `SGST: ${formatINR(gstBreak.sgstAmount)}`,
              ]),
        ]
      : []),
    `*Total Amount: ${formatINR(receipt.grandTotal)}*`,
    upiId ? `UPI ID: ${upiId}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const customerSignatureLabel =
    receipt.partyName && receipt.partyName !== 'Walk-in Cash Customer'
      ? `${receipt.partyName} Signature`
      : 'Customer Signature';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl max-h-[94vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="receipt-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              {documentLabel
                ? `${documentLabel} A6 Preview — ${receipt.invoiceNumber}`
                : isDraftPreview
                  ? 'A6 Print Preview (Draft)'
                  : `A6 Print Preview — ${receipt.invoiceNumber}`}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Formatted for A6 Portrait Paper (105 × 148 mm)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close A6 print preview"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* A6 Proportioned Paper Preview Area */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-100 dark:bg-[#0b0f17]">
          <div
            id="pos-printable-receipt"
            className="bg-white text-slate-900 border border-slate-300 rounded-md p-4 sm:p-5 space-y-3.5 w-full max-w-[397px] mx-auto shadow-md text-[11px] leading-snug"
          >
            {/* Firm Header */}
            <div className="border-b border-slate-300 pb-2.5 flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <h3 className="font-display text-base font-bold text-slate-900 leading-tight">
                  {brandName}
                </h3>
                {profile.address.trim() && (
                  <p className="text-[10px] text-slate-600">{profile.address}</p>
                )}
                {(profile.state.trim() || profile.phone.trim()) && (
                  <p className="text-[10px] text-slate-600">
                    {profile.state.trim() ? profile.state : ''}
                    {profile.state.trim() && profile.phone.trim() ? ' · ' : ''}
                    {profile.phone.trim() ? `Ph: ${profile.phone}` : ''}
                  </p>
                )}
                {firmGstin && (
                  <p className="text-[10px] font-mono font-semibold text-slate-800">
                    GST No: {firmGstin}
                  </p>
                )}
              </div>

              <div className="text-right text-[10px] space-y-0.5 shrink-0">
                {documentLabel && (
                  <p className="font-mono font-bold uppercase text-indigo-700">{documentLabel}</p>
                )}
                <p className="font-mono font-semibold text-slate-900">{receipt.invoiceNumber}</p>
                <p className="font-mono text-slate-600 tabular-nums">
                  {receipt.date} · {receipt.time}
                </p>
                {!documentLabel && (
                  <p className="font-medium text-slate-700">{receipt.paymentMode}</p>
                )}
              </div>
            </div>

            {/* Customer Firm / Party */}
            <div className="bg-slate-50 border border-slate-200 rounded px-2.5 py-2 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
              <div>
                <span className="text-slate-500">Customer: </span>
                <span className="font-semibold text-slate-900">{receipt.partyName}</span>
                {receipt.partyState && (
                  <span className="text-[9.5px] text-slate-500 ml-1.5">
                    ({receipt.partyState})
                  </span>
                )}
              </div>
              {customerGstin && (
                <div className="font-mono text-[10px] text-slate-700">
                  GST No: {customerGstin}
                </div>
              )}
            </div>

            {/* Items Table (Shows HSN & GST % columns ONLY if filled/enabled) */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[10.5px]">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-1.5 pr-1.5 font-semibold">Item</th>
                    {hasHsnColumn && <th className="py-1.5 px-1 font-semibold">HSN</th>}
                    <th className="py-1.5 px-1 text-right font-semibold">Qty</th>
                    <th className="py-1.5 px-1 font-semibold">Unit</th>
                    <th className="py-1.5 px-1 text-right font-semibold">Rate</th>
                    {hasGstPercentColumn && (
                      <th className="py-1.5 px-1 text-right font-semibold">GST%</th>
                    )}
                    <th className="py-1.5 pl-1.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {receipt.items.map((item) => {
                    const base = item.unitPrice * item.quantity;
                    const effGst = showGstSection ? item.gstPercent || 0 : 0;
                    const lineTotal = base + (base * effGst) / 100;
                    return (
                      <tr key={item.itemId}>
                        <td className="py-1.5 pr-1.5 font-medium text-slate-900">{item.name}</td>
                        {hasHsnColumn && (
                          <td className="py-1.5 px-1 font-mono text-[9.5px] text-slate-600">
                            {item.hsnCode || '—'}
                          </td>
                        )}
                        <td className="py-1.5 px-1 text-right font-mono tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="py-1.5 px-1 text-slate-700">{item.unit}</td>
                        <td className="py-1.5 px-1 text-right font-mono tabular-nums">
                          {formatINR(item.unitPrice)}
                        </td>
                        {hasGstPercentColumn && (
                          <td className="py-1.5 px-1 text-right font-mono tabular-nums">
                            {effGst}%
                          </td>
                        )}
                        <td className="py-1.5 pl-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatINR(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Total Amount */}
            <div className="border-t border-slate-300 pt-2 space-y-1 text-[10.5px]">
              {showGstTotals && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatINR(receipt.subtotal)}</span>
                  </div>
                  {gstBreak.mode === 'igst' ? (
                    <div className="flex justify-between text-slate-600">
                      <span>IGST (Inter-State)</span>
                      <span className="font-mono tabular-nums">{formatINR(gstBreak.igstAmount)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>CGST (Intra-State)</span>
                        <span className="font-mono tabular-nums">{formatINR(gstBreak.cgstAmount)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>SGST (Intra-State)</span>
                        <span className="font-mono tabular-nums">{formatINR(gstBreak.sgstAmount)}</span>
                      </div>
                    </>
                  )}
                </>
              )}
              <div className="flex justify-between text-xs font-bold text-slate-900 pt-0.5">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums">{formatINR(receipt.grandTotal)}</span>
              </div>
            </div>

            {/* Optional Bank / UPI QR (Shown only when configured) */}
            {(profile.bankName.trim() || upiUri) && (
              <div className="print-keep-together border-t border-slate-200 pt-2.5 flex items-center justify-between gap-3 text-[9.5px] text-slate-600">
                {profile.bankName.trim() ? (
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-slate-800">{profile.bankName}</p>
                    {profile.accountNumber.trim() && (
                      <p className="font-mono">A/C: {profile.accountNumber}</p>
                    )}
                    {profile.ifscCode.trim() && (
                      <p className="font-mono">IFSC: {profile.ifscCode}</p>
                    )}
                  </div>
                ) : (
                  <div />
                )}

                {upiUri && (
                  <div className="text-center shrink-0">
                    <div className="p-1 border border-slate-200 rounded bg-white inline-block">
                      <QRCodeSVG value={upiUri} size={56} level="M" />
                    </div>
                    <p className="font-mono text-[8.5px] text-slate-600 mt-0.5">{upiId}</p>
                  </div>
                )}
              </div>
            )}

            {/* Dual Signature Blocks: Left = Customer Signature, Right = Owner Signature */}
            <div className="print-keep-together border-t border-slate-300 pt-3 grid grid-cols-2 gap-4 items-end text-[10px]">
              <div className="flex flex-col items-start">
                <div className="h-12 w-full border border-dashed border-slate-300 rounded-sm bg-slate-50/50 mb-1" />
                <div className="border-t border-slate-500 pt-1 w-full">
                  <p className="font-semibold text-slate-900 truncate">
                    {customerSignatureLabel}
                  </p>
                  <p className="text-[8.5px] text-slate-500">Receiver&apos;s Signature</p>
                </div>
              </div>

              <div className="flex flex-col items-end text-right">
                <div className="h-12 w-full flex items-end justify-end pb-1">
                  {profile.ownerSignatureBase64 ? (
                    <img
                      src={profile.ownerSignatureBase64}
                      alt="Owner Signature"
                      referrerPolicy="no-referrer"
                      className="max-h-11 max-w-[130px] object-contain"
                    />
                  ) : (
                    <span className="text-[8.5px] italic text-slate-400">
                      Sign in Settings to auto-print
                    </span>
                  )}
                </div>
                <div className="border-t border-slate-500 pt-1 w-full">
                  <p className="font-semibold text-slate-900">Owner Signature</p>
                  <p className="text-[8.5px] text-slate-500 truncate">
                    Authorised Signatory · {brandName}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Printer Troubleshooter + Footer Actions */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shrink-0">
          {showPrinterHelp && (
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] text-xs space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-amber-300">
                Printer Connection &amp; A6 Setup Guide:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300 text-[11.5px]">
                <li>
                  Make sure your printer is powered ON and connected via USB, Bluetooth, or same
                  Wi-Fi network.
                </li>
                <li>
                  In the system print dialog, choose your printer and set{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Paper Size: A6 (105 × 148 mm)
                  </span>
                  .
                </li>
                <li>
                  No printer connected right now? Pick{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Save as PDF
                  </span>{' '}
                  as the destination to save or share the A6 bill digitally.
                </li>
              </ol>
            </div>
          )}

          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print / Connect Printer</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPrinterHelp((prev) => !prev)}
                className="h-11 px-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Printer connect fail ho raha hai kya?</span>
                <span className="sm:hidden">Printer Help</span>
                {showPrinterHelp ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleCopy}
                className="h-11 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              {onDeleteReceipt && !isDraftPreview && !documentLabel && (
                <button
                  type="button"
                  onClick={() => onDeleteReceipt(receipt)}
                  className="h-11 px-3.5 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-11 px-5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isDraftPreview ? 'Close Preview' : 'New Bill / Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
