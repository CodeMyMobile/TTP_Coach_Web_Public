import React, { useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { getCoachPurchaseInvoice, getCoachSaleInvoice } from '../../services/coach';
import { dateLabel, money, partyLines } from '../../utils/revenue';

// One printable document (ttp-api #608): an invoice to a player, a credit note, a commission
// statement, or a shop's invoice for the coach's own purchase. Print hides everything but the
// paper; "for_coach" (fees and earnings) shows on screen only, never on the printout.

const NOT_FOUND = { sale_not_found: 'This sale isn’t one of yours, or doesn’t exist.', purchase_not_found: 'This purchase isn’t one of yours, or doesn’t exist.' };

function Party({ label, party }) {
  if (!party) return null;
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-semibold text-slate-900">{party.name || '—'}</div>
      {partyLines(party).map((line) => <div key={line} className="text-sm text-slate-600">{line}</div>)}
    </div>
  );
}

export default function InvoicePage({ source, id, onBack }) {
  const [state, setState] = useState({ loading: true, error: null, doc: null });

  useEffect(() => {
    let active = true;
    setState({ loading: true, error: null, doc: null });
    (source === 'purchase' ? getCoachPurchaseInvoice : getCoachSaleInvoice)(id)
      .then((doc) => active && setState({ loading: false, error: null, doc }))
      .catch((err) => active && setState({ loading: false, error: NOT_FOUND[err?.body?.error] || err.message || 'Could not load this.', doc: null }));
    return () => {
      active = false;
    };
  }, [source, id]);

  const { doc } = state;
  useEffect(() => {
    if (!doc) return undefined;
    const previous = document.title;
    // The saved PDF's name.
    document.title = `${doc.title} ${doc.number}`;
    return () => {
      document.title = previous;
    };
  }, [doc]);

  const hasQuantities = Boolean(doc?.lines?.some((line) => line.quantity !== undefined));

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 print:bg-white print:p-0">
      <main className="mx-auto max-w-2xl">
        <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
          <button type="button" onClick={onBack} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xl text-slate-600 hover:bg-slate-50" aria-label="Back">‹</button>
          {doc && (
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">
              <Printer className="h-4 w-4" /> Print or save as PDF
            </button>
          )}
        </div>

        {state.loading && <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
        {state.error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}

        {doc && (
          <>
            <article className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm md:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
              <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold">{doc.title}</h1>
                  <div className="mt-1 text-sm text-slate-600">No. {doc.number}</div>
                  <div className="text-sm text-slate-600">{dateLabel(doc.date)}</div>
                </div>
                {doc.status === 'refunded' && (
                  <span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Refunded</span>
                )}
              </header>

              <div className="mt-8 grid gap-6 sm:grid-cols-2">
                <Party label="From" party={doc.from} />
                <Party label={doc.document === 'statement' ? 'For' : 'Bill to'} party={doc.to} />
              </div>

              <table className="mt-8 w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 font-semibold">Description</th>
                    {hasQuantities && <th className="py-2 text-right font-semibold">Qty</th>}
                    {hasQuantities && <th className="py-2 text-right font-semibold">Price</th>}
                    <th className="py-2 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.lines.map((line, index) => (
                    <tr key={`${line.label}-${index}`} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-3">{line.label}</td>
                      {hasQuantities && <td className="py-2 text-right">{line.quantity}</td>}
                      {hasQuantities && <td className="py-2 text-right">{money(line.unit_cents)}</td>}
                      <td className="py-2 text-right">{money(line.amount_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <dl className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
                {doc.subtotal_cents !== undefined && doc.subtotal_cents !== null && (
                  <div className="flex justify-between"><dt className="text-slate-600">Subtotal</dt><dd>{money(doc.subtotal_cents)}</dd></div>
                )}
                {(doc.discounts || []).map((discount) => (
                  <div key={discount.label} className="flex justify-between"><dt className="text-slate-600">{discount.label}</dt><dd>{money(-discount.amount_cents)}</dd></div>
                ))}
                {doc.tax_cents ? <div className="flex justify-between"><dt className="text-slate-600">Tax</dt><dd>{money(doc.tax_cents)}</dd></div> : null}
                <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-semibold">
                  <dt>{doc.total.label}</dt><dd>{money(doc.total.amount_cents)}</dd>
                </div>
              </dl>

              {(doc.payment || doc.note) && (
                <div className="mt-8 space-y-1 text-sm text-slate-600">
                  {doc.payment && <div>Payment: {doc.payment}</div>}
                  {doc.note && <div>{doc.note}</div>}
                </div>
              )}
            </article>

            {doc.for_coach && doc.document !== 'statement' && (
              <section className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900 print:hidden">
                <div className="font-semibold">Only you see this. It isn’t on the printout.</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div><div className="text-xs text-emerald-700">Player paid</div>{money(doc.for_coach.paid_cents)}</div>
                  <div><div className="text-xs text-emerald-700">Fees</div>{money(doc.for_coach.fees_cents)}</div>
                  <div><div className="text-xs text-emerald-700">You earned</div>{money(doc.for_coach.earns_cents)}</div>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
