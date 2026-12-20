import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Edit3,
  Image as ImageIcon,
  Landmark,
  MessageCircle,
  Plus,
  Repeat,
  ScanLine,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { formatINR, getTodayDateString } from '../services/storageService';
import {
  BankAccount,
  BankEntry,
  BankEntryKind,
  BusinessProfile,
  LedgerTransaction,
  PartyRecord,
  PartyTransfer,
  PurchaseOrderRecord,
  QuotationRecord,
  SalesReceipt,
} from '../types/erp';
import {
  buildUnifiedPassbook,
  CASH_IN_HAND_ACCOUNT_ID,
  collectDocumentInboxItems,
  computeFinancialSummary,
  formatShortTimestamp,
  getPrimaryBankAccount,
} from '../utils/bankLedger';
import { ScanHint } from '../types/scan';
import { PartyLedgerModal } from './PartyLedgerModal';

interface BankOutstandingViewProps {
  profile: BusinessProfile;
  bankAccounts: BankAccount[];
  bankEntries: BankEntry[];
  transactions: LedgerTransaction[];
  receipts: SalesReceipt[];
  purchaseOrders: PurchaseOrderRecord[];
  quotations: QuotationRecord[];
  customers: PartyRecord[];
  partyTransfers: PartyTransfer[];
  onAddBankAccount: (account: Omit<BankAccount, 'id' | 'createdAt'>) => void;
  onUpdateBankAccount: (id: string, patch: Omit<BankAccount, 'id' | 'createdAt'>) => void;
  onSetDefaultBankAccount: (id: string) => void;
  onDeleteBankAccount: (id: string) => void;
  onAddBankEntry: (entry: Omit<BankEntry, 'id' | 'createdAt'>) => void;
  onUpdateBankEntry: (id: string, patch: Omit<BankEntry, 'id' | 'createdAt'>) => void;
  onDeleteBankEntry: (id: string) => void;
  onAddPartyTransfer: (input: {
    date: string;
    fromCustomerId: string;
    toSupplierName: string;
    amount: number;
    reference?: string;
    notes?: string;
    hasBankLeg?: boolean;
    bankLegMode?: 'Bank Transfer' | 'UPI' | 'Cash';
  }) => { ok: boolean; error?: string };
  onUpdatePartyTransfer: (
    id: string,
    input: {
      date: string;
      fromCustomerId: string;
      toSupplierName: string;
      amount: number;
      reference?: string;
      notes?: string;
      hasBankLeg?: boolean;
      bankLegMode?: 'Bank Transfer' | 'UPI' | 'Cash';
    }
  ) => { ok: boolean; error?: string };
  onDeletePartyTransfer: (id: string) => void;
  onUpdateTransaction: (
    id: string,
    patch: Omit<LedgerTransaction, 'id' | 'createdAt'>
  ) => void;
  onRecordCustomerPayment: (
    customerId: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer'
  ) => { ok: boolean; error?: string };
  onRecordSupplierPayment: (
    supplierName: string,
    amount: number,
    mode: 'Cash' | 'UPI' | 'Bank Transfer',
    reference?: string
  ) => { ok: boolean; error?: string };
  onOpenScanner?: (hint?: ScanHint) => void;
}

const FIELD_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 transition-colors';

