import {
  BankAccount,
  BankEntry,
  LedgerTransaction,
  PartyRecord,
  PartyTransfer,
  PurchaseOrderRecord,
  QuotationRecord,
  SalesReceipt,
} from '../types/erp';

export const CASH_IN_HAND_ACCOUNT_ID = 'cash_in_hand';

export interface PassbookRow {
  id: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
  accountId: string;
  accountLabel: string;
  source:
    | 'Bank Entry'
    | 'Sale'
    | 'Purchase'
    | 'Expense'
    | 'Income'
    | 'Cash ↔ Bank'
    | 'To (Transfer)';
  partyName: string;
  description: string;
  inAmount: number;
  outAmount: number;
  runningBalance: number;
  isManualBankEntry: boolean;
  manualEntryId?: string;
  transferId?: string;
  attachmentBase64?: string;
  attachmentName?: string;
}

export interface SupplierOutstandingRow {
  supplierName: string;
  totalCreditPurchased: number;
  totalPaid: number;
  directAdjusted: number;
  balance: number;
}

export interface FinancialSummary {
  cashInHand: number;
  totalOpeningBank: number;
  totalBankBalance: number;
  accountBalances: Record<string, number>;
  receivableTotal: number;
  payableTotal: number;
  suppliers: SupplierOutstandingRow[];
  netLiquidPosition: number;
}

export interface PartyLedgerRow {
  id: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
  voucherType: string;
  title: string;
  details: string;
  debit: number; // Increases Customer due / Decreases Supplier payable
  credit: number; // Decreases Customer due / Increases Supplier payable
  runningBalance: number;
  attachmentBase64?: string;
  attachmentName?: string;
}

export interface DocumentInboxItem {
  id: string;
  date: string;
  createdAt: string;
  sourceType:
    | 'Sales Invoice'
    | 'Sale Voucher'
    | 'Purchase Voucher'
    | 'Expense Voucher'
    | 'Income Voucher'
    | 'Bank Entry'
    | 'To (Transfer)'
    | 'Purchase Order'
    | 'Quotation';
  partyName: string;
  reference: string;
  amount: number;
  attachmentBase64: string;
  attachmentName?: string;
}

export function getPrimaryBankAccount(accounts: BankAccount[]): BankAccount | undefined {
  return accounts.find((a) => a.isDefault) || accounts[0];
}

