import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const ALLOWED_HINTS = new Set([
  'auto',
  'sale_invoice',
  'sale',
  'purchase',
  'purchase_order',
  'expense',
  'income',
  'bank_deposit',
  'bank_withdrawal',
  'party_transfer',
  'quotation',
  'customer',
  'crm_lead',
]);

// Base64 overhead is ~4/3; 14 MB string corresponds to ~10.5 MB binary file.
const MAX_BASE64_LENGTH = 14 * 1024 * 1024;

function sanitizeNameList(raw: unknown, maxItems = 80): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim().slice(0, 120);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

const SCAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      enum: [
        'sale_invoice',
        'sale',
        'purchase',
        'purchase_order',
        'expense',
        'income',
        'bank_deposit',
        'bank_withdrawal',
        'party_transfer',
        'quotation',
        'customer',
        'crm_lead',
      ],
      description: 'Best matching business voucher or entry type for the scanned document.',
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
      description: 'Overall confidence in the extracted fields.',
    },
    date: {
      type: 'string',
      description: 'Document date in YYYY-MM-DD format if visible, otherwise empty string.',
    },
    invoiceNumber: {
      type: 'string',
      description: 'Invoice, bill, PO, quotation, receipt, or voucher number if visible.',
    },
    reference: {
      type: 'string',
      description: 'UTR, IMPS/NEFT/UPI ref, cheque number, or transaction ID if visible.',
    },
    partyName: {
      type: 'string',
      description:
        'Primary party name: customer for sale/quotation/customer card, supplier/vendor for purchase/expense/PO, payer/sender for bank deposit or transfer.',
    },
    toSupplierName: {
      type: 'string',
      description:
        'Receiver/beneficiary supplier name when the document is a direct customer-to-supplier transfer or payment screenshot.',
    },
    partyPhone: {
      type: 'string',
      description: 'Phone/mobile number of the party if visible.',
    },
    partyGstin: {
      type: 'string',
      description: 'GSTIN of the party if visible (15 characters).',
    },
    partyCity: {
      type: 'string',
      description: 'City or location of the party if visible.',
    },
    paymentMode: {
      type: 'string',
      enum: ['Cash', 'UPI', 'Bank Transfer', 'Credit'],
      description: 'Detected payment mode; default to Credit for unpaid invoices or UPI/Bank Transfer for digital slips.',
    },
    amount: {
      type: 'number',
      description: 'Total/final document amount in INR as a positive number (0 if unreadable).',
    },
    description: {
      type: 'string',
      description: 'Concise 1-line particulars summary for the ledger entry.',
    },
    items: {
      type: 'array',
      description: 'Line items extracted from invoice, bill, quotation, or purchase order (empty array if none).',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          rate: { type: 'number' },
          gstPercent: { type: 'number' },
          hsnCode: { type: 'string' },
        },
        required: ['name', 'quantity', 'unit', 'rate', 'gstPercent'],
      },
    },
    summary: {
      type: 'string',
      description: 'Brief plain-English summary of what was read from the document.',
    },
  },
  required: [
    'documentType',
    'confidence',
    'date',
    'invoiceNumber',
    'reference',
    'partyName',
    'toSupplierName',
    'partyPhone',
    'partyGstin',
    'partyCity',
    'paymentMode',
    'amount',
    'description',
    'items',
    'summary',
  ],
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/scan-document', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid request payload.' });
        return;
      }

      const rawBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
      const rawMime =
        typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
      const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const hintRaw = typeof body.hint === 'string' ? body.hint.trim() : 'auto';
      const hint = ALLOWED_HINTS.has(hintRaw) ? hintRaw : 'auto';
      const businessName =
        typeof body.businessName === 'string' ? body.businessName.trim().slice(0, 100) : '';
      const knownCustomers = sanitizeNameList(body.knownCustomers);
      const knownSuppliers = sanitizeNameList(body.knownSuppliers);
      const knownItems = sanitizeNameList(body.knownItems, 120);

      if (!rawBase64) {
        res.status(400).json({ error: 'Please attach a document image or PDF to scan.' });
        return;
      }
      if (rawBase64.length > MAX_BASE64_LENGTH) {
        res.status(413).json({ error: 'Document file is too large. Please upload a smaller image or PDF.' });
        return;
      }
      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({
          error: 'Unsupported file type. Please upload a JPG, PNG, WEBP, HEIC image or PDF.',
        });
        return;
      }

      // Strip accidental data URL prefix if client sent one.
      const base64Data = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
      if (!base64Data || !/^[A-Za-z0-9+/=\r\n]+$/.test(base64Data)) {
        res.status(400).json({ error: 'Invalid document encoding.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Document scanning is not configured yet. Please check your Gemini API key in Settings > Secrets.',
        });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const promptLines = [
        `Today's date is ${today}.`,
        businessName
          ? `The user's own business/firm name is "${businessName}". Do NOT put the user's own business name as partyName; extract the OTHER party (customer, supplier, vendor, sender, or receiver).`
          : 'Extract the counterparty (customer, supplier, vendor, sender, or receiver) as partyName.',
        hint !== 'auto'
          ? `The user opened the scanner from the "${hint}" screen, so prefer documentType="${hint}" unless the document is clearly something else.`
          : 'Classify documentType accurately based on the document content.',
        knownCustomers.length > 0
          ? `Existing customers in app: ${knownCustomers.join(', ')}. If the scanned party clearly matches one of these, use the exact spelling.`
          : '',
        knownSuppliers.length > 0
          ? `Existing suppliers in app: ${knownSuppliers.join(', ')}. If the scanned supplier/vendor clearly matches one of these, use the exact spelling.`
          : '',
        knownItems.length > 0
          ? `Existing stock items: ${knownItems.join(', ')}.`
          : '',
        'Rules:',
        '- Convert dates to YYYY-MM-DD (handle Indian DD/MM/YYYY or DD-MM-YY formats carefully).',
        '- Return numbers without currency symbols or commas.',
        '- For GST invoices/bills, extract every readable line item into items[]; if GST % is not shown, use 0.',
        '- For UPI/NEFT/IMPS payment screenshots showing a customer paying a supplier directly, set documentType to "party_transfer", partyName to sender/customer, toSupplierName to receiver/supplier, and reference to UTR/UPI ref.',
        '- For bank deposit/withdrawal slips or statements, set documentType to "bank_deposit" or "bank_withdrawal".',
        '- For visiting cards / business cards, set documentType to "customer" with phone, city, GSTIN if present.',
        '- For receipts/bills of rent, electricity, petrol, repair, etc., set documentType to "expense".',
        '- Return empty string "" for fields that are not visible. Never invent values.',
      ].filter(Boolean);

      const contentBlock =
        normalizedMime === 'application/pdf'
          ? { type: 'document' as const, mime_type: 'application/pdf', data: base64Data }
          : { type: 'image' as const, mime_type: normalizedMime, data: base64Data };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an accurate Indian business accounting OCR assistant for VyaparDesk ERP. Read printed or handwritten bills, tax invoices, purchase bills, receipts, POs, quotations, UPI/NEFT payment screenshots, bank slips, and business cards and extract clean structured JSON strictly following the schema.',
        input: [
          contentBlock,
          {
            type: 'text',
            text: promptLines.join('\n'),
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SCAN_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawOutput = interaction.output_text?.trim() || '';
      if (!rawOutput) {
        res.status(502).json({
          error: 'Could not read text from this document. Try taking a clearer, well-lit photo.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawOutput) as Record<string, unknown>;
      } catch {
        const cleaned = rawOutput.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
        parsed = JSON.parse(cleaned) as Record<string, unknown>;
      }

      res.json({ result: parsed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const statusHint = (err as { status?: number })?.status;
      console.error('[scan-document] error:', message);

      if (
        statusHint === 403 ||
        /PERMISSION_DENIED|API_KEY_INVALID|API key/i.test(message)
      ) {
        res.status(403).json({
          error:
            'Gemini API key error. Please verify your API key in Settings > Secrets and try again.',
        });
        return;
      }
      if (statusHint === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)) {
        res.status(429).json({
          error:
            'Too many scan requests or quota reached. Please wait a moment and try again, or check your billing settings in Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to scan document. Please try again with a clearer image or PDF.',
      });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VyaparDesk server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
