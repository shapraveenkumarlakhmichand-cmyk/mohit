import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  Edit3,
  MessageCircle,
  MessageSquarePlus,
  Package,
  Plus,
  ScanLine,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { INDIAN_STATES } from '../constants/erpConstants';
import { formatINR } from '../services/storageService';
import {
  BusinessProfile,
  LedgerTransaction,
  OrderTrackingStatus,
  PartyRecord,
  PartyTransfer,
  PartyType,
  SalesReceipt,
} from '../types/erp';
import { ScanHint } from '../types/scan';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { PartyLedgerModal } from './PartyLedgerModal';

interface CustomersOrdersPanelProps {
  profile: BusinessProfile;
  customers: PartyRecord[];
  transactions?: LedgerTransaction[];
  receipts?: SalesReceipt[];
  partyTransfers?: PartyTransfer[];
  onAddCustomer: (party: Omit<PartyRecord, 'id' | 'createdAt'>) => void;
  onUpdateCustomer: (id: string, patch: Partial<Omit<PartyRecord, 'id' | 'createdAt'>>) => void;
  onDeleteCustomer?: (id: string) => void;
  onRecordCustomerPayment: (
    customerId: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer'
  ) => { ok: boolean; error?: string };
  onAddCustomerNote: (customerId: string, text: string) => void;
  onOpenScanner?: (hint?: ScanHint) => void;
}

const FIELD_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 transition-colors';

const ORDER_STATUSES: OrderTrackingStatus[] = ['Pending', 'Packed', 'Dispatched', 'Delivered'];

const ORDER_BADGE_STYLE: Record<OrderTrackingStatus, string> = {
  Pending:
    'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300',
  Packed:
    'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-indigo-300',
  Dispatched:
    'border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300',
  Delivered:
    'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
};

const TYPE_BADGE_STYLE: Record<PartyType, string> = {
  Customer: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  Supplier: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30',
  Both: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/30',
};

function computePartyRunningSummary(
  party: PartyRecord,
  transactions: LedgerTransaction[],
  partyTransfers: PartyTransfer[]
): { netBalance: number; side: 'Dr' | 'Cr' | 'Settled'; supplierPayable: number } {
  const key = party.name.trim().toLowerCase();
  const type = party.partyType || 'Customer';

  // Supplier side computed from credit purchases, supplier payments, debit notes, and To (Transfer)
  let supCredit = 0;
  let supPaid = 0;
  let supAdjusted = 0;
  for (const tx of transactions) {
    if (tx.partyName.trim().toLowerCase() !== key) continue;
    if (tx.type === 'purchase' && tx.paymentMode === 'Credit') supCredit += tx.amount;
    else if (tx.category === 'supplier_payment') supPaid += tx.amount;
    else if (tx.category === 'debit_return') supAdjusted += tx.amount;
  }
  for (const tr of partyTransfers) {
    if (tr.toSupplierName.trim().toLowerCase() === key) supAdjusted += tr.amount;
  }
  const supplierPayable = Math.max(0, Number((supCredit - supPaid - supAdjusted).toFixed(2)));
  const openingCr = party.openingBalanceType === 'Cr' ? party.openingBalance || 0 : 0;

  if (type === 'Supplier') {
    const net = Number((openingCr + supplierPayable - (party.balance || 0)).toFixed(2));
    if (net > 0) return { netBalance: net, side: 'Cr', supplierPayable: openingCr + supplierPayable };
    if (net < 0) return { netBalance: Math.abs(net), side: 'Dr', supplierPayable: 0 };
    return { netBalance: 0, side: 'Settled', supplierPayable: 0 };
  }

  // Customer or Both: party.balance tracks receivable (Dr), subtract any Cr payable
  const net = Number(((party.balance || 0) - (supplierPayable + openingCr)).toFixed(2));
  if (net > 0) return { netBalance: net, side: 'Dr', supplierPayable: supplierPayable + openingCr };
  if (net < 0) return { netBalance: Math.abs(net), side: 'Cr', supplierPayable: Math.abs(net) };
  return { netBalance: 0, side: 'Settled', supplierPayable: 0 };
}

