import React, { useState } from 'react';
import { CheckCircle2, Edit3, PackageCheck, Plus, RotateCcw, ScanLine, Trash2, X } from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  InventoryItem,
  PurchaseOrderItem,
  PurchaseOrderRecord,
  PurchaseOrderStatus,
} from '../types/erp';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { ScanHint } from '../types/scan';

interface PurchaseOrdersPanelProps {
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrderRecord[];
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
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 transition-colors';

const PO_BADGE_STYLE: Record<PurchaseOrderStatus, string> = {
  RFQ: 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800',
  Ordered:
    'border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10',
  Received:
    'border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10',
  Cancelled:
    'border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10',
};

export const PurchaseOrdersPanel: React.FC<PurchaseOrdersPanelProps> = ({
  inventory,
  purchaseOrders,
  onAddPurchaseOrder,
  onUpdatePurchaseOrder,
  onUpdatePurchaseOrderStatus,
  onReceivePurchaseOrder,
  onReturnPurchaseOrder,
  onDeletePurchaseOrder,
  onOpenScanner,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrderRecord | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Credit'>(
    'Cash'
  );
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [itemQty, setItemQty] = useState('10');
  const [itemCost, setItemCost] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelectStockItem = (id: string) => {
    setSelectedItemId(id);
    const match = inventory.find((i) => i.id === id);
    if (match) {
      setItemCost(String(match.purchasePrice ?? match.unitPrice ?? 0));
    }
  };

  const handleAddPoLine = () => {
    const stock = inventory.find((i) => i.id === selectedItemId);
    const qty = Number(itemQty);
    const cost = Number(itemCost);
    if (!stock || !qty || qty <= 0 || Number.isNaN(cost) || cost < 0) {
      setError('Select a stock item and enter valid quantity and purchase rate.');
      return;
    }
    setError(null);
    setPoItems((prev) => [
      ...prev,
      {
        itemId: stock.id,
        sku: stock.sku,
        name: stock.name,
        unit: stock.unit,
        quantity: qty,
        unitCost: cost,
      },
    ]);
    setSelectedItemId('');
    setItemQty('10');
    setItemCost('');
  };

  const poDraftTotal = poItems.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);

  const resetPoForm = () => {
    setEditingPoId(null);
    setSupplierName('');
    setSupplierPhone('');
    setExpectedDate('');
    setPaymentMode('Cash');
    setPoItems([]);
    setShowForm(false);
  };

