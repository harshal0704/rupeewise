/**
 * Household & Trip Split minimum-transfer debt simplification,
 * client-side UPI deep-link builder (zero payment custody), and WhatsApp text formatter.
 */

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export interface RawSplitItem {
  personName: string;
  amount: number;
  direction: 'owed_to_me' | 'i_owe';
  settled?: boolean;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Greedy min-cash-flow debt simplifier reducing N-person split ledgers
 * to minimum settlement transfers.
 */
export function simplifyGroupDebts(
  splits: RawSplitItem[],
  selfName = 'Me'
): SettlementTransfer[] {
  const balances = new Map<string, number>();
  const add = (name: string, delta: number) => {
    const key = name.trim() || 'Friend';
    balances.set(key, round2((balances.get(key) ?? 0) + delta));
  };

  for (const s of splits) {
    if (s.settled || !Number.isFinite(s.amount) || s.amount <= 0) continue;
    if (s.direction === 'owed_to_me') {
      add(selfName, s.amount);
      add(s.personName, -s.amount);
    } else {
      add(selfName, -s.amount);
      add(s.personName, s.amount);
    }
  }

  const creditors: Array<{ name: string; amount: number }> = [];
  const debtors: Array<{ name: string; amount: number }> = [];
  for (const [name, bal] of balances) {
    if (bal > 0.01) creditors.push({ name, amount: bal });
    else if (bal < -0.01) debtors.push({ name, amount: -bal });
  }

  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = round2(Math.min(debtors[i].amount, creditors[j].amount));
    if (pay > 0.01) {
      transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: pay });
    }
    debtors[i].amount = round2(debtors[i].amount - pay);
    creditors[j].amount = round2(creditors[j].amount - pay);
    if (debtors[i].amount <= 0.01) i += 1;
    if (creditors[j].amount <= 0.01) j += 1;
  }

  return transfers;
}

export function isValidUpiVpa(vpa: string): boolean {
  return UPI_VPA_RE.test(vpa.trim());
}

/**
 * Build a standard NPCI `upi://pay` URI strictly validated against VPA syntax.
 * Zero money custody — opens the user's own UPI app directly.
 */
export function buildUpiPayUri(input: {
  vpa: string;
  payeeName: string;
  amountInr: number;
  note?: string;
}): string | null {
  const vpa = input.vpa.trim();
  if (!isValidUpiVpa(vpa) || !Number.isFinite(input.amountInr) || input.amountInr <= 0) {
    return null;
  }
  const params = new URLSearchParams({
    pa: vpa,
    pn: input.payeeName.trim().slice(0, 60) || 'RupeeWise Split',
    am: round2(input.amountInr).toFixed(2),
    cu: 'INR',
  });
  if (input.note?.trim()) params.set('tn', input.note.trim().slice(0, 80));
  return `upi://pay?${params.toString()}`;
}

export function buildWhatsAppSplitSummary(
  transfers: SettlementTransfer[],
  title = 'RupeeWise Split Summary'
): string {
  if (transfers.length === 0) return `${title}: Everything is settled up!`;
  const lines = [
    `${title}`,
    ...transfers.map(
      (t) => `• ${t.from} → ${t.to}: ₹${t.amount.toLocaleString('en-IN')}`
    ),
  ];
  return lines.join('\n');
}
