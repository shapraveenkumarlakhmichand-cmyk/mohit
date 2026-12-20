import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Edit3,
  LayoutGrid,
  Link as LinkIcon,
  List,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  InventoryItem,
  PurchaseOrderRecord,
  QuotationRecord,
  SalesReceipt,
  StockDamageRecord,
} from '../types/erp';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { ProductThumbnail } from './ProductThumbnail';

interface StockInventoryViewProps {
  inventory: InventoryItem[];
  damageLogs: StockDamageRecord[];
  receipts?: SalesReceipt[];
  quotations?: QuotationRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  onAddInventoryItem: (item: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
  onUpdateInventoryItem: (id: string, item: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
  onDeleteInventoryItem: (id: string) => void;
  onArchiveInventoryItem?: (id: string, archived: boolean) => void;
  onLogStockDamage: (entry: { itemId: string; quantity: number; reason: string }) => {
    ok: boolean;
    error?: string;
  };
  onUpdateStockDamage?: (
    id: string,
    patch: { itemId: string; quantity: number; reason: string; date?: string }
  ) => { ok: boolean; error?: string };
  onDeleteStockDamage?: (id: string) => void;
  onQuickAddToBill?: (item: InventoryItem) => { ok: boolean; error?: string };
}

const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

const FIELD_CLASS =
  'w-full h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors';

function getExpiryStatus(expiryDate?: string): 'expired' | 'soon' | 'ok' | null {
  if (!expiryDate) return null;
  const today = getTodayDateString();
  if (expiryDate < today) return 'expired';
  const diffMs = new Date(expiryDate).getTime() - new Date(today).getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 30) return 'soon';
  return 'ok';
}

export const StockInventoryView: React.FC<StockInventoryViewProps> = ({
  inventory,
  damageLogs,
  receipts = [],
  quotations = [],
  purchaseOrders = [],
  onAddInventoryItem,
  onUpdateInventoryItem,
  onDeleteInventoryItem,
  onArchiveInventoryItem,
  onLogStockDamage,
  onUpdateStockDamage,
  onDeleteStockDamage,
  onQuickAddToBill,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDamageId, setEditingDamageId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockStatusFilter, setStockStatusFilter] = useState<
    'all' | 'in-stock' | 'low-stock' | 'out-of-stock'
  >('all');
  const [quickBillFeedback, setQuickBillFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [deleteStockTarget, setDeleteStockTarget] = useState<InventoryItem | null>(null);
  const [deleteDamageTarget, setDeleteDamageTarget] = useState<StockDamageRecord | null>(null);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('');
  const [itemUnit, setItemUnit] = useState('Pcs');
  const [itemQty, setItemQty] = useState('');
  const [itemReorder, setItemReorder] = useState('5');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [gstPercent, setGstPercent] = useState('0');
  const [hsnCode, setHsnCode] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Stock Damage Form State
  const [damageItemId, setDamageItemId] = useState('');
  const [damageQty, setDamageQty] = useState('1');
  const [damageReason, setDamageReason] = useState('Damaged / Broken');
  const [damageFeedback, setDamageFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    inventory.forEach((item) => {
      const cat = item.category?.trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort();
  }, [inventory]);

  const usageByItemId = useMemo(() => {
    const counts = new Map<string, { invoices: number; quotes: number; pos: number; damages: number }>();
    const bump = (id: string, key: 'invoices' | 'quotes' | 'pos' | 'damages') => {
      if (!id) return;
      const prev = counts.get(id) || { invoices: 0, quotes: 0, pos: 0, damages: 0 };
      prev[key] += 1;
      counts.set(id, prev);
    };
    receipts.forEach((r) => r.items.forEach((i) => bump(i.itemId, 'invoices')));
    quotations.forEach((q) => q.items.forEach((i) => bump(i.itemId, 'quotes')));
    purchaseOrders.forEach((po) => po.items.forEach((i) => bump(i.itemId, 'pos')));
    damageLogs.forEach((d) => bump(d.itemId, 'damages'));
    return counts;
  }, [receipts, quotations, purchaseOrders, damageLogs]);

  const archivedCount = useMemo(
    () => inventory.filter((i) => i.isArchived).length,
    [inventory]
  );

  const visibleInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((item) => {
      if (!showArchived && item.isArchived) return false;
      if (categoryFilter !== 'All') {
        const cat = item.category?.trim() || 'Uncategorized';
        if (cat !== categoryFilter) return false;
      }
      const isOut = item.quantity <= 0;
      const isLow = !isOut && item.quantity <= item.reorderLevel;
      if (stockStatusFilter === 'in-stock' && (isOut || isLow)) return false;
      if (stockStatusFilter === 'low-stock' && !isLow) return false;
      if (stockStatusFilter === 'out-of-stock' && !isOut) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false) ||
        (item.category?.toLowerCase().includes(q) ?? false) ||
        (item.batchNo?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [inventory, showArchived, searchQuery, categoryFilter, stockStatusFilter]);

  const handleQuickBillClick = (item: InventoryItem) => {
    if (!onQuickAddToBill) return;
    const res = onQuickAddToBill(item);
    if (res.ok) {
      setQuickBillFeedback({
        type: 'success',
        text: `Added ${item.name} to Billing cart.`,
      });
    } else {
      setQuickBillFeedback({
        type: 'error',
        text: res.error || `Could not add ${item.name} to bill.`,
      });
    }
    window.setTimeout(() => {
      setQuickBillFeedback(null);
    }, 3000);
  };

  const activeInventory = useMemo(
    () => inventory.filter((i) => !i.isArchived),
    [inventory]
  );

  const resetForm = () => {
    setEditingId(null);
    setSku('');
    setBarcode('');
    setItemName('');
    setCategory('');
    setItemUnit('Pcs');
    setItemQty('');
    setItemReorder('5');
    setPurchasePrice('');
    setItemPrice('');
    setGstPercent('0');
    setHsnCode('');
    setBatchNo('');
    setExpiryDate('');
    setPhotoUrl('');
    setPhotoError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleEditClick = (item: InventoryItem) => {
    setEditingId(item.id);
    setSku(item.sku);
    setBarcode(item.barcode || '');
    setItemName(item.name);
    setCategory(item.category || '');
    setItemUnit(item.unit || 'Pcs');
    setItemQty(String(item.quantity));
    setItemReorder(String(item.reorderLevel));
    setPurchasePrice(item.purchasePrice !== undefined ? String(item.purchasePrice) : '');
    setItemPrice(String(item.unitPrice));
    setGstPercent(String(item.gstPercent ?? 0));
    setHsnCode(item.hsnCode || '');
    setBatchNo(item.batchNo || '');
    setExpiryDate(item.expiryDate || '');
    setPhotoUrl(item.photoUrl || '');
    setPhotoError(null);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose an image file (PNG, JPG, WEBP, or SVG).');
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('Product photo must be smaller than 1.5 MB for local storage.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' ? reader.result : '';
      if (!base64) {
        setPhotoError('Unable to read the selected image.');
        return;
      }
      setPhotoUrl(base64);
    };
    reader.onerror = () => setPhotoError('Failed to read image file.');
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;

    const payload: Omit<InventoryItem, 'id' | 'updatedAt'> = {
      sku: sku.trim().toUpperCase() || `SKU-${inventory.length + 101}`,
      barcode: barcode.trim() || undefined,
      name: itemName.trim(),
      category: category.trim() || undefined,
      unit: itemUnit.trim() || 'Pcs',
      quantity: Number(itemQty) || 0,
      reorderLevel: Math.max(0, Number(itemReorder) || 0),
      purchasePrice: purchasePrice.trim() ? Math.max(0, Number(purchasePrice) || 0) : undefined,
      unitPrice: Math.max(0, Number(itemPrice) || 0),
      gstPercent: Math.max(0, Number(gstPercent) || 0),
      hsnCode: hsnCode.trim() || undefined,
      batchNo: batchNo.trim() || undefined,
      expiryDate: expiryDate || undefined,
      damagedQuantity: editingId
        ? inventory.find((i) => i.id === editingId)?.damagedQuantity || 0
        : 0,
      photoUrl: photoUrl.trim() || undefined,
    };

    if (editingId) {
      onUpdateInventoryItem(editingId, payload);
    } else {
      onAddInventoryItem(payload);
    }
    resetForm();
  };

  const handleDamageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDamageFeedback(null);
    const qty = Number(damageQty);
    if (!damageItemId) {
      setDamageFeedback({ type: 'error', text: 'Select a product to log damage.' });
      return;
    }
    if (!qty || qty <= 0) {
      setDamageFeedback({ type: 'error', text: 'Damaged quantity must be greater than 0.' });
      return;
    }
    if (editingDamageId && onUpdateStockDamage) {
      const res = onUpdateStockDamage(editingDamageId, {
        itemId: damageItemId,
        quantity: qty,
        reason: damageReason.trim() || 'Damaged',
      });
      if (!res.ok) {
        setDamageFeedback({ type: 'error', text: res.error || 'Could not update adjustment.' });
        return;
      }
      setEditingDamageId(null);
      setDamageQty('1');
      setDamageReason('Damaged / Broken');
      setDamageFeedback({
        type: 'success',
        text: 'Stock adjustment updated & inventory recalculated.',
      });
      return;
    }
    const res = onLogStockDamage({
      itemId: damageItemId,
      quantity: qty,
      reason: damageReason.trim() || 'Damaged',
    });
    if (!res.ok) {
      setDamageFeedback({ type: 'error', text: res.error || 'Could not log damage.' });
      return;
    }
    setDamageQty('1');
    setDamageFeedback({
      type: 'success',
      text: 'Stock damage logged and quantity deducted from inventory.',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Stock &amp; Inventory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Scan barcodes, manage purchase &amp; selling prices, expiry dates, photos, and stock damage.
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Cancel Edit</span>
          </button>
        )}
      </div>

      {/* Add / Edit Stock Item Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Product / Item Name
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Wireless Barcode Scanner"
              className={FIELD_CLASS}
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Barcode / SKU
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={barcode || sku}
                onChange={(e) => {
                  const val = e.target.value;
                  setBarcode(val);
                  if (!sku || sku === barcode) {
                    setSku(val.toUpperCase());
                  }
                }}
                placeholder="Scan barcode or enter SKU"
                className={`${FIELD_CLASS} font-mono flex-1`}
              />
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="h-11 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4 text-indigo-700 dark:text-cyan-400" />
                <span>Scan Barcode</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Category (Optional)
            </label>
            <input
              type="text"
              list="stock-category-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Electronics, Grocery"
              className={FIELD_CLASS}
            />
            <datalist id="stock-category-suggestions">
              {existingCategories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Purchase Price (INR)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              placeholder="0.00"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Selling Price (INR)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              placeholder="0.00"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              GST %
            </label>
            <select
              value={gstPercent}
              onChange={(e) => setGstPercent(e.target.value)}
              className={`${FIELD_CLASS} font-mono`}
            >
              <option value="0" className="bg-white dark:bg-[#111827]">
                0% (Exempt)
              </option>
              <option value="5" className="bg-white dark:bg-[#111827]">
                5% GST
              </option>
              <option value="12" className="bg-white dark:bg-[#111827]">
                12% GST
              </option>
              <option value="18" className="bg-white dark:bg-[#111827]">
                18% GST
              </option>
              <option value="28" className="bg-white dark:bg-[#111827]">
                28% GST
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              HSN Code (Optional)
            </label>
            <input
              type="text"
              value={hsnCode}
              onChange={(e) => setHsnCode(e.target.value.toUpperCase())}
              placeholder="e.g. 3304"
              className={`${FIELD_CLASS} font-mono uppercase`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Batch No (Optional)
            </label>
            <input
              type="text"
              value={batchNo}
              onChange={(e) => setBatchNo(e.target.value.toUpperCase())}
              placeholder="e.g. B-2025-01"
              className={`${FIELD_CLASS} font-mono uppercase`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Stock Quantity
            </label>
            <input
              type="number"
              required
              value={itemQty}
              onChange={(e) => setItemQty(e.target.value)}
              placeholder="0"
              className={`${FIELD_CLASS} font-mono tabular-nums`}
            />
          </div>

          <div>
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

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Low Stock Alert Level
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
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Expiry Date (Optional)
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className={`${FIELD_CLASS} font-mono`}
            />
          </div>
        </div>

        {/* Product Photo Upload or URL */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-2 flex items-center gap-3">
            <div className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
              <ProductThumbnail
                src={photoUrl}
                alt={itemName || 'Product photo preview'}
                iconClassName="w-6 h-6 text-slate-400 dark:text-slate-500"
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 lg:hidden">
              Product Photo Preview
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Product Photo (Optional — Upload Image or Paste Image URL)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <LinkIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={photoUrl.startsWith('data:') ? '' : photoUrl}
                  onChange={(e) => {
                    setPhotoError(null);
                    setPhotoUrl(e.target.value);
                  }}
                  placeholder={
                    photoUrl.startsWith('data:')
                      ? 'Uploaded Base64 image attached'
                      : 'https://example.com/product.jpg'
                  }
                  className={`${FIELD_CLASS} pl-8`}
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handlePhotoUpload}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-11 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>Upload Image</span>
              </button>
              {photoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="h-11 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-500/10 whitespace-nowrap cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            {photoError && (
              <p className="text-xs text-red-600 dark:text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{photoError}</span>
              </p>
            )}
          </div>

          <div className="lg:col-span-3 flex justify-end">
            <button
              type="submit"
              className="w-full h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Save Changes' : 'Add Stock Item'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Visual Product Catalogue & Stock Table */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Showing <span className="font-mono">{visibleInventory.length}</span> of{' '}
              <span className="font-mono">{inventory.length}</span> product(s)
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {archivedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showArchived
                      ? 'border-amber-400 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{showArchived ? 'Hide Archived' : `Show Archived (${archivedCount})`}</span>
                </button>
              )}

              <div
                className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#0b0f17] p-0.5"
                role="group"
                aria-label="Catalogue view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === 'table'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by product name, SKU, barcode, or batch..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="All">All Categories</option>
                {existingCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="Uncategorized">Uncategorized</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                value={stockStatusFilter}
                onChange={(e) =>
                  setStockStatusFilter(
                    e.target.value as 'all' | 'in-stock' | 'low-stock' | 'out-of-stock'
                  )
                }
                aria-label="Filter by stock status"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="all">All Stock Status</option>
                <option value="in-stock">In Stock</option>
                <option value="low-stock">Low Stock</option>
                <option value="out-of-stock">Out of Stock</option>
              </select>
            </div>
          </div>

          {quickBillFeedback && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                quickBillFeedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {quickBillFeedback.text}
            </div>
          )}
        </div>

        {visibleInventory.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {inventory.length === 0
              ? 'No inventory items added yet. Add products above or scan a barcode to get started.'
              : 'No products match the selected filters or search query.'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleInventory.map((item) => {
              const isOut = item.quantity <= 0;
              const isLow = !isOut && item.quantity <= item.reorderLevel;
              const expiryState = getExpiryStatus(item.expiryDate);

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] overflow-hidden flex flex-col justify-between transition-colors hover:border-cyan-500/40 ${
                    item.isArchived ? 'opacity-65' : ''
                  }`}
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-slate-200/70 dark:bg-slate-900 overflow-hidden">
                      <ProductThumbnail
                        src={item.photoUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        iconClassName="w-8 h-8 text-slate-400 dark:text-slate-600"
                      />
                      <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                        {item.isArchived ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800/90 text-slate-200">
                            Archived
                          </span>
                        ) : isOut ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-600 text-white">
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                            Low Stock
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-600 text-white">
                            In Stock
                          </span>
                        )}
                        {expiryState === 'expired' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-700 text-white">
                            Expired
                          </span>
                        )}
                        {expiryState === 'soon' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-400 text-slate-950">
                            Exp ≤30d
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 space-y-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.category || 'Uncategorized'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono text-slate-600 dark:text-slate-400">
                        <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">
                          {item.sku}
                        </span>
                        {item.barcode && item.barcode !== item.sku && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">
                            {item.barcode}
                          </span>
                        )}
                        {item.batchNo && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">
                            B:{item.batchNo}
                          </span>
                        )}
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                        <div>
                          <p className="font-mono text-sm font-bold text-slate-900 dark:text-emerald-400 tabular-nums">
                            {formatINR(item.unitPrice)}
                          </p>
                          <p className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                            GST {item.gstPercent ?? 0}%
                            {item.purchasePrice !== undefined
                              ? ` · Buy ${formatINR(item.purchasePrice)}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono text-xs">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {item.quantity} {item.unit}
                          </p>
                          {(item.damagedQuantity || 0) > 0 && (
                            <p className="text-[10px] text-rose-500">
                              Dmg: {item.damagedQuantity}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 flex items-center gap-2">
                    {onQuickAddToBill && !item.isArchived && (
                      <button
                        type="button"
                        onClick={() => handleQuickBillClick(item)}
                        className="flex-1 h-9 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>+ Add to Bill</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleEditClick(item)}
                      aria-label={`Edit ${item.name}`}
                      className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteStockTarget(item)}
                      aria-label={`Delete ${item.name}`}
                      className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Barcode / SKU</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Stock</th>
                  <th className="py-2.5 px-4 text-right">Purchase / Sell</th>
                  <th className="py-2.5 px-4 text-right">GST</th>
                  <th className="py-2.5 px-4">Expiry</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {visibleInventory.map((item) => {
                  const isOut = item.quantity <= 0;
                  const isLow = !isOut && item.quantity <= item.reorderLevel;
                  const expiryState = getExpiryStatus(item.expiryDate);

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        item.isArchived ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3 min-w-[170px]">
                          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
                            <ProductThumbnail
                              src={item.photoUrl}
                              alt={item.name}
                              iconClassName="w-4 h-4 text-slate-400 dark:text-slate-500"
                            />
                          </div>
                          <div>
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {item.name}
                            </span>
                            {item.isArchived && (
                              <span className="ml-2 inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                Archived
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        <div>{item.barcode || item.sku}</div>
                        {item.barcode && item.sku !== item.barcode && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            {item.sku}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {item.category || 'Uncategorized'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <div>
                          {item.quantity} {item.unit}
                        </div>
                        {(item.damagedQuantity || 0) > 0 && (
                          <div className="text-[10px] text-rose-600 dark:text-rose-400">
                            Damaged: {item.damagedQuantity}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">
                          {formatINR(item.unitPrice)}
                        </div>
                        {item.purchasePrice !== undefined && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Buy: {formatINR(item.purchasePrice)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.gstPercent ?? 0}%
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                        {item.batchNo && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                            Batch: {item.batchNo}
                          </div>
                        )}
                        {item.expiryDate ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span
                              className={
                                expiryState === 'expired'
                                  ? 'text-red-600 dark:text-rose-400 font-semibold'
                                  : expiryState === 'soon'
                                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                                    : 'text-slate-600 dark:text-slate-400'
                              }
                            >
                              {item.expiryDate}
                            </span>
                            {expiryState === 'expired' && (
                              <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                                Expired
                              </span>
                            )}
                            {expiryState === 'soon' && (
                              <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                                Expiring ≤30d
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        {item.isArchived ? (
                          <span className="text-slate-500 dark:text-slate-400">Archived</span>
                        ) : isOut ? (
                          <span className="text-red-600 dark:text-rose-400">Out of Stock</span>
                        ) : isLow ? (
                          <span className="text-amber-700 dark:text-amber-400">Low Stock</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">In Stock</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditClick(item)}
                            aria-label={`Edit ${item.name}`}
                            className="p-2 rounded text-slate-400 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {onArchiveInventoryItem && (
                            <button
                              type="button"
                              onClick={() => onArchiveInventoryItem(item.id, !item.isArchived)}
                              title={item.isArchived ? 'Restore item to active stock' : 'Archive item'}
                              aria-label={item.isArchived ? `Unarchive ${item.name}` : `Archive ${item.name}`}
                              className="p-2 rounded text-slate-400 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition-colors cursor-pointer"
                            >
                              {item.isArchived ? (
                                <ArchiveRestore className="w-4 h-4" />
                              ) : (
                                <Archive className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteStockTarget(item)}
                            aria-label={`Delete ${item.name}`}
                            className="p-2 rounded text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Damage Entry Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleDamageSubmit}
          className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Stock Damage Entry
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deduct broken, expired, or lost stock from inventory.
              </p>
            </div>
          </div>

          {damageFeedback && (
            <div
              role="alert"
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                damageFeedback.type === 'error'
                  ? 'border-red-200 dark:border-rose-500/40 bg-red-50 dark:bg-rose-500/10 text-red-800 dark:text-rose-200'
                  : 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              {damageFeedback.text}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Select Product
            </label>
            <select
              value={damageItemId}
              onChange={(e) => setDamageItemId(e.target.value)}
              className={FIELD_CLASS}
            >
              <option value="" className="bg-white dark:bg-[#111827]">
                Choose item...
              </option>
              {activeInventory.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                  className="bg-white dark:bg-[#111827]"
                >
                  {item.name} (Stock: {item.quantity} {item.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Damaged Qty
              </label>
              <input
                type="number"
                min="1"
                value={damageQty}
                onChange={(e) => setDamageQty(e.target.value)}
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Reason
              </label>
              <select
                value={damageReason}
                onChange={(e) => setDamageReason(e.target.value)}
                className={FIELD_CLASS}
              >
                <option value="Damaged / Broken" className="bg-white dark:bg-[#111827]">
                  Damaged / Broken
                </option>
                <option value="Expired" className="bg-white dark:bg-[#111827]">
                  Expired
                </option>
                <option value="Spilled / Defective" className="bg-white dark:bg-[#111827]">
                  Spilled / Defective
                </option>
                <option value="Missing / Shrinkage" className="bg-white dark:bg-[#111827]">
                  Missing / Shrinkage
                </option>
              </select>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 h-11 px-4 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer transition-colors"
            >
              {editingDamageId ? 'Update Stock Adjustment' : 'Record Stock Damage'}
            </button>
            {editingDamageId && (
              <button
                type="button"
                onClick={() => {
                  setEditingDamageId(null);
                  setDamageQty('1');
                  setDamageReason('Damaged / Broken');
                  setDamageFeedback(null);
                }}
                className="h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Stock Damage History
            </h2>
          </div>
          {damageLogs.length === 0 ? (
            <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No stock damage entries recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-4">Reason</th>
                    <th className="py-2.5 px-4 text-right">Qty Deducted</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {damageLogs.slice(0, 15).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        <div>{log.date}</div>
                        {log.updatedAt && (
                          <div className="text-[9.5px] text-cyan-600 dark:text-cyan-400">
                            Edited
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {log.itemName}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{log.reason}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                        -{log.quantity}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onUpdateStockDamage && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDamageId(log.id);
                                setDamageItemId(log.itemId);
                                setDamageQty(String(log.quantity));
                                setDamageReason(log.reason);
                                setDamageFeedback(null);
                              }}
                              title="Edit stock adjustment"
                              aria-label="Edit stock adjustment"
                              className="p-1 text-slate-400 hover:text-cyan-400 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteStockDamage && (
                            <button
                              type="button"
                              onClick={() => setDeleteDamageTarget(log)}
                              title="Delete adjustment & restore stock"
                              aria-label="Delete stock adjustment"
                              className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      <BarcodeScannerModal
        isOpen={isScannerOpen}
        mode="pick-code"
        inventory={inventory}
        onClose={() => setIsScannerOpen(false)}
        onCodeCaptured={(code) => {
          setBarcode(code);
          setSku(code.toUpperCase());
        }}
      />

      {deleteStockTarget && (() => {
        const usage = usageByItemId.get(deleteStockTarget.id);
        const totalRefs =
          (usage?.invoices || 0) +
          (usage?.quotes || 0) +
          (usage?.pos || 0) +
          (usage?.damages || 0);
        const refParts: string[] = [];
        if (usage?.invoices) refParts.push(`${usage.invoices} invoice(s)`);
        if (usage?.quotes) refParts.push(`${usage.quotes} quotation(s)`);
        if (usage?.pos) refParts.push(`${usage.pos} PO(s)`);
        if (usage?.damages) refParts.push(`${usage.damages} adjustment(s)`);

        return (
          <ConfirmDeleteModal
            open
            title="Delete Stock Item"
            subtitle={deleteStockTarget.name}
            details={[
              { label: 'SKU / Barcode', value: deleteStockTarget.barcode || deleteStockTarget.sku, mono: true },
              { label: 'Current Stock', value: `${deleteStockTarget.quantity} ${deleteStockTarget.unit}`, mono: true },
              { label: 'Selling Price', value: formatINR(deleteStockTarget.unitPrice), mono: true, highlight: 'emerald' },
              {
                label: 'Past Voucher Usage',
                value: totalRefs > 0 ? refParts.join(', ') : 'Not used in any voucher',
                highlight: totalRefs > 0 ? 'amber' : 'default',
              },
            ]}
            warnings={
              totalRefs > 0
                ? [
                    `This item is referenced in ${refParts.join(', ')}. Deleting removes it from active stock and cart (historical voucher text stays intact).`,
                    'Recommended: Use "Archive Instead" to hide it from POS billing & alerts while keeping future returns/edits safe.',
                  ]
                : [
                    'Removes this item permanently from your Stock Master, localStorage, and connected Firebase Firestore.',
                  ]
            }
            confirmLabel="Delete Permanently"
            secondaryAction={
              onArchiveInventoryItem && !deleteStockTarget.isArchived
                ? {
                    label: 'Archive Instead',
                    tone: 'amber',
                    onClick: () => {
                      onArchiveInventoryItem(deleteStockTarget.id, true);
                      setDeleteStockTarget(null);
                    },
                  }
                : undefined
            }
            onClose={() => setDeleteStockTarget(null)}
            onConfirm={() => {
              onDeleteInventoryItem(deleteStockTarget.id);
              setDeleteStockTarget(null);
            }}
          />
        );
      })()}

      {deleteDamageTarget && (
        <ConfirmDeleteModal
          open
          title="Delete Stock Adjustment"
          subtitle={deleteDamageTarget.itemName}
          details={[
            { label: 'Date', value: deleteDamageTarget.date, mono: true },
            { label: 'Reason', value: deleteDamageTarget.reason },
            { label: 'Qty Deducted', value: `-${deleteDamageTarget.quantity}`, mono: true, highlight: 'amber' },
          ]}
          warnings={[
            `Deleting this entry will restore +${deleteDamageTarget.quantity} back into ${deleteDamageTarget.itemName} stock immediately.`,
            'Change syncs to localStorage and connected Firebase Firestore.',
          ]}
          confirmLabel="Delete & Restore Stock"
          onClose={() => setDeleteDamageTarget(null)}
          onConfirm={() => {
            onDeleteStockDamage?.(deleteDamageTarget.id);
            setDeleteDamageTarget(null);
          }}
        />
      )}
    </div>
  );
};
