import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import { InventoryItem, PartyRecord } from '../types/erp';
import {
  ScannedDocumentPayload,
  ScannedDocumentType,
  ScannedLineItem,
  ScanHint,
} from '../types/scan';
import { createScanThumbnail, runFreeClientOcr } from '../utils/clientOcr';

interface DocumentScannerModalProps {
  open: boolean;
  hint?: ScanHint;
  businessName: string;
  customers: PartyRecord[];
  knownSuppliers: string[];
  inventory: InventoryItem[];
  onClose: () => void;
  onConfirm: (payload: ScannedDocumentPayload) => { ok: boolean; message?: string; error?: string };
}

const DOC_TYPE_OPTIONS: { value: ScannedDocumentType; label: string }[] = [
  { value: 'sale_invoice', label: 'Sales Invoice (with Items & A6 Print)' },
  { value: 'sale', label: 'Sales Voucher (Quick Ledger Entry)' },
  { value: 'purchase', label: 'Purchase Voucher (Supplier Bill)' },
  { value: 'purchase_order', label: 'Purchase Order (Supplier PO)' },
  { value: 'expense', label: 'Expense Voucher (Rent / Fuel / Misc)' },
  { value: 'income', label: 'Income Voucher (Other Income)' },
  { value: 'bank_deposit', label: 'Bank Money In (Deposit / UPI In)' },
  { value: 'bank_withdrawal', label: 'Bank Money Out (Withdrawal / Payment)' },
  { value: 'party_transfer', label: 'To (Transfer) — Customer → Supplier' },
  { value: 'quotation', label: 'Quotation / Estimate' },
  { value: 'customer', label: 'Customer Record (Visiting Card)' },
  { value: 'crm_lead', label: 'CRM Lead / Inquiry' },
];

const FIELD_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 transition-colors';

function compressImageToBase64(
  file: File
): Promise<{ dataBase64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.includes(',') ? dataUrl.split(',').pop() || '' : dataUrl;
        resolve({ dataBase64: base64, mimeType: 'application/pdf', previewUrl: '' });
      };
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const fallbackBase64 = rawUrl.includes(',') ? rawUrl.split(',').pop() || '' : rawUrl;
          resolve({
            dataBase64: fallbackBase64,
            mimeType: file.type || 'image/jpeg',
            previewUrl: rawUrl,
          });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64 = compressedUrl.split(',').pop() || '';
        resolve({
          dataBase64: base64,
          mimeType: 'image/jpeg',
          previewUrl: compressedUrl,
        });
      };
      img.onerror = () => reject(new Error('Unsupported or unreadable image file.'));
      img.src = rawUrl;
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function getHintLabel(hint: ScanHint): string {
  if (hint === 'auto') return 'Any Bill, Slip, Voucher, Card or Transfer';
  return DOC_TYPE_OPTIONS.find((o) => o.value === hint)?.label || 'Document';
}

