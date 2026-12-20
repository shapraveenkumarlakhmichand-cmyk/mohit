import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileText,
  Kanban,
  MessageCircle,
  Plus,
  Printer,
  ScanLine,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  BusinessProfile,
  CartItem,
  CrmLeadRecord,
  CrmLeadStage,
  InventoryItem,
  PartyRecord,
  QuotationRecord,
  QuotationStatus,
  SalesReceipt,
} from '../types/erp';
import { ReceiptModal } from './ReceiptModal';
import { ScanHint } from '../types/scan';

interface QuotationsCrmViewProps {
  profile: BusinessProfile;
  inventory: InventoryItem[];
  customers: PartyRecord[];
  quotations: QuotationRecord[];
  crmLeads: CrmLeadRecord[];
  onAddQuotation: (quote: Omit<QuotationRecord, 'id' | 'quoteNumber' | 'createdAt'>) => void;
  onUpdateQuotation: (
    id: string,
    patch: Omit<QuotationRecord, 'id' | 'quoteNumber' | 'createdAt'>
  ) => void;
  onUpdateQuotationStatus: (id: string, status: QuotationStatus) => void;
  onDeleteQuotation: (id: string) => void;
  onConvertQuotationToInvoice: (
    quoteId: string,
    paymentMode: 'Cash' | 'UPI' | 'Credit'
  ) => { ok: boolean; error?: string; receipt?: SalesReceipt };
  onAddCrmLead: (lead: Omit<CrmLeadRecord, 'id' | 'createdAt'>) => void;
  onUpdateCrmLead: (id: string, patch: Partial<Omit<CrmLeadRecord, 'id' | 'createdAt'>>) => void;
  onUpdateCrmLeadStage: (id: string, stage: CrmLeadStage) => void;
  onDeleteCrmLead: (id: string) => void;
  onPromoteLeadToCustomer: (lead: CrmLeadRecord) => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

const FIELD_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 transition-colors';

const QUOTE_STATUS_STYLES: Record<QuotationStatus, string> = {
  Draft: 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/70',
  Sent: 'border-cyan-200 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-500/10',
  Confirmed:
    'border-indigo-200 dark:border-indigo-500/40 text-indigo-800 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10',
  Invoiced:
    'border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10',
  Cancelled:
    'border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10',
};

const CRM_STAGES: CrmLeadStage[] = ['New', 'Qualified', 'Proposal', 'Won', 'Lost'];

const STAGE_ACCENTS: Record<CrmLeadStage, string> = {
  New: 'border-t-slate-400 dark:border-t-slate-500',
  Qualified: 'border-t-cyan-500',
  Proposal: 'border-t-indigo-500',
  Won: 'border-t-emerald-500',
  Lost: 'border-t-rose-500',
};

function addDays(dateStr: string, days: number): string {
  const base = new Date(dateStr || getTodayDateString());
  if (Number.isNaN(base.getTime())) return getTodayDateString();
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

export const QuotationsCrmView: React.FC<QuotationsCrmViewProps> = ({
  profile,
  inventory,
  customers,
  quotations,
  crmLeads,
  onAddQuotation,
  onUpdateQuotation,
  onUpdateQuotationStatus,
  onDeleteQuotation,
  onConvertQuotationToInvoice,
  onAddCrmLead,
  onUpdateCrmLead,
  onUpdateCrmLeadStage,
  onDeleteCrmLead,
  onPromoteLeadToCustomer,
  onOpenScanner,
}) => {
  const [subTab, setSubTab] = useState<'quotations' | 'crm'>('quotations');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Preview state (reuses ReceiptModal for A6 Quotation or Converted Invoice)
  const [previewDoc, setPreviewDoc] = useState<{
    receipt: SalesReceipt;
    label?: string;
  } | null>(null);

  // Quotation builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [editingQuoteStatus, setEditingQuoteStatus] = useState<QuotationStatus>('Draft');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [validUntil, setValidUntil] = useState(() => addDays(getTodayDateString(), 7));
  const [showGstDetails, setShowGstDetails] = useState(Boolean(profile.gstNumber.trim()));
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteItems, setQuoteItems] = useState<CartItem[]>([]);

  // Quick line item fields inside quote builder
  const [pickItemId, setPickItemId] = useState('');
  const [lineName, setLineName] = useState('');
  const [lineQty, setLineQty] = useState('1');
  const [lineUnit, setLineUnit] = useState('Pcs');
  const [lineRate, setLineRate] = useState('');
  const [lineGst, setLineGst] = useState('0');
  const [lineHsn, setLineHsn] = useState('');

  // Status filter
  const [quoteFilter, setQuoteFilter] = useState<'All' | QuotationStatus>('All');
  const [convertPaymentModes, setConvertPaymentModes] = useState<
    Record<string, 'Cash' | 'UPI' | 'Credit'>
  >({});

  // CRM Lead form state
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null);
  const [leadStage, setLeadStage] = useState<CrmLeadStage>('New');
  const [leadTitle, setLeadTitle] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadContact, setLeadContact] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadCity, setLeadCity] = useState('');
  const [leadValue, setLeadValue] = useState('');
  const [leadFollowUp, setLeadFollowUp] = useState('');
  const [leadNotes, setLeadNotes] = useState('');

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const handleSelectCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const match = customers.find((c) => c.id === customerId);
    if (match) {
      setPartyName(match.name);
      setPartyPhone(match.phone || '');
    }
  };

  const handlePickInventoryItem = (id: string) => {
    setPickItemId(id);
    const item = inventory.find((i) => i.id === id);
    if (!item) return;
    setLineName(item.name);
    setLineUnit(item.unit || 'Pcs');
    setLineRate(String(item.unitPrice));
    setLineGst(String(item.gstPercent ?? 0));
    setLineHsn(item.hsnCode || '');
  };

  const handleAddLineToQuote = () => {
    const cleanName = lineName.trim();
    const qty = Number(lineQty);
    const rate = Number(lineRate);
    if (!cleanName || !qty || qty <= 0 || Number.isNaN(rate) || rate < 0) {
      showNotice('err', 'Enter item name, valid quantity, and rate.');
      return;
    }

    const inv = pickItemId ? inventory.find((i) => i.id === pickItemId) : undefined;
    const item: CartItem = {
      itemId: inv ? inv.id : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sku: inv ? inv.sku : 'CUSTOM',
      name: cleanName,
      unit: lineUnit.trim() || 'Pcs',
      unitPrice: rate,
      gstPercent: Number(lineGst) || 0,
      hsnCode: lineHsn.trim() || undefined,
      quantity: qty,
    };

    setQuoteItems((prev) => [...prev, item]);
    setPickItemId('');
    setLineName('');
    setLineQty('1');
    setLineRate('');
    setLineGst('0');
    setLineHsn('');
  };

  const draftTotals = useMemo(() => {
    let subtotal = 0;
    let gstTotal = 0;
    for (const item of quoteItems) {
      const base = item.quantity * item.unitPrice;
      const gst = showGstDetails ? (base * (item.gstPercent || 0)) / 100 : 0;
      subtotal += base;
      gstTotal += gst;
    }
    return {
      subtotal: Number(subtotal.toFixed(2)),
      gstTotal: Number(gstTotal.toFixed(2)),
      grandTotal: Number((subtotal + gstTotal).toFixed(2)),
    };
  }, [quoteItems, showGstDetails]);

  const resetQuoteBuilder = () => {
    setShowBuilder(false);
    setEditingQuoteId(null);
    setEditingQuoteStatus('Draft');
    setSelectedCustomerId('');
    setPartyName('');
    setPartyPhone('');
    setQuoteNotes('');
    setQuoteItems([]);
  };

  const handleSaveQuotation = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanParty = partyName.trim();
    if (!cleanParty) {
      showNotice('err', 'Please enter or select a Customer / Party Name.');
      return;
    }
    if (quoteItems.length === 0) {
      showNotice('err', 'Add at least one item to create a quotation.');
      return;
    }
    const matchedCustomer = selectedCustomerId
      ? customers.find((c) => c.id === selectedCustomerId)
      : undefined;

    const normalizedItems = quoteItems.map((i) => ({
      ...i,
      gstPercent: showGstDetails ? i.gstPercent || 0 : 0,
      hsnCode: showGstDetails ? i.hsnCode : undefined,
    }));

    const hasGst =
      showGstDetails &&
      (Boolean(profile.gstNumber.trim()) ||
        Boolean(matchedCustomer?.gstin?.trim()) ||
        normalizedItems.some((i) => i.gstPercent > 0 || Boolean(i.hsnCode?.trim())));

    const payload: Omit<QuotationRecord, 'id' | 'quoteNumber' | 'createdAt'> = {
      date: getTodayDateString(),
      validUntil: validUntil || addDays(getTodayDateString(), 7),
      customerId: matchedCustomer?.id,
      partyName: cleanParty,
      partyGstin: showGstDetails ? matchedCustomer?.gstin : undefined,
      partyPhone: partyPhone.trim() || matchedCustomer?.phone,
      items: normalizedItems,
      subtotal: draftTotals.subtotal,
      gstTotal: draftTotals.gstTotal,
      grandTotal: draftTotals.grandTotal,
      showGstDetails: hasGst,
      notes: quoteNotes.trim() || undefined,
      status: editingQuoteId ? editingQuoteStatus : 'Draft',
    };

    if (editingQuoteId) {
      onUpdateQuotation(editingQuoteId, payload);
      resetQuoteBuilder();
      showNotice('ok', 'Quotation updated cleanly.');
    } else {
      onAddQuotation(payload);
      resetQuoteBuilder();
      showNotice('ok', 'Quotation saved cleanly.');
    }
  };

  const openQuotePreview = (q: QuotationRecord) => {
    const pseudoReceipt: SalesReceipt = {
      id: q.id,
      invoiceNumber: q.quoteNumber,
      date: q.date,
      time: `Valid: ${q.validUntil}`,
      partyName: q.partyName,
      partyGstin: q.partyGstin,
      paymentMode: 'Cash',
      items: q.items,
      subtotal: q.subtotal,
      gstTotal: q.gstTotal,
      grandTotal: q.grandTotal,
      showGstDetails: q.showGstDetails,
      createdAt: q.createdAt,
    };
    setPreviewDoc({ receipt: pseudoReceipt, label: 'QUOTATION' });
  };

  const handleConvertQuote = (q: QuotationRecord) => {
    const mode = convertPaymentModes[q.id] || 'Cash';
    const res = onConvertQuotationToInvoice(q.id, mode);
    if (!res.ok) {
      showNotice('err', res.error || 'Could not convert quotation to invoice.');
      return;
    }
    if (res.receipt) {
      setPreviewDoc({ receipt: res.receipt });
    }
    showNotice('ok', `Converted ${q.quoteNumber} into invoice ${res.receipt?.invoiceNumber || ''}.`);
  };

  const buildQuoteWhatsappHref = (q: QuotationRecord) => {
    const brand = profile.businessName.trim() || 'MOHIT';
    const lines = [
      `*${brand} — Quotation ${q.quoteNumber}*`,
      `Date: ${q.date} | Valid Until: ${q.validUntil}`,
      `Customer: ${q.partyName}`,
      '',
      ...q.items.map(
        (i, idx) =>
          `${idx + 1}. ${i.name} — ${i.quantity} ${i.unit} × ${formatINR(i.unitPrice)} = ${formatINR(i.quantity * i.unitPrice)}`
      ),
      '',
      `*Estimated Total: ${formatINR(q.grandTotal)}*`,
      q.notes ? `Note: ${q.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const digits = (q.partyPhone || '').replace(/\D/g, '');
    return digits.length >= 10
      ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(lines)}`
      : `https://wa.me/?text=${encodeURIComponent(lines)}`;
  };

  const resetLeadForm = () => {
    setEditingLeadId(null);
    setLeadStage('New');
    setLeadTitle('');
    setLeadCompany('');
    setLeadContact('');
    setLeadPhone('');
    setLeadCity('');
    setLeadValue('');
    setLeadFollowUp('');
    setLeadNotes('');
  };

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadTitle.trim() && !leadCompany.trim()) return;
    const payload = {
      title: leadTitle.trim() || `${leadCompany.trim()} Requirement`,
      companyName: leadCompany.trim() || leadContact.trim() || 'Prospect',
      contactName: leadContact.trim() || leadCompany.trim() || 'Contact',
      phone: leadPhone.trim(),
      city: leadCity.trim() || undefined,
      expectedValue: Number(leadValue) || 0,
      nextFollowUp: leadFollowUp || undefined,
      notes: leadNotes.trim() || undefined,
      stage: editingLeadId ? leadStage : ('New' as CrmLeadStage),
    };
    if (editingLeadId) {
      onUpdateCrmLead(editingLeadId, payload);
      resetLeadForm();
      showNotice('ok', 'Lead updated cleanly.');
    } else {
      onAddCrmLead(payload);
      resetLeadForm();
      showNotice('ok', 'Lead added to CRM Pipeline.');
    }
  };

  const filteredQuotes =
    quoteFilter === 'All' ? quotations : quotations.filter((q) => q.status === quoteFilter);

  const openQuoteValue = quotations
    .filter((q) => q.status !== 'Cancelled' && q.status !== 'Invoiced')
    .reduce((sum, q) => sum + q.grandTotal, 0);

  const pipelineValue = crmLeads
    .filter((l) => l.stage !== 'Lost')
    .reduce((sum, l) => sum + l.expectedValue, 0);

  return (
    <div className="space-y-6">
      <ReceiptModal
        receipt={previewDoc?.receipt ?? null}
        profile={profile}
        documentLabel={previewDoc?.label}
        onClose={() => setPreviewDoc(null)}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Quotations &amp; CRM Pipeline
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Odoo-style estimates, 1-click Invoice conversion, and visual lead tracking.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('quotations')}
            className={`h-10 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'quotations'
                ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Quotations ({quotations.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('crm')}
            className={`h-10 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'crm'
                ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            <span>CRM Leads ({crmLeads.length})</span>
          </button>
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => onOpenScanner(subTab === 'crm' ? 'crm_lead' : 'quotation')}
              className="h-10 px-3.5 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ml-1"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{subTab === 'crm' ? 'Scan Lead' : 'Scan Quote'}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {subTab === 'quotations' ? (
        <div className="space-y-5">
          {/* Summary strip + Create button */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <span className="text-xs text-slate-500 dark:text-slate-400">Open Quotes Value</span>
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-cyan-400 tabular-nums mt-1">
                {formatINR(openQuoteValue)}
              </p>
            </div>
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <span className="text-xs text-slate-500 dark:text-slate-400">Converted to Invoice</span>
              <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {quotations.filter((q) => q.status === 'Invoiced').length}
              </p>
            </div>
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  New Estimate
                </span>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bulk Qty &amp; 1-Click Bill
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showBuilder) resetQuoteBuilder();
                  else setShowBuilder(true);
                }}
                className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{showBuilder ? 'Close' : 'New Quotation'}</span>
              </button>
            </div>
          </div>

          {/* Quotation Builder Form */}
          {showBuilder && (
            <form
              onSubmit={handleSaveQuotation}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  {editingQuoteId ? 'Edit Quotation / Estimate' : 'Create New Quotation / Estimate'}
                </h2>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showGstDetails}
                    onChange={(e) => setShowGstDetails(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                  />
                  <span>Include GST / HSN</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Select Customer (Optional)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className={FIELD_CLASS}
                  >
                    <option value="">-- Custom / New Party --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Customer Firm / Party Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="e.g. Sharma General Store"
                    className={FIELD_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Phone (for WhatsApp)
                  </label>
                  <input
                    type="tel"
                    value={partyPhone}
                    onChange={(e) => setPartyPhone(e.target.value)}
                    placeholder="+91 98..."
                    className={`${FIELD_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className={`${FIELD_CLASS} font-mono`}
                  />
                </div>
              </div>

              {/* Add Item Row */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3.5 space-y-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Add Items (pick from stock or type custom item &amp; bulk Qty)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 gap-2.5 items-end">
                  <div className="col-span-2 sm:col-span-3 lg:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">From Stock</label>
                    <select
                      value={pickItemId}
                      onChange={(e) => handlePickInventoryItem(e.target.value)}
                      className={FIELD_CLASS}
                    >
                      <option value="">Custom Item</option>
                      {inventory.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.quantity} {i.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-3 lg:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">Item Name</label>
                    <input
                      type="text"
                      value={lineName}
                      onChange={(e) => setLineName(e.target.value)}
                      placeholder="e.g. Veet"
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2 lg:col-span-1">
                    <label className="block text-[11px] text-slate-500 mb-1">Qty</label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={lineQty}
                      onChange={(e) => setLineQty(e.target.value)}
                      placeholder="144"
                      className={`${FIELD_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-1 lg:col-span-1">
                    <label className="block text-[11px] text-slate-500 mb-1">Unit</label>
                    <input
                      type="text"
                      value={lineUnit}
                      onChange={(e) => setLineUnit(e.target.value)}
                      placeholder="Pcs"
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2 lg:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={lineRate}
                      onChange={(e) => setLineRate(e.target.value)}
                      placeholder="90"
                      className={`${FIELD_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  {showGstDetails && (
                    <>
                      <div className="col-span-1 sm:col-span-1 lg:col-span-1">
                        <label className="block text-[11px] text-slate-500 mb-1">GST %</label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={lineGst}
                          onChange={(e) => setLineGst(e.target.value)}
                          className={`${FIELD_CLASS} font-mono tabular-nums`}
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-2 lg:col-span-1">
                        <label className="block text-[11px] text-slate-500 mb-1">HSN</label>
                        <input
                          type="text"
                          value={lineHsn}
                          onChange={(e) => setLineHsn(e.target.value)}
                          placeholder="HSN"
                          className={`${FIELD_CLASS} font-mono`}
                        />
                      </div>
                    </>
                  )}
                  <div className={showGstDetails ? 'col-span-2 lg:col-span-12 flex justify-end' : 'col-span-2 sm:col-span-1 lg:col-span-2'}>
                    <button
                      type="button"
                      onClick={handleAddLineToQuote}
                      className="h-10 w-full lg:w-auto px-4 rounded-lg bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Line</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Draft Items Table */}
              {quoteItems.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3">Unit</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                        {showGstDetails && <th className="py-2 px-3 text-right">GST%</th>}
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {quoteItems.map((it, idx) => {
                        const base = it.quantity * it.unitPrice;
                        const total =
                          base + (showGstDetails ? (base * (it.gstPercent || 0)) / 100 : 0);
                        return (
                          <tr key={`${it.itemId}_${idx}`}>
                            <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                              {it.name}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={it.quantity}
                                onChange={(e) =>
                                  setQuoteItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                                    )
                                  )
                                }
                                className="w-20 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] font-mono text-xs text-right"
                              />
                            </td>
                            <td className="py-2 px-3">{it.unit}</td>
                            <td className="py-2 px-3 text-right">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={it.unitPrice}
                                onChange={(e) =>
                                  setQuoteItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, unitPrice: Number(e.target.value) || 0 } : row
                                    )
                                  )
                                }
                                className="w-24 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] font-mono text-xs text-right"
                              />
                            </td>
                            {showGstDetails && (
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {it.gstPercent}%
                              </td>
                            )}
                            <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                              {formatINR(total)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteItems((prev) => prev.filter((_, i) => i !== idx))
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

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
                <div className="flex-1 max-w-md">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Notes / Terms (Optional)
                  </label>
                  <input
                    type="text"
                    value={quoteNotes}
                    onChange={(e) => setQuoteNotes(e.target.value)}
                    placeholder="e.g. Rates valid for 7 days, freight extra"
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-[11px] text-slate-500 block">Estimated Total</span>
                    <span className="font-mono text-lg font-bold text-slate-900 dark:text-emerald-400 tabular-nums">
                      {formatINR(draftTotals.grandTotal)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>{editingQuoteId ? 'Save Changes' : 'Save Quotation'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center gap-2">
            {(['All', 'Draft', 'Sent', 'Confirmed', 'Invoiced', 'Cancelled'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setQuoteFilter(st)}
                  className={`h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    quoteFilter === st
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>

          {/* Quotations List */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredQuotes.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No quotations found. Click &ldquo;New Quotation&rdquo; to send an estimate and
                convert it to a bill in one click.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQuotes.map((q) => (
                  <div
                    key={q.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-xs font-bold text-indigo-700 dark:text-cyan-400">
                          {q.quoteNumber}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${QUOTE_STATUS_STYLES[q.status]}`}
                        >
                          {q.status}
                        </span>
                        {q.linkedInvoiceNumber && (
                          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                            → {q.linkedInvoiceNumber}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-50 truncate">
                        {q.partyName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {q.items.length} item{q.items.length === 1 ? '' : 's'} · Date: {q.date} ·
                        Valid until: {q.validUntil}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums mr-2">
                        {formatINR(q.grandTotal)}
                      </span>

                      <button
                        type="button"
                        onClick={() => openQuotePreview(q)}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>A6 Preview</span>
                      </button>

                      <a
                        href={buildQuoteWhatsappHref(q)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>

                      {q.status === 'Draft' && (
                        <button
                          type="button"
                          onClick={() => onUpdateQuotationStatus(q.id, 'Sent')}
                          className="h-9 px-3 rounded-lg border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 text-xs font-medium cursor-pointer"
                        >
                          Mark Sent
                        </button>
                      )}

                      {q.status === 'Sent' && (
                        <button
                          type="button"
                          onClick={() => onUpdateQuotationStatus(q.id, 'Confirmed')}
                          className="h-9 px-3 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-indigo-300 text-xs font-medium cursor-pointer"
                        >
                          Confirm Order
                        </button>
                      )}

                      {q.status !== 'Invoiced' && q.status !== 'Cancelled' && (
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            aria-label="Invoice payment mode"
                            value={convertPaymentModes[q.id] || 'Cash'}
                            onChange={(e) =>
                              setConvertPaymentModes((prev) => ({
                                ...prev,
                                [q.id]: e.target.value as 'Cash' | 'UPI' | 'Credit',
                              }))
                            }
                            className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-800 dark:text-slate-100"
                          >
                            <option value="Cash">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="Credit">Credit</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleConvertQuote(q)}
                            className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Convert to Bill</span>
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuoteId(q.id);
                          setEditingQuoteStatus(q.status);
                          setSelectedCustomerId(q.customerId || '');
                          setPartyName(q.partyName);
                          setPartyPhone(q.partyPhone || '');
                          setValidUntil(q.validUntil);
                          setShowGstDetails(Boolean(q.showGstDetails));
                          setQuoteNotes(q.notes || '');
                          setQuoteItems(q.items.map((i) => ({ ...i })));
                          setShowBuilder(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        aria-label="Edit quotation"
                        title="Edit quotation"
                        className="h-9 w-9 rounded-lg border border-transparent hover:border-indigo-200 dark:hover:border-cyan-500/30 text-slate-400 hover:text-indigo-600 dark:hover:text-cyan-400 flex items-center justify-center cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteQuotation(q.id)}
                        aria-label="Delete quotation"
                        className="h-9 w-9 rounded-lg border border-transparent hover:border-rose-200 dark:hover:border-rose-500/30 text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CRM Leads Pipeline */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Active Pipeline Value (Excluding Lost)
              </span>
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-emerald-400 tabular-nums mt-0.5">
                {formatINR(pipelineValue)}
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Move leads across stages and convert Won deals straight to Customers.
            </span>
          </div>

          <form
            onSubmit={handleCreateLead}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Deal / Requirement *
              </label>
              <input
                type="text"
                required
                value={leadTitle}
                onChange={(e) => setLeadTitle(e.target.value)}
                placeholder="e.g. Monthly Wholesale Order"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Company / Shop Name
              </label>
              <input
                type="text"
                value={leadCompany}
                onChange={(e) => setLeadCompany(e.target.value)}
                placeholder="Party name"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Contact &amp; Phone
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={leadContact}
                  onChange={(e) => setLeadContact(e.target.value)}
                  placeholder="Name"
                  className={FIELD_CLASS}
                />
                <input
                  type="tel"
                  value={leadPhone}
                  onChange={(e) => setLeadPhone(e.target.value)}
                  placeholder="98..."
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Expected Value (₹)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={leadValue}
                onChange={(e) => setLeadValue(e.target.value)}
                placeholder="25000"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                City
              </label>
              <input
                type="text"
                value={leadCity}
                onChange={(e) => setLeadCity(e.target.value)}
                placeholder="City"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Next Follow-up Date
              </label>
              <input
                type="date"
                value={leadFollowUp}
                onChange={(e) => setLeadFollowUp(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={leadNotes}
                onChange={(e) => setLeadNotes(e.target.value)}
                placeholder="Follow-up note..."
                className={FIELD_CLASS}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingLeadId ? 'Save Lead' : 'Add Lead'}</span>
              </button>
              {editingLeadId && (
                <button
                  type="button"
                  onClick={resetLeadForm}
                  aria-label="Cancel lead edit"
                  className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>

          {/* Kanban Columns */}
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 items-start">
            {CRM_STAGES.map((stage) => {
              const stageLeads = crmLeads.filter((l) => l.stage === stage);
              const stageTotal = stageLeads.reduce((s, l) => s + l.expectedValue, 0);
              const nextStageIdx = CRM_STAGES.indexOf(stage) + 1;
              const nextStage = nextStageIdx < 4 ? CRM_STAGES[nextStageIdx] : null;

              return (
                <div
                  key={stage}
                  className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 border-t-2 ${STAGE_ACCENTS[stage]} rounded-xl p-3.5 space-y-3 min-h-[200px]`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 dark:text-slate-50 uppercase tracking-wide">
                        {stage}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatINR(stageTotal)}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {stageLeads.length}
                    </span>
                  </div>

                  {stageLeads.length === 0 ? (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 py-4 text-center">
                      No leads
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {stageLeads.map((lead) => {
                        const phoneDigits = lead.phone.replace(/\D/g, '');
                        const waHref =
                          phoneDigits.length >= 10
                            ? `https://wa.me/${phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits}`
                            : null;
                        return (
                          <div
                            key={lead.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                {lead.title}
                              </p>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLeadId(lead.id);
                                    setLeadStage(lead.stage);
                                    setLeadTitle(lead.title);
                                    setLeadCompany(lead.companyName);
                                    setLeadContact(lead.contactName);
                                    setLeadPhone(lead.phone);
                                    setLeadCity(lead.city || '');
                                    setLeadValue(String(lead.expectedValue || 0));
                                    setLeadFollowUp(lead.nextFollowUp || '');
                                    setLeadNotes(lead.notes || '');
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  aria-label="Edit lead"
                                  className="text-slate-400 hover:text-indigo-600 dark:hover:text-cyan-400 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteCrmLead(lead.id)}
                                  aria-label="Delete lead"
                                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300 truncate">
                              {lead.companyName}
                              {lead.city ? ` · ${lead.city}` : ''}
                            </p>
                            <p className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatINR(lead.expectedValue)}
                            </p>
                            {lead.nextFollowUp && (
                              <p className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                                Follow-up: {lead.nextFollowUp}
                              </p>
                            )}
                            {lead.notes && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                                {lead.notes}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-medium inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Chat</span>
                                </a>
                              )}
                              {nextStage && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateCrmLeadStage(lead.id, nextStage)}
                                  className="px-2 py-1 rounded border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-cyan-300 text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{nextStage}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}
                              {stage === 'Won' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPromoteLeadToCustomer(lead);
                                    showNotice(
                                      'ok',
                                      `${lead.companyName} added to Customers & Orders.`
                                    );
                                  }}
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <UserPlus className="w-3 h-3" />
                                  <span>Add Customer</span>
                                </button>
                              )}
                              {stage !== 'Lost' && stage !== 'Won' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateCrmLeadStage(lead.id, 'Lost')}
                                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-500 text-[10.5px] cursor-pointer"
                                >
                                  Lost
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
