import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  MessageCircle,
  Minus,
  PackageOpen,
  Plus,
  QrCode,
  Receipt,
  ScanBarcode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  BusinessProfile,
  CartItem,
  InventoryItem,
  NavTabId,
  PartyRecord,
  SalesReceipt,
} from '../types/erp';
import { computeGstBreakdown } from '../utils/gstUtils';
import { playScanBeep } from '../utils/soundFeedback';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { DeleteInvoiceModal } from './DeleteInvoiceModal';
import { ProductThumbnail } from './ProductThumbnail';
import { ReceiptModal } from './ReceiptModal';

interface CatalogueViewProps {
  profile: BusinessProfile;
  inventory: InventoryItem[];
  customers: PartyRecord[];
  cart: CartItem[];
  onAddToCart: (item: InventoryItem) => { ok: boolean; error?: string };
  onAddToCartWithQty?: (item: InventoryItem, qty: number) => { ok: boolean; error?: string };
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
  onDeleteReceipt?: (receiptId: string, reason?: string) => { ok: boolean; error?: string };
  onNavigate?: (tab: NavTabId) => void;
  compactHeader?: boolean;
  autoFocusSearch?: boolean;
}

interface EditableNumericInputProps {
  value: number;
  min?: number;
  allowZero?: boolean;
  step?: string;
  ariaLabel: string;
  className?: string;
  onCommit: (nextVal: number) => { ok: boolean; error?: string } | void;
}