  const handleSavePo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim()) {
      setError('Enter supplier name.');
      return;
    }
    if (poItems.length === 0) {
      setError('Add at least one stock item to the Purchase Order.');
      return;
    }
    setError(null);
    if (editingPoId) {
      onUpdatePurchaseOrder(editingPoId, {
        expectedDate: expectedDate || undefined,
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim() || undefined,
        paymentMode,
        items: poItems,
        totalAmount: Number(poDraftTotal.toFixed(2)),
      });
      resetPoForm();
      setNotice('Purchase Order updated cleanly.');
    } else {
      onAddPurchaseOrder({
        date: getTodayDateString(),
        expectedDate: expectedDate || undefined,
        supplierName: supplierName.trim(),
        supplierPhone: supplierPhone.trim() || undefined,
        paymentMode,
        items: poItems,
        totalAmount: Number(poDraftTotal.toFixed(2)),
        status: 'RFQ',
      });
      resetPoForm();
      setNotice('Purchase Order (RFQ) created. Click "Receive Stock" once goods arrive to auto-update inventory.');
    }
    window.setTimeout(() => setNotice(null), 5000);
  };

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <PackageCheck className="w-5 h-5 text-indigo-600 dark:text-cyan-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Purchase Orders (Auto Stock-In)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Odoo-style RFQ → Ordered → Receive Goods (auto-adds received Qty to Stock &amp; logs Purchase bill).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => onOpenScanner('purchase_order')}
              className="h-9 px-3.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Scan PO</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (showForm) resetPoForm();
              else setShowForm(true);
            }}
            className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Close Builder' : 'New Purchase Order'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="mx-5 mt-4 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="mx-5 mt-4 rounded-lg border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSavePo}
          className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b0f17]/70 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Supplier Name *
              </label>
              <input
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Wholesale distributor"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Supplier Phone
              </label>
              <input
                type="tel"
                value={supplierPhone}
                onChange={(e) => setSupplierPhone(e.target.value)}
                placeholder="+91 98..."
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Expected Delivery
              </label>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) =>
                  setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit')
                }
                className={FIELD_CLASS}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Credit">Credit</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] text-slate-500 mb-1">Stock Product</label>
              <select
                value={selectedItemId}
                onChange={(e) => handleSelectStockItem(e.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Choose item from inventory...</option>
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (In stock: {i.quantity} {i.unit})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Order Qty</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                placeholder="144"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] text-slate-500 mb-1">Purchase Rate (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={itemCost}
                onChange={(e) => setItemCost(e.target.value)}
                placeholder="0.00"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={handleAddPoLine}
                className="w-full h-10 px-3 rounded-lg bg-slate-900 dark:bg-cyan-600 text-white text-xs font-semibold cursor-pointer"
              >
                + Add Item
              </button>
            </div>
          </div>

          {poItems.length > 0 && (
            <div className="space-y-2">
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#111827] text-xs">
                {poItems.map((line, idx) => (
                  <div
                    key={`${line.itemId}_${idx}`}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100 min-w-[140px]">
                      {line.name} ({line.unit})
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          setPoItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                            )
                          )
                        }
                        title="Quantity"
                        className="w-20 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] font-mono text-xs text-right"
                      />
                      <span className="text-slate-400">×</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitCost}
                        onChange={(e) =>
                          setPoItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, unitCost: Number(e.target.value) || 0 } : row
                            )
                          )
                        }
                        title="Rate"
                        className="w-24 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] font-mono text-xs text-right"
                      />
                      <span className="font-mono font-semibold tabular-nums w-24 text-right">
                        {formatINR(line.quantity * line.unitCost)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-4 pt-1">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  PO Total:{' '}
                  <strong className="font-mono text-sm text-slate-900 dark:text-emerald-400">
                    {formatINR(poDraftTotal)}
                  </strong>
                </span>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {editingPoId ? 'Save Changes' : 'Save Purchase Order (RFQ)'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {purchaseOrders.length === 0 ? (
        <div className="py-8 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No Purchase Orders yet. Create a PO to auto-increment inventory when supplier stock arrives.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {purchaseOrders.map((po) => (
            <div
              key={po.id}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-700 dark:text-cyan-400">
                    {po.poNumber}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${PO_BADGE_STYLE[po.status]}`}
                  >
                    {po.status}
                  </span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {po.supplierName}
                  </span>
                  {po.isReturned && (
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300">
                      Returned (Debit Note)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {po.items.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums mr-1">
                  {formatINR(po.totalAmount)}
                </span>
                {po.status === 'RFQ' && (
                  <button
                    type="button"
                    onClick={() => onUpdatePurchaseOrderStatus(po.id, 'Ordered')}
                    className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium cursor-pointer"
                  >
                    Confirm Order
                  </button>
                )}
                {po.status !== 'Received' && po.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = onReceivePurchaseOrder(po.id);
                      if (res.ok) {
                        setNotice(
                          `Received ${po.poNumber}! Inventory stock increased and Purchase bill recorded.`
                        );
                        window.setTimeout(() => setNotice(null), 5000);
                      } else {
                        setError(res.error || 'Could not receive stock.');
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Receive Stock</span>
                  </button>
                )}
                {po.status === 'Received' && !po.isReturned && onReturnPurchaseOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = onReturnPurchaseOrder(po.id);
                      if (res.ok) {
                        setNotice(
                          `Debit Note issued for ${po.poNumber}. Stock deducted and supplier ledger adjusted.`
                        );
                        window.setTimeout(() => setNotice(null), 5000);
                      } else {
                        setError(res.error || 'Could not issue Debit Note.');
                      }
                    }}
                    title="Issue Purchase Return / Debit Note"
                    className="h-8 px-2.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Debit Note</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingPoId(po.id);
                    setSupplierName(po.supplierName);
                    setSupplierPhone(po.supplierPhone || '');
                    setExpectedDate(po.expectedDate || '');
                    setPaymentMode(po.paymentMode);
                    setPoItems(po.items.map((i) => ({ ...i })));
                    setShowForm(true);
                  }}
                  aria-label="Edit purchase order"
                  title="Edit PO"
                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-cyan-400 flex items-center justify-center cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(po)}
                  aria-label="Delete purchase order"
                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          open
          title="Delete Purchase Order"
          subtitle={`${deleteTarget.poNumber} · ${deleteTarget.supplierName}`}
          details={[
            { label: 'PO Number', value: deleteTarget.poNumber, mono: true, highlight: 'cyan' },
            { label: 'Supplier', value: deleteTarget.supplierName },
            { label: 'Status', value: deleteTarget.isReturned ? 'Received (Returned)' : deleteTarget.status },
            { label: 'Payment Mode', value: deleteTarget.paymentMode },
            { label: 'Total Amount', value: formatINR(deleteTarget.totalAmount), mono: true, highlight: 'emerald' },
          ]}
          warnings={
            deleteTarget.status === 'Received'
              ? [
                  ...(deleteTarget.isReturned
                    ? ['This PO was already returned via Debit Note, so stock will not be deducted twice.']
                    : ['Purchased item quantities will be deducted back from Stock Inventory.']),
                  deleteTarget.paymentMode === 'Credit'
                    ? 'Linked Credit Purchase bill (and any Debit Note) will be removed and Supplier Payable recalculated.'
                    : `Linked ${deleteTarget.paymentMode} Purchase bill (and any Debit Note) will be removed and Cash/Bank balance updated.`,
                  'Synced to localStorage and connected Firebase Firestore.',
                ]
              : [
                  'Deletes this draft/ordered Purchase Order. No stock or bank entries have been posted for it yet.',
                ]
          }
          confirmLabel="Delete Purchase Order"
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => {
            onDeletePurchaseOrder(deleteTarget.id);
            setDeleteTarget(null);
          }}
        />
      )}
    </section>
  );
};
