// Purchases & revenue (coach app): the period picker, labels and money, kept out of the pages so
// they can be tested. Every amount is the API's (ttp-api src/services/coachSales.js and
// coachInvoices.js); nothing here works one out.

/** "$1,234.50", "−$104.00"; "—" when the API doesn't know (never a guessed 0). */
export const money = (cents) => {
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) return '—';
  const value = Number(cents) / 100;
  const text = Math.abs(value).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  return value < 0 ? `−${text}` : text;
};

const day = (date) => date.toISOString().slice(0, 10);

export const PERIODS = [
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_year', label: 'This year' },
  { key: 'last_year', label: 'Last year' },
];

/** The API's from/to days for a period, in the coach's local calendar. */
export const periodRange = (key, now = new Date()) => {
  const year = now.getFullYear();
  const month = now.getMonth();
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
  switch (key) {
    case 'this_month':
      return { from: day(utc(year, month, 1)), to: day(utc(year, month + 1, 0)) };
    case 'last_month':
      return { from: day(utc(year, month - 1, 1)), to: day(utc(year, month, 0)) };
    case 'last_year':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case 'this_year':
    default:
      return { from: `${year}-01-01`, to: `${year}-12-31` };
  }
};

/** "Dec 4, 2026". */
export const dateLabel = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

/** "December 2026" from "2026-12". */
export const monthLabel = (key) => {
  const [year, month] = String(key || '').split('-').map(Number);
  if (!year || !month) return '';
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

const KIND = { pack: 'Lesson pack', card: 'Card payment', court: 'Paid at the court', shop_order: 'Shop order', refund: 'Refund' };
export const kindLabel = (kind) => KIND[kind] || 'Sale';

/** The status chip: only when it isn't a plain paid sale. */
export const statusLabel = (status) => (status === 'refunded' ? 'Refunded' : status === 'refund' ? 'Refund' : null);

/**
 * What the coach earned on a sale, in words for the row: "You earned $100.00", "Commission $21.50",
 * or "Earnings not recorded" for an older payment the API has no payout for.
 */
export const earnsLine = (sale) => {
  if (sale?.kind === 'refund') return null;
  if (sale?.earns_cents === null || sale?.earns_cents === undefined) {
    return sale?.status === 'refunded' ? null : 'Earnings not recorded';
  }
  return `${sale.kind === 'shop_order' ? 'Commission' : 'You earned'} ${money(sale.earns_cents)}`;
};

/** The totals strip: what players paid the coach, fees, what the coach earned (and what's unknown). */
export const totalsTiles = (totals) => {
  if (!totals) return [];
  const tiles = [
    { key: 'paid', label: 'Players paid you', value: money(totals.paid_cents) },
    { key: 'fees', label: 'Fees', value: money(totals.fees_cents) },
    { key: 'earns', label: 'You earned', value: money(totals.earns_cents) },
  ];
  if (totals.commission_cents) tiles.push({ key: 'commission', label: 'Incl. shop commission', value: money(totals.commission_cents) });
  return tiles;
};

/** A note under the totals when some earnings aren't recorded, so the total isn't read as complete. */
export const unknownNote = (totals) => {
  const count = Number(totals?.earns_unknown) || 0;
  if (!count) return null;
  return `${count} older payment${count === 1 ? " doesn't" : "s don't"} have earnings recorded, so “You earned” leaves ${count === 1 ? 'it' : 'them'} out.`;
};

/** An invoice party's lines: name, contact, address lines, tax ID, email, phone. */
export const partyLines = (party) => {
  if (!party) return [];
  return [
    party.contact,
    ...String(party.address || '').split('\n'),
    party.tax_id ? `Tax ID ${party.tax_id}` : null,
    party.email,
    party.phone,
  ].map((line) => (typeof line === 'string' ? line.trim() : line)).filter(Boolean);
};

const FIELD = { business_name: 'Business name', address: 'Address', tax_id: 'Tax ID' };

/** A refused invoice-details save, in words. */
export const invoiceDetailsErrorText = (err) => {
  const body = err?.body || {};
  if (body.error === 'invoice_detail_too_long') return `${FIELD[body.field] || 'That'} can be at most ${body.max} characters.`;
  if (body.error === 'invalid_invoice_details') return `${FIELD[body.field] || 'That'} isn’t valid.`;
  return 'Couldn’t save your invoice details. Try again.';
};