export function formatShortTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function computeFinancialSummary(input: {
  bankAccounts: BankAccount[];
  bankEntries: BankEntry[];
  transactions: LedgerTransaction[];
  customers: PartyRecord[];
  partyTransfers?: PartyTransfer[];
}): FinancialSummary {
  const { bankAccounts, bankEntries, transactions, customers, partyTransfers = [] } = input;
  const primary = getPrimaryBankAccount(bankAccounts);
  const primaryId = primary?.id || 'primary_bank';

  // 1. Cash in Hand = Cash ledger inflows - Cash ledger outflows - Cash->Bank + Bank->Cash
  // Note: To (Transfer) vouchers do NOT touch Cash unless hasBankLeg && bankLegMode === 'Cash'
  let cashInHand = 0;
  for (const tx of transactions) {
    if (tx.paymentMode !== 'Cash') continue;
    if (tx.type === 'sale' || tx.type === 'income') cashInHand += tx.amount;
    else cashInHand -= tx.amount;
  }
  for (const entry of bankEntries) {
    if (entry.kind === 'cash_to_bank') cashInHand -= entry.amount;
    if (entry.kind === 'bank_to_cash') cashInHand += entry.amount;
  }

  // 2. Per-account Bank Balances (Bank Transfer + UPI ledger entries reflect on primary bank account)
  const accountBalances: Record<string, number> = {};
  let totalOpeningBank = 0;
  for (const acc of bankAccounts) {
    accountBalances[acc.id] = acc.openingBalance || 0;
    totalOpeningBank += acc.openingBalance || 0;
  }
  if (bankAccounts.length === 0) {
    accountBalances[primaryId] = 0;
  }

  for (const tx of transactions) {
    if (tx.paymentMode !== 'Bank Transfer' && tx.paymentMode !== 'UPI') continue;
    const isInflow = tx.type === 'sale' || tx.type === 'income';
    const delta = isInflow ? tx.amount : -tx.amount;
    accountBalances[primaryId] = (accountBalances[primaryId] || 0) + delta;
  }

  for (const entry of bankEntries) {
    const targetId = accountBalances[entry.accountId] !== undefined ? entry.accountId : primaryId;
    const isDeposit = entry.kind === 'deposit' || entry.kind === 'cash_to_bank';
    accountBalances[targetId] =
      (accountBalances[targetId] || 0) + (isDeposit ? entry.amount : -entry.amount);
  }

  // Transfers with explicit bank/cash leg act as pass-through receipt+payment (net 0 unless tracked as memo)
  // — we still display them in the Passbook when hasBankLeg is enabled without inflating balances.

  const totalBankBalance = Object.values(accountBalances).reduce((sum, v) => sum + v, 0);

  // 3. Customer Receivables (Udhaar)
  const receivableTotal = customers.reduce((sum, c) => sum + Math.max(0, c.balance || 0), 0);

  // 4. Supplier Payables (Credit purchases minus supplier_payment settlements & To (Transfer) adjustments)
  const supplierMap = new Map<string, { credit: number; paid: number; adjusted: number }>();
  const labelMap = new Map<string, string>();

  const ensureSupplier = (name: string) => {
    const clean = name.trim() || 'Unknown Supplier';
    const key = clean.toLowerCase();
    if (!supplierMap.has(key)) {
      supplierMap.set(key, { credit: 0, paid: 0, adjusted: 0 });
    }
    if (!labelMap.has(key)) {
      labelMap.set(key, clean);
    }
    return { key, label: clean, rec: supplierMap.get(key)! };
  };

  for (const tx of transactions) {
    if (tx.type === 'purchase' && tx.paymentMode === 'Credit') {
      const { rec } = ensureSupplier(tx.partyName);
      rec.credit += tx.amount;
      if (tx.partyName.trim()) {
        labelMap.set(tx.partyName.trim().toLowerCase(), tx.partyName.trim());
      }
    } else if (tx.category === 'supplier_payment') {
      const { rec } = ensureSupplier(tx.partyName);
      rec.paid += tx.amount;
    } else if (tx.category === 'debit_return') {
      const { rec } = ensureSupplier(tx.partyName);
      rec.adjusted += tx.amount;
    }
  }

  for (const tr of partyTransfers) {
    if (!tr.toSupplierName?.trim() || !(tr.amount > 0)) continue;
    const { rec } = ensureSupplier(tr.toSupplierName);
    rec.adjusted += tr.amount;
  }

  const suppliers: SupplierOutstandingRow[] = [];
  supplierMap.forEach((val, key) => {
    const balance = Number((val.credit - val.paid - val.adjusted).toFixed(2));
    if (val.credit > 0 || val.paid > 0 || val.adjusted > 0) {
      suppliers.push({
        supplierName: labelMap.get(key) || key.toUpperCase(),
        totalCreditPurchased: Number(val.credit.toFixed(2)),
        totalPaid: Number(val.paid.toFixed(2)),
        directAdjusted: Number(val.adjusted.toFixed(2)),
        balance: Math.max(0, balance),
      });
    }
  });
  suppliers.sort((a, b) => b.balance - a.balance);

  const payableTotal = suppliers.reduce((sum, s) => sum + Math.max(0, s.balance), 0);

  return {
    cashInHand: Number(cashInHand.toFixed(2)),
    totalOpeningBank: Number(totalOpeningBank.toFixed(2)),
    totalBankBalance: Number(totalBankBalance.toFixed(2)),
    accountBalances,
    receivableTotal: Number(receivableTotal.toFixed(2)),
    payableTotal: Number(payableTotal.toFixed(2)),
    suppliers,
    netLiquidPosition: Number((cashInHand + totalBankBalance).toFixed(2)),
  };
}

