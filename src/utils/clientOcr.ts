import { getTodayDateString } from '../services/storageService';
import { ScannedDocumentType, ScannedLineItem } from '../types/scan';

export interface ClientOcrResult {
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
  rawText: string;
}

function normalizeIndianDate(raw: string): string {
  const iso = raw.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = raw.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const mon = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(mon) >= 1 && Number(mon) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${yr}-${mon}-${day}`;
    }
  }
  return getTodayDateString();
}

function parseAmount(text: string): number {
  const labeledMatches = [
    /(?:grand\s*total|net\s*amount|total\s*amount|amount\s*paid|total|payable|amt|rs\.?|inr|₹)\s*[:\-]?\s*([0-9][0-9,]*\.?[0-9]{0,2})/gi,
  ];
  let best = 0;
  for (const regex of labeledMatches) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > best && val < 100000000) {
        best = val;
      }
    }
  }
  if (best > 0) return Number(best.toFixed(2));

  const fallbackNums = text.match(/\b\d{1,3}(?:,\d{2,3})+(?:\.\d{2})?\b|\b\d{2,7}\.\d{2}\b/g) || [];
  for (const raw of fallbackNums) {
    const val = Number(raw.replace(/,/g, ''));
    if (Number.isFinite(val) && val > best && val < 100000000) {
      best = val;
    }
  }
  return Number(best.toFixed(2));
}

function parseOcrTextToDocument(
  rawText: string,
  hint: string,
  businessName: string,
  knownCustomers: string[],
  knownSuppliers: string[]
): ClientOcrResult {
  const cleanText = rawText.replace(/\r/g, '\n');
  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 1);
  const lower = cleanText.toLowerCase();

  // Date
  const date = normalizeIndianDate(cleanText);

  // GSTIN
  const gstMatch = cleanText.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i);
  const partyGstin = gstMatch ? gstMatch[0].toUpperCase() : '';

  // Phone
  const phoneMatch = cleanText.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  const partyPhone = phoneMatch ? phoneMatch[1] : '';

  // Invoice / UTR / Ref
  const refMatch = cleanText.match(
    /(?:inv(?:oice)?\.?\s*(?:no\.?|#)|bill\s*no\.?|utr\s*(?:no\.?)?|ref(?:erence)?\s*(?:no\.?)?|upi\s*ref|txn\s*id)\s*[:#\-]?\s*([A-Z0-9\-\/]{4,24})/i
  );
  const ref = refMatch ? refMatch[1].trim() : '';

  // Amount
  const amount = parseAmount(cleanText);

  // Payment mode
  let paymentMode: ClientOcrResult['paymentMode'] = 'Cash';
  if (/upi|gpay|phonepe|paytm|bhim|@ok|@ybl|@ibl/i.test(lower)) paymentMode = 'UPI';
  else if (/neft|rtgs|imps|bank transfer|cheque|chq|utr/i.test(lower)) paymentMode = 'Bank Transfer';
  else if (/credit|due|udhaar|unpaid|pending/i.test(lower)) paymentMode = 'Credit';

  // Match known parties
  const bizLower = businessName.trim().toLowerCase();
  const findBestKnown = (list: string[]) =>
    list.find((n) => n.trim().length >= 3 && lower.includes(n.trim().toLowerCase())) || '';

  const matchedCust = findBestKnown(knownCustomers);
  const matchedSupp = findBestKnown(knownSuppliers);

  let partyName = matchedCust || matchedSupp || '';
  if (!partyName) {
    const labeled = cleanText.match(/(?:m\/s\.?|party|customer|bill to|to|from|paid to|vendor|supplier)\s*[:\-]?\s*([A-Za-z][A-Za-z0-9 &.,'-]{2,42})/i);
    if (labeled && labeled[1].trim().toLowerCase() !== bizLower) {
      partyName = labeled[1].trim().split('\n')[0].trim();
    } else {
      partyName =
        lines.find(
          (l) =>
            l.length >= 3 &&
            l.length <= 45 &&
            l.toLowerCase() !== bizLower &&
            !/tax invoice|receipt|bill|gstin|date|total|amount|phone|mobile/i.test(l) &&
            /[A-Za-z]{3}/.test(l)
        ) || '';
    }
  }

  let docType: ScannedDocumentType =
    hint && hint !== 'auto' ? (hint as ScannedDocumentType) : 'purchase';
  if (hint === 'auto') {
    if (/utr|neft|rtgs|imps|upi|payment successful|paid to/i.test(lower)) {
      docType = matchedCust && matchedSupp ? 'party_transfer' : 'bank_deposit';
    } else if (/quotation|estimate|proforma/i.test(lower)) {
      docType = 'quotation';
    } else if (/purchase order|po no/i.test(lower)) {
      docType = 'purchase_order';
    } else if (/petrol|fuel|rent|electric|bill|repair|tea|hotel|expense/i.test(lower)) {
      docType = 'expense';
    } else if (/tax invoice|invoice/i.test(lower)) {
      docType = matchedCust ? 'sale_invoice' : 'purchase';
    }
  }

  return {
    documentType: docType,
    confidence: amount > 0 && partyName ? 'medium' : 'low',
    date,
    invoiceNumber: ref,
    reference: ref,
    partyName,
    toSupplierName: docType === 'party_transfer' ? matchedSupp : '',
    partyPhone,
    partyGstin,
    partyCity: '',
    paymentMode,
    amount,
    description: lines.slice(0, 2).join(' · ').slice(0, 120),
    items: [],
    summary: `Offline OCR read ${lines.length} line(s). Please verify Party, Date, and Amount before saving.`,
    rawText: cleanText.slice(0, 1200),
  };
}

export async function runFreeClientOcr(input: {
  imageDataUrl: string;
  hint?: string;
  businessName?: string;
  knownCustomers?: string[];
  knownSuppliers?: string[];
  onProgress?: (pct: number) => void;
}): Promise<ClientOcrResult> {
  const {
    imageDataUrl,
    hint = 'auto',
    businessName = '',
    knownCustomers = [],
    knownSuppliers = [],
    onProgress,
  } = input;

  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker('eng', 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageDataUrl);
    return parseOcrTextToDocument(
      data?.text || '',
      hint,
      businessName,
      knownCustomers,
      knownSuppliers
    );
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

export async function createScanThumbnail(
  file: File,
  maxDim = 420,
  quality = 0.62
): Promise<string | undefined> {
  if (file.type === 'application/pdf') return undefined;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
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
        if (!ctx) return resolve(undefined);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(undefined);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}
