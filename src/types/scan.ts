export type ScannedDocumentType =
  | 'sale_invoice'
  | 'sale'
  | 'purchase'
  | 'purchase_order'
  | 'expense'
  | 'income'
  | 'bank_deposit'
  | 'bank_withdrawal'
  | 'party_transfer'
  | 'quotation'
  | 'customer'
  | 'crm_lead';

export type ScanHint = 'auto' | ScannedDocumentType;

export interface ScannedLineItem {
  name: string;
  quantity: number;
  unit: string;
  rate: number;
  gstPercent: number;
  hsnCode?: string;
}

export interface ScannedDocumentPayload {
  documentType: ScannedDocumentType;
  confidence: 'high' | 'medium' | 'low';
  date: string;
  invoiceNumber: string;
  reference: string;
  partyName: string;
  toSupplierName: string;
  partyPhone: string;
  partyGstin: string;
  partyCity: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  amount: number;
  description: string;
  items: ScannedLineItem[];
  summary: string;
  autoCreateParty: boolean;
  attachmentBase64?: string;
  attachmentName?: string;
}