export const CustomersOrdersPanel: React.FC<CustomersOrdersPanelProps> = ({
  profile,
  customers,
  transactions = [],
  receipts = [],
  partyTransfers = [],
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onRecordCustomerPayment,
  onAddCustomerNote,
  onOpenScanner,
}) => {
  const [ledgerCustomer, setLedgerCustomer] = useState<PartyRecord | null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Party Master fields
  const [custName, setCustName] = useState('');
  const [partyType, setPartyType] = useState<PartyType>('Customer');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custCity, setCustCity] = useState('');
  const [custState, setCustState] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custGstin, setCustGstin] = useState('');
  const [custBalance, setCustBalance] = useState('');
  const [openingBalanceType, setOpeningBalanceType] = useState<'Dr' | 'Cr'>('Dr');
  const [custCreditLimit, setCustCreditLimit] = useState('');
  const [orderStatus, setOrderStatus] = useState<OrderTrackingStatus | ''>('');
  const [orderFollowUpDate, setOrderFollowUpDate] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | PartyType>('All');
  const [balanceFilter, setBalanceFilter] = useState<'All' | 'Pending' | 'Cleared'>('All');
  const [orderFilter, setOrderFilter] = useState<'All' | OrderTrackingStatus>('All');

  // Modals
  const [payingCustomer, setPayingCustomer] = useState<PartyRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'Cash' | 'UPI' | 'Bank Transfer'>('Cash');

  const [orderModalPartyId, setOrderModalPartyId] = useState<string | null>(null);
  const [quickOrderStatus, setQuickOrderStatus] = useState<OrderTrackingStatus>('Pending');
  const [quickOrderDate, setQuickOrderDate] = useState('');
  const [quickOrderNotes, setQuickOrderNotes] = useState('');

  const [chatterCustomerId, setChatterCustomerId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PartyRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const chatterCustomer = chatterCustomerId
    ? customers.find((c) => c.id === chatterCustomerId) || null
    : null;
  const orderModalParty = orderModalPartyId
    ? customers.find((c) => c.id === orderModalPartyId) || null
    : null;

  const enrichedParties = useMemo(() => {
    return customers.map((c) => ({
      party: c,
      summary: computePartyRunningSummary(c, transactions, partyTransfers),
    }));
  }, [customers, transactions, partyTransfers]);

  const filteredParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedParties.filter(({ party, summary }) => {
      const pType: PartyType = party.partyType || 'Customer';
      if (typeFilter !== 'All' && pType !== typeFilter) return false;
      if (balanceFilter === 'Pending' && summary.netBalance <= 0) return false;
      if (balanceFilter === 'Cleared' && summary.netBalance > 0) return false;
      if (orderFilter !== 'All' && party.orderStatus !== orderFilter) return false;
      if (!q) return true;
      return (
        party.name.toLowerCase().includes(q) ||
        (party.phone || '').toLowerCase().includes(q) ||
        (party.email || '').toLowerCase().includes(q) ||
        (party.city || '').toLowerCase().includes(q) ||
        (party.state || '').toLowerCase().includes(q) ||
        (party.gstin || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedParties, searchQuery, typeFilter, balanceFilter, orderFilter]);

  const totalReceivable = enrichedParties.reduce(
    (s, { summary }) => s + (summary.side === 'Dr' ? summary.netBalance : 0),
    0
  );
  const totalPayable = enrichedParties.reduce(
    (s, { summary }) => s + (summary.side === 'Cr' ? summary.netBalance : 0),
    0
  );

  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCustName('');
    setPartyType('Customer');
    setCustPhone('');
    setCustEmail('');
    setCustCity('');
    setCustState('');
    setCustAddress('');
    setCustGstin('');
    setCustBalance('');
    setOpeningBalanceType('Dr');
    setCustCreditLimit('');
    setOrderStatus('');
    setOrderFollowUpDate('');
    setOrderNotes('');
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim()) return;
    const rawOpening = Math.max(0, Number(custBalance) || 0);
    const limitVal = Number(custCreditLimit) > 0 ? Number(custCreditLimit) : undefined;
    const drBalance = openingBalanceType === 'Dr' ? Number(rawOpening.toFixed(2)) : 0;

    const payload = {
      name: custName.trim(),
      partyType,
      phone: custPhone.trim(),
      email: custEmail.trim() || undefined,
      address: custAddress.trim() || undefined,
      city: custCity.trim(),
      state: custState.trim() || undefined,
      gstin: custGstin.trim().toUpperCase(),
      openingBalance: Number(rawOpening.toFixed(2)),
      openingBalanceType,
      balance: editingCustomerId
        ? drBalance
        : drBalance,
      creditLimit: limitVal,
      orderStatus: (orderStatus || undefined) as OrderTrackingStatus | undefined,
      orderFollowUpDate: orderFollowUpDate || undefined,
      orderNotes: orderNotes.trim() || undefined,
    };

    if (editingCustomerId) {
      const existing = customers.find((c) => c.id === editingCustomerId);
      onUpdateCustomer(editingCustomerId, {
        ...payload,
        // Preserve running receivable balance if user didn't change opening balance type from Dr->Dr
        balance:
          existing && openingBalanceType === (existing.openingBalanceType || 'Dr') &&
          rawOpening === (existing.openingBalance ?? existing.balance ?? 0)
            ? existing.balance
            : payload.balance,
      });
      setNotice(`Updated party "${custName.trim()}".`);
    } else {
      onAddCustomer({
        ...payload,
        notes: [],
      });
      setNotice(`Added ${partyType} "${custName.trim()}".`);
    }
    window.setTimeout(() => setNotice(null), 3500);
    resetCustomerForm();
    setShowForm(false);
  };

  const handleEditParty = (c: PartyRecord) => {
    setEditingCustomerId(c.id);
    setCustName(c.name);
    setPartyType(c.partyType || 'Customer');
    setCustPhone(c.phone || '');
    setCustEmail(c.email || '');
    setCustCity(c.city || '');
    setCustState(c.state || '');
    setCustAddress(c.address || '');
    setCustGstin(c.gstin || '');
    setOpeningBalanceType(c.openingBalanceType || 'Dr');
    setCustBalance(String(c.openingBalance ?? c.balance ?? 0));
    setCustCreditLimit(c.creditLimit ? String(c.creditLimit) : '');
    setOrderStatus(c.orderStatus || '');
    setOrderFollowUpDate(c.orderFollowUpDate || '');
    setOrderNotes(c.orderNotes || '');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveQuickOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderModalParty) return;
    onUpdateCustomer(orderModalParty.id, {
      orderStatus: quickOrderStatus,
      orderFollowUpDate: quickOrderDate || undefined,
      orderNotes: quickOrderNotes.trim() || undefined,
    });
    setNotice(
      `Order tracking for ${orderModalParty.name} updated to "${quickOrderStatus}".`
    );
    window.setTimeout(() => setNotice(null), 3500);
    setOrderModalPartyId(null);
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCustomer) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    const res = onRecordCustomerPayment(payingCustomer.id, amt, payMode);
    if (res.ok) {
      setNotice(
        `Received ${formatINR(amt)} (${payMode}) from ${payingCustomer.name}. Balance updated & logged.`
      );
      window.setTimeout(() => setNotice(null), 4500);
      setPayingCustomer(null);
      setPayAmount('');
    }
  };

  const handlePostNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatterCustomer || !noteText.trim()) return;
    onAddCustomerNote(chatterCustomer.id, noteText.trim());
    setNoteText('');
  };

  const buildReminderHref = (c: PartyRecord, amt: number) => {
    const brand = profile.businessName.trim() || 'MOHIT';
    const msg = [
      `Namaste ${c.name},`,
      `Friendly payment reminder from *${brand}*.`,
      `Pending Balance: *${formatINR(amt)}*`,
      profile.upiId.trim() ? `Pay via UPI: ${profile.upiId.trim()}` : '',
      'Thank you for your business!',
    ]
      .filter(Boolean)
      .join('\n');
    const digits = c.phone.replace(/\D/g, '');
    return digits.length >= 10
      ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Customers, Parties &amp; Orders
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage Customers &amp; Suppliers with State-linked GST, live running balances, and order tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => onOpenScanner('customer')}
              className="h-10 px-3.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              <span>Scan Party</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingCustomerId) {
                setShowForm(false);
              } else {
                resetCustomerForm();
                setShowForm(true);
              }
            }}
            className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showForm && !editingCustomerId ? 'Hide Form' : 'Add Party'}</span>
          </button>
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-right">
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
              Receivable (Dr)
            </span>
            <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(totalReceivable)}
            </span>
          </div>
          {totalPayable > 0 && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-right">
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                Payable (Cr)
              </span>
              <span className="font-mono text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {formatINR(totalPayable)}
              </span>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Create / Edit Party Master Form */}
      {showForm && (
        <form
          onSubmit={handleSaveParty}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              {editingCustomerId ? 'Edit Party Details' : 'Add New Customer / Supplier'}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetCustomerForm();
                setShowForm(false);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Party Name *
              </label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="Firm, customer, or supplier name"
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Party Type
              </label>
              <select
                value={partyType}
                onChange={(e) => setPartyType(e.target.value as PartyType)}
                className={FIELD_CLASS}
              >
                <option value="Customer">Customer</option>
                <option value="Supplier">Supplier</option>
                <option value="Both">Both (Customer &amp; Supplier)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="tel"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="+91 98..."
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                value={custEmail}
                onChange={(e) => setCustEmail(e.target.value)}
                placeholder="party@email.com"
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                State (for CGST/SGST vs IGST)
              </label>
              <select
                value={custState}
                onChange={(e) => setCustState(e.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Select Indian State...</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st.code} value={st.name}>
                    {st.name} ({st.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                City
              </label>
              <input
                type="text"
                value={custCity}
                onChange={(e) => setCustCity(e.target.value)}
                placeholder="City"
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                GSTIN (Optional)
              </label>
              <input
                type="text"
                maxLength={15}
                value={custGstin}
                onChange={(e) => setCustGstin(e.target.value.toUpperCase())}
                placeholder="15-digit GSTIN"
                className={`${FIELD_CLASS} font-mono uppercase`}
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Address (Optional)
              </label>
              <input
                type="text"
                value={custAddress}
                onChange={(e) => setCustAddress(e.target.value)}
                placeholder="Shop no, street, landmark..."
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Opening Balance (₹)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={custBalance}
                  onChange={(e) => setCustBalance(e.target.value)}
                  placeholder="0.00"
                  className={`${FIELD_CLASS} font-mono tabular-nums`}
                />
                <select
                  value={openingBalanceType}
                  onChange={(e) => setOpeningBalanceType(e.target.value as 'Dr' | 'Cr')}
                  aria-label="Opening balance type"
                  className="h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                >
                  <option value="Dr">Dr</option>
                  <option value="Cr">Cr</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Credit Limit (₹)
              </label>
              <input
                type="number"
                min="0"
                value={custCreditLimit}
                onChange={(e) => setCustCreditLimit(e.target.value)}
                placeholder="Optional"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Order Tracking Status
              </label>
              <select
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value as OrderTrackingStatus | '')}
                className={FIELD_CLASS}
              >
                <option value="">No Active Order</option>
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Follow-Up Date
              </label>
              <input
                type="date"
                value={orderFollowUpDate}
                onChange={(e) => setOrderFollowUpDate(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Order Notes (Optional)
              </label>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Dispatch details, transport, promise date..."
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                resetCustomerForm();
                setShowForm(false);
              }}
              className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{editingCustomerId ? 'Save Changes' : 'Save Party'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by party name, phone, city, state, or GSTIN..."
            className={`${FIELD_CLASS} pl-9`}
          />
        </div>
        <div className="lg:col-span-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'All' | PartyType)}
            aria-label="Filter by party type"
            className={FIELD_CLASS}
          >
            <option value="All">All Types</option>
            <option value="Customer">Customer</option>
            <option value="Supplier">Supplier</option>
            <option value="Both">Both</option>
          </select>
        </div>
        <div className="lg:col-span-2">
          <select
            value={balanceFilter}
            onChange={(e) => setBalanceFilter(e.target.value as 'All' | 'Pending' | 'Cleared')}
            aria-label="Filter by balance"
            className={FIELD_CLASS}
          >
            <option value="All">All Balances</option>
            <option value="Pending">Outstanding Only</option>
            <option value="Cleared">Settled (₹0)</option>
          </select>
        </div>
        <div className="lg:col-span-3">
          <select
            value={orderFilter}
            onChange={(e) => setOrderFilter(e.target.value as 'All' | OrderTrackingStatus)}
            aria-label="Filter by order status"
            className={FIELD_CLASS}
          >
            <option value="All">All Order Statuses</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                Order: {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Parties Table */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredParties.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {customers.length === 0
              ? 'No parties added yet. Click "Add Party" above to add your first customer or supplier.'
              : 'No parties match your current search or filters.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Party Name / Type</th>
                  <th className="py-2.5 px-4">Contact &amp; State</th>
                  <th className="py-2.5 px-4">GSTIN</th>
                  <th className="py-2.5 px-4">Order Tracking</th>
                  <th className="py-2.5 px-4 text-right">Running Balance</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredParties.map(({ party: c, summary }) => {
                  const pType: PartyType = c.partyType || 'Customer';
                  const overLimit =
                    Boolean(c.creditLimit) && summary.side === 'Dr' && summary.netBalance > (c.creditLimit || 0);
                  const noteCount = c.notes?.length || 0;
                  const sameState =
                    Boolean(profile.state?.trim()) &&
                    Boolean(c.state?.trim()) &&
                    profile.state.trim().toLowerCase() === c.state!.trim().toLowerCase();

                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 min-w-[180px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLedgerCustomer(c)}
                            title="View full party ledger & running balance"
                            className="font-medium text-indigo-700 dark:text-cyan-400 hover:underline text-left cursor-pointer"
                          >
                            {c.name}
                          </button>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${TYPE_BADGE_STYLE[pType]}`}
                          >
                            {pType}
                          </span>
                        </div>
                        {c.creditLimit ? (
                          <div
                            className={`text-[10.5px] font-mono mt-0.5 ${
                              overLimit
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Limit: {formatINR(c.creditLimit)}
                            {overLimit ? ' (Exceeded)' : ''}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        <div className="font-mono text-slate-800 dark:text-slate-200">
                          {c.phone || '—'}
                        </div>
                        <div className="truncate max-w-[200px]">
                          {[c.city, c.state].filter(Boolean).join(', ') || '—'}
                        </div>
                        {c.state && profile.state?.trim() && (
                          <span
                            className={`inline-block text-[9.5px] font-mono mt-0.5 ${
                              sameState
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {sameState ? 'CGST + SGST' : 'IGST'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {c.gstin || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setOrderModalPartyId(c.id);
                            setQuickOrderStatus(c.orderStatus || 'Pending');
                            setQuickOrderDate(c.orderFollowUpDate || '');
                            setQuickOrderNotes(c.orderNotes || '');
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                            c.orderStatus
                              ? ORDER_BADGE_STYLE[c.orderStatus]
                              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-cyan-400'
                          }`}
                        >
                          <Package className="w-3 h-3" />
                          <span>{c.orderStatus || 'Track Order'}</span>
                        </button>
                        {c.orderFollowUpDate && (
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                            <CalendarClock className="w-2.5 h-2.5" />
                            <span>{c.orderFollowUpDate}</span>
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          summary.side === 'Dr'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : summary.side === 'Cr'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <div>{formatINR(summary.netBalance)}</div>
                        <div className="text-[10px] font-normal">
                          {summary.side === 'Dr'
                            ? 'Dr (Receivable)'
                            : summary.side === 'Cr'
                              ? 'Cr (Payable)'
                              : 'Settled'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {c.balance > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingCustomer(c);
                                  setPayAmount(String(c.balance));
                                }}
                                className="h-8 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                <span>Receive</span>
                              </button>
                              <a
                                href={buildReminderHref(c, summary.netBalance)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Send WhatsApp payment reminder"
                                className="h-8 px-2 rounded-md border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEditParty(c)}
                            aria-label={`Edit ${c.name}`}
                            title="Edit party"
                            className="h-8 w-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-cyan-400 flex items-center justify-center cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setChatterCustomerId(c.id)}
                            title="Notes & Follow-up"
                            className="h-8 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>{noteCount > 0 ? noteCount : ''}</span>
                          </button>
                          {onDeleteCustomer && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              aria-label={`Delete ${c.name}`}
                              title="Delete party"
                              className="h-8 w-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      {/* Quick Order Tracking Modal */}
      {orderModalParty && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSaveQuickOrder}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Order Tracking — {orderModalParty.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Update fulfillment stage, notes, and follow-up reminder date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderModalPartyId(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {ORDER_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setQuickOrderStatus(st)}
                  className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    quickOrderStatus === st
                      ? ORDER_BADGE_STYLE[st]
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Follow-Up Date
              </label>
              <input
                type="date"
                value={quickOrderDate}
                onChange={(e) => setQuickOrderDate(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Dispatch / Order Notes
              </label>
              <textarea
                rows={3}
                value={quickOrderNotes}
                onChange={(e) => setQuickOrderNotes(e.target.value)}
                placeholder="LR No, transport name, packing count, or customer note..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOrderModalPartyId(null)}
                className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Save Order Status
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {payingCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSubmitPayment}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Receive Udhaar Payment
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {payingCustomer.name} · Pending: {formatINR(payingCustomer.balance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Amount Received (₹)
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={payMode}
                onChange={(e) =>
                  setPayMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer')
                }
                className={FIELD_CLASS}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Odoo-style Customer Notes / Chatter Modal */}
      {chatterCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Follow-up Notes — {chatterCustomer.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Activity log for calls, payment reminders, and order promises.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatterCustomerId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-3 bg-slate-50 dark:bg-[#0b0f17]">
              {!chatterCustomer.notes || chatterCustomer.notes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                  No notes logged for this party yet.
                </p>
              ) : (
                chatterCustomer.notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3 text-xs space-y-1"
                  >
                    <p className="text-slate-900 dark:text-slate-100 leading-relaxed">{n.text}</p>
                    <p className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handlePostNote}
              className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
            >
              <input
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Log call, promise date, or note..."
                className={FIELD_CLASS}
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && onDeleteCustomer && (
        <ConfirmDeleteModal
          open
          title="Delete Party"
          subtitle={deleteTarget.name}
          details={[
            { label: 'Type', value: deleteTarget.partyType || 'Customer' },
            { label: 'Phone', value: deleteTarget.phone || '—', mono: true },
            { label: 'Current Balance', value: formatINR(deleteTarget.balance || 0), mono: true, highlight: 'amber' },
          ]}
          warnings={[
            'Removes this party record from Customers/Parties Master, localStorage, and connected Firebase Firestore.',
            'Historical invoices, purchases, and ledger rows will keep the party name text intact.',
          ]}
          confirmLabel="Delete Party"
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => {
            onDeleteCustomer(deleteTarget.id);
            setDeleteTarget(null);
          }}
        />
      )}

      <PartyLedgerModal
        open={Boolean(ledgerCustomer)}
        partyName={ledgerCustomer?.name || ''}
        partyType={ledgerCustomer?.partyType === 'Supplier' ? 'supplier' : 'customer'}
        currentBalance={ledgerCustomer?.balance || 0}
        transactions={transactions}
        receipts={receipts}
        partyTransfers={partyTransfers}
        onClose={() => setLedgerCustomer(null)}
        onOpenScanner={onOpenScanner}
      />
    </div>
  );
};
