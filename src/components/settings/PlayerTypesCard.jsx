import React, { useEffect, useState } from 'react';
import { getPlayerTypes, initialSelection, savePlayerTypes } from '../../api/CoachApi/playerTypes';

// "Who you coach" in Settings. Players see these as "Good for" on the coaches page and can
// filter by them. Until the coach saves, the boxes start ticked from their levels and
// specialties, and nothing is shown to players.
export default function PlayerTypesCard() {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let active = true;
    getPlayerTypes()
      .then((body) => {
        if (!active) return;
        setData(body);
        setSelected(initialSelection(body));
      })
      .catch((err) => active && setMessage({ type: 'error', text: err.message }))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const toggle = (value) => {
    setMessage(null);
    setSelected((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]));
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const body = await savePlayerTypes(selected);
      setData(body);
      setSelected(initialSelection(body));
      setMessage({ type: 'success', text: 'Saved. Players can now see who you coach.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const confirmed = Boolean(data?.confirmed_at);
  const options = data?.options || [];

  return (
    <div className="rounded-lg border border-gray-200 px-4 py-4">
      <div className="text-sm font-medium text-gray-700">Who you coach</div>
      <p className="mt-1 text-sm text-gray-500">
        Players see this as “Good for” on the coaches page and can filter by it.
      </p>
      {!loading && !confirmed && options.length > 0 && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Not shown to players yet. We’ve ticked suggestions from your profile — check them and save.
        </p>
      )}
      {loading ? (
        <p className="mt-3 text-sm text-gray-400">Loading…</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((option) => {
            const on = selected.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(option.value)}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                  on
                    ? 'border-purple-600 bg-purple-600 text-white'
                    : 'border-gray-300 bg-white text-gray-700 hover:border-purple-400'
                }`}
              >
                {on ? '✓ ' : ''}
                {option.label}
              </button>
            );
          })}
        </div>
      )}
      {message && (
        <p className={`mt-3 text-sm ${message.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>{message.text}</p>
      )}
      {!loading && options.length > 0 && (
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="mt-3 rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-purple-300"
        >
          {saving ? 'Saving…' : confirmed ? 'Save' : 'Confirm and save'}
        </button>
      )}
    </div>
  );
}
