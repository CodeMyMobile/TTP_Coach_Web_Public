import React, { useEffect, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { getCoachPurchases, getCoachSales } from '../../services/coach';
import {
  PERIODS, dateLabel, earnsLine, kindLabel, money, monthLabel, periodRange, statusLabel, totalsTiles, unknownNote,
} from '../../utils/revenue';

// Purchases & revenue (Paul 2026-12-11): what players bought from the coach (Sales) and what the
// coach bought at the coach price (Your purchases). Every row opens as a printable invoice.
const TABS = [
  { key: 'sales', label: 'Sales' },
  { key: 'purchases', label: 'Your purchases' },
];

const Chip = ({ children }) => (
  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{children}</span>
);

function SaleRow({ sale, onOpen }) {
  const status = statusLabel(sale.status);
  const earns = earnsLine(sale);
  return (
    <button type="button" onClick={() => onOpen(sale.number)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold text-slate-900">{sale.player?.name || 'Player'}</span>
          {status && <Chip>{status}</Chip>}
        </div>
        <div className="truncate text-sm text-slate-600">{sale.description}</div>
        <div className="text-xs text-slate-400">{dateLabel(sale.date)} · {kindLabel(sale.kind)} · {sale.number}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className={`font-semibold ${sale.paid_cents < 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(sale.paid_cents)}</div>
        {earns && <div className={`text-xs ${sale.earns_cents === null ? 'text-amber-700' : 'text-emerald-700'}`}>{earns}</div>}
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
    </button>
  );
}

function SalesTab({ data, onOpenSale }) {
  const tiles = totalsTiles(data.totals);
  const note = unknownNote(data.totals);
  const byMonth = new Map();
  data.sales.forEach((sale) => {
    const key = String(sale.date || '').slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(sale);
  });
  const monthTotals = new Map((data.months || []).map((month) => [month.month, month]));
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.key} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{tile.label}</div>
            <div className={`mt-1 text-xl font-semibold ${tile.key === 'earns' ? 'text-emerald-700' : 'text-slate-900'}`}>{tile.value}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Racket and restring orders you arranged were paid to the shop, so only your commission counts.
        {note ? ` ${note}` : ''}
      </p>
      {data.sales.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">No sales in this period.</p>
      ) : (
        [...byMonth.entries()].map(([key, sales]) => {
          const month = monthTotals.get(key);
          return (
            <section key={key} className="mt-6">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h3 className="text-sm font-semibold text-slate-700">{monthLabel(key)}</h3>
                {month && <span className="text-xs text-slate-500">You earned {money(month.earns_cents)}</span>}
              </div>
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {sales.map((sale) => <SaleRow key={sale.number} sale={sale} onOpen={onOpenSale} />)}
              </div>
            </section>
          );
        })
      )}
      {data.truncated && <p className="mt-3 text-xs text-slate-500">Showing the latest 2,000. Pick a shorter period to see the rest.</p>}
    </>
  );
}

function PurchasesTab({ data, onOpenPurchase }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">You spent</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{money(data.totals.total_cents)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Orders</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{data.totals.count}</div>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Restrings, rackets and supplies you bought from a shop at the coach price.</p>
      {data.purchases.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">No purchases in this period.</p>
      ) : (
        <div className="mt-6 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {data.purchases.map((purchase) => (
            <button key={purchase.number} type="button" onClick={() => onOpenPurchase(purchase.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold text-slate-900">{purchase.description}</span>
                  {purchase.status === 'refunded' && <Chip>Refunded</Chip>}
                </div>
                <div className="text-xs text-slate-400">{dateLabel(purchase.date)} · {purchase.shop || 'Shop'} · {purchase.number}</div>
              </div>
              <div className="shrink-0 font-semibold text-slate-900">{money(purchase.total_cents)}</div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export default function RevenuePage({ tab = 'sales', onTabChange, onBack, onOpenSale, onOpenPurchase, onOpenInvoiceDetails }) {
  const [period, setPeriod] = useState('this_year');
  const [state, setState] = useState({ loading: true, error: null, data: null, for: null });

  useEffect(() => {
    let active = true;
    const key = `${tab}:${period}`;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    (tab === 'purchases' ? getCoachPurchases : getCoachSales)(periodRange(period))
      .then((data) => active && setState({ loading: false, error: null, data, for: key }))
      .catch((err) => active && setState({ loading: false, error: err.message || 'Could not load this.', data: null, for: key }));
    return () => {
      active = false;
    };
  }, [tab, period]);

  const ready = state.data && state.for === `${tab}:${period}`;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <main className="mx-auto max-w-3xl">
        <div className="flex items-start gap-3">
          <button type="button" onClick={onBack} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xl text-slate-600 hover:bg-slate-50" aria-label="Back">‹</button>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Purchases &amp; revenue</h1>
            <p className="text-sm text-slate-500">Tap any row for an invoice you can print.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full bg-slate-100 p-1" role="tablist">
            {TABS.map((item) => (
              <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => onTabChange(item.key)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === item.key ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-600'}`}>
                {item.label}
              </button>
            ))}
          </div>
          <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Period"
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700">
            {PERIODS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
        </div>

        <div className="mt-5">
          {state.loading && !ready && (
            <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          )}
          {state.error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}
          {ready && tab === 'sales' && <SalesTab data={state.data} onOpenSale={onOpenSale} />}
          {ready && tab === 'purchases' && <PurchasesTab data={state.data} onOpenPurchase={onOpenPurchase} />}
        </div>

        <p className="mt-8 text-sm text-slate-500">
          Invoices show your business name, address and tax ID from Settings.{' '}
          <button type="button" onClick={onOpenInvoiceDetails} className="font-semibold text-violet-700 hover:underline">
            Edit invoice details
          </button>
        </p>
      </main>
    </div>
  );
}
