import { NavTabId } from '../types/erp';

export interface NavItemConfig {
  id: NavTabId;
  label: string;
  shortDescription: string;
}

export const SIDEBAR_NAV_ITEMS: NavItemConfig[] = [
  {
    id: NavTabId.Dashboard,
    label: 'Dashboard',
    shortDescription: 'Daily business summary and connection status',
  },
  {
    id: NavTabId.SalesBilling,
    label: 'Sales & Billing',
    shortDescription: 'POS billing, invoice reprint, and daily sales register',
  },
  {
    id: NavTabId.Quotations,
    label: 'Quotations & CRM',
    shortDescription: 'Estimates, 1-click invoice conversion, and lead pipeline',
  },
  {
    id: NavTabId.Catalogue,
    label: 'Catalogue',
    shortDescription: 'Visual product grid, barcode finder, and WhatsApp share',
  },
  {
    id: NavTabId.Purchase,
    label: 'Purchase',
    shortDescription: 'Supplier bills and inward stock expenses',
  },
  {
    id: NavTabId.CustomersOrders,
    label: 'Customers & Orders',
    shortDescription: 'Customer directory and order balances',
  },
  {
    id: NavTabId.StockInventory,
    label: 'Stock & Inventory',
    shortDescription: 'Item quantities, unit rates, and reorder alerts',
  },
  {
    id: NavTabId.IncomeExpense,
    label: 'Income & Expense',
    shortDescription: 'Cashbook entries and operating expenses',
  },
  {
    id: NavTabId.BankOutstanding,
    label: 'Bank & Outstanding',
    shortDescription: 'Bank A/C entries, passbook, and pending receivables/payables',
  },
  {
    id: NavTabId.StaffWages,
    label: 'Staff & Wages',
    shortDescription: 'Team roster and monthly wage tracking',
  },
  {
    id: NavTabId.Reports,
    label: 'Reports (P&L & Balance Sheet)',
    shortDescription: 'Profit & Loss and Balance Sheet overview',
  },
  {
    id: NavTabId.GoogleSheetSync,
    label: 'Google Sheet Sync',
    shortDescription: 'Spreadsheet export and local backup snapshots',
  },
  {
    id: NavTabId.Settings,
    label: 'Settings',
    shortDescription: 'Business profile, GST, bank, UPI, and signature',
  },
];

export const INDIAN_STATES: { name: string; code: string }[] = [
  { name: 'Andhra Pradesh', code: '37' },
  { name: 'Arunachal Pradesh', code: '12' },
  { name: 'Assam', code: '18' },
  { name: 'Bihar', code: '10' },
  { name: 'Chhattisgarh', code: '22' },
  { name: 'Delhi', code: '07' },
  { name: 'Goa', code: '30' },
  { name: 'Gujarat', code: '24' },
  { name: 'Haryana', code: '06' },
  { name: 'Himachal Pradesh', code: '02' },
  { name: 'Jammu & Kashmir', code: '01' },
  { name: 'Jharkhand', code: '20' },
  { name: 'Karnataka', code: '29' },
  { name: 'Kerala', code: '32' },
  { name: 'Madhya Pradesh', code: '23' },
  { name: 'Maharashtra', code: '27' },
  { name: 'Manipur', code: '14' },
  { name: 'Meghalaya', code: '17' },
  { name: 'Mizoram', code: '15' },
  { name: 'Nagaland', code: '13' },
  { name: 'Odisha', code: '21' },
  { name: 'Punjab', code: '03' },
  { name: 'Rajasthan', code: '08' },
  { name: 'Sikkim', code: '11' },
  { name: 'Tamil Nadu', code: '33' },
  { name: 'Telangana', code: '36' },
  { name: 'Tripura', code: '16' },
  { name: 'Uttar Pradesh', code: '09' },
  { name: 'Uttarakhand', code: '05' },
  { name: 'West Bengal', code: '19' },
  { name: 'Chandigarh', code: '04' },
  { name: 'Puducherry', code: '34' },
];
