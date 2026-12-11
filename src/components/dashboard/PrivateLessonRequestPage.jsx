import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import {
  changeCoachPrivateRequestSuggestions,
  confirmCoachPrivateRequest,
  declineCoachPrivateRequest,
  getCoachPrivateRequest,
  suggestCoachPrivateRequest
} from '../../services/coach';
import {
  actionErrorMessage,
  clockLabel,
  closedLines,
  confirmLabel,
  dayLabel,
  lengthLabel,
  paymentLabel,
  playerFirstName,
  slotLabel,
  slotsByDay,
  suggestedLine,
  togglePick
} from '../../utils/privateLessonRequest';

const initialsOf = (name) =>
  String(name || '')
    .replace(/\./g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

const DAYS_SHOWN = 5;

/**
 * A player's private lesson request (private lessons v2), from the Requests list. The same
 * answers as the link in the coach's text: Confirm the time asked for, suggest up to 3 of the
 * coach's open times, or decline. Answering here closes the text link, and the other way round.
 */
const PrivateLessonRequestPage = ({ requestId, onBack }) => {
  const [state, setState] = useState({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [picks, setPicks] = useState([]);
  const [allDays, setAllDays] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [declining, setDeclining] = useState(false);
  // Changing the times already sent, while the player hasn't picked one.
  const [changing, setChanging] = useState(false);

  const load = useCallback(
    async (mode) => {
      if (mode === 'refresh') setRefreshing(true);
      try {
        const view = await getCoachPrivateRequest(requestId);
        setState({ kind: 'ready', view });
        const free = (view.times || []).filter((time) => time.free !== false);
        setChosen((current) => (free.some((time) => time.start === current) ? current : free[0]?.start ?? null));
        setPicks((current) => current.filter((pick) => (view.open_slots || []).some((slot) => slot.start === pick)));
      } catch (caught) {
        if (mode === 'refresh') return;
        setState({ kind: Number(caught?.status) === 404 ? 'missing' : 'error' });
      } finally {
        if (mode === 'refresh') setRefreshing(false);
      }
    },
    [requestId]
  );

  useEffect(() => {
    setState({ kind: 'loading' });
    setPicks([]);
    setError('');
    setDeclining(false);
    setChanging(false);
    load('initial');
  }, [load]);

  const act = async (kind, work) => {
    if (busy || state.kind !== 'ready') return;
    setBusy(kind);
    setError('');
    try {
      const view = await work();
      setState({ kind: 'ready', view });
      setPicks([]);
    } catch (caught) {
      setError(actionErrorMessage(caught?.body?.error, playerFirstName(state.view.player)));
      // A time taken, or answered elsewhere: show what's true now.
      await load('refresh');
    } finally {
      setBusy(null);
      setDeclining(false);
    }
  };

  const renderBody = () => {
    if (state.kind === 'loading') {
      return (
        <div className="flex flex-col items-center gap-2 py-12 text-gray-500" aria-live="polite">
          <Loader2 className="h-7 w-7 animate-spin text-purple-600" aria-hidden="true" />
          <span className="text-sm">Loading request…</span>
        </div>
      );
    }
    if (state.kind === 'missing') {
      return (
        <div className="py-10 text-center">
          <h1 className="text-xl font-semibold text-gray-900">This request isn't available</h1>
          <p className="mt-2 text-sm text-gray-500">It may have been sent to a different coach account.</p>
        </div>
      );
    }
    if (state.kind === 'error') {
      return (
        <div className="py-10 text-center">
          <h1 className="text-xl font-semibold text-gray-900">Couldn't load this request</h1>
          <p className="mt-2 text-sm text-gray-500">Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              load('initial');
            }}
            className="mt-4 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Try again
          </button>
        </div>
      );
    }

    const { view } = state;
    const name = view.player?.name || view.player?.short_name || 'Player';
    const first = playerFirstName(view.player);
    const details = [view.location?.name, lengthLabel(view.duration_minutes), paymentLabel(view.payment)].filter(Boolean).join(' · ');
    const together = Number(view.player?.lessons_together) || 0;
    const header = (
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-purple-500 to-purple-700 text-lg font-bold text-white"
        >
          {initialsOf(name)}
        </span>
        <div className="min-w-0">
          <span className="inline-flex rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
            Private lesson request
          </span>
          <h1 className="mt-1 text-xl font-semibold leading-snug text-gray-900">{name}</h1>
          <p className="text-sm text-gray-500">
            {together ? `${together} lesson${together === 1 ? '' : 's'} together` : 'Your first lesson together'}
          </p>
        </div>
      </div>
    );

    const days = slotsByDay(view.open_slots || []);
    const shownDays = allDays ? days : days.slice(0, DAYS_SHOWN);
    const max = view.max_suggestions || 3;

    // The coach's open slots to pick up to 3 from: suggesting, or changing what they sent.
    const renderPicker = (options) => (
        <section aria-labelledby="private-suggest" className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 id="private-suggest" className="text-base font-semibold text-gray-900">
                {options.heading}
              </h2>
              <p className="text-sm text-gray-600">Pick up to {max} of your open slots; {first} taps one and it's booked.</p>
            </div>
            <button
              type="button"
              onClick={() => load('refresh')}
              disabled={refreshing}
              aria-label="Refresh open times"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
          {shownDays.length ? (
            <ul className="space-y-2">
              {shownDays.map((group) => (
                <li key={group.day} className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-2">
                  <span className="pt-1.5 text-sm font-semibold text-gray-700">{group.day}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {group.slots.map((slot) => {
                      const on = picks.includes(slot.start);
                      return (
                        <button
                          key={slot.start}
                          type="button"
                          aria-pressed={on}
                          aria-label={`${dayLabel(slot.start)} ${clockLabel(slot.start)}`}
                          disabled={Boolean(busy) || (!on && picks.length >= max)}
                          onClick={() => setPicks((current) => togglePick(current, slot.start, max))}
                          className={`rounded-full px-3 py-1 text-sm disabled:opacity-40 ${
                            on ? 'bg-purple-700 font-semibold text-white' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {clockLabel(slot.start)}
                        </button>
                      );
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              {view.has_hours === false
                ? "You haven't set weekly hours, so there are no open slots to suggest. Set them in Settings."
                : `No open times in the next two weeks at ${view.location?.name || 'this court'}.`}
            </p>
          )}
          {days.length > DAYS_SHOWN && !allDays ? (
            <button type="button" onClick={() => setAllDays(true)} className="text-sm font-semibold text-purple-700">
              More times
            </button>
          ) : null}
          {picks.length ? (
            <p className="text-sm text-gray-700">{picks.map((start) => `${dayLabel(start)} ${clockLabel(start)}`).join(' · ')}</p>
          ) : null}
          <button
            type="button"
            disabled={!picks.length || Boolean(busy)}
            onClick={() => act('suggest', options.send)}
            className="w-full rounded-lg border border-purple-200 bg-white px-4 py-3 text-sm font-semibold text-purple-700 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'suggest' ? 'Sending…' : options.sendLabel(picks.length)}
          </button>
        </section>
    );

    if (!view.can_respond) {
      const closed = closedLines(view);
      const sent = suggestedLine(view);
      return (
        <div className="space-y-5">
          {header}
          <div className="py-4 text-center">
            {view.status === 'accepted' ? <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" aria-hidden="true" /> : null}
            <h2 className="mt-3 text-lg font-semibold text-gray-900">{closed.title}</h2>
            <p className="mt-1 text-sm text-gray-600">{closed.body}</p>
            {view.can_change && sent ? (
              <p className="mx-auto mt-3 inline-flex rounded-full bg-purple-50 px-3 py-1.5 text-sm font-semibold text-purple-800">{sent}</p>
            ) : null}
            <p className="mt-2 text-xs text-gray-500">{details}</p>
          </div>
          {/* Tapped the wrong time? Swap them until the player picks one (ttp-api #605). */}
          {view.can_change ? (
            changing ? (
              <>
                {renderPicker({
                  heading: 'Change your suggestions',
                  sendLabel: (count) => (count > 1 ? `Send these ${count} instead` : 'Send this time instead'),
                  send: async () => {
                    const updated = await changeCoachPrivateRequestSuggestions(requestId, picks);
                    setChanging(false);
                    return updated;
                  }
                })}
                {error ? (
                  <p role="alert" className="text-sm text-red-600">
                    {error}
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setChanging(false);
                    setPicks([]);
                    setError('');
                  }}
                  className="block w-full text-center text-sm text-gray-500 hover:text-gray-700"
                >
                  Keep the times I sent
                </button>
                <p className="text-center text-xs text-gray-500">{first} gets a new text with these times, and the old ones go.</p>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setChanging(true)}
                className="w-full rounded-lg border border-purple-200 bg-white px-4 py-3 text-sm font-semibold text-purple-700 hover:bg-purple-50"
              >
                Change my suggestions
              </button>
            )
          ) : null}
        </div>
      );
    }

    const times = view.times || [];

    return (
      <div className="space-y-5">
        {header}
        {view.note ? (
          <blockquote className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">“{view.note}”</blockquote>
        ) : null}

        {times.length === 1 ? (
          <section aria-labelledby="private-requested" className="space-y-3">
            <div className="rounded-xl border border-gray-200 px-4 py-3">
              <span id="private-requested" className="text-xs font-semibold text-gray-500">Requested</span>
              <p className="text-lg font-bold text-gray-900">{slotLabel(times[0])}</p>
              <p className="text-sm text-gray-500">
                {details} · {times[0].free === false ? 'no longer free in your calendar' : 'still free in your calendar'}
              </p>
            </div>
            <button
              type="button"
              disabled={!chosen || Boolean(busy)}
              onClick={() => act('confirm', () => confirmCoachPrivateRequest(requestId, chosen))}
              className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === 'confirm' ? 'Booking…' : chosen ? confirmLabel(chosen) : "This time isn't free any more"}
            </button>
          </section>
        ) : times.length ? (
          <section aria-labelledby="private-can-do" className="space-y-3">
            <h2 id="private-can-do" className="text-sm font-semibold text-gray-500">{first} can do · tap one to confirm</h2>
            <div role="radiogroup" aria-labelledby="private-can-do" className="space-y-2">
              {times.map((time) => {
                const taken = time.free === false;
                const selected = chosen === time.start;
                return (
                  <button
                    key={time.start}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={taken || Boolean(busy)}
                    onClick={() => setChosen(time.start)}
                    className={`w-full rounded-xl border px-4 py-3 text-left disabled:opacity-50 ${
                      selected ? 'border-2 border-purple-700 bg-purple-50' : 'border-gray-200 bg-white'
                    }`}
                  >
                    <span className="block font-semibold text-gray-900">{slotLabel(time)}</span>
                    <span className="block text-xs text-gray-500">
                      {view.location?.name} · {taken ? 'taken in your calendar' : 'free in your calendar'}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={!chosen || Boolean(busy)}
              onClick={() => act('confirm', () => confirmCoachPrivateRequest(requestId, chosen))}
              className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === 'confirm' ? 'Booking…' : chosen ? confirmLabel(chosen) : 'None of these are free'}
            </button>
          </section>
        ) : (
          <p className="text-sm text-gray-600">{first} couldn't do the times you suggested. Suggest others, or decline.</p>
        )}

        {times.length ? (
          <div className="flex items-center gap-3 text-xs text-gray-400" aria-hidden="true">
            <span className="h-px flex-1 bg-gray-200" />or<span className="h-px flex-1 bg-gray-200" />
          </div>
        ) : null}

        {renderPicker({
          heading: times.length ? "Can't make it? Suggest other times" : 'Suggest other times',
          sendLabel: (count) => (count > 1 ? `Send ${count} suggestions` : 'Send suggestion'),
          send: () => suggestCoachPrivateRequest(requestId, picks)
        })}

        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}

        {declining ? (
          <div role="group" aria-label="Decline this request" className="rounded-xl border border-gray-200 p-4">
            <p className="text-sm font-semibold text-gray-900">Decline this request?</p>
            <p className="mt-1 text-sm text-gray-600">
              We'll let {first} know. {view.payment === 'pack' ? 'Their pack lesson goes back.' : 'Nothing is charged.'}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => act('decline', () => declineCoachPrivateRequest(requestId))}
                className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy === 'decline' ? 'Declining…' : 'Decline'}
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => setDeclining(false)}
                className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => setDeclining(true)}
            className="block w-full text-center text-sm text-gray-500 hover:text-gray-700"
          >
            Can't do this one · decline
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-2xl px-4 py-6">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </button>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">{renderBody()}</div>
      </div>
    </div>
  );
};

export default PrivateLessonRequestPage;
