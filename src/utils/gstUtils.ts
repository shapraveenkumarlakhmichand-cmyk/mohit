export type GstTaxMode = 'cgst-sgst' | 'igst' | 'none';

export interface GstBreakdown {
  mode: GstTaxMode;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  businessState: string;
  partyState: string;
  label: string;
}

function normalizeState(s?: string): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Splits GST into CGST + SGST for intra-state supply (same state) or IGST for inter-state supply.
 * Falls back to CGST + SGST if either state is not configured so tax totals are never lost.
 */
export function computeGstBreakdown(input: {
  businessState?: string;
  partyState?: string;
  gstTotal: number;
  enabled?: boolean;
}): GstBreakdown {
  const bState = (input.businessState || '').trim();
  const pState = (input.partyState || '').trim();
  const total = Number((input.gstTotal || 0).toFixed(2));

  if (input.enabled === false || total <= 0) {
    return {
      mode: 'none',
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      businessState: bState,
      partyState: pState,
      label: 'No GST',
    };
  }

  const nb = normalizeState(bState);
  const np = normalizeState(pState);
  const isInterState = Boolean(nb && np && nb !== np);

  if (isInterState) {
    return {
      mode: 'igst',
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: total,
      businessState: bState,
      partyState: pState,
      label: `IGST (Inter-State: ${pState})`,
    };
  }

  const cgst = Number((total / 2).toFixed(2));
  const sgst = Number((total - cgst).toFixed(2));

  return {
    mode: 'cgst-sgst',
    cgstAmount: cgst,
    sgstAmount: sgst,
    igstAmount: 0,
    businessState: bState,
    partyState: pState,
    label: bState && pState ? `CGST + SGST (Intra-State: ${bState})` : 'CGST + SGST',
  };
}