export function buildUnifiedPassbook(input: {
  bankAccounts: BankAccount[];
  bankEntries: BankEntry[];
  transactions: LedgerTransaction[];
  partyTransfers?: PartyTransfer[];
  filterAccountId?: string;
}): PassbookRow[] {
  const {
    bankAccounts,
    bankEntries,
    transactions,
    partyTransfers = [],
    filterAccountId,
  } = input;
  const primary = getPrimaryBankAccount(bankAccounts);
  const primaryId = primary?.id || 'primary_bank';
  const accountLabelById = new Map<string, string>();
  bankAccounts.forEach((a) => accountLabelById.set(a.id, a.accountName));

  const getLabel = (id: string) => {
    if (id === CASH_IN_HAND_ACCOUNT_ID) return 'Cash in Hand';
    return accountLabelById.get(id) || primary?.accountName || 'Primary Bank / UPI';
  };

  const rows: Omit<PassbookRow, 'runningBalance'>[] = [];

  if (filterAccountId === CASH_IN_HAND_ACCOUNT_ID) {
    // Dedicated Cash Book view
    for (const tx of transactions) {
      if (tx.paymentMode !== 'Cash') continue;
      const isIn = tx.type === 'sale' || tx.type === 'income';
      const srcMap: Record<LedgerTransaction['type'], PassbookRow['source']> = {
        sale: 'Sale',
        purchase: 'Purchase',
        expense: 'Expense',
        income: 'Income',
      };
      rows.push({
        id: `tx_${tx.id}`,
        date: tx.date,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
        accountId: CASH_IN_HAND_ACCOUNT_ID,
        accountLabel: 'Cash in Hand',
        source: srcMap[tx.type],
        partyName: tx.partyName || srcMap[tx.type],
        description: `Cash${tx.description ? ` · ${tx.description}` : ''}`,
        inAmount: isIn ? tx.amount : 0,
        outAmount: isIn ? 0 : tx.amount,
        isManualBankEntry: false,
        attachmentBase64: tx.attachmentBase64,
        attachmentName: tx.attachmentName,
      });
    }

    for (const entry of bankEntries) {
      if (entry.kind !== 'cash_to_bank' && entry.kind !== 'bank_to_cash') continue;
      const isIn = entry.kind === 'bank_to_cash';
      rows.push({
        id: `bk_${entry.id}`,
        date: entry.date,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        accountId: CASH_IN_HAND_ACCOUNT_ID,
        accountLabel: 'Cash in Hand',
        source: 'Cash ↔ Bank',
        partyName: entry.partyName || (isIn ? 'Withdrawn from Bank' : 'Deposited to Bank'),
        description: isIn ? 'Bank → Cash Withdrawal' : 'Cash → Bank Deposit',
        inAmount: isIn ? entry.amount : 0,
        outAmount: isIn ? 0 : entry.amount,
        isManualBankEntry: true,
        manualEntryId: entry.id,
        attachmentBase64: entry.attachmentBase64,
        attachmentName: entry.attachmentName,
      });
    }

    for (const tr of partyTransfers) {
      if (!tr.hasBankLeg || tr.bankLegMode !== 'Cash') continue;
      rows.push({
        id: `pt_${tr.id}`,
        date: tr.date,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
        accountId: CASH_IN_HAND_ACCOUNT_ID,
        accountLabel: 'Cash in Hand',
        source: 'To (Transfer)',
        partyName: `From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}`,
        description: `Pass-through Cash Leg${tr.reference ? ` · Ref: ${tr.reference}` : ''}`,
        inAmount: tr.amount,
        outAmount: tr.amount,
        isManualBankEntry: false,
        transferId: tr.id,
        attachmentBase64: tr.attachmentBase64,
        attachmentName: tr.attachmentName,
      });
    }
  } else {
    // Unified Bank Passbook (or single selected Bank Account)
    for (const tx of transactions) {
      if (tx.paymentMode !== 'Bank Transfer' && tx.paymentMode !== 'UPI') continue;
      if (filterAccountId && filterAccountId !== 'all' && filterAccountId !== primaryId) continue;
      const isIn = tx.type === 'sale' || tx.type === 'income';
      const srcMap: Record<LedgerTransaction['type'], PassbookRow['source']> = {
        sale: 'Sale',
        purchase: 'Purchase',
        expense: 'Expense',
        income: 'Income',
      };
      rows.push({
        id: `tx_${tx.id}`,
        date: tx.date,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
        accountId: primaryId,
        accountLabel: getLabel(primaryId),
        source: srcMap[tx.type],
        partyName: tx.partyName || srcMap[tx.type],
        description: `${tx.paymentMode}${tx.description ? ` · ${tx.description}` : ''}`,
        inAmount: isIn ? tx.amount : 0,
        outAmount: isIn ? 0 : tx.amount,
        isManualBankEntry: false,
        attachmentBase64: tx.attachmentBase64,
        attachmentName: tx.attachmentName,
      });
    }

    for (const entry of bankEntries) {
      const resolvedId = accountLabelById.has(entry.accountId) ? entry.accountId : primaryId;
      if (filterAccountId && filterAccountId !== 'all' && filterAccountId !== resolvedId) continue;
      const isIn = entry.kind === 'deposit' || entry.kind === 'cash_to_bank';
      const isContra = entry.kind === 'cash_to_bank' || entry.kind === 'bank_to_cash';
      const kindDesc =
        entry.kind === 'cash_to_bank'
          ? 'Cash → Bank Deposit'
          : entry.kind === 'bank_to_cash'
            ? 'Bank → Cash Withdrawal'
            : entry.kind === 'deposit'
              ? 'Direct Deposit'
              : 'Direct Withdrawal';
      const parts = [kindDesc, entry.reference ? `Ref: ${entry.reference}` : '', entry.notes || '']
        .filter(Boolean)
        .join(' · ');

      rows.push({
        id: `bk_${entry.id}`,
        date: entry.date,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        accountId: resolvedId,
        accountLabel: getLabel(resolvedId),
        source: isContra ? 'Cash ↔ Bank' : 'Bank Entry',
        partyName: entry.partyName || kindDesc,
        description: parts,
        inAmount: isIn ? entry.amount : 0,
        outAmount: isIn ? 0 : entry.amount,
        isManualBankEntry: true,
        manualEntryId: entry.id,
        attachmentBase64: entry.attachmentBase64,
        attachmentName: entry.attachmentName,
      });
    }

    for (const tr of partyTransfers) {
      if (!tr.hasBankLeg || tr.bankLegMode === 'Cash') continue;
      if (filterAccountId && filterAccountId !== 'all' && filterAccountId !== primaryId) continue;
      rows.push({
        id: `pt_${tr.id}`,
        date: tr.date,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
        accountId: primaryId,
        accountLabel: getLabel(primaryId),
        source: 'To (Transfer)',
        partyName: `From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}`,
        description: `Pass-through ${tr.bankLegMode || 'Bank'} Leg${tr.reference ? ` · Ref: ${tr.reference}` : ''}`,
        inAmount: tr.amount,
        outAmount: tr.amount,
        isManualBankEntry: false,
        transferId: tr.id,
        attachmentBase64: tr.attachmentBase64,
        attachmentName: tr.attachmentName,
      });
    }
  }

  // Sort oldest -> newest to calculate running balance accurately, then reverse for display
  rows.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
  });

  const openingBase =
    filterAccountId === CASH_IN_HAND_ACCOUNT_ID
      ? 0
      : filterAccountId && filterAccountId !== 'all'
        ? bankAccounts.find((a) => a.id === filterAccountId)?.openingBalance || 0
        : bankAccounts.reduce((s, a) => s + (a.openingBalance || 0), 0);

  let running = openingBase;
  const withBalance: PassbookRow[] = rows.map((row) => {
    running = Number((running + row.inAmount - row.outAmount).toFixed(2));
    return { ...row, runningBalance: running };
  });

  return withBalance.reverse();
}