const EditableNumericInput: React.FC<EditableNumericInputProps> = ({
  value,
  min = 0,
  allowZero = false,
  step = 'any',
  ariaLabel,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) return;
    if (allowZero ? parsed >= min : parsed > 0 && parsed >= min) {
      const res = onCommit(parsed);
      if (res && !res.ok) {
        // Keep last valid numeric value if stock limit rejected the typed bulk qty
        setDraft(String(value));
      }
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = Number(draft);
    if (
      draft.trim() === '' ||
      Number.isNaN(parsed) ||
      (allowZero ? parsed < min : parsed <= 0 || parsed < min)
    ) {
      setDraft(String(value));
    }
  };

  return (
    <input
      type="number"
      min={allowZero ? String(min) : '0.01'}
      step={step}
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        setIsFocused(true);
        e.target.select();
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
};

export const CatalogueView: React.FC<CatalogueViewProps> = ({
  profile,
  inventory,
  customers,
  cart,
  onAddToCart,
  onAddToCartWithQty,
  onAddCustomCartItem,
  onUpdateCartQuantity,
  onUpdateCartItem,
  onRemoveFromCart,
  onClearCart,
  onCheckoutCart,
  onDeleteReceipt,
  onNavigate,
  compactHeader = false,
  autoFocusSearch = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SalesReceipt | null>(null);
  const [panelMode, setPanelMode] = useState<'bill' | 'share'>('bill');
  const [scanFlash, setScanFlash] = useState(false);

  // Quick Custom Item Form (for direct entry like Veet, 144, Pcs, 90)
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customUnit, setCustomUnit] = useState('Pcs');
  const [customRate, setCustomRate] = useState('');
  const [customHsn, setCustomHsn] = useState('');
  const [customGst, setCustomGst] = useState('0');

  // Conditional GST toggle (defaults ON only if GSTIN is saved or any cart item has GST/HSN)
  const [includeGstOnBill, setIncludeGstOnBill] = useState<boolean>(() =>
    Boolean(profile.gstNumber.trim()) ||
    cart.some((c) => (c.gstPercent || 0) > 0 || Boolean(c.hsnCode?.trim()))
  );

  // Fast Checkout fields
  const [selectedCustomerId, setSelectedCustomerId] = useState('walk-in');
  const [customPartyName, setCustomPartyName] = useState('Walk-in Cash Customer');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('Cash');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );
  const [copiedShare, setCopiedShare] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<{
    receipt: SalesReceipt;
    isDraft: boolean;
  } | null>(null);
  const [stockBlockModal, setStockBlockModal] = useState<{
    itemId: string;
    name: string;
    unit: string;
    requested: number;
    available: number;
  } | null>(null);
  const [stockBlockEditQty, setStockBlockEditQty] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const allowNegativeStock = Boolean(profile.allowNegativeStock);

  const categories = useMemo(() => {
    const set = new Set<string>();
    inventory.forEach((item) => {
      if (item.isArchived) return;
      const cat = item.category?.trim();
      if (cat) set.add(cat);
    });
    return ['All', ...Array.from(set).sort()];
  }, [inventory]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((item) => {
      if (item.isArchived) return false;
      const itemCat = item.category?.trim() || 'Uncategorized';
      if (selectedCategory !== 'All' && itemCat !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false) ||
        itemCat.toLowerCase().includes(q)
      );
    });
  }, [inventory, searchQuery, selectedCategory]);

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let gstAmount = 0;
    let totalUnits = 0;
    cart.forEach((c) => {
      const lineBase = c.unitPrice * c.quantity;
      const effGst = includeGstOnBill ? c.gstPercent || 0 : 0;
      const lineGst = (lineBase * effGst) / 100;
      subtotal += lineBase;
      gstAmount += lineGst;
      totalUnits += c.quantity;
    });
    return {
      subtotal,
      gstAmount,
      grandTotal: subtotal + gstAmount,
      totalUnits,
    };
  }, [cart, includeGstOnBill]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const cartGstBreak = useMemo(
    () =>
      computeGstBreakdown({
        businessState: profile.state,
        partyState: selectedCustomer?.state,
        gstTotal: cartTotals.gstAmount,
        enabled: includeGstOnBill && cartTotals.gstAmount > 0,
      }),
    [profile.state, selectedCustomer?.state, cartTotals.gstAmount, includeGstOnBill]
  );

  const brandName = profile.businessName.trim() || 'MOHIT';
  const upiId = profile.upiId.trim();
  const dynamicUpiUri =
    upiId && cartTotals.grandTotal > 0
      ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(brandName)}&am=${cartTotals.grandTotal.toFixed(2)}&cu=INR`
      : '';

  const shareMessageText = useMemo(() => {
    if (cart.length === 0) return '';
    const gstSummaryLines =
      includeGstOnBill && cartTotals.gstAmount > 0
        ? cartGstBreak.mode === 'igst'
          ? [
              `Subtotal: ${formatINR(cartTotals.subtotal)}`,
              `IGST (Inter-State): ${formatINR(cartGstBreak.igstAmount)}`,
            ]
          : [
              `Subtotal: ${formatINR(cartTotals.subtotal)}`,
              `CGST: ${formatINR(cartGstBreak.cgstAmount)}`,
              `SGST: ${formatINR(cartGstBreak.sgstAmount)}`,
            ]
        : [];
    const lines = [
      `*${brandName} — Order / Estimate*`,
      ...(customPartyName.trim() ? [`Customer: ${customPartyName.trim()}`] : []),
      '',
      ...cart.map((item, idx) => {
        const lineBase = item.unitPrice * item.quantity;
        const effGst = includeGstOnBill ? item.gstPercent || 0 : 0;
        const lineTotal = lineBase + (lineBase * effGst) / 100;
        const gstLabel = effGst > 0 ? ` (incl. ${effGst}% GST)` : '';
        return `${idx + 1}. ${item.name} — ${item.quantity} ${item.unit} × ${formatINR(item.unitPrice)}${gstLabel} = ${formatINR(lineTotal)}`;
      }),
      '',
      ...gstSummaryLines,
      `*Total Amount: ${formatINR(cartTotals.grandTotal)}*`,
    ];
    if (upiId) {
      lines.push(`UPI ID: ${upiId}`);
    }
    return lines.join('\n');
  }, [brandName, cart, cartGstBreak, cartTotals, customPartyName, includeGstOnBill, upiId]);

  const whatsappHref = shareMessageText
    ? `https://wa.me/?text=${encodeURIComponent(shareMessageText)}`
    : '#';

  const showTempFeedback = (type: 'error' | 'success', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const triggerScanFlash = () => {
    setScanFlash(true);
    window.setTimeout(() => setScanFlash(false), 300);
  };

  const handleCardAdd = (item: InventoryItem) => {
    const res = onAddToCart(item);
    if (!res.ok && res.error) {
      playScanBeep(false);
      showTempFeedback('error', res.error);
      return res;
    }
    if ((item.gstPercent ?? 0) > 0 || Boolean(item.hsnCode?.trim())) {
      setIncludeGstOnBill(true);
    }
    setFeedback(null);
    return res;
  };

  const handleCardAddWithQty = (item: InventoryItem, qty: number) => {
    const res = onAddToCartWithQty ? onAddToCartWithQty(item, qty) : onAddToCart(item);
    if (!res.ok && res.error) {
      playScanBeep(false);
      showTempFeedback('error', res.error);
      return res;
    }
    if ((item.gstPercent ?? 0) > 0 || Boolean(item.hsnCode?.trim())) {
      setIncludeGstOnBill(true);
    }
    setFeedback(null);
    return res;
  };

  const handleQuickCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    const qty = Number(customQty);
    const rate = Number(customRate);
    if (!name) return;
    if (!qty || qty <= 0) {
      showTempFeedback('error', 'Enter a valid quantity greater than 0.');
      return;
    }
    if (Number.isNaN(rate) || rate < 0) {
      showTempFeedback('error', 'Enter a valid rate.');
      return;
    }
    const gstVal = includeGstOnBill ? Math.max(0, Number(customGst) || 0) : 0;
    onAddCustomCartItem({
      name,
      quantity: qty,
      unit: customUnit.trim() || 'Pcs',
      unitPrice: rate,
      gstPercent: gstVal,
      hsnCode: includeGstOnBill ? customHsn.trim() || undefined : undefined,
    });
    setCustomName('');
    setCustomQty('1');
    setCustomRate('');
    setCustomHsn('');
    setCustomGst('0');
    setFeedback(null);
  };

  // Fast hardware barcode wedge / Enter key auto-add handler
  const handleQuickBarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    const lower = raw.toLowerCase();
    const exactMatch = inventory.find(
      (i) =>
        i.barcode?.trim().toLowerCase() === lower ||
        i.sku.trim().toLowerCase() === lower ||
        i.name.trim().toLowerCase() === lower
    );

    const targetItem =
      exactMatch || (filteredProducts.length === 1 ? filteredProducts[0] : undefined);

    if (!targetItem) {
      playScanBeep(false);
      showTempFeedback(
        'error',
        filteredProducts.length > 1
          ? `Multiple items match "${raw}". Tap a card below to add.`
          : `No stock item matched "${raw}". Use "+ Quick Item" below to bill directly.`
      );
      return;
    }

    const res = onAddToCart(targetItem);
    if (!res.ok) {
      playScanBeep(false);
      showTempFeedback('error', res.error || 'Could not add product.');
      return;
    }

    if ((targetItem.gstPercent ?? 0) > 0 || Boolean(targetItem.hsnCode?.trim())) {
      setIncludeGstOnBill(true);
    }

    playScanBeep(true);
    triggerScanFlash();
    setSearchQuery('');
    showTempFeedback('success', `Added ${targetItem.name} to bill — edit Qty or Rate anytime`);
    searchInputRef.current?.focus();
  };

  const handleQtyChange = (itemId: string, nextQty: number) => {
    const res = onUpdateCartQuantity(itemId, nextQty);
    if (!res.ok) {
      if (!allowNegativeStock && !itemId.startsWith('custom_')) {
        const stockItem = inventory.find((i) => i.id === itemId);
        if (stockItem && nextQty > stockItem.quantity) {
          setStockBlockModal({
            itemId,
            name: stockItem.name,
            unit: stockItem.unit,
            requested: nextQty,
            available: stockItem.quantity,
          });
          setStockBlockEditQty(String(Math.max(0, stockItem.quantity)));
          playScanBeep(false);
        }
      }
      if (res.error) {
        showTempFeedback('error', res.error);
      }
    }
    return res;
  };

  const handleOpenDraftPreview = () => {
    if (cart.length === 0) return;
    const now = new Date();
    const todayStr = getTodayDateString();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const partyName =
      customPartyName.trim() || selectedCustomer?.name || 'Walk-in Cash Customer';

    const draftItems: CartItem[] = cart.map((item) => ({
      ...item,
      gstPercent: includeGstOnBill ? item.gstPercent || 0 : 0,
      hsnCode: includeGstOnBill ? item.hsnCode : undefined,
    }));

    const hasAnyGstInfo =
      includeGstOnBill &&
      (Boolean(profile.gstNumber.trim()) ||
        Boolean(selectedCustomer?.gstin?.trim()) ||
        draftItems.some((i) => i.gstPercent > 0 || Boolean(i.hsnCode?.trim())));

    const draftReceipt: SalesReceipt = {
      id: 'draft_preview',
      invoiceNumber: `PREVIEW-${todayStr.replace(/-/g, '')}`,
      date: todayStr,
      time: timeStr,
      partyName,
      partyGstin: includeGstOnBill ? selectedCustomer?.gstin : undefined,
      partyCity: selectedCustomer?.city,
      partyState: selectedCustomer?.state,
      taxMode: cartGstBreak.mode,
      cgstTotal: cartGstBreak.cgstAmount,
      sgstTotal: cartGstBreak.sgstAmount,
      igstTotal: cartGstBreak.igstAmount,
      paymentMode,
      items: draftItems,
      subtotal: Number(cartTotals.subtotal.toFixed(2)),
      gstTotal: Number(cartTotals.gstAmount.toFixed(2)),
      grandTotal: Number(cartTotals.grandTotal.toFixed(2)),
      showGstDetails: hasAnyGstInfo,
      createdAt: now.toISOString(),
    };

    setActiveReceipt({ receipt: draftReceipt, isDraft: true });
  };

  const handleCompleteSale = () => {
    const partyName =
      customPartyName.trim() || selectedCustomer?.name || 'Walk-in Cash Customer';
    const res = onCheckoutCart({
      customerId: selectedCustomer?.id,
      partyName,
      paymentMode,
      showGstDetails: includeGstOnBill,
    });
    if (!res.ok) {
      showTempFeedback('error', res.error || 'Could not complete sale.');
      return;
    }
    if (res.receipt) {
      setActiveReceipt({ receipt: res.receipt, isDraft: false });
    }
    setSelectedCustomerId('walk-in');
    setCustomPartyName('Walk-in Cash Customer');
    setPaymentMode('Cash');
    showTempFeedback('success', 'Sale completed & A6 Print Preview opened!');
  };

  const handleCopyShare = async () => {
    if (!shareMessageText) return;
    try {
      await navigator.clipboard.writeText(shareMessageText);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      showTempFeedback('error', 'Clipboard copy failed. Use WhatsApp share or copy manually.');
    }
  };

  return (
    <div className="space-y-5">
      {!compactHeader && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
              Product Catalogue
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Tap or scan products, type bulk Qty &amp; Rate, and preview A6 bills or share via WhatsApp.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(NavTabId.StockInventory)}
              className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Stock &amp; Photos
            </button>
          )}
        </div>
      )}

      {/* Fast POS Quick-Bar: Prominent Scan Barcode (Camera) + Auto-Focus Search + Quick Custom Item */}
      <div
        className={`bg-white dark:bg-[#111827] border rounded-xl p-4 space-y-3.5 transition-colors ${
          scanFlash
            ? 'border-emerald-400 bg-emerald-50/40 dark:bg-emerald-500/10'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <form onSubmit={handleQuickBarSubmit} className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="h-12 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanBarcode className="w-5 h-5" />
            <span>Scan Barcode (Camera)</span>
          </button>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus={autoFocusSearch}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Scan barcode or search product, press Enter to add..."
              className="w-full h-12 pl-10 pr-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
            />
            {searchQuery.trim() && (
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 px-3 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-cyan-300 cursor-pointer"
              >
                Add (Enter)
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCustomForm((prev) => !prev)}
            className={`h-12 px-4 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showCustomForm
                ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-500/15 text-cyan-900 dark:text-cyan-200'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
            }`}
          >
            <Plus className="w-4 h-4 text-cyan-500" />
            <span>Quick Item (Bulk Qty &amp; Rate)</span>
          </button>
        </form>

        {/* Direct Quick Item Entry (Name, Qty e.g. 144, Unit, Rate e.g. 90) */}
        {showCustomForm && (
          <form
            onSubmit={handleQuickCustomSubmit}
            className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-8 gap-2.5 items-end"
          >
            <div className="col-span-2 sm:col-span-2 lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Item Name
              </label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Veet"
                className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Qty
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={customQty}
                onChange={(e) => setCustomQty(e.target.value)}
                placeholder="144"
                className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Unit
              </label>
              <input
                type="text"
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                placeholder="Pcs"
                className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Rate (INR)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={customRate}
                onChange={(e) => setCustomRate(e.target.value)}
                placeholder="90"
                className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            {includeGstOnBill && (
              <>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    HSN
                  </label>
                  <input
                    type="text"
                    value={customHsn}
                    onChange={(e) => setCustomHsn(e.target.value.toUpperCase())}
                    placeholder="Optional"
                    className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-xs text-slate-900 dark:text-slate-100 uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    GST %
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={customGst}
                    onChange={(e) => setCustomGst(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </>
            )}
            <button
              type="submit"
              className="col-span-2 sm:col-span-1 h-10 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>
        )}

        {/* Category Filter Chips + Negative Stock Mode Notice */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {allowNegativeStock && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Negative Stock Override Active</span>
            </span>
          )}
        </div>
      </div>

      {/* Inline Warning / Confirmation Banner */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 dark:border-rose-500/40 bg-red-50 dark:bg-rose-500/10 text-red-800 dark:text-rose-200'
              : 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Main Split: Product Cards Grid + Editable Bulk POS Cart / Checkout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Visual Product Grid */}
        <div className="xl:col-span-6 2xl:col-span-7">
          {inventory.length === 0 ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl py-14 px-6 text-center space-y-3">
              <PackageOpen className="w-9 h-9 text-slate-400 dark:text-slate-500 mx-auto" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No products in stock yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                  Add stock items or click &ldquo;Quick Item (Bulk Qty &amp; Rate)&rdquo; above to bill immediately.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomForm(true)}
                  className="h-11 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-cyan-400" />
                  <span>Quick Bill Item</span>
                </button>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(NavTabId.StockInventory)}
                    className="h-11 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Stock Product</span>
                  </button>
                )}
              </div>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl py-12 px-6 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No products match your search or category filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="mt-3 text-xs font-medium text-indigo-700 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProducts.map((item) => {
                const isOut = item.quantity <= 0;
                const cartEntry = cart.find((c) => c.itemId === item.id);
                const inCartQty = cartEntry?.quantity || 0;
                const stockLimitReached = !allowNegativeStock && inCartQty >= item.quantity;
                const disableAdd = (!allowNegativeStock && isOut) || stockLimitReached;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleCardAdd(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCardAdd(item);
                      }
                    }}
                    className={`bg-white dark:bg-[#111827] border rounded-xl overflow-hidden flex flex-col justify-between transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-cyan-400 ${
                      inCartQty > 0
                        ? 'border-indigo-500 dark:border-cyan-500/70'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="aspect-[4/3] w-full border-b border-slate-100 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-[#0b0f17]">
                        <ProductThumbnail src={item.photoUrl} alt={item.name} />
                      </div>

                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">
                            {item.category?.trim() || 'Uncategorized'}
                          </span>
                          <span className="font-mono shrink-0">{item.barcode || item.sku}</span>
                        </div>
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50 line-clamp-2 leading-snug">
                          {item.name}
                        </h3>

                        <div className="flex items-baseline justify-between gap-2 pt-0.5">
                          <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                            {formatINR(item.unitPrice)}
                          </span>
                          {(item.gstPercent ?? 0) > 0 && (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              GST {item.gstPercent}%
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                              isOut
                                ? 'border-red-200 dark:border-rose-500/30 bg-red-50 dark:bg-rose-500/10 text-red-700 dark:text-rose-300'
                                : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {isOut ? 'Out of Stock' : `In Stock (${item.quantity})`}
                          </span>
                          {inCartQty > 0 && (
                            <span className="text-[11px] font-mono font-semibold text-indigo-700 dark:text-cyan-400 tabular-nums">
                              {inCartQty} in bill
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="px-4 pb-4">
                      <button
                        type="button"
                        disabled={disableAdd}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardAdd(item);
                        }}
                        className="w-full h-11 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {!allowNegativeStock && isOut
                            ? 'Out of Stock'
                            : stockLimitReached
                              ? 'Max Stock Reached'
                              : 'Add to Bill'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Direct Bulk Qty & Rate Billing Panel */}
        <div className="xl:col-span-6 2xl:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden xl:sticky xl:top-20">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-2.5">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0b0f17] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPanelMode('bill')}
                className={`h-10 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  panelMode === 'bill'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Bill Items ({cart.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setPanelMode('share')}
                className={`h-10 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  panelMode === 'share'
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Share2 className="w-4 h-4" />
                <span>Share / Inquiry</span>
              </button>
            </div>

            {/* Conditional GST / HSN Toggle */}
            <label className="flex items-center justify-between gap-2 px-1 cursor-pointer select-none text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                Include GST / HSN Details on Bill
              </span>
              <input
                type="checkbox"
                checked={includeGstOnBill}
                onChange={(e) => setIncludeGstOnBill(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
            </label>
          </div>

          {cart.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <ShoppingCart className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Ready for Fast Bulk &amp; Retail Billing
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scan a barcode, tap a product, or click &ldquo;Quick Item&rdquo; to type any Qty (e.g. 144) and Rate directly.
              </p>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              {/* Editable Cart Items Rows */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto pr-1">
                {cart.map((c) => {
                  const isCustom = c.itemId.startsWith('custom_');
                  const stockItem = isCustom
                    ? undefined
                    : inventory.find((i) => i.id === c.itemId);
                  const maxStock = stockItem?.quantity ?? c.quantity;
                  const effGst = includeGstOnBill ? c.gstPercent || 0 : 0;
                  const lineBase = c.unitPrice * c.quantity;
                  const lineTotal = lineBase + (lineBase * effGst) / 100;
                  const maxReached =
                    !isCustom && !allowNegativeStock && c.quantity >= maxStock;

                  return (
                    <div key={c.itemId} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            Amount = {c.quantity} {c.unit} × {formatINR(c.unitPrice)}
                            {effGst > 0 ? ` + ${effGst}% GST` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatINR(lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveFromCart(c.itemId)}
                            aria-label={`Remove ${c.name}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Direct Editable Qty, Unit, Rate (+ Optional HSN & GST%) */}
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-5">
                          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            Qty
                          </label>
                          <div className="flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17]">
                            <button
                              type="button"
                              onClick={() => handleQtyChange(c.itemId, Math.max(0, c.quantity - 1))}
                              aria-label="Decrease quantity"
                              className="w-8 h-9 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-l-md cursor-pointer shrink-0"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <EditableNumericInput
                              value={c.quantity}
                              min={0.01}
                              ariaLabel={`Quantity for ${c.name}`}
                              onCommit={(nextQty) => handleQtyChange(c.itemId, nextQty)}
                              className="w-full min-w-[44px] h-9 px-1 bg-transparent text-center font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={maxReached}
                              onClick={() => handleQtyChange(c.itemId, c.quantity + 1)}
                              aria-label="Increase quantity"
                              className="w-8 h-9 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-r-md cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="col-span-3">
                          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            Unit
                          </label>
                          <input
                            type="text"
                            value={c.unit}
                            aria-label={`Unit for ${c.name}`}
                            onChange={(e) =>
                              onUpdateCartItem(c.itemId, { unit: e.target.value })
                            }
                            className="w-full h-9 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          />
                        </div>

                        <div className="col-span-4">
                          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            Rate (INR)
                          </label>
                          <EditableNumericInput
                            value={c.unitPrice}
                            min={0}
                            allowZero
                            ariaLabel={`Rate for ${c.name}`}
                            onCommit={(nextRate) =>
                              onUpdateCartItem(c.itemId, { unitPrice: nextRate })
                            }
                            className="w-full h-9 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          />
                        </div>
                      </div>

                      {/* Optional HSN & GST % row shown ONLY when GST toggle is enabled */}
                      {includeGstOnBill && (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                              HSN Code (Optional)
                            </label>
                            <input
                              type="text"
                              value={c.hsnCode || ''}
                              onChange={(e) =>
                                onUpdateCartItem(c.itemId, {
                                  hsnCode: e.target.value.toUpperCase(),
                                })
                              }
                              placeholder="HSN"
                              className="w-full h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-[11px] uppercase text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                              GST %
                            </label>
                            <EditableNumericInput
                              value={c.gstPercent || 0}
                              min={0}
                              allowZero
                              ariaLabel={`GST percentage for ${c.name}`}
                              onCommit={(nextGst) =>
                                onUpdateCartItem(c.itemId, { gstPercent: nextGst })
                              }
                              className="w-full h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-[11px] text-slate-900 dark:text-slate-100 tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Totals Breakdown (Hides GST lines completely when GST is 0 / disabled) */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5 text-xs">
                {includeGstOnBill && cartTotals.gstAmount > 0 && (
                  <>
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(cartTotals.subtotal)}
                      </span>
                    </div>
                    {cartGstBreak.mode === 'igst' ? (
                      <div className="flex justify-between text-amber-700 dark:text-amber-300">
                        <span>IGST (Inter-State)</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(cartGstBreak.igstAmount)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-slate-500 dark:text-slate-400">
                          <span>CGST (Intra-State)</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(cartGstBreak.cgstAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-500 dark:text-slate-400">
                          <span>SGST (Intra-State)</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(cartGstBreak.sgstAmount)}
                          </span>
                        </div>
                      </>
                    )}
                  </>
                )}
                <div className="flex justify-between text-base font-bold text-slate-900 dark:text-slate-50 pt-1">
                  <span>Total Amount</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatINR(cartTotals.grandTotal)}
                  </span>
                </div>
              </div>

              {panelMode === 'bill' ? (
                <div className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {/* Quick-Select Saved Customer + Editable Customer Firm / Party Name */}
                  <div className="space-y-2">
                    <div>
                      <label
                        htmlFor="pos-customer-select"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        Saved Customer (Optional)
                      </label>
                      <select
                        id="pos-customer-select"
                        value={selectedCustomerId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedCustomerId(nextId);
                          if (nextId === 'walk-in') {
                            setCustomPartyName('Walk-in Cash Customer');
                          } else {
                            const found = customers.find((cust) => cust.id === nextId);
                            if (found) setCustomPartyName(found.name);
                          }
                        }}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
                      >
                        <option value="walk-in" className="bg-white dark:bg-[#111827]">
                          Walk-in Cash Customer / Custom Firm
                        </option>
                        {customers.map((cust) => (
                          <option
                            key={cust.id}
                            value={cust.id}
                            className="bg-white dark:bg-[#111827]"
                          >
                            {cust.name}
                            {cust.balance > 0 ? ` (Udhaar: ${formatINR(cust.balance)})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="pos-customer-firm-input"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        Customer Firm / Party Name
                      </label>
                      <input
                        id="pos-customer-firm-input"
                        type="text"
                        value={customPartyName}
                        onChange={(e) => setCustomPartyName(e.target.value)}
                        placeholder="Enter Customer Firm or Party Name"
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
                      />
                    </div>

                    {selectedCustomer && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {includeGstOnBill && selectedCustomer.gstin && (
                          <span className="font-mono">GSTIN: {selectedCustomer.gstin}</span>
                        )}
                        {selectedCustomer.city && <span>{selectedCustomer.city}</span>}
                        {selectedCustomer.state && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                            {selectedCustomer.state}
                            {includeGstOnBill && profile.state?.trim()
                              ? profile.state.trim().toLowerCase() ===
                                selectedCustomer.state.trim().toLowerCase()
                                ? ' · CGST+SGST'
                                : ' · IGST'
                              : ''}
                          </span>
                        )}
                        <span className="font-mono">
                          Udhaar Balance: {formatINR(selectedCustomer.balance)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Fast Payment Mode Selector */}
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Payment Mode
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('Cash')}
                        className={`h-10 px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          paymentMode === 'Cash'
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Banknote className="w-4 h-4 shrink-0" />
                        <span>Cash</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMode('UPI')}
                        className={`h-10 px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          paymentMode === 'UPI'
                            ? 'border-cyan-500 bg-cyan-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>UPI</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMode('Credit')}
                        className={`h-10 px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          paymentMode === 'Credit'
                            ? 'border-amber-500 bg-amber-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 shrink-0" />
                        <span>Udhaar</span>
                      </button>
                    </div>
                  </div>

                  {/* Dynamic UPI QR Code Panel when UPI is selected */}
                  {paymentMode === 'UPI' && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] p-4 text-center space-y-2">
                      {dynamicUpiUri ? (
                        <>
                          <div className="inline-block p-2.5 bg-white rounded-lg border border-slate-200">
                            <QRCodeSVG value={dynamicUpiUri} size={130} level="M" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              Scan to Pay {formatINR(cartTotals.grandTotal)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {upiId}
                            </p>
                          </div>
                        </>
                      ) : (
                        <div className="space-y-2 py-2">
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            No UPI ID saved yet in Business Settings.
                          </p>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate(NavTabId.Settings)}
                              className="text-xs font-semibold text-indigo-700 dark:text-cyan-400 hover:underline cursor-pointer"
                            >
                              Set UPI ID in Settings
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Credit / Udhaar Customer Requirement Note */}
                  {paymentMode === 'Credit' && !selectedCustomer && (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                      Select a saved customer above to post {formatINR(cartTotals.grandTotal)} to their Udhaar ledger.
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onClearCart}
                      className="h-11 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenDraftPreview}
                      className="h-11 px-3.5 rounded-lg border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 hover:bg-cyan-100 dark:hover:bg-cyan-500/20 text-cyan-900 dark:text-cyan-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>A6 Preview</span>
                    </button>
                    <button
                      type="button"
                      disabled={paymentMode === 'Credit' && !selectedCustomer}
                      onClick={handleCompleteSale}
                      className="flex-1 min-w-[175px] h-11 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Receipt className="w-4 h-4 shrink-0" />
                      <span>Save &amp; A6 Print Preview</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Catalogue Share / Inquiry Summary Preview
                    </p>
                    <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed">
                      {shareMessageText}
                    </pre>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleCopyShare}
                      className="flex-1 h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedShare ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-500" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy List</span>
                        </>
                      )}
                    </button>

                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 h-11 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp Share</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={isScannerOpen}
        mode="pos-scan"
        inventory={inventory}
        onClose={() => setIsScannerOpen(false)}
        onLocateItem={(query) => setSearchQuery(query)}
        onAddToCart={handleCardAdd}
        onAddToCartWithQty={handleCardAddWithQty}
      />

      <ReceiptModal
        receipt={activeReceipt?.receipt ?? null}
        isDraftPreview={activeReceipt?.isDraft ?? false}
        profile={profile}
        onDeleteReceipt={onDeleteReceipt ? (r) => setDeleteTarget(r) : undefined}
        onClose={() => setActiveReceipt(null)}
      />

      <DeleteInvoiceModal
        receipt={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirmDelete={(r, reason) => {
          if (onDeleteReceipt) {
            const res = onDeleteReceipt(r.id, reason);
            if (res.ok && activeReceipt?.receipt.id === r.id) {
              setActiveReceipt(null);
            }
          }
          setDeleteTarget(null);
        }}
      />

      {stockBlockModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="neg-stock-block-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#0f1623] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3
                  id="neg-stock-block-title"
                  className="text-base font-bold text-slate-100"
                >
                  Insufficient Stock — Negative Stock Blocked
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Cannot bill more than available stock for{' '}
                  <span className="font-semibold text-slate-200">
                    {stockBlockModal.name}
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                <p className="text-[11px] uppercase tracking-wider text-rose-300">
                  Requested Qty
                </p>
                <p className="text-lg font-bold font-mono text-rose-200 mt-0.5 tabular-nums">
                  {stockBlockModal.requested} {stockBlockModal.unit}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <p className="text-[11px] uppercase tracking-wider text-emerald-300">
                  Available Stock
                </p>
                <p className="text-lg font-bold font-mono text-emerald-200 mt-0.5 tabular-nums">
                  {stockBlockModal.available} {stockBlockModal.unit}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="stock-block-qty-input"
                className="block text-xs font-medium text-slate-300"
              >
                Adjust Quantity to Proceed
              </label>
              <div className="flex gap-2">
                <input
                  id="stock-block-qty-input"
                  type="number"
                  min={0}
                  max={Math.max(0, stockBlockModal.available)}
                  step="any"
                  value={stockBlockEditQty}
                  onChange={(e) => setStockBlockEditQty(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-700 bg-[#0b0f17] font-mono text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={() =>
                    setStockBlockEditQty(String(Math.max(0, stockBlockModal.available)))
                  }
                  className="h-10 px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-300 whitespace-nowrap cursor-pointer"
                >
                  Set to Max ({Math.max(0, stockBlockModal.available)})
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Admins can temporarily override negative stock blocking in Settings if needed.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setStockBlockModal(null)}
                className="h-10 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextVal = Number(stockBlockEditQty);
                  if (!Number.isFinite(nextVal) || nextVal <= 0) {
                    showTempFeedback('error', 'Enter a quantity greater than 0.');
                    return;
                  }
                  if (nextVal > stockBlockModal.available) {
                    showTempFeedback(
                      'error',
                      `Quantity cannot exceed ${stockBlockModal.available} ${stockBlockModal.unit}.`
                    );
                    return;
                  }
                  const res = onUpdateCartQuantity(stockBlockModal.itemId, nextVal);
                  if (res.ok) {
                    showTempFeedback(
                      'success',
                      `Updated ${stockBlockModal.name} qty to ${nextVal} ${stockBlockModal.unit}.`
                    );
                    setStockBlockModal(null);
                  } else if (res.error) {
                    showTempFeedback('error', res.error);
                  }
                }}
                className="h-10 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white cursor-pointer"
              >
                Apply Qty
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