export const DocumentScannerModal: React.FC<DocumentScannerModalProps> = ({
  open,
  hint = 'auto',
  businessName,
  customers,
  knownSuppliers,
  inventory,
  onClose,
  onConfirm,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<'pick' | 'scanning' | 'review'>('pick');
  const [scanMode, setScanMode] = useState<'smart' | 'offline_ocr'>('smart');
  const [scanStatusLabel, setScanStatusLabel] = useState('Reading document & matching party…');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [thumbnailBase64, setThumbnailBase64] = useState<string | undefined>(undefined);
  const [fileName, setFileName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Editable review state
  const [docType, setDocType] = useState<ScannedDocumentType>(hint === 'auto' ? 'purchase' : hint);
  const [confidence, setConfidence] = useState<'high' | 'medium' | 'low'>('medium');
  const [date, setDate] = useState<string>(getTodayDateString());
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [reference, setReference] = useState('');
  const [partyName, setPartyName] = useState('');
  const [toSupplierName, setToSupplierName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyCity, setPartyCity] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>('Cash');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<ScannedLineItem[]>([]);
  const [summary, setSummary] = useState('');
  const [autoCreateParty, setAutoCreateParty] = useState(true);

  useEffect(() => {
    if (open) {
      setStep('pick');
      setPreviewUrl('');
      setThumbnailBase64(undefined);
      setFileName('');
      setErrorMsg(null);
      setDocType(hint === 'auto' ? 'purchase' : hint);
      setAutoCreateParty(true);
      setScanStatusLabel('Reading document & matching party…');
    }
  }, [open, hint]);

  const matchedCustomer = useMemo(() => {
    const clean = partyName.trim().toLowerCase();
    if (!clean) return undefined;
    return (
      customers.find((c) => c.name.trim().toLowerCase() === clean) ||
      customers.find(
        (c) =>
          c.name.trim().toLowerCase().includes(clean) ||
          clean.includes(c.name.trim().toLowerCase())
      )
    );
  }, [customers, partyName]);

  const matchedSupplier = useMemo(() => {
    const target = (docType === 'party_transfer' ? toSupplierName : partyName).trim().toLowerCase();
    if (!target) return undefined;
    return knownSuppliers.find((s) => s.trim().toLowerCase() === target);
  }, [docType, knownSuppliers, partyName, toSupplierName]);

  const isCustomerOrientedType =
    docType === 'sale_invoice' ||
    docType === 'sale' ||
    docType === 'party_transfer' ||
    docType === 'quotation' ||
    docType === 'customer' ||
    docType === 'crm_lead';

  const itemsTotal = useMemo(
    () =>
      items.reduce((sum, it) => {
        const sub = (Number(it.quantity) || 0) * (Number(it.rate) || 0);
        const gst = (sub * (Number(it.gstPercent) || 0)) / 100;
        return sum + sub + gst;
      }, 0),
    [items]
  );

  const showItemsSection =
    items.length > 0 ||
    docType === 'sale_invoice' ||
    docType === 'purchase_order' ||
    docType === 'quotation';

  if (!open) return null;

  const applyExtractedFields = (r: Record<string, unknown>) => {
    const detectedType = (typeof r.documentType === 'string'
      ? r.documentType
      : hint === 'auto'
        ? 'purchase'
        : hint) as ScannedDocumentType;
    const validType = DOC_TYPE_OPTIONS.some((o) => o.value === detectedType)
      ? detectedType
      : hint === 'auto'
        ? 'purchase'
        : hint;

    setDocType(validType);
    setConfidence(
      r.confidence === 'high' || r.confidence === 'low' ? r.confidence : 'medium'
    );
    setDate(
      typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
        ? r.date
        : getTodayDateString()
    );
    setInvoiceNumber(typeof r.invoiceNumber === 'string' ? r.invoiceNumber : '');
    setReference(typeof r.reference === 'string' ? r.reference : '');
    setPartyName(typeof r.partyName === 'string' ? r.partyName : '');
    setToSupplierName(typeof r.toSupplierName === 'string' ? r.toSupplierName : '');
    setPartyPhone(typeof r.partyPhone === 'string' ? r.partyPhone : '');
    setPartyGstin(typeof r.partyGstin === 'string' ? r.partyGstin.toUpperCase() : '');
    setPartyCity(typeof r.partyCity === 'string' ? r.partyCity : '');
    const pm = r.paymentMode;
    setPaymentMode(
      pm === 'Cash' || pm === 'UPI' || pm === 'Bank Transfer' || pm === 'Credit'
        ? pm
        : validType === 'bank_deposit' || validType === 'bank_withdrawal' || validType === 'party_transfer'
          ? 'Bank Transfer'
          : 'Cash'
    );
    const parsedAmount = Number(r.amount);
    setAmount(Number.isFinite(parsedAmount) && parsedAmount > 0 ? String(parsedAmount) : '');
    setDescription(typeof r.description === 'string' ? r.description : '');
    setSummary(typeof r.summary === 'string' ? r.summary : '');

    const rawItems = Array.isArray(r.items) ? r.items : [];
    const mappedItems: ScannedLineItem[] = rawItems
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        name: typeof it.name === 'string' ? it.name.trim() : '',
        quantity: Math.max(0.01, Number(it.quantity) || 1),
        unit: typeof it.unit === 'string' && it.unit.trim() ? it.unit.trim() : 'Pcs',
        rate: Math.max(0, Number(it.rate) || 0),
        gstPercent: Math.max(0, Number(it.gstPercent) || 0),
        hsnCode: typeof it.hsnCode === 'string' && it.hsnCode.trim() ? it.hsnCode.trim() : undefined,
      }))
      .filter((it) => it.name);
    setItems(mappedItems);
    setStep('review');
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setFileName(file.name);
    setScanStatusLabel('Preparing document image…');
    setStep('scanning');

    try {
      const [prepared, thumb] = await Promise.all([
        compressImageToBase64(file),
        createScanThumbnail(file),
      ]);
      setPreviewUrl(prepared.previewUrl);
      setThumbnailBase64(thumb);

      const fallbackToOfflineOcr = async (reason?: string) => {
        if (prepared.mimeType === 'application/pdf' || !prepared.previewUrl) {
          setErrorMsg(
            reason ||
              'Offline OCR supports images (JPG/PNG). You can fill the fields manually and keep the PDF attached.'
          );
          setDocType(hint === 'auto' ? 'purchase' : hint);
          setDate(getTodayDateString());
          setSummary(reason || 'Please verify and enter the fields from this PDF.');
          setStep('review');
          return;
        }
        try {
          setScanStatusLabel('Running free client-side OCR (0%)…');
          const ocrResult = await runFreeClientOcr({
            imageDataUrl: prepared.previewUrl,
            hint,
            businessName,
            knownCustomers: customers.map((c) => c.name),
            knownSuppliers,
            onProgress: (pct) => setScanStatusLabel(`Running free client-side OCR (${pct}%)…`),
          });
          applyExtractedFields(ocrResult as unknown as Record<string, unknown>);
        } catch {
          setDocType(hint === 'auto' ? 'purchase' : hint);
          setDate(getTodayDateString());
          setSummary('Manual review mode — image is attached. Enter Party Name and Amount below.');
          setStep('review');
        }
      };

      if (scanMode === 'offline_ocr') {
        await fallbackToOfflineOcr();
        return;
      }

      setScanStatusLabel('Reading document & matching party…');
      try {
        const response = await fetch('/api/scan-document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataBase64: prepared.dataBase64,
            mimeType: prepared.mimeType,
            hint,
            businessName,
            knownCustomers: customers.map((c) => c.name),
            knownSuppliers,
            knownItems: inventory.map((i) => i.name),
          }),
        });

        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
          result?: Record<string, unknown>;
        };

        if (!response.ok || !data.result) {
          await fallbackToOfflineOcr(
            data.error ? `${data.error} Switched to free offline OCR.` : undefined
          );
          return;
        }

        applyExtractedFields(data.result);
      } catch {
        await fallbackToOfflineOcr('Network unavailable. Switched to free offline OCR.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to scan document.');
      setStep('pick');
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const updateItemRow = (index: number, patch: Partial<ScannedLineItem>) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanParty = partyName.trim();
    if (!cleanParty && docType !== 'bank_deposit' && docType !== 'bank_withdrawal') {
      setErrorMsg('Please enter the Party Name before saving.');
      return;
    }
    if (docType === 'party_transfer' && !toSupplierName.trim()) {
      setErrorMsg('Please enter the Supplier Name receiving this transfer.');
      return;
    }

    const numericAmount =
      docType === 'customer'
        ? Number(amount) || 0
        : Number(amount) || (items.length > 0 ? Number(itemsTotal.toFixed(2)) : 0);

    if (docType !== 'customer' && docType !== 'crm_lead' && numericAmount <= 0) {
      setErrorMsg('Please enter a valid Amount greater than 0.');
      return;
    }

    const res = onConfirm({
      documentType: docType,
      confidence,
      date: date || getTodayDateString(),
      invoiceNumber: invoiceNumber.trim(),
      reference: reference.trim(),
      partyName: cleanParty || 'Bank Entry',
      toSupplierName: toSupplierName.trim(),
      partyPhone: partyPhone.trim(),
      partyGstin: partyGstin.trim().toUpperCase(),
      partyCity: partyCity.trim(),
      paymentMode,
      amount: Number(numericAmount.toFixed(2)),
      description: description.trim(),
      items: items.filter((it) => it.name.trim() && it.quantity > 0),
      summary: summary.trim(),
      autoCreateParty,
      attachmentBase64: thumbnailBase64,
      attachmentName: fileName || undefined,
    });

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save entry.');
      return;
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan Document & Auto-Enter Party"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 truncate">
                Scan Document &amp; Auto Party Entry
              </h2>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                {getHintLabel(hint)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileInput}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          onChange={handleFileInput}
          className="hidden"
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-4 rounded-lg border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'pick' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                  dragActive
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17]'
                }`}
              >
                <div className="w-14 h-14 mx-auto rounded-full bg-indigo-500/10 dark:bg-cyan-500/10 border border-indigo-200 dark:border-cyan-500/30 flex items-center justify-center mb-4">
                  <ScanLine className="w-7 h-7 text-indigo-600 dark:text-cyan-400" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Snap or upload any bill, voucher, bank slip, UPI screenshot or visiting card
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  The app reads the party name, date, amount, UTR/invoice number, GSTIN, and line items, then creates the entry for the respective party after you confirm.
                </p>

                <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="w-full sm:w-auto h-11 px-5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Take Photo (Camera)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full sm:w-auto h-11 px-5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload Image / PDF</span>
                  </button>
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  Supports JPG, PNG, WEBP, HEIC &amp; PDF · Saves a compact thumbnail with the voucher
                </p>

                <div className="mt-5 inline-flex items-center p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs">
                  <button
                    type="button"
                    onClick={() => setScanMode('smart')}
                    className={`h-8 px-3 rounded-md font-medium cursor-pointer transition-colors ${
                      scanMode === 'smart'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Smart Scan (Auto Fallback)
                  </button>
                  <button
                    type="button"
                    onClick={() => setScanMode('offline_ocr')}
                    className={`h-8 px-3 rounded-md font-medium cursor-pointer transition-colors ${
                      scanMode === 'offline_ocr'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Free Offline OCR (Tesseract)
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'scanning' && (
            <div className="py-12 px-4 text-center space-y-4">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Scanning document preview"
                  className="max-h-48 mx-auto rounded-lg border border-slate-200 dark:border-slate-700 object-contain opacity-80"
                />
              )}
              <div className="inline-flex items-center gap-2.5 text-cyan-600 dark:text-cyan-400">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm font-semibold">{scanStatusLabel}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-sm mx-auto">
                {fileName}
              </p>
            </div>
          )}

          {step === 'review' && (
            <form id="scan-review-form" onSubmit={handleConfirmSubmit} className="space-y-4">
              {/* Top preview + summary strip */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 space-y-2">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] p-2 flex items-center justify-center min-h-[160px] max-h-[260px] overflow-hidden">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Scanned document"
                        className="max-h-[244px] w-auto object-contain rounded-lg"
                      />
                    ) : (
                      <div className="text-center p-4 text-slate-500 dark:text-slate-400 space-y-1">
                        <FileText className="w-10 h-10 mx-auto text-cyan-500" />
                        <p className="text-xs font-medium truncate max-w-[200px]">{fileName}</p>
                        <p className="text-[10.5px]">PDF Document</p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-medium ${
                        confidence === 'high'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : confidence === 'low'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-cyan-600 dark:text-cyan-400'
                      }`}
                    >
                      Scan Clarity: {confidence.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep('pick')}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-cyan-500 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Scan another
                    </button>
                  </div>
                  {summary && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                      {summary}
                    </p>
                  )}
                </div>

                {/* Right: editable voucher/party fields */}
                <div className="lg:col-span-8 space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Save As Entry Type *
                    </label>
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as ScannedDocumentType)}
                      className={FIELD_CLASS}
                    >
                      {DOC_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Party match status badge */}
                  {partyName.trim() && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
                        (isCustomerOrientedType && matchedCustomer) ||
                        (!isCustomerOrientedType && matchedSupplier)
                          ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                          : 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {isCustomerOrientedType ? (
                        matchedCustomer ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Matched Existing Customer:{' '}
                            <strong>{matchedCustomer.name}</strong> (Due:{' '}
                            {formatINR(matchedCustomer.balance || 0)})
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5">
                              <UserPlus className="w-3.5 h-3.5" />
                              New party <strong>{partyName.trim()}</strong>
                            </span>
                            {docType !== 'customer' && (
                              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                                <input
                                  type="checkbox"
                                  checked={autoCreateParty}
                                  onChange={(e) => setAutoCreateParty(e.target.checked)}
                                  className="rounded"
                                />
                                Auto-add to Customers
                              </label>
                            )}
                          </>
                        )
                      ) : matchedSupplier ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Matched Existing Supplier: <strong>{matchedSupplier}</strong>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5" />
                          Entry will be recorded under party <strong>{partyName.trim()}</strong>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {docType === 'party_transfer'
                          ? 'From Customer *'
                          : isCustomerOrientedType
                            ? 'Customer / Party Name *'
                            : 'Supplier / Party Name *'}
                      </label>
                      <input
                        type="text"
                        list="scan-party-suggestions"
                        value={partyName}
                        onChange={(e) => setPartyName(e.target.value)}
                        placeholder="Enter party name"
                        className={FIELD_CLASS}
                      />
                      <datalist id="scan-party-suggestions">
                        {(isCustomerOrientedType
                          ? customers.map((c) => c.name)
                          : knownSuppliers
                        ).map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    </div>

                    {docType === 'party_transfer' ? (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          To Supplier *
                        </label>
                        <input
                          type="text"
                          list="scan-supplier-suggestions"
                          value={toSupplierName}
                          onChange={(e) => setToSupplierName(e.target.value)}
                          placeholder="Supplier receiving payment"
                          className={FIELD_CLASS}
                        />
                        <datalist id="scan-supplier-suggestions">
                          {knownSuppliers.map((name) => (
                            <option key={name} value={name} />
                          ))}
                        </datalist>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Date
                        </label>
                        <input
                          type="date"
                          value={date}
                          onChange={(e) => setDate(e.target.value)}
                          className={`${FIELD_CLASS} font-mono`}
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {docType === 'customer' ? 'Opening Due (₹)' : 'Total Amount (₹) *'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className={`${FIELD_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Payment Mode
                      </label>
                      <select
                        value={paymentMode}
                        onChange={(e) =>
                          setPaymentMode(
                            e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'
                          )
                        }
                        className={FIELD_CLASS}
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Credit">Credit</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {docType === 'party_transfer' ? 'Date' : 'Bill / Inv / UTR No'}
                      </label>
                      {docType === 'party_transfer' ? (
                        <input
                          type="date"
                          value={date}
                          onChange={(e) => setDate(e.target.value)}
                          className={`${FIELD_CLASS} font-mono`}
                        />
                      ) : (
                        <input
                          type="text"
                          value={invoiceNumber || reference}
                          onChange={(e) => {
                            setInvoiceNumber(e.target.value);
                            setReference(e.target.value);
                          }}
                          placeholder="INV / UTR / Ref"
                          className={`${FIELD_CLASS} font-mono`}
                        />
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={partyPhone}
                        onChange={(e) => setPartyPhone(e.target.value)}
                        placeholder="Optional"
                        className={`${FIELD_CLASS} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        GSTIN
                      </label>
                      <input
                        type="text"
                        value={partyGstin}
                        onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                        placeholder="Optional"
                        className={`${FIELD_CLASS} font-mono uppercase`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        City / Ref
                      </label>
                      <input
                        type="text"
                        value={docType === 'party_transfer' ? reference : partyCity}
                        onChange={(e) =>
                          docType === 'party_transfer'
                            ? setReference(e.target.value)
                            : setPartyCity(e.target.value)
                        }
                        placeholder={docType === 'party_transfer' ? 'UTR / Ref' : 'Optional'}
                        className={FIELD_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Particulars / Notes
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short summary for ledger"
                      className={FIELD_CLASS}
                    />
                  </div>
                </div>
              </div>

              {/* Line Items Table (Editable) */}
              {showItemsSection && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Extracted Line Items ({items.length})
                    </span>
                    <div className="flex items-center gap-2">
                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAmount(String(Number(itemsTotal.toFixed(2))))}
                          className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          Use Items Total ({formatINR(itemsTotal)})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => [
                            ...prev,
                            { name: '', quantity: 1, unit: 'Pcs', rate: 0, gstPercent: 0 },
                          ])
                        }
                        className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Add Item
                      </button>
                    </div>
                  </div>
                  {items.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-2 px-3">Item Name</th>
                            <th className="py-2 px-2 w-20">Qty</th>
                            <th className="py-2 px-2 w-20">Unit</th>
                            <th className="py-2 px-2 w-24">Rate (₹)</th>
                            <th className="py-2 px-2 w-20">GST %</th>
                            <th className="py-2 px-3 text-right w-24">Amount</th>
                            <th className="py-2 px-2 w-9" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {items.map((it, idx) => {
                            const lineAmt =
                              (Number(it.quantity) || 0) *
                              (Number(it.rate) || 0) *
                              (1 + (Number(it.gstPercent) || 0) / 100);
                            return (
                              <tr key={idx}>
                                <td className="py-1.5 px-3">
                                  <input
                                    type="text"
                                    value={it.name}
                                    onChange={(e) => updateItemRow(idx, { name: e.target.value })}
                                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={it.quantity}
                                    onChange={(e) =>
                                      updateItemRow(idx, { quantity: Number(e.target.value) || 0 })
                                    }
                                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    value={it.unit}
                                    onChange={(e) => updateItemRow(idx, { unit: e.target.value })}
                                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={it.rate}
                                    onChange={(e) =>
                                      updateItemRow(idx, { rate: Number(e.target.value) || 0 })
                                    }
                                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="number"
                                    min="0"
                                    max="28"
                                    step="0.1"
                                    value={it.gstPercent}
                                    onChange={(e) =>
                                      updateItemRow(idx, {
                                        gstPercent: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-3 text-right font-mono font-semibold tabular-nums">
                                  {formatINR(lineAmt)}
                                </td>
                                <td className="py-1.5 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setItems((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          {step === 'review' && (
            <button
              type="submit"
              form="scan-review-form"
              className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm &amp; Save Entry</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