export function buildPartyLedger(input: {
  partyName: string;
  partyType: 'customer' | 'supplier';
  currentBalance: number;
  transactions: LedgerTransaction[];
  receipts?: SalesReceipt[];
  partyTransfers: PartyTransfer[];
}): PartyLedgerRow[] {
  const { partyName, partyType, transactions, receipts = [], partyTransfers } = input;
  const key = partyName.trim().toLowerCase();
  if (!key) return [];

  const receiptByInvoice = new Map<string, SalesReceipt>();
  receipts.forEach((r) => {
    receiptByInvoice.set(r.invoiceNumber.toLowerCase(), r);
  });

  const rawRows: Omit<PartyLedgerRow, 'runningBalance'>[] = [];

  for (const tx of transactions) {
    if (tx.partyName.trim().toLowerCase() !== key) continue;
    if (partyType === 'customer') {
      if (tx.type === 'sale') {
        const invPrefix = tx.description.split(' · ')[0]?.trim().toLowerCase();
        const linkedReceipt = invPrefix ? receiptByInvoice.get(invPrefix) : undefined;
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt || linkedReceipt?.updatedAt,
          voucherType: tx.paymentMode === 'Credit' ? 'Credit Sale' : `Sale (${tx.paymentMode})`,
          title: tx.description || 'Sales Entry',
          details: tx.paymentMode,
          debit: tx.paymentMode === 'Credit' ? tx.amount : 0,
          credit: tx.category === 'credit_return' ? tx.amount : 0,
          attachmentBase64: tx.attachmentBase64 || linkedReceipt?.attachmentBase64,
          attachmentName: tx.attachmentName || linkedReceipt?.attachmentName,
        });
      } else if (tx.category === 'customer_receipt') {
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
          voucherType: 'Receipt',
          title: tx.description || 'Customer Payment Received',
          details: tx.paymentMode,
          debit: 0,
          credit: tx.amount,
          attachmentBase64: tx.attachmentBase64,
          attachmentName: tx.attachmentName,
        });
      } else if (tx.category === 'credit_return') {
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
          voucherType: 'Sales Return',
          title: tx.description || 'Invoice Return',
          details: tx.paymentMode,
          debit: 0,
          credit: tx.amount,
          attachmentBase64: tx.attachmentBase64,
          attachmentName: tx.attachmentName,
        });
      }
    } else {
      // Supplier ledger
      if (tx.type === 'purchase') {
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
          voucherType:
            tx.paymentMode === 'Credit' ? 'Credit Purchase' : `Purchase (${tx.paymentMode})`,
          title: tx.description || 'Purchase Bill',
          details: tx.paymentMode,
          debit: 0,
          credit: tx.paymentMode === 'Credit' ? tx.amount : 0,
          attachmentBase64: tx.attachmentBase64,
          attachmentName: tx.attachmentName,
        });
      } else if (tx.category === 'supplier_payment') {
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
          voucherType: 'Payment',
          title: tx.description || 'Paid to Supplier',
          details: tx.paymentMode,
          debit: tx.amount,
          credit: 0,
          attachmentBase64: tx.attachmentBase64,
          attachmentName: tx.attachmentName,
        });
      } else if (tx.category === 'debit_return') {
        rawRows.push({
          id: `tx_${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
          voucherType: 'Debit Note',
          title: tx.description || 'Purchase Return / Debit Note',
          details: tx.paymentMode,
          debit: tx.amount,
          credit: 0,
          attachmentBase64: tx.attachmentBase64,
          attachmentName: tx.attachmentName,
        });
      }
    }
  }

  for (const tr of partyTransfers) {
    if (partyType === 'customer' && tr.fromCustomerName.trim().toLowerCase() === key) {
      rawRows.push({
        id: `pt_${tr.id}`,
        date: tr.date,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
        voucherType: 'To (Transfer)',
        title: `From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}`,
        details: [
          tr.reference ? `Ref: ${tr.reference}` : '',
          tr.hasBankLeg ? `${tr.bankLegMode || 'Bank'} leg` : 'No Bank/Cash impact',
        ]
          .filter(Boolean)
          .join(' · '),
        debit: 0,
        credit: tr.amount,
        attachmentBase64: tr.attachmentBase64,
        attachmentName: tr.attachmentName,
      });
    } else if (partyType === 'supplier' && tr.toSupplierName.trim().toLowerCase() === key) {
      rawRows.push({
        id: `pt_${tr.id}`,
        date: tr.date,
        createdAt: tr.createdAt,
        updatedAt: tr.updatedAt,
        voucherType: 'To (Transfer)',
        title: `From ${tr.fromCustomerName} To (Transfer) ${tr.toSupplierName}`,
        details: [
          tr.reference ? `Ref: ${tr.reference}` : '',
          tr.hasBankLeg ? `${tr.bankLegMode || 'Bank'} leg` : 'No Bank/Cash impact',
        ]
          .filter(Boolean)
          .join(' · '),
        debit: tr.amount,
        credit: 0,
        attachmentBase64: tr.attachmentBase64,
        attachmentName: tr.attachmentName,
      });
    }
  }

  rawRows.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
  });

  let running = 0;
  const rows: PartyLedgerRow[] = rawRows.map((r) => {
    if (partyType === 'customer') {
      running = Math.max(0, Number((running + r.debit - r.credit).toFixed(2)));
    } else {
      running = Math.max(0, Number((running + r.credit - r.debit).toFixed(2)));
    }
    return { ...r, runningBalance: running };
  });

  return rows.reverse();
}

export function collectDocumentInboxItems(input: {
  transactions: LedgerTransaction[];
  receipts: SalesReceipt[];
  bankEntries: BankEntry[];
  partyTransfers: PartyTransfer[];
  purchaseOrders: PurchaseOrderRecord[];
  quotations: QuotationRecord[];
}): DocumentInboxItem[] {
  const { transactions, receipts, bankEntries, partyTransfers, purchaseOrders, quotations } = input;
  const items: DocumentInboxItem[] = [];

  for (const r of receipts) {
    if (!r.attachmentBase64) continue;
    items.push({
      id: `rcpt_${r.id}`,
      date: r.date,
      createdAt: r.createdAt,
      sourceType: 'Sales Invoice',
      partyName: r.partyName,
      reference: r.invoiceNumber,
      amount: r.grandTotal,
      attachmentBase64: r.attachmentBase64,
      attachmentName: r.attachmentName,
    });
  }

  for (const t of transactions) {
    if (!t.attachmentBase64) continue;
    const typeLabel: DocumentInboxItem['sourceType'] =
      t.type === 'sale'
        ? 'Sale Voucher'
        : t.type === 'purchase'
          ? 'Purchase Voucher'
          : t.type === 'income'
            ? 'Income Voucher'
            : 'Expense Voucher';
    items.push({
      id: `tx_${t.id}`,
      date: t.date,
      createdAt: t.createdAt,
      sourceType: typeLabel,
      partyName: t.partyName,
      reference: t.description.slice(0, 48),
      amount: t.amount,
      attachmentBase64: t.attachmentBase64,
      attachmentName: t.attachmentName,
    });
  }

  for (const b of bankEntries) {
    if (!b.attachmentBase64) continue;
    items.push({
      id: `bk_${b.id}`,
      date: b.date,
      createdAt: b.createdAt,
      sourceType: 'Bank Entry',
      partyName: b.partyName,
      reference: b.reference || b.notes || b.kind,
      amount: b.amount,
      attachmentBase64: b.attachmentBase64,
      attachmentName: b.attachmentName,
    });
  }

  for (const pt of partyTransfers) {
    if (!pt.attachmentBase64) continue;
    items.push({
      id: `pt_${pt.id}`,
      date: pt.date,
      createdAt: pt.createdAt,
      sourceType: 'To (Transfer)',
      partyName: `From ${pt.fromCustomerName} To (Transfer) ${pt.toSupplierName}`,
      reference: pt.reference || 'To (Transfer)',
      amount: pt.amount,
      attachmentBase64: pt.attachmentBase64,
      attachmentName: pt.attachmentName,
    });
  }

  for (const po of purchaseOrders) {
    if (!po.attachmentBase64) continue;
    items.push({
      id: `po_${po.id}`,
      date: po.date,
      createdAt: po.createdAt,
      sourceType: 'Purchase Order',
      partyName: po.supplierName,
      reference: po.poNumber,
      amount: po.totalAmount,
      attachmentBase64: po.attachmentBase64,
      attachmentName: po.attachmentName,
    });
  }

  for (const q of quotations) {
    if (!q.attachmentBase64) continue;
    items.push({
      id: `qt_${q.id}`,
      date: q.date,
      createdAt: q.createdAt,
      sourceType: 'Quotation',
      partyName: q.partyName,
      reference: q.quoteNumber,
      amount: q.grandTotal,
      attachmentBase64: q.attachmentBase64,
      attachmentName: q.attachmentName,
    });
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}