export const BankOutstandingView: React.FC<BankOutstandingViewProps> = ({
  profile,
  bankAccounts,
  bankEntries,
  transactions,
  receipts,
  purchaseOrders,
  quotations,
  customers,
  partyTransfers,
  onAddBankAccount,
  onUpdateBankAccount,
  onSetDefaultBankAccount,
  onDeleteBankAccount,
  onAddBankEntry,
  onUpdateBankEntry,
  onDeleteBankEntry,
  onAddPartyTransfer,
  onUpdatePartyTransfer,
  onDeletePartyTransfer,
  onUpdateTransaction,
  onRecordCustomerPayment,
  onRecordSupplierPayment,
  onOpenScanner,
}) => {
  const [activeTab, setActiveTab] = useState<
    'passbook' | 'outstanding' | 'direct_transfers' | 'accounts' | 'documents'
  >('passbook');
  const [filterAccountId, setFilterAccountId] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [ledgerParty, setLedgerParty] = useState<{
    name: string;
    type: 'customer' | 'supplier';
    balance: number;
  } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ src: string; title: string } | null>(null);

  // Quick entry state (Bank entry OR To (Transfer))
  const primaryAccount = getPrimaryBankAccount(bankAccounts);
  const [entryKind, setEntryKind] = useState<BankEntryKind | 'party_transfer'>('deposit');
  const [entryAccountId, setEntryAccountId] = useState<string>(primaryAccount?.id || 'primary_bank');
  const [entryDate, setEntryDate] = useState<string>(getTodayDateString());
  const [entryParty, setEntryParty] = useState<string>('');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [entryRef, setEntryRef] = useState<string>('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingTransferId, setEditingTransferId] = useState<string | null>(null);
  // To (Transfer) fields
  const [transferCustomerId, setTransferCustomerId] = useState<string>('');
  const [transferSupplierName, setTransferSupplierName] = useState<string>('');
  const [hasBankLeg, setHasBankLeg] = useState<boolean>(false);
  const [bankLegMode, setBankLegMode] = useState<'Bank Transfer' | 'UPI' | 'Cash'>('Bank Transfer');

  // Add / Edit Bank Account state
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accName, setAccName] = useState('');
  const [accBank, setAccBank] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accIfsc, setAccIfsc] = useState('');
  const [accOpening, setAccOpening] = useState('');

  // Edit auto-reflected Ledger Voucher modal state
  const [editingLedgerTx, setEditingLedgerTx] = useState<LedgerTransaction | null>(null);
  const [txEditDate, setTxEditDate] = useState('');
  const [txEditParty, setTxEditParty] = useState('');
  const [txEditDesc, setTxEditDesc] = useState('');
  const [txEditAmount, setTxEditAmount] = useState('');
  const [txEditMode, setTxEditMode] = useState<LedgerTransaction['paymentMode']>('Bank Transfer');

  // Settlement modal state (for Customer Receivable or Supplier Payable)
  const [settleTarget, setSettleTarget] = useState<{
    type: 'customer' | 'supplier';
    id?: string;
    name: string;
    balance: number;
  } | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMode, setSettleMode] = useState<'Bank Transfer' | 'UPI' | 'Cash'>('Bank Transfer');
  const [settleRef, setSettleRef] = useState('');

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        bankAccounts,
        bankEntries,
        transactions,
        customers,
        partyTransfers,
      }),
    [bankAccounts, bankEntries, transactions, customers, partyTransfers]
  );

  const sortedCustomersForTransfer = useMemo(
    () => [...customers].sort((a, b) => (b.balance || 0) - (a.balance || 0)),
    [customers]
  );

  const supplierSuggestions = useMemo(() => {
    const names = new Map<string, string>();
    summary.suppliers.forEach((s) => names.set(s.supplierName.toLowerCase(), s.supplierName));
    transactions.forEach((t) => {
      if (t.type === 'purchase' && t.partyName.trim()) {
        const clean = t.partyName.trim();
        if (!names.has(clean.toLowerCase())) names.set(clean.toLowerCase(), clean);
      }
    });
    return Array.from(names.values());
  }, [summary.suppliers, transactions]);

  const selectedTransferCustomer = useMemo(
    () =>
      customers.find((c) => c.id === transferCustomerId) ||
      sortedCustomersForTransfer[0] ||
      undefined,
    [customers, sortedCustomersForTransfer, transferCustomerId]
  );

  const matchedTransferSupplier = useMemo(() => {
    const clean = transferSupplierName.trim().toLowerCase();
    if (!clean) return undefined;
    return summary.suppliers.find((s) => s.supplierName.toLowerCase() === clean);
  }, [summary.suppliers, transferSupplierName]);

  const passbookRows = useMemo(
    () =>
      buildUnifiedPassbook({
        bankAccounts,
        bankEntries,
        transactions,
        partyTransfers,
        filterAccountId,
      }),
    [bankAccounts, bankEntries, transactions, partyTransfers, filterAccountId]
  );

  const inboxItems = useMemo(
    () =>
      collectDocumentInboxItems({
        transactions,
        receipts,
        bankEntries,
        partyTransfers,
        purchaseOrders,
        quotations,
      }),
    [transactions, receipts, bankEntries, partyTransfers, purchaseOrders, quotations]
  );

  const outstandingCustomers = useMemo(
    () => [...customers].filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance),
    [customers]
  );

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const resetQuickEntry = () => {
    setEditingEntryId(null);
    setEditingTransferId(null);
    setEntryDate(getTodayDateString());
    setEntryParty('');
    setEntryAmount('');
    setEntryRef('');
    setTransferSupplierName('');
    setHasBankLeg(false);
    setBankLegMode('Bank Transfer');
  };

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setAccName('');
    setAccBank('');
    setAccNumber('');
    setAccIfsc('');
    setAccOpening('');
  };

  const startEditBankEntry = (entry: BankEntry) => {
    setEditingTransferId(null);
    setEditingEntryId(entry.id);
    setEntryKind(entry.kind);
    setEntryAccountId(entry.accountId);
    setEntryDate(entry.date);
    setEntryParty(entry.partyName);
    setEntryAmount(String(entry.amount));
    setEntryRef(entry.reference || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditPartyTransfer = (tr: PartyTransfer) => {
    setEditingEntryId(null);
    setEditingTransferId(tr.id);
    setEntryKind('party_transfer');
    setEntryDate(tr.date);
    setTransferCustomerId(tr.fromCustomerId);
    setTransferSupplierName(tr.toSupplierName);
    setEntryAmount(String(tr.amount));
    setEntryRef(tr.reference || '');
    setHasBankLeg(Boolean(tr.hasBankLeg));
    setBankLegMode(tr.bankLegMode || 'Bank Transfer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditBankAccount = (acc: BankAccount) => {
    setEditingAccountId(acc.id);
    setAccName(acc.accountName);
    setAccBank(acc.bankName);
    setAccNumber(acc.accountNumber);
    setAccIfsc(acc.ifscCode || '');
    setAccOpening(String(acc.openingBalance));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditLedgerTx = (tx: LedgerTransaction) => {
    setEditingLedgerTx(tx);
    setTxEditDate(tx.date);
    setTxEditParty(tx.partyName);
    setTxEditDesc(tx.description);
    setTxEditAmount(String(tx.amount));
    setTxEditMode(tx.paymentMode);
  };

  const handleEditLedgerTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLedgerTx) return;
    const amt = Number(txEditAmount);
    if (!amt || amt <= 0) return;
    onUpdateTransaction(editingLedgerTx.id, {
      type: editingLedgerTx.type,
      date: txEditDate || editingLedgerTx.date,
      partyName: txEditParty.trim() || editingLedgerTx.partyName,
      description: txEditDesc.trim() || editingLedgerTx.description,
      amount: Number(amt.toFixed(2)),
      paymentMode: txEditMode,
      category: editingLedgerTx.category,
    });
    setEditingLedgerTx(null);
    showToast('Voucher updated & passbook recalculated.');
  };

  const handleQuickEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(entryAmount);
    if (!amount || amount <= 0) return;

    if (entryKind === 'party_transfer') {
      const custId = selectedTransferCustomer?.id || '';
      const suppName = transferSupplierName.trim();
      if (!custId || !suppName) {
        showToast('Please select a Customer and enter/select a Supplier.');
        return;
      }
      if (editingTransferId) {
        const res = onUpdatePartyTransfer(editingTransferId, {
          date: entryDate || getTodayDateString(),
          fromCustomerId: custId,
          toSupplierName: suppName,
          amount: Number(amount.toFixed(2)),
          reference: entryRef.trim() || undefined,
          hasBankLeg,
          bankLegMode: hasBankLeg ? bankLegMode : undefined,
        });
        if (res.ok) {
          resetQuickEntry();
          setActiveTab('direct_transfers');
          showToast(
            `To (Transfer) updated to ${formatINR(amount)}: From ${selectedTransferCustomer?.name} To (Transfer) ${suppName}.`
          );
        } else if (res.error) {
          showToast(res.error);
        }
        return;
      }
      const res = onAddPartyTransfer({
        date: entryDate || getTodayDateString(),
        fromCustomerId: custId,
        toSupplierName: suppName,
        amount: Number(amount.toFixed(2)),
        reference: entryRef.trim() || undefined,
        hasBankLeg,
        bankLegMode: hasBankLeg ? bankLegMode : undefined,
      });
      if (res.ok) {
        resetQuickEntry();
        setActiveTab('direct_transfers');
        showToast(
          hasBankLeg
            ? `To (Transfer) of ${formatINR(amount)} recorded with ${bankLegMode} pass-through leg.`
            : `To (Transfer) of ${formatINR(amount)} recorded: From ${selectedTransferCustomer?.name} To (Transfer) ${suppName}. Bank & Cash unchanged!`
        );
      } else if (res.error) {
        showToast(res.error);
      }
      return;
    }

    const targetAccountId =
      bankAccounts.find((a) => a.id === entryAccountId)?.id || primaryAccount?.id || 'primary_bank';
    const existingEntry = editingEntryId
      ? bankEntries.find((en) => en.id === editingEntryId)
      : undefined;

    const payload: Omit<BankEntry, 'id' | 'createdAt'> = {
      accountId: targetAccountId,
      date: entryDate || getTodayDateString(),
      kind: entryKind,
      partyName:
        entryParty.trim() ||
        (entryKind === 'cash_to_bank'
          ? 'Cash Deposit to Bank'
          : entryKind === 'bank_to_cash'
            ? 'Cash Withdrawal from Bank'
            : entryKind === 'deposit'
              ? 'Bank Deposit'
              : 'Bank Withdrawal'),
      reference: entryRef.trim() || undefined,
      amount: Number(amount.toFixed(2)),
      linkedPurpose: existingEntry?.linkedPurpose || 'general',
    };

    if (editingEntryId) {
      onUpdateBankEntry(editingEntryId, payload);
      resetQuickEntry();
      showToast(`Bank entry updated to ${formatINR(amount)} & balance refreshed.`);
      return;
    }

    onAddBankEntry(payload);
    resetQuickEntry();
    showToast(`Bank entry of ${formatINR(amount)} saved & balance updated.`);
  };

  const openDirectTransferPreset = (opts: {
    customerId?: string;
    supplierName?: string;
    amount?: number;
  }) => {
    setEditingEntryId(null);
    setEditingTransferId(null);
    setEntryKind('party_transfer');
    if (opts.customerId) setTransferCustomerId(opts.customerId);
    if (opts.supplierName !== undefined) setTransferSupplierName(opts.supplierName);
    if (opts.amount && opts.amount > 0) setEntryAmount(String(opts.amount));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildDirectTransferWhatsAppHref = (tr: PartyTransfer) => {
    const brand = profile.businessName.trim() || 'MOHIT';
    const msg = [
      `*To (Transfer) Confirmation — ${brand}*`,
      `Date: ${tr.date}`,
      `Entry: *From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}*`,
      `Amount: *${formatINR(tr.amount)}*`,
      tr.reference ? `Ref / UTR: ${tr.reference}` : '',
      'Both party balances have been adjusted.',
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  const handleAddAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    if (editingAccountId) {
      const existing = bankAccounts.find((a) => a.id === editingAccountId);
      onUpdateBankAccount(editingAccountId, {
        accountName: accName.trim(),
        bankName: accBank.trim() || accName.trim(),
        accountNumber: accNumber.trim(),
        ifscCode: accIfsc.trim().toUpperCase() || undefined,
        openingBalance: Number(accOpening) || 0,
        isDefault: existing?.isDefault ?? false,
      });
      resetAccountForm();
      showToast('Bank account updated cleanly.');
      return;
    }
    onAddBankAccount({
      accountName: accName.trim(),
      bankName: accBank.trim() || accName.trim(),
      accountNumber: accNumber.trim(),
      ifscCode: accIfsc.trim().toUpperCase() || undefined,
      openingBalance: Number(accOpening) || 0,
      isDefault: bankAccounts.length === 0,
    });
    resetAccountForm();
    showToast('Bank account added cleanly.');
  };

  const handleImportFromSettings = () => {
    if (!profile.bankName.trim()) return;
    onAddBankAccount({
      accountName: `${profile.bankName.trim()} Primary`,
      bankName: profile.bankName.trim(),
      accountNumber: profile.accountNumber.trim(),
      ifscCode: profile.ifscCode.trim().toUpperCase() || undefined,
      openingBalance: 0,
      isDefault: bankAccounts.length === 0,
    });
    showToast(`Imported ${profile.bankName} from Business Settings.`);
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = Number(settleAmount);
    if (!amt || amt <= 0) return;

    if (settleTarget.type === 'customer' && settleTarget.id) {
      const res = onRecordCustomerPayment(settleTarget.id, amt, settleMode);
      if (res.ok) {
        showToast(
          `Collected ${formatINR(amt)} from ${settleTarget.name} via ${settleMode}. Balance updated!`
        );
      }
    } else if (settleTarget.type === 'supplier') {
      const res = onRecordSupplierPayment(
        settleTarget.name,
        amt,
        settleMode,
        settleRef.trim() || undefined
      );
      if (res.ok) {
        showToast(
          `Paid ${formatINR(amt)} to ${settleTarget.name} via ${settleMode}. Outstanding updated!`
        );
      }
    }

    setSettleTarget(null);
    setSettleAmount('');
    setSettleRef('');
  };

  const buildCustomerReminderHref = (c: PartyRecord) => {
    const brand = profile.businessName.trim() || 'MOHIT';
    const msg = [
      `Namaste ${c.name},`,
      `Payment reminder from *${brand}*.`,
      `Pending Outstanding: *${formatINR(c.balance)}*`,
      profile.upiId.trim() ? `UPI ID: ${profile.upiId.trim()}` : '',
      'Thank you!',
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
      {/* Header + Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Bank &amp; Cash Accounts
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Fast bank deposits, withdrawals, Cash Book, To (Transfer) adjustments, Document Inbox &amp; live party ledgers.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] self-start sm:self-auto">
          {(
            [
              { id: 'passbook', label: 'Bank & Cash Passbook' },
              { id: 'outstanding', label: 'Outstanding' },
              { id: 'direct_transfers', label: `To (Transfer) (${partyTransfers.length})` },
              { id: 'accounts', label: `Accounts (${bankAccounts.length + 1})` },
              { id: 'documents', label: `Document Inbox (${inboxItems.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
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

      {/* 5 Live Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setFilterAccountId('all');
            setActiveTab('passbook');
          }}
          className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/60 rounded-xl p-4 space-y-1 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              Total Bank Balance
            </span>
            <Landmark className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-cyan-400 tabular-nums">
            {formatINR(summary.totalBankBalance)}
          </p>
          <span className="text-[10px] text-cyan-600 dark:text-cyan-400">View Bank Passbook →</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilterAccountId(CASH_IN_HAND_ACCOUNT_ID);
            setActiveTab('passbook');
          }}
          className="text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 rounded-xl p-4 space-y-1 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              Cash in Hand
            </span>
            <Banknote className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatINR(summary.cashInHand)}
          </p>
          <span className="text-[10px] text-indigo-600 dark:text-indigo-400">View Cash Book →</span>
        </button>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              To Collect (Receivable)
            </span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatINR(summary.receivableTotal)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              To Pay (Payable)
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="font-mono text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
            {formatINR(summary.payableTotal)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
              Net Cash + Bank
            </span>
            <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatINR(summary.netLiquidPosition)}
          </p>
        </div>
      </div>

      {/* Fast 5-Second Bank Entry Bar */}
      <form
        onSubmit={handleQuickEntrySubmit}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
              {editingTransferId
                ? 'Edit To (Transfer)'
                : editingEntryId
                  ? 'Edit Bank Entry'
                  : entryKind === 'party_transfer'
                    ? 'To (Transfer) — Journal / Adjustment Voucher'
                    : 'Quick Bank Entry'}
            </h2>
            {(editingEntryId || editingTransferId) && (
              <button
                type="button"
                onClick={resetQuickEntry}
                className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                Cancel Edit
              </button>
            )}
            {onOpenScanner && (
              <button
                type="button"
                onClick={() =>
                  onOpenScanner(
                    entryKind === 'party_transfer'
                      ? 'party_transfer'
                      : entryKind === 'withdrawal'
                        ? 'bank_withdrawal'
                        : 'bank_deposit'
                  )
                }
                className="h-7 px-2.5 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ScanLine className="w-3 h-3" />
                <span>{entryKind === 'party_transfer' ? 'Scan To (Transfer) Slip' : 'Scan Slip / UTR'}</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'deposit', label: 'Money In (Deposit)', icon: ArrowDownLeft },
                { id: 'withdrawal', label: 'Money Out (Withdraw)', icon: ArrowUpRight },
                { id: 'cash_to_bank', label: 'Cash → Bank', icon: ArrowLeftRight },
                { id: 'bank_to_cash', label: 'Bank → Cash', icon: ArrowLeftRight },
                { id: 'party_transfer', label: 'To (Transfer)', icon: Repeat },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = entryKind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'party_transfer' && editingEntryId) setEditingEntryId(null);
                    if (opt.id !== 'party_transfer' && editingTransferId) setEditingTransferId(null);
                    setEntryKind(opt.id);
                  }}
                  className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? opt.id === 'withdrawal'
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : opt.id === 'deposit'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : opt.id === 'party_transfer'
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {entryKind === 'party_transfer' ? (
          <div className="space-y-3">
            {customers.length === 0 ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                No customers found yet. Add your customer in <strong>Customers &amp; Orders</strong> first, then record a transfer.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className={`${FIELD_CLASS} font-mono`}
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      From Customer *
                    </label>
                    <select
                      required
                      value={selectedTransferCustomer?.id || ''}
                      onChange={(e) => setTransferCustomerId(e.target.value)}
                      className={FIELD_CLASS}
                    >
                      {sortedCustomersForTransfer.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Due: {formatINR(c.balance || 0)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      To Supplier *
                    </label>
                    <input
                      type="text"
                      required
                      list="supplier-options-list"
                      value={transferSupplierName}
                      onChange={(e) => setTransferSupplierName(e.target.value)}
                      placeholder="Select or type supplier name"
                      className={FIELD_CLASS}
                    />
                    <datalist id="supplier-options-list">
                      {supplierSuggestions.map((name) => {
                        const row = summary.suppliers.find(
                          (s) => s.supplierName.toLowerCase() === name.toLowerCase()
                        );
                        return (
                          <option
                            key={name}
                            value={name}
                            label={row ? `Payable: ${formatINR(row.balance)}` : undefined}
                          />
                        );
                      })}
                    </datalist>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Amount (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={entryAmount}
                      onChange={(e) => setEntryAmount(e.target.value)}
                      placeholder="1000"
                      className={`${FIELD_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div className="lg:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Ref / UTR
                    </label>
                    <input
                      type="text"
                      value={entryRef}
                      onChange={(e) => setEntryRef(e.target.value)}
                      placeholder="UTR"
                      className={`${FIELD_CLASS} font-mono`}
                    />
                  </div>

                  <div className="lg:col-span-1">
                    <button
                      type="submit"
                      className="w-full h-10 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                      <span>{editingTransferId ? 'Update' : 'Adjust'}</span>
                    </button>
                  </div>
                </div>

                {/* Live Impact Preview */}
                {(() => {
                  const amt = Math.max(0, Number(entryAmount) || 0);
                  const editingTr = editingTransferId
                    ? partyTransfers.find((t) => t.id === editingTransferId)
                    : undefined;
                  const custRestore =
                    editingTr && editingTr.fromCustomerId === selectedTransferCustomer?.id
                      ? editingTr.appliedToCustomer
                      : 0;
                  const custBal = Number(
                    ((selectedTransferCustomer?.balance || 0) + custRestore).toFixed(2)
                  );
                  const newCustBal = Math.max(0, Number((custBal - amt).toFixed(2)));
                  const suppRestore =
                    editingTr &&
                    editingTr.toSupplierName.trim().toLowerCase() ===
                      transferSupplierName.trim().toLowerCase()
                      ? editingTr.amount
                      : 0;
                  const suppBal = matchedTransferSupplier
                    ? Number((matchedTransferSupplier.balance + suppRestore).toFixed(2))
                    : null;
                  const newSuppBal =
                    suppBal !== null ? Math.max(0, Number((suppBal - amt).toFixed(2))) : null;
                  return (
                    <div className="rounded-lg border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-700 dark:text-slate-300">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          <strong className="text-slate-900 dark:text-slate-100">
                            {selectedTransferCustomer?.name || 'Customer'}
                          </strong>{' '}
                          Due:{' '}
                          <span className="font-mono tabular-nums">{formatINR(custBal)}</span>
                          {amt > 0 && (
                            <>
                              {' '}→{' '}
                              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formatINR(newCustBal)}
                              </span>
                            </>
                          )}
                        </span>
                        {transferSupplierName.trim() && (
                          <span>
                            <strong className="text-slate-900 dark:text-slate-100">
                              {transferSupplierName.trim()}
                            </strong>{' '}
                            Payable:{' '}
                            {suppBal !== null ? (
                              <>
                                <span className="font-mono tabular-nums">{formatINR(suppBal)}</span>
                                {amt > 0 && (
                                  <>
                                    {' '}→{' '}
                                    <span className="font-mono font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                                      {formatINR(newSuppBal!)}
                                    </span>
                                  </>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-500">New adjustment</span>
                            )}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hasBankLeg}
                            onChange={(e) => setHasBankLeg(e.target.checked)}
                            className="rounded border-slate-400 text-amber-600 focus:ring-amber-500"
                          />
                          <span>Include Cash/Bank leg</span>
                        </label>
                        {hasBankLeg ? (
                          <select
                            value={bankLegMode}
                            onChange={(e) =>
                              setBankLegMode(e.target.value as 'Bank Transfer' | 'UPI' | 'Cash')
                            }
                            className="h-7 px-2 rounded-md border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#0b0f17] text-[11px] text-slate-900 dark:text-slate-100"
                          >
                            <option value="Bank Transfer">Bank Transfer</option>
                            <option value="UPI">UPI</option>
                            <option value="Cash">Cash</option>
                          </select>
                        ) : (
                          <span className="font-medium text-cyan-700 dark:text-cyan-400">
                            Bank &amp; Cash: No change (₹0)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
                {(() => {
                  const editingTr = editingTransferId
                    ? partyTransfers.find((t) => t.id === editingTransferId)
                    : undefined;
                  const custRestore =
                    editingTr && editingTr.fromCustomerId === selectedTransferCustomer?.id
                      ? editingTr.appliedToCustomer
                      : 0;
                  const effectiveCustBal = Number(
                    ((selectedTransferCustomer?.balance || 0) + custRestore).toFixed(2)
                  );
                  if (!selectedTransferCustomer || !(Number(entryAmount) > effectiveCustBal)) {
                    return null;
                  }
                  return (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Note: Amount ({formatINR(Number(entryAmount))}) is higher than{' '}
                      {selectedTransferCustomer.name}&apos;s pending due (
                      {formatINR(effectiveCustBal)}). Customer due will stop at
                      ₹0.00 while the full {formatINR(Number(entryAmount))} adjusts the supplier.
                    </p>
                  );
                })()}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>

            {bankAccounts.length > 0 && (
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Account
                </label>
                <select
                  value={entryAccountId}
                  onChange={(e) => setEntryAccountId(e.target.value)}
                  className={FIELD_CLASS}
                >
                  {bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={bankAccounts.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4'}>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Party / Particulars
              </label>
              <input
                type="text"
                value={entryParty}
                onChange={(e) => setEntryParty(e.target.value)}
                placeholder={
                  entryKind === 'cash_to_bank'
                    ? 'Shop cash deposited'
                    : entryKind === 'bank_to_cash'
                      ? 'ATM / Self withdrawal'
                      : 'Party name or reason'
                }
                className={FIELD_CLASS}
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={entryAmount}
                onChange={(e) => setEntryAmount(e.target.value)}
                placeholder="0.00"
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className={bankAccounts.length > 0 ? 'lg:col-span-2' : 'lg:col-span-2'}>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                UTR / Ref (Optional)
              </label>
              <input
                type="text"
                value={entryRef}
                onChange={(e) => setEntryRef(e.target.value)}
                placeholder="UTR / Chq No"
                className={`${FIELD_CLASS} font-mono`}
              />
            </div>

            <div className="lg:col-span-1">
              <button
                type="submit"
                className="w-full h-10 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {editingEntryId ? <Edit3 className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                <span>{editingEntryId ? 'Update' : 'Save'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Active Tab Body */}
      {activeTab === 'passbook' && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                {filterAccountId === CASH_IN_HAND_ACCOUNT_ID
                  ? 'Cash Book (Cash in Hand)'
                  : 'Unified Bank & UPI Passbook'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {filterAccountId === CASH_IN_HAND_ACCOUNT_ID
                  ? 'All Cash Sales, Purchases, Expenses, Cash ↔ Bank transfers & Cash-leg To (Transfer) entries with running balance.'
                  : 'Automatically reflects Bank/UPI Sales, Purchases, Expenses, direct Bank Entries & Cash ↔ Bank transfers.'}
              </p>
            </div>
            <select
              value={filterAccountId}
              onChange={(e) => setFilterAccountId(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Bank Accounts</option>
              <option value={CASH_IN_HAND_ACCOUNT_ID}>Cash in Hand (Cash Book)</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountName}
                </option>
              ))}
            </select>
          </div>

          {passbookRows.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {filterAccountId === CASH_IN_HAND_ACCOUNT_ID
                ? 'No Cash entries yet. Record a Cash sale, purchase, expense, or Cash ↔ Bank transfer.'
                : 'No bank or UPI entries yet. Use the Quick Bank Entry bar above or record a UPI/Bank Transfer sale or purchase.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-4">Party / Particulars</th>
                    <th className="py-2.5 px-4 text-right">Money In</th>
                    <th className="py-2.5 px-4 text-right">Money Out</th>
                    <th className="py-2.5 px-4 text-right">Balance</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {passbookRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {row.date}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                            row.source === 'To (Transfer)'
                              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {row.source}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>{row.partyName}</span>
                          {row.attachmentBase64 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  src: row.attachmentBase64!,
                                  title: row.attachmentName || row.partyName,
                                })
                              }
                              title="View attached scanned document"
                              className="text-cyan-600 dark:text-cyan-400 hover:opacity-80 cursor-pointer shrink-0"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[300px]">
                          {row.description}
                          {row.updatedAt && (
                            <span className="ml-2 text-cyan-600 dark:text-cyan-400">
                              · Edited {formatShortTimestamp(row.updatedAt)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {row.inAmount > 0 ? `+${formatINR(row.inAmount)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {row.outAmount > 0 ? `-${formatINR(row.outAmount)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-cyan-300 whitespace-nowrap">
                        {formatINR(row.runningBalance)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {row.isManualBankEntry && row.manualEntryId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const found = bankEntries.find((e) => e.id === row.manualEntryId);
                                if (found) startEditBankEntry(found);
                              }}
                              title="Edit bank entry"
                              aria-label="Edit bank entry"
                              className="p-1 text-slate-400 hover:text-cyan-400 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editingEntryId === row.manualEntryId) resetQuickEntry();
                                onDeleteBankEntry(row.manualEntryId!);
                              }}
                              aria-label="Delete bank entry"
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : row.transferId ? (
                          <button
                            type="button"
                            onClick={() => {
                              const found = partyTransfers.find((t) => t.id === row.transferId);
                              if (found) startEditPartyTransfer(found);
                            }}
                            title="Edit To (Transfer)"
                            aria-label="Edit To (Transfer)"
                            className="p-1 text-slate-400 hover:text-amber-400 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        ) : (() => {
                          const linkedTx = transactions.find((t) => `tx_${t.id}` === row.id);
                          return linkedTx ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-[10px] text-slate-400">Auto</span>
                              <button
                                type="button"
                                onClick={() => openEditLedgerTx(linkedTx)}
                                title="Edit voucher"
                                aria-label="Edit voucher"
                                className="p-1 text-slate-400 hover:text-cyan-400 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">Auto</span>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'outstanding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* To Collect (Customer Udhaar) */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  To Collect (Customer Outstanding)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pending Udhaar from Credit bills
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatINR(summary.receivableTotal)}
              </span>
            </div>

            {outstandingCustomers.length === 0 ? (
              <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                All customer balances are settled. Zero pending Udhaar!
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {outstandingCustomers.map((c) => (
                  <div
                    key={c.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setLedgerParty({
                            name: c.name,
                            type: 'customer',
                            balance: c.balance,
                          })
                        }
                        className="text-sm font-medium text-slate-900 dark:text-cyan-300 hover:underline truncate text-left cursor-pointer"
                        title="Open Customer Ledger"
                      >
                        {c.name}
                      </button>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {c.phone || c.city || 'Click name for full ledger'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 tabular-nums mr-1">
                        {formatINR(c.balance)}
                      </span>
                      <a
                        href={buildCustomerReminderHref(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-2.5 rounded-md border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Remind</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          openDirectTransferPreset({ customerId: c.id, amount: c.balance })
                        }
                        title="Record To (Transfer) voucher"
                        className="h-8 px-2.5 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Repeat className="w-3 h-3" />
                        <span>To (Transfer)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSettleTarget({
                            type: 'customer',
                            id: c.id,
                            name: c.name,
                            balance: c.balance,
                          });
                          setSettleAmount(String(c.balance));
                        }}
                        className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Received
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* To Pay (Supplier Outstanding) */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  To Pay (Supplier Outstanding)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  From Credit purchases &amp; Credit Purchase Orders
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {formatINR(summary.payableTotal)}
              </span>
            </div>

            {summary.suppliers.filter((s) => s.balance > 0).length === 0 ? (
              <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No unpaid Credit supplier bills right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.suppliers
                  .filter((s) => s.balance > 0)
                  .map((s) => (
                    <div
                      key={s.supplierName}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            setLedgerParty({
                              name: s.supplierName,
                              type: 'supplier',
                              balance: s.balance,
                            })
                          }
                          className="text-sm font-medium text-slate-900 dark:text-cyan-300 hover:underline truncate text-left cursor-pointer"
                          title="Open Supplier Ledger"
                        >
                          {s.supplierName}
                        </button>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          Total Credit: {formatINR(s.totalCreditPurchased)} · Paid:{' '}
                          {formatINR(s.totalPaid)}
                          {s.directAdjusted > 0 && ` · To (Transfer): ${formatINR(s.directAdjusted)}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-rose-700 dark:text-rose-400 tabular-nums mr-1">
                          {formatINR(s.balance)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            openDirectTransferPreset({
                              supplierName: s.supplierName,
                              amount: s.balance,
                            })
                          }
                          title="Settle via To (Transfer) voucher"
                          className="h-8 px-2.5 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Repeat className="w-3 h-3" />
                          <span>To (Transfer)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget({
                              type: 'supplier',
                              name: s.supplierName,
                              balance: s.balance,
                            });
                            setSettleAmount(String(s.balance));
                          }}
                          className="h-8 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Pay Supplier
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'direct_transfers' && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                To (Transfer) — Party Adjustment Vouchers
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Reduces both Customer receivable &amp; Supplier payable without affecting Bank/Cash unless a cash/bank leg is enabled.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEntryKind('party_transfer')}
              className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>New To (Transfer)</span>
            </button>
          </div>

          {partyTransfers.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No To (Transfer) entries yet
              </p>
              <p className="max-w-md mx-auto">
                When a customer pays directly to your supplier, use{' '}
                <strong>To (Transfer)</strong> above so both pending balances drop automatically while your Bank &amp; Cash stay untouched.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">To (Transfer) Entry</th>
                    <th className="py-2.5 px-4">Mode / Leg</th>
                    <th className="py-2.5 px-4">Ref / UTR</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {partyTransfers.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {tr.date}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>
                            From{' '}
                            <span className="text-emerald-700 dark:text-emerald-300">
                              {tr.fromCustomerName}
                            </span>{' '}
                            To (Transfer){' '}
                            <span className="text-rose-700 dark:text-rose-300">
                              {tr.toSupplierName}
                            </span>
                          </span>
                          {tr.attachmentBase64 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  src: tr.attachmentBase64!,
                                  title: tr.attachmentName || `To (Transfer) ${tr.reference || tr.date}`,
                                })
                              }
                              title="View attached scanned document"
                              className="text-cyan-600 dark:text-cyan-400 hover:opacity-80 cursor-pointer shrink-0"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {tr.updatedAt && (
                          <div className="text-[10.5px] text-cyan-600 dark:text-cyan-400">
                            Edited {formatShortTimestamp(tr.updatedAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10.5px] font-medium ${
                            tr.hasBankLeg
                              ? 'border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {tr.hasBankLeg ? `${tr.bankLegMode || 'Bank'} Leg` : 'No Bank/Cash'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                        {tr.reference || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatINR(tr.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditPartyTransfer(tr)}
                            title="Edit To (Transfer)"
                            aria-label="Edit To (Transfer)"
                            className="p-1 text-slate-400 hover:text-cyan-400 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={buildDirectTransferWhatsAppHref(tr)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Share confirmation on WhatsApp"
                            className="p-1 text-emerald-600 dark:text-emerald-400 hover:opacity-80"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingTransferId === tr.id) resetQuickEntry();
                              onDeletePartyTransfer(tr.id);
                              showToast(
                                `Undid To (Transfer) of ${formatINR(tr.amount)} (From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}). Both balances restored.`
                              );
                            }}
                            title="Undo To (Transfer) and restore both balances"
                            aria-label="Undo To (Transfer)"
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'accounts' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddAccountSubmit}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {editingAccountId ? 'Edit Bank Account' : 'Add Bank Account'}
                </h2>
                {editingAccountId && (
                  <button
                    type="button"
                    onClick={resetAccountForm}
                    className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    Cancel
                  </button>
                )}
              </div>
              {!editingAccountId && profile.bankName.trim() && (
                <button
                  type="button"
                  onClick={handleImportFromSettings}
                  className="h-8 px-3 rounded-lg border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Import &ldquo;{profile.bankName}&rdquo; from Settings</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Account Label *
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="SBI Current A/C"
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={accBank}
                  onChange={(e) => setAccBank(e.target.value)}
                  placeholder="State Bank of India"
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  A/C Number
                </label>
                <input
                  type="text"
                  value={accNumber}
                  onChange={(e) => setAccNumber(e.target.value)}
                  placeholder="XXXX1234"
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  IFSC
                </label>
                <input
                  type="text"
                  value={accIfsc}
                  onChange={(e) => setAccIfsc(e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className={`${FIELD_CLASS} font-mono uppercase`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Opening Balance (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={accOpening}
                  onChange={(e) => setAccOpening(e.target.value)}
                  placeholder="0.00"
                  className={`${FIELD_CLASS} font-mono tabular-nums`}
                />
              </div>
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {editingAccountId ? <Edit3 className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                <span>{editingAccountId ? 'Save Changes' : 'Add Account'}</span>
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Dedicated Cash in Hand Card */}
            <div
              onClick={() => {
                setFilterAccountId(CASH_IN_HAND_ACCOUNT_ID);
                setActiveTab('passbook');
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFilterAccountId(CASH_IN_HAND_ACCOUNT_ID);
                  setActiveTab('passbook');
                }
              }}
              className="bg-white dark:bg-[#111827] border border-indigo-200 dark:border-indigo-500/40 hover:border-indigo-500 rounded-xl p-5 space-y-3 cursor-pointer transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-50 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Cash in Hand</span>
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Shop Cash Register / Cash Book
                  </p>
                </div>
                <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                  Cash Book
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between">
                <div>
                  <span className="text-[10.5px] text-slate-500 block">Live Cash Balance</span>
                  <span className="font-mono text-xl font-bold text-slate-900 dark:text-indigo-300 tabular-nums">
                    {formatINR(summary.cashInHand)}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                  Open History →
                </span>
              </div>
            </div>

            {bankAccounts.map((acc) => {
              const liveBal = summary.accountBalances[acc.id] ?? acc.openingBalance;
              const isPrimary = primaryAccount?.id === acc.id;
              return (
                <div
                  key={acc.id}
                  onClick={() => {
                    setFilterAccountId(acc.id);
                    setActiveTab('passbook');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFilterAccountId(acc.id);
                      setActiveTab('passbook');
                    }
                  }}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/60 rounded-xl p-5 space-y-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-50">
                        {acc.accountName}
                      </h3>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {acc.bankName}
                        {acc.accountNumber ? ` · ${acc.accountNumber}` : ''}
                      </p>
                      {acc.updatedAt && (
                        <p className="text-[10px] text-cyan-600 dark:text-cyan-400 mt-0.5">
                          Edited {formatShortTimestamp(acc.updatedAt)}
                        </p>
                      )}
                    </div>
                    <div
                      className="inline-flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => startEditBankAccount(acc)}
                        aria-label="Edit bank account"
                        title="Edit bank account"
                        className="p-1 text-slate-400 hover:text-cyan-400 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingAccountId === acc.id) resetAccountForm();
                          onDeleteBankAccount(acc.id);
                        }}
                        aria-label="Delete bank account"
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between gap-2">
                    <div>
                      <span className="text-[10.5px] text-slate-500 block">
                        Opening: {formatINR(acc.openingBalance || 0)} · Live Balance
                      </span>
                      <span className="font-mono text-xl font-bold text-slate-900 dark:text-cyan-400 tabular-nums">
                        {formatINR(liveBal)}
                      </span>
                    </div>
                    <div
                      className="flex flex-col items-end gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isPrimary ? (
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          Primary (UPI/Auto)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSetDefaultBankAccount(acc.id)}
                          className="text-[11px] font-medium text-indigo-600 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          Set Primary
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFilterAccountId(acc.id);
                          setActiveTab('passbook');
                        }}
                        className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400 cursor-pointer"
                      >
                        Open History →
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'documents' && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                Document Inbox (Scanned Vouchers)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Every bill, slip, or To (Transfer) receipt scanned and linked directly to its party &amp; voucher.
              </p>
            </div>
            {onOpenScanner && (
              <button
                type="button"
                onClick={() => onOpenScanner()}
                className="h-9 px-3.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ScanLine className="w-3.5 h-3.5" />
                <span>Scan Voucher / Document</span>
              </button>
            )}
          </div>

          {inboxItems.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <ImageIcon className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No scanned documents yet
              </p>
              <p className="max-w-md mx-auto">
                Use <strong>Scan Voucher / Document</strong> to capture bills with your phone camera or upload images. Free offline OCR extracts party, date, ref &amp; amount automatically.
              </p>
            </div>
          ) : (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {inboxItems.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        src: doc.attachmentBase64,
                        title: `${doc.sourceType} · ${doc.partyName}`,
                      })
                    }
                    className="h-36 w-full bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 overflow-hidden cursor-pointer flex items-center justify-center"
                  >
                    <img
                      src={doc.attachmentBase64}
                      alt={doc.attachmentName || doc.reference}
                      className="w-full h-full object-contain hover:scale-105 transition-transform"
                    />
                  </button>
                  <div className="p-3 space-y-1.5 text-xs flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                            doc.sourceType === 'To (Transfer)'
                              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {doc.sourceType}
                        </span>
                        <span className="font-mono text-[10.5px] text-slate-500">{doc.date}</span>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {doc.partyName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {doc.reference}
                      </p>
                    </div>
                    <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900 dark:text-cyan-400 tabular-nums">
                        {formatINR(doc.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            src: doc.attachmentBase64,
                            title: `${doc.sourceType} · ${doc.partyName}`,
                          })
                        }
                        className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        Zoom
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Settle Outstanding Modal */}
      {settleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSettleSubmit}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  {settleTarget.type === 'customer'
                    ? 'Receive Customer Payment'
                    : 'Pay Supplier Outstanding'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {settleTarget.name} · Pending: {formatINR(settleTarget.balance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={settleAmount}
                onChange={(e) => setSettleAmount(e.target.value)}
                className={`${FIELD_CLASS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={settleMode}
                onChange={(e) =>
                  setSettleMode(e.target.value as 'Bank Transfer' | 'UPI' | 'Cash')
                }
                className={FIELD_CLASS}
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            {settleTarget.type === 'supplier' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  UTR / Reference (Optional)
                </label>
                <input
                  type="text"
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                  placeholder="UTR / Cheque No"
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`h-9 px-4 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  settleTarget.type === 'customer'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {settleTarget.type === 'customer' ? 'Confirm Receipt' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Quick Edit Auto-Reflected Voucher Modal */}
      {editingLedgerTx && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleEditLedgerTxSubmit}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Edit {editingLedgerTx.type.charAt(0).toUpperCase() + editingLedgerTx.type.slice(1)} Voucher
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Changes sync across Passbook, Ledger, and Cloud Backup.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLedgerTx(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={txEditDate}
                  onChange={(e) => setTxEditDate(e.target.value)}
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={txEditAmount}
                  onChange={(e) => setTxEditAmount(e.target.value)}
                  className={`${FIELD_CLASS} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Party Name *
              </label>
              <input
                type="text"
                required
                value={txEditParty}
                onChange={(e) => setTxEditParty(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Particulars / Notes
              </label>
              <input
                type="text"
                value={txEditDesc}
                onChange={(e) => setTxEditDesc(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Payment Mode
              </label>
              <select
                value={txEditMode}
                onChange={(e) =>
                  setTxEditMode(e.target.value as LedgerTransaction['paymentMode'])
                }
                className={FIELD_CLASS}
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Credit">Credit</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingLedgerTx(null)}
                className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Party Ledger Modal */}
      {ledgerParty && (
        <PartyLedgerModal
          open={Boolean(ledgerParty)}
          partyName={ledgerParty.name}
          partyType={ledgerParty.type}
          currentBalance={ledgerParty.balance}
          transactions={transactions}
          receipts={receipts}
          partyTransfers={partyTransfers}
          onClose={() => setLedgerParty(null)}
          onOpenScanner={onOpenScanner}
        />
      )}

      {/* Scan Document Zoom Lightbox */}
      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewDoc(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full bg-white dark:bg-[#111827] border border-slate-700 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {previewDoc.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close preview"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewDoc.src}
              alt={previewDoc.title}
              className="w-full max-h-[70vh] object-contain rounded-lg border border-slate-800 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
