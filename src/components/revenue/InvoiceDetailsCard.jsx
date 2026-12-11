import React, { useEffect, useState } from 'react';
import { getCoachInvoiceDetails, saveCoachInvoiceDetails } from '../../services/coach';
import { invoiceDetailsErrorText, partyLines } from '../../utils/revenue';

// What the coach's invoices say about them: an optional business name, address and tax ID
// (ttp-api #607). Unset, invoices show their name, email and phone.
const EMPTY = { business_name: '', address: '', tax_id: '' };

export default function InvoiceDetailsCard() {
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let active = true;
    getCoachInvoiceDetails()
      .then((body) => active && setDetails(body))
      .catch((err) => active && setMessage({ type: 'error', text: err.message }));
    return () => {
      active = false;
    };
  }, []);

  const startEditing = () => {
    setForm({ business_name: details?.business_name || '', address: details?.address || '', tax_id: details?.tax_id || '' });
    setMessage(null);
    setEditing(true);
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const body = await saveCoachInvoiceDetails(form);
      setDetails(body);
      setEditing(false);
      setMessage({ type: 'success', text: 'Saved. Your invoices now show these details.' });
    } catch (err) {
      setMessage({ type: 'error', text: invoiceDetailsErrorText(err) });
    } finally {
      setSaving(false);
    }
  };

  const heading = details?.business_name || details?.name;
  const lines = partyLines(details && { ...details, contact: details.business_name ? details.name : null });
  const field = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-violet-400 focus:outline-none';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Your invoice details</h2>
          <p className="text-sm text-slate-500">What your invoices show as who they’re from.</p>
        </div>
        {details && !editing && (
          <button type="button" onClick={startEditing} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:bg-violet-50">
            Edit
          </button>
        )}
      </div>

      {details && !editing && (
        <div className="mt-3 text-sm text-slate-700">
          {heading && <div className="font-semibold text-slate-900">{heading}</div>}
          {lines.map((line) => <div key={line}>{line}</div>)}
          {!details.business_name && !details.address && !details.tax_id && (
            <p className="mt-2 text-slate-500">No business name, address or tax ID yet, so invoices show your name and contact details.</p>
          )}
        </div>
      )}

      {editing && (
        <form onSubmit={save} className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-slate-700">
            Business name <span className="font-normal text-slate-400">(optional)</span>
            <input className={`${field} mt-1`} maxLength={120} value={form.business_name} placeholder={details?.name || ''}
              onChange={(event) => setForm((prev) => ({ ...prev, business_name: event.target.value }))} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Address <span className="font-normal text-slate-400">(optional)</span>
            <textarea className={`${field} mt-1`} rows={3} maxLength={400} value={form.address}
              onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Tax ID <span className="font-normal text-slate-400">(optional)</span>
            <input className={`${field} mt-1`} maxLength={40} value={form.tax_id}
              onChange={(event) => setForm((prev) => ({ ...prev, tax_id: event.target.value }))} />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:bg-violet-300">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </form>
      )}

      {message && (
        <p className={`mt-3 rounded-md px-3 py-2 text-sm ${message.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{message.text}</p>
      )}
    </section>
  );
}
