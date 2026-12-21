import React, { useEffect, useMemo, useState } from 'react';
import { Gift, Hand, Loader2, Maximize2, Plus, Send, User, UserPlus, Users, Wallet, X } from 'lucide-react';
import {
  createCoachRestringingOrder,
  getCoachPlayerStrings,
  quoteCoachRacketOrder,
  recommendRestringStrings,
  saveCoachPlayerGameProfile
} from '../../../services/coach';
import { isStockedString, restringOrderErrorMessage } from '../../../utils/restringOrderErrors';
import { clientLevelLine, clientStringLines, quizAnswersFromProfile } from './clientStrings';
import {
  buildCoachRestringingOrderPayload,
  filterRosterPlayers,
  playerLabel,
  serviceTierRequiresOwnString,
  stringPickGroups,
  stringPickPatch,
  stringPickValue,
  serviceTierForCategory,
  serviceTierStringsText,
  initialRestringingForm,
  isTextablePhone,
  MAX_TENSION_LBS,
  MIN_TENSION_LBS,
  newRacketSaleItem,
  newRestringingOrderItem,
  estimateRacketCommission,
  racketName,
  racketSaleReady,
  racketSpecSummary,
  stringOnlyCents
} from './restringingOrderPayload';
import { QUIZ_QUESTIONS, STRING_TYPE_FILTERS, quizComplete } from './stringQuiz';
import { ownStringHint, ownStringResults, typedOwnString } from './ownStringSearch';

const money = cents =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    Number(cents || 0) / 100
  );

// The order a coach places for a player: a restring, or a new racket from the shop's
// catalog (strung before pickup if they like). Both are one restringing order with one
// payload builder; `orderKind` picks which, and comes from the Pro Shop tab.
const PlayerOrderForm = ({ catalog, players = [], orderKind = 'restring', onCreated = () => {} }) => {
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(() => ({ ...initialRestringingForm, order_kind: orderKind }));
  // Set once the coach leaves the phone field or tries to send, so the hint
  // doesn't appear while they're still typing.
  const [phoneChecked, setPhoneChecked] = useState(false);

  // Switching tabs keeps the player picked, as the old Restring / New racket toggle did.
  useEffect(() => {
    setForm(current => (current.order_kind === orderKind ? current : { ...current, order_kind: orderKind }));
  }, [orderKind]);

  const tiers = catalog?.service_tiers || catalog?.tiers || [];
  // A custom hybrid's crosses: strings the shop stocks and has priced.
  const hybridStrings = (catalog?.catalog || catalog?.strings || []).filter(string => string.string_price_cents != null);
  const catalogRackets = catalog?.rackets || [];
  const sellingRacket = form.order_kind === 'racket';
  const filteredPlayers = useMemo(
    () => filterRosterPlayers(players, form.player_query),
    [players, form.player_query]
  );
  const selectedRosterPlayer = players.find(
    player => String(player.player_user_id || player.id) === String(form.player_user_id)
  );
  // The picked client's past strings and ratings, and their game profile.
  const historyPlayerId = form.player_mode === 'roster' ? form.player_user_id : '';
  const [clientHistory, setClientHistory] = useState(null);
  useEffect(() => {
    setClientHistory(null);
    if (!historyPlayerId) return undefined;
    let cancelled = false;
    getCoachPlayerStrings(historyPlayerId)
      .then(data => { if (!cancelled) setClientHistory({ playerId: historyPlayerId, ...data }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [historyPlayerId]);
  const coachDropOff = form.contact_party === 'coach';
  const commissionPct = Number(catalog?.commission?.pct ?? 10);
  const racketCommissionPct = Number(catalog?.racket_commission_pct ?? 50);
  const givingCommission = form.commission_choice === 'player';
  const racketEstimateCents = estimateRacketCommission(form.rackets, catalogRackets);
  const enabled =
    catalog?.eligible !== false && catalog?.can_create_restring_orders !== false;
  const vendorId = catalog?.vendor?.id || catalog?.vendor_id || 1;
  const [racketQuote, setRacketQuote] = useState(null);
  // The player's-string search that's open: which racket, and the highlighted result.
  const [ownSearch, setOwnSearch] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const racketOrderReady = sellingRacket && racketSaleReady(form.rackets);
  // What the order comes to, as the API will price it: asked again whenever the
  // rackets, string jobs or commission choice change, once the order is complete.
  const quotePayload = racketOrderReady
    ? JSON.stringify(buildCoachRestringingOrderPayload({ form: { ...form, player_user_id: '0' }, vendorId, catalogRackets }))
    : '';
  useEffect(() => {
    if (!quotePayload) {
      setRacketQuote(null);
      setQuoteError('');
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const { vendor_id, items, commission_choice } = JSON.parse(quotePayload);
        const response = await quoteCoachRacketOrder({ vendor_id, items, commission_choice });
        if (!current) return;
        setRacketQuote(response?.quote || null);
        setQuoteError('');
      } catch (err) {
        if (!current) return;
        setRacketQuote(null);
        setQuoteError(restringOrderErrorMessage(err, 'Unable to price this order.'));
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [quotePayload]);
  const newPlayerPhoneInvalid =
    form.player_mode === 'new' && !isTextablePhone(form.new_player_phone);

  const updateForm = patch => setForm(current => ({ ...current, ...patch }));
  const updateRacket = (index, patch) => {
    setForm(current => ({
      ...current,
      items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item)
    }));
  };
  const updateServiceTier = (index, service_tier_id) => {
    const tier = tiers.find(entry => String(entry.id) === String(service_tier_id));
    updateRacket(index, {
      service_tier_id,
      own_string_text: '',
      string_id: '',
      crosses_string_id: '',
      crosses_gauge: '',
      gauge: '',
      string_selection: serviceTierRequiresOwnString(tier)
        ? 'player_supplied'
        : tier?.string_composition ? 'shop_choice' : 'shop_choice'
    });
  };
  const addRacket = () => setForm(current => ({
    ...current,
    items: [...current.items, newRestringingOrderItem()]
  }));
  const removeRacket = index => setForm(current => ({
    ...current,
    items: current.items.filter((_, itemIndex) => itemIndex !== index)
  }));
  const updateRacketSale = (index, patch) => setForm(current => ({
    ...current,
    rackets: current.rackets.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item)
  }));
  const updateRacketSaleTier = (index, service_tier_id) => {
    const tier = tiers.find(entry => String(entry.id) === String(service_tier_id));
    updateRacketSale(index, {
      service_tier_id,
      own_string_text: '',
      string_id: '',
      gauge: '',
      string_selection: serviceTierRequiresOwnString(tier) ? 'player_supplied' : 'shop_choice'
    });
  };

  const submit = async event => {
    event.preventDefault();
    if (newPlayerPhoneInvalid) {
      setPhoneChecked(true);
      return;
    }
    setCreating(true);
    setError('');

    try {
      await createCoachRestringingOrder(
        buildCoachRestringingOrderPayload({ form, vendorId, catalogRackets })
      );
      // Every order starts with the coach keeping their commission ("Keep it").
      setForm({ ...initialRestringingForm, order_kind: form.order_kind });
      setPhoneChecked(false);
      await onCreated();
    } catch (err) {
      setError(restringOrderErrorMessage(err, 'Unable to send order.'));
    } finally {
      setCreating(false);
    }
  };

  if (!enabled) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Restringing is not enabled for this coach account yet.
      </div>
    );
  }

  if (sellingRacket && catalogRackets.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
        The shop has no rackets in its catalog yet.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-gray-200 bg-white p-5">
      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-gray-900">{sellingRacket ? 'Sell a racket' : 'New restring order'}</h3>
        <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-sm">
          <button
            type="button"
            aria-pressed={form.player_mode === 'roster'}
            onClick={() =>
              updateForm({
                player_mode: 'roster',
                new_player_name: '',
                new_player_phone: ''
              })
            }
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 font-medium ${
              form.player_mode === 'roster'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-gray-600'
            }`}
          >
            <Users className="h-4 w-4" />
            Roster
          </button>
          <button
            type="button"
            aria-pressed={form.player_mode === 'new'}
            onClick={() => {
              updateForm({ player_mode: 'new', player_user_id: '' });
              setPhoneChecked(false);
            }}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 font-medium ${
              form.player_mode === 'new'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-gray-600'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            New player
          </button>
        </div>
      </div>

      {form.player_mode === 'roster' ? (
        <div className="grid gap-3 md:grid-cols-3">
          <RosterPlayerPicker
            players={filteredPlayers}
            query={form.player_query}
            selectedPlayer={selectedRosterPlayer}
            onQueryChange={player_query => updateForm({ player_query, player_user_id: '' })}
            onSelect={player =>
              updateForm({
                player_user_id: String(player.player_user_id || player.id),
                player_query: playerLabel(player)
              })
            }
          />
          {clientHistory?.playerId === historyPlayerId ? (
            <ClientStrings
              strings={clientHistory.strings || []}
              profile={clientHistory.profile}
              name={selectedRosterPlayer ? playerLabel(selectedRosterPlayer) : ''}
            />
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-4">
          <input
            required
            aria-label="Player name"
            value={form.new_player_name}
            onChange={event => updateForm({ new_player_name: event.target.value })}
            placeholder="Player name"
            className="rounded-lg border border-gray-200 p-3 text-sm"
          />
          <div>
            <input
              required
              type="tel"
              aria-label="Mobile number"
              value={form.new_player_phone}
              onChange={event => updateForm({ new_player_phone: event.target.value })}
              onBlur={() => setPhoneChecked(true)}
              placeholder="Mobile number"
              aria-invalid={phoneChecked && newPlayerPhoneInvalid}
              aria-describedby={phoneChecked && newPlayerPhoneInvalid ? 'restring-phone-hint' : undefined}
              className={`w-full rounded-lg border p-3 text-sm ${
                phoneChecked && newPlayerPhoneInvalid ? 'border-red-400' : 'border-gray-200'
              }`}
            />
            {phoneChecked && newPlayerPhoneInvalid && (
              <p id="restring-phone-hint" className="mt-1 text-xs text-red-600">
                Enter a 10-digit mobile number. The pay link is sent by text.
              </p>
            )}
          </div>
        </div>
      )}

      {sellingRacket ? (
        <>
          <div className="mt-5 space-y-4">
            {form.rackets.map((item, index) => (
              <RacketSaleFields
                key={index}
                index={index}
                item={item}
                rackets={catalogRackets}
                tiers={tiers}
                strings={catalog?.catalog || catalog?.strings || []}
                removable={form.rackets.length > 1}
                onChange={patch => updateRacketSale(index, patch)}
                onTierChange={value => updateRacketSaleTier(index, value)}
                onRemove={() => setForm(current => ({
                  ...current,
                  rackets: current.rackets.filter((_, itemIndex) => itemIndex !== index)
                }))}
              />
            ))}
          </div>
          <button type="button" onClick={() => setForm(current => ({ ...current, rackets: [...current.rackets, newRacketSaleItem()] }))} className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-purple-200 px-4 text-sm font-semibold text-purple-700">
            <Plus className="h-4 w-4" /> Add another racket
          </button>
          <RacketQuoteSummary quote={racketQuote} error={quoteError} ready={racketOrderReady} />
        </>
      ) : (
      <>
      <div className="mt-5 space-y-4">
        {form.items.map((item, index) => {
          const selectedServiceTier = tiers.find(tier => String(tier.id) === String(item.service_tier_id));
          const ownStringRequired = serviceTierRequiresOwnString(selectedServiceTier);
          const compositionTier = Boolean(selectedServiceTier?.string_composition);
          const allStrings = catalog?.catalog || catalog?.strings || [];
          const stockedStrings = allStrings.filter(string => isStockedString(string) &&
            (!selectedServiceTier?.string_category || string.category === selectedServiceTier.string_category)
          );
          const selectedString = stockedStrings.find(string => String(string.id) === String(item.string_id));
          return (
            <fieldset key={index} className="rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <legend className="font-semibold text-gray-900">Racket {index + 1}</legend>
                {form.items.length > 1 && (
                  <button type="button" onClick={() => removeRacket(index)} className="min-h-[44px] px-2 text-sm font-medium text-red-700">
                    Remove
                  </button>
                )}
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <RacketInput value={item.racket_make_model} onChange={patch => updateRacket(index, patch)} />
                <ServiceSelect
                  tiers={tiers}
                  strings={catalog?.catalog || catalog?.strings || []}
                  item={item}
                  onChange={patch => updateRacket(index, patch)}
                  vendorId={vendorId}
                  playerId={historyPlayerId}
                  profile={clientHistory?.playerId === historyPlayerId ? clientHistory?.profile : null}
                />
              </div>
              <ServiceTierStrings
                tiers={tiers}
                strings={catalog?.catalog || catalog?.strings || []}
                selectedTier={selectedServiceTier}
              />

              {ownStringRequired && (
                <div className="mt-3">
                  <label className="block text-sm font-medium text-gray-700">
                    Player&apos;s string
                    <div className="relative">
                      <input
                        required
                        value={item.own_string_text}
                        onChange={event => {
                          updateRacket(index, typedOwnString(event.target.value, allStrings));
                          setOwnSearch({ index, active: 0 });
                        }}
                        onFocus={() => setOwnSearch({ index, active: 0 })}
                        // After a tap on a result has landed.
                        onBlur={() => window.setTimeout(() => setOwnSearch(null), 150)}
                        onKeyDown={event => {
                          const results = ownSearch?.index === index ? ownStringResults(item, allStrings) : [];
                          if (!results.length) return;
                          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            const step = event.key === 'ArrowDown' ? 1 : results.length - 1;
                            setOwnSearch({ index, active: (ownSearch.active + step) % results.length });
                          } else if (event.key === 'Enter') {
                            event.preventDefault();
                            const result = results[ownSearch.active] || results[0];
                            updateRacket(index, { own_string_text: result.name, string_id: result.id });
                            setOwnSearch(null);
                          } else if (event.key === 'Escape') {
                            setOwnSearch(null);
                          }
                        }}
                        role="combobox"
                        aria-expanded={ownSearch?.index === index}
                        aria-autocomplete="list"
                        autoComplete="off"
                        placeholder="Start typing a brand or model"
                        className="mt-1 w-full rounded-lg border border-gray-200 p-3 text-sm font-normal"
                      />
                      {ownSearch?.index === index && ownStringResults(item, allStrings).length > 0 && (
                        <ul role="listbox" className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                          {ownStringResults(item, allStrings).map((result, resultIndex) => (
                            <li
                              key={result.id}
                              role="option"
                              aria-selected={resultIndex === ownSearch.active}
                              onMouseDown={event => event.preventDefault()}
                              onClick={() => {
                                updateRacket(index, { own_string_text: result.name, string_id: result.id });
                                setOwnSearch(null);
                              }}
                              className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-3 text-sm font-normal text-gray-900 ${resultIndex === ownSearch.active ? 'bg-violet-50' : 'hover:bg-gray-50'}`}
                            >
                              {result.name}
                              {result.inStock && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">In stock</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </label>
                  {!(ownSearch?.index === index && ownStringResults(item, allStrings).length > 0) && ownStringHint(item, allStrings) && (
                    <p className="mt-1 text-xs text-gray-500">{ownStringHint(item, allStrings)}</p>
                  )}
                </div>
              )}

              {!ownStringRequired && compositionTier && (
                <div className="mt-3 rounded-lg border border-violet-100 bg-violet-50 p-3 text-sm text-violet-800"><span className="font-medium">String: Shop&apos;s choice.</span> This service includes a shop-selected composition.</div>
              )}

              {!ownStringRequired && !compositionTier && selectedServiceTier && (
                <StringSelection
                  value={item.string_selection}
                  strings={stockedStrings}
                  selectedString={selectedString}
                  gauge={item.gauge}
                  onChange={patch => updateRacket(index, patch)}
                  hybridStrings={hybridStrings}
                  crossesId={item.crosses_string_id}
                  crossesGauge={item.crosses_gauge}
                  pickedAbove
                />
              )}

              <TensionInput item={item} onChange={patch => updateRacket(index, patch)} />

              <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={item.advice_requested} onChange={event => updateRacket(index, { advice_requested: event.target.checked })} />
                {coachDropOff
                  ? 'Let the stringer advise you at drop-off'
                  : 'Let the stringer advise at drop-off'}
              </label>
              <label className="mt-3 block text-sm font-medium text-gray-700">
                Note for vendor
                <textarea value={item.notes} onChange={event => updateRacket(index, { notes: event.target.value })} placeholder="e.g. Check grommets or add a stencil" className="mt-1 w-full rounded-lg border border-gray-200 p-3 text-sm font-normal" rows={2} />
              </label>
            </fieldset>
          );
        })}
      </div>

      <button type="button" onClick={addRacket} className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-purple-200 px-4 text-sm font-semibold text-purple-700">
        <Plus className="h-4 w-4" /> Add another racket
      </button>
      </>
      )}

      <div className="mt-5">
        <p className="text-sm font-medium text-gray-700">{sellingRacket ? 'Who picks it up?' : 'Who brings the rackets in?'}</p>
        <div className="mt-2 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-sm">
          {[
            { value: 'player', label: sellingRacket ? 'Player picks up' : 'Player drops off', Icon: User },
            { value: 'coach', label: sellingRacket ? 'I pick up' : 'I drop off', Icon: Hand }
          ].map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={form.contact_party === value}
              onClick={() => updateForm({ contact_party: value })}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 font-medium ${
                form.contact_party === value
                  ? 'bg-white text-purple-700 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-600">
          {coachDropOff
            ? sellingRacket
              ? 'The shop tells you when it is ready, and you collect it. The invoice still goes to your player.'
              : 'The shop deals with you: drop-off, ready and pickup all come to you. The invoice still goes to your player.'
            : 'The shop deals with your player directly, invoice included.'}
        </p>
      </div>

      <div className="mt-5">
        <p className="text-sm font-medium text-gray-700">
          {sellingRacket ? `Your commission: ${racketCommissionPct}% of the profit` : `Your ${commissionPct}% commission`}
        </p>
        <div className="mt-2 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-sm">
          {[
            { value: 'keep', label: 'Keep it', Icon: Wallet },
            { value: 'player', label: 'Give it to my player', Icon: Gift }
          ].map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={form.commission_choice === value}
              onClick={() => updateForm({ commission_choice: value })}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 font-medium ${
                form.commission_choice === value
                  ? 'bg-white text-purple-700 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-600">
          {sellingRacket
            ? givingCommission
              ? `Your player gets ${racketQuote ? money(racketQuote.coach_discount_cents) : `about ${money(racketEstimateCents)}`} off, and you earn nothing on it.`
              : `You earn ${racketQuote ? money(racketQuote.coach_commission_cents) : `about ${money(racketEstimateCents)}`} when your player pays and picks up: ${racketCommissionPct}% of the profit after the racket's cost and the card fee.`
            : givingCommission
              ? `Your player gets ${commissionPct}% off this order, and you earn nothing on it.`
              : `You earn ${commissionPct}% of the order, before tax, when your player pays.`}
        </p>
      </div>

      <button
        disabled={
          creating ||
          (form.player_mode === 'roster' && !form.player_user_id) ||
          (sellingRacket && !racketSaleReady(form.rackets))
        }
        className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 text-sm font-semibold text-white transition hover:bg-purple-700 disabled:opacity-60 sm:w-auto"
      >
        <Send className="h-4 w-4" />
        {creating ? 'Sending...' : sellingRacket ? 'Create racket order' : 'Create restring order'}
      </button>
      <p className="mt-2 text-xs text-gray-600">Your player gets the pay link by text.</p>
    </form>
  );
};

// The client's level and last few setups, with how they rated them, so the coach can see what
// worked. Without a known level, "Help me choose" asks for it.
const ClientStrings = ({ strings, profile, name }) => {
  const lines = clientStringLines(strings);
  const level = clientLevelLine(profile);
  return (
    <section aria-label="Their past strings" className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm md:col-span-3">
      <p className="text-xs text-gray-600">
        <span className="font-semibold text-gray-900">Level:</span>{' '}
        {level || 'Not known yet. Help me choose asks for it.'}
      </p>
      {lines.length ? (
        <p className="mt-2 font-semibold text-gray-900">{name ? `${name}’s past strings` : 'Past strings'}</p>
      ) : null}
      <ul className="mt-2 space-y-2">
        {lines.map(line => (
          <li key={line.key} className="flex flex-col gap-0.5">
            <span className="font-medium text-gray-900">{line.title}</span>
            <span className="text-xs text-gray-500">{line.detail}</span>
            {line.rating ? (
              <span className={`text-xs ${line.rated ? 'font-medium text-purple-700' : 'text-gray-400'}`}>{line.rating}</span>
            ) : null}
            {line.comment ? <span className="text-xs italic text-gray-600">“{line.comment}”</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
};

const RosterPlayerPicker = ({
  players,
  query,
  selectedPlayer,
  onQueryChange,
  onSelect
}) => {
  // Suggestion popover, not a permanent list: it opens while the coach types and
  // closes on selection. Rendered unconditionally it covers the fields below it.
  const [isOpen, setIsOpen] = useState(false);
  const showSuggestions = isOpen && Boolean(String(query || '').trim());

  const selectPlayer = player => {
    onSelect(player);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <input
        value={query}
        onChange={event => {
          onQueryChange(event.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={event => {
          if (event.key === 'Escape') setIsOpen(false);
        }}
        role="combobox"
        aria-expanded={showSuggestions}
        aria-autocomplete="list"
        placeholder="Search roster player"
        className="w-full rounded-lg border border-gray-200 p-3 text-sm"
      />
      {showSuggestions && (
        <div
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg"
        >
          {players.length ? (
            players.slice(0, 8).map(player => {
              const playerId = player.player_user_id || player.id;
              const selected = String(selectedPlayer?.player_user_id || selectedPlayer?.id || '') === String(playerId);

              return (
                <button
                  key={playerId}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  // Hold focus so onBlur does not close the list before the click lands.
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => selectPlayer(player)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-purple-50 ${
                    selected ? 'bg-purple-50 text-purple-800' : 'text-gray-800'
                  }`}
                >
                  <span className="font-medium">{playerLabel(player)}</span>
                  {player.status === 'invited' && (
                    <span className="text-xs text-gray-500">Invited</span>
                  )}
                </button>
              );
            })
          ) : (
            <p className="px-3 py-3 text-sm text-gray-500">No roster matches</p>
          )}
        </div>
      )}
    </div>
  );
};

// The order as the player will pay for it, from the API's quote: each line,
// sales tax, the total, and what the coach earns or gives away.
const RacketQuoteSummary = ({ quote, error, ready }) => {
  if (!ready) return null;
  if (error) return <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  if (!quote) {
    return (
      <p className="mt-4 flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Working out the total...
      </p>
    );
  }
  const row = (label, value, className = '') => (
    <div className={`flex justify-between gap-3 ${className}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  return (
    <div className="mt-4 space-y-1.5 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
      <p className="mb-2 font-semibold text-gray-900">Order summary</p>
      {quote.items.map((item, index) => (
        <React.Fragment key={index}>
          {row(
            item.item_type === 'racket'
              ? `${item.label}${item.item_qty > 1 ? ` × ${item.item_qty}` : ''}`
              : `String for ${item.racket_make_model}${item.labor_waived ? ' (labor free)' : ''}`,
            money(item.unit_price_cents * item.item_qty)
          )}
        </React.Fragment>
      ))}
      {quote.coach_discount_cents > 0 && row('Your commission, given to them', `-${money(quote.coach_discount_cents)}`, 'text-emerald-700')}
      {row('Sales tax', money(quote.tax_cents))}
      {row('Player pays', money(quote.total_cents), 'border-t border-gray-200 pt-2 text-base font-semibold text-gray-900')}
      {quote.commission_choice === 'player'
        ? row('You earn', money(0), 'pt-1 font-medium text-gray-600')
        : row('You earn', money(quote.coach_commission_cents), 'pt-1 font-semibold text-emerald-800')}
    </div>
  );
};

// The racket's photo filling the screen, so the coach can show it to a player.
const RacketPhotoViewer = ({ racket, onClose }) => {
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const specs = racketSpecSummary(racket.specs);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={racketName(racket)}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
    >
      <button type="button" onClick={onClose} aria-label="Close photo" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white">
        <X className="h-6 w-6" />
      </button>
      <img
        src={racket.image_url}
        alt={racketName(racket)}
        onClick={event => event.stopPropagation()}
        className="max-h-[75vh] w-full max-w-xl rounded-2xl bg-white object-contain"
      />
      <div className="mt-4 text-center text-white">
        <p className="text-lg font-semibold">{racketName(racket)} · {money(racket.price_cents)}</p>
        {specs && <p className="text-sm text-white/70">{specs}</p>}
        {racket.description && <p className="mx-auto mt-1 max-w-md text-sm text-white/70">{racket.description}</p>}
      </div>
    </div>
  );
};

// One racket the coach is selling: which racket and grip, and an optional string
// job at the string price only, since labor is free with a new racket.
const RacketSaleFields = ({ index, item, rackets, tiers, strings, removable, onChange, onTierChange, onRemove }) => {
  const racket = rackets.find(entry => String(entry.id) === String(item.racket_product_id));
  const tier = tiers.find(entry => String(entry.id) === String(item.service_tier_id));
  const ownStringRequired = serviceTierRequiresOwnString(tier);
  const stockedStrings = strings.filter(string => isStockedString(string) && (!tier?.string_category || string.category === tier.string_category));
  const selectedString = stockedStrings.find(string => String(string.id) === String(item.string_id));
  const specs = racket ? racketSpecSummary(racket.specs) : '';
  const [viewingPhoto, setViewingPhoto] = useState(false);
  // The highlighted result while the player's-string search is open, or null.
  const [ownSearch, setOwnSearch] = useState(null);
  const ownResults = ownSearch === null ? [] : ownStringResults(item, strings);
  const pickOwnString = result => {
    onChange({ own_string_text: result.name, string_id: result.id });
    setOwnSearch(null);
  };

  return (
    <fieldset className="rounded-xl border border-gray-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <legend className="font-semibold text-gray-900">Racket {index + 1}</legend>
        {removable && (
          <button type="button" onClick={onRemove} className="min-h-[44px] px-2 text-sm font-medium text-red-700">
            Remove
          </button>
        )}
      </div>
      <div className="mt-3">
        <label htmlFor={`racket-product-${index}`} className="block text-sm font-medium text-gray-700">Racket</label>
        <select
          id={`racket-product-${index}`}
          required
          value={item.racket_product_id}
          onChange={event => onChange({ racket_product_id: event.target.value, grip_size: '' })}
          className="mt-1 w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
        >
          <option value="">Choose a racket</option>
          {rackets.map(entry => (
            <option key={entry.id} value={entry.id}>
              {racketName(entry)} - {money(entry.price_cents)}
            </option>
          ))}
        </select>
      </div>
      {racket && (
        <fieldset className="mt-3">
          <legend className="text-sm font-medium text-gray-700">Grip size</legend>
          {(racket.grip_sizes || []).length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {racket.grip_sizes.map(size => {
                const selected = String(item.grip_size) === String(size);
                return (
                  <label
                    key={size}
                    className={`inline-flex min-h-[44px] min-w-[56px] cursor-pointer items-center justify-center rounded-full border px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-purple-500 ${
                      selected ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-purple-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`grip-size-${index}`}
                      value={size}
                      required
                      checked={selected}
                      onChange={() => onChange({ grip_size: size })}
                      className="sr-only"
                    />
                    {size}
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="mt-1 text-sm text-gray-600">The shop hasn&apos;t listed grip sizes for this racket.</p>
          )}
        </fieldset>
      )}

      {racket && (
        <div className="mt-3 flex gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
          {racket.image_url ? (
            <button
              type="button"
              onClick={() => setViewingPhoto(true)}
              aria-label={`Show ${racketName(racket)} full screen`}
              className="relative shrink-0"
            >
              <img src={racket.image_url} alt={racketName(racket)} className="h-32 w-32 rounded-lg bg-white object-contain" />
              <span className="absolute bottom-1 right-1 rounded-md bg-black/60 p-1 text-white">
                <Maximize2 className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : null}
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-gray-900">{racketName(racket)} · {money(racket.price_cents)}</p>
            {specs && <p className="text-xs text-gray-600">{specs}</p>}
            {racket.description && <p className="mt-1 text-xs text-gray-600">{racket.description}</p>}
            <p className="mt-1 text-xs font-medium text-emerald-700">
              You earn about {money(racket.estimated_commission_cents)} on this racket
            </p>
            {racket.image_url && (
              <button type="button" onClick={() => setViewingPhoto(true)} className="mt-2 text-xs font-medium text-purple-700">
                Show your player
              </button>
            )}
          </div>
        </div>
      )}
      {viewingPhoto && racket?.image_url && (
        <RacketPhotoViewer racket={racket} onClose={() => setViewingPhoto(false)} />
      )}

      <label className="mt-4 flex min-h-[44px] cursor-pointer items-center justify-between gap-4 rounded-lg border border-gray-200 px-3 py-2">
        <span className="text-sm">
          <span className="block font-medium text-gray-900">String it before pickup</span>
          <span className="block text-xs text-gray-600">Labor is free; they pay for the string.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={item.with_string}
          checked={item.with_string}
          onChange={event => onChange({ with_string: event.target.checked })}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`relative h-7 w-12 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-purple-500 ${
            item.with_string ? 'bg-purple-600' : 'bg-gray-300'
          }`}
        >
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${item.with_string ? 'left-[22px]' : 'left-0.5'}`} />
        </span>
      </label>

      {item.with_string && (
        <>
          <select
            required
            aria-label="String service"
            value={item.service_tier_id}
            onChange={event => onTierChange(event.target.value)}
            className="mt-3 w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
          >
            <option value="">Choose a string service</option>
            {tiers.map(entry => (
              <option key={entry.id} value={entry.id}>
                {entry.name} - {stringOnlyCents(entry, tiers) ? `${money(stringOnlyCents(entry, tiers))} for the string` : 'free'}
              </option>
            ))}
          </select>
          <ServiceTierStrings tiers={tiers} strings={strings} selectedTier={tier} />

          {ownStringRequired && (
            <div className="mt-3">
              <label htmlFor={`racket-sale-own-string-${index}`} className="block text-sm font-medium text-gray-700">Player&apos;s string</label>
              <div className="relative">
                <input
                  id={`racket-sale-own-string-${index}`}
                  required
                  value={item.own_string_text}
                  onChange={event => {
                    onChange(typedOwnString(event.target.value, strings));
                    setOwnSearch(0);
                  }}
                  onFocus={() => setOwnSearch(0)}
                  // After a tap on a result has landed.
                  onBlur={() => window.setTimeout(() => setOwnSearch(null), 150)}
                  onKeyDown={event => {
                    if (!ownResults.length) return;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      const step = event.key === 'ArrowDown' ? 1 : ownResults.length - 1;
                      setOwnSearch((ownSearch + step) % ownResults.length);
                    } else if (event.key === 'Enter') {
                      event.preventDefault();
                      pickOwnString(ownResults[ownSearch] || ownResults[0]);
                    } else if (event.key === 'Escape') {
                      setOwnSearch(null);
                    }
                  }}
                  role="combobox"
                  aria-expanded={ownSearch !== null}
                  aria-autocomplete="list"
                  autoComplete="off"
                  placeholder="Start typing a brand or model"
                  className="mt-1 w-full rounded-lg border border-gray-200 p-3 text-sm"
                />
                {ownResults.length > 0 && (
                  <ul role="listbox" className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                    {ownResults.map((result, resultIndex) => (
                      <li
                        key={result.id}
                        role="option"
                        aria-selected={resultIndex === ownSearch}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => pickOwnString(result)}
                        className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-3 text-sm text-gray-900 ${resultIndex === ownSearch ? 'bg-violet-50' : 'hover:bg-gray-50'}`}
                      >
                        {result.name}
                        {result.inStock && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">In stock</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {!ownResults.length && ownStringHint(item, strings) && (
                <p className="mt-1 text-xs text-gray-500">{ownStringHint(item, strings)}</p>
              )}
            </div>
          )}
          {!ownStringRequired && tier && !tier.string_composition && (
            <StringSelection value={item.string_selection} strings={stockedStrings} selectedString={selectedString} gauge={item.gauge} onChange={onChange} laborFree />
          )}
          <TensionInput item={item} onChange={onChange} advisePlaceholder="The stringer sets it" />
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={item.advice_requested} onChange={event => onChange({ advice_requested: event.target.checked })} />
            Let the stringer choose the tension
          </label>
        </>
      )}
    </fieldset>
  );
};

// The string, picked first: the shop's strings by category, narrowed by type chips, then the
// services with no string to name. "Help me choose" asks about the client and picks one.
// onChange gets the racket fields the pick sets (its service included).
export const ServiceSelect = ({ tiers, strings = [], item, onChange, vendorId, playerId = '', profile = null, ownStringLabel }) => {
  const [filter, setFilter] = useState('all');
  const [quizOpen, setQuizOpen] = useState(false);
  const pickedCategory = item?.string_selection === 'specified'
    ? strings.find(string => String(string.id) === String(item?.string_id))?.category || null
    : null;
  const stocked = tiers.filter(tier => tier.string_category && strings.some(string => isStockedString(string) && string.category === tier.string_category));
  const filters = STRING_TYPE_FILTERS.filter(
    option => !option.categories || stocked.some(tier => option.categories.includes(tier.string_category))
  );

  return (
    <div className="space-y-2 md:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        {filters.length > 2 && filters.map(option => (
          <button
            key={option.key}
            type="button"
            aria-pressed={filter === option.key}
            onClick={() => setFilter(option.key)}
            className={`min-h-[36px] rounded-full border px-3 text-sm ${
              filter === option.key ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 bg-white text-gray-700'
            }`}
          >
            {option.label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={quizOpen}
          onClick={() => setQuizOpen(current => !current)}
          className="ml-auto inline-flex min-h-[36px] items-center rounded-full border border-purple-200 bg-purple-50 px-3 text-sm font-semibold text-purple-700"
        >
          {quizOpen ? 'Close questions' : 'Help me choose'}
        </button>
      </div>
      {quizOpen && (
        <StringQuiz
          vendorId={vendorId}
          playerId={playerId}
          profile={profile}
          onUse={({ value, tensionLbs }) => {
            onChange({
              ...stringPickPatch(value, tiers, strings),
              ...(tensionLbs ? { tension_lbs: String(tensionLbs), advice_requested: false } : {})
            });
            setFilter('all');
            setQuizOpen(false);
          }}
        />
      )}
      <select
        required
        aria-label="String"
        value={stringPickValue(item)}
        onChange={event => onChange(stringPickPatch(event.target.value, tiers, strings))}
        className="w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
      >
        <option value="">Choose a string</option>
        {stringPickGroups(tiers, strings, filter, pickedCategory, ownStringLabel ? { ownLabel: ownStringLabel } : {}).map(group => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
};

// Service names like "Standard polyester" don't say which strings they mean, so
// show the chosen service's strings, and every service side by side on request.
// Own-string and shop's-choice services already explain themselves below.
export const ServiceTierStrings = ({ tiers, strings: catalogStrings, selectedTier }) => {
  const [comparing, setComparing] = useState(false);
  // What the shop supplies for each service: only the strings it has in stock.
  const strings = (catalogStrings || []).filter(isStockedString);
  const selectedText =
    selectedTier && !selectedTier.string_composition && !serviceTierRequiresOwnString(selectedTier)
      ? serviceTierStringsText(selectedTier, strings)
      : null;

  return (
    <div className="mt-2 text-xs text-gray-600">
      {selectedText && (
        <p>
          <span className="font-medium text-gray-700">{selectedTier.name} strings:</span> {selectedText}
        </p>
      )}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {tiers.length > 1 && (
          <button
            type="button"
            aria-expanded={comparing}
            onClick={() => setComparing(current => !current)}
            className="font-medium text-purple-700"
          >
            {comparing ? 'Hide services' : 'Compare services'}
          </button>
        )}
      </div>
      {comparing && (
        <dl className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200 bg-gray-50">
          {tiers.map(tier => (
            <div key={tier.id} className="px-3 py-2">
              <dt className="font-medium text-gray-900">
                {tier.name} · {money(tier.price_cents)}
              </dt>
              <dd className="mt-0.5">
                {serviceTierStringsText(tier, strings) || 'Ask the shop which strings this includes.'}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

// "Help me choose": the player app's questions, answered by the coach for their client. Its
// pick fills in the string and a suggested tension, both still editable.
// Starts from the client's game profile when there is one; new or changed answers are saved
// back to it.
const StringQuiz = ({ vendorId, onUse, playerId = '', profile = null }) => {
  const [answers, setAnswers] = useState(() => quizAnswersFromProfile(profile));
  const [savedKey, setSavedKey] = useState(() => JSON.stringify(quizAnswersFromProfile(profile)));
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const complete = quizComplete(answers);
  const answersKey = complete ? JSON.stringify(answers) : '';

  useEffect(() => {
    if (!answersKey || !vendorId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    recommendRestringStrings({ vendorId, answers: JSON.parse(answersKey) })
      .then(data => { if (!cancelled) setResult(data); })
      .catch(err => { if (!cancelled) setError(err?.message || 'Unable to get a recommendation.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [answersKey, vendorId]);

  // Complete answers that differ from what the profile already holds go back to it. Best effort.
  useEffect(() => {
    if (!playerId || !answersKey || answersKey === savedKey) return;
    setSavedKey(answersKey);
    saveCoachPlayerGameProfile(playerId, JSON.parse(answersKey)).catch(() => {});
  }, [answersKey, playerId, savedKey]);

  const options = result?.options || [];
  const [pick, ...alternatives] = options;
  const name = option => `${option.string.brand} ${option.string.name}`.trim();
  const use = option => onUse({ value: `s:${option.string.id}`, tensionLbs: option.tension_lbs });

  return (
    <div className="space-y-3 rounded-lg border border-purple-100 bg-purple-50/40 p-3 text-xs text-gray-600">
      {QUIZ_QUESTIONS.map(question => (
        <div key={question.key} role="radiogroup" aria-label={question.label}>
          <p className="font-medium text-gray-800">{question.label}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {question.options.map(option => {
              const selected = answers[question.key] === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => { setAnswers(current => ({ ...current, [question.key]: option.value })); setResult(null); }}
                  className={`rounded-full border px-3 py-1 ${
                    selected ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 bg-white text-gray-700'
                  }`}
                >
                  {option.label}
                  {option.hint ? <span className={selected ? 'text-purple-100' : 'text-gray-400'}> · {option.hint}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {loading && <p className="text-gray-500">Finding a string...</p>}
      {error && <p className="text-red-600">{error}</p>}
      {result && !pick && !loading && (
        <p className="text-amber-700">The shop has nothing in stock for these answers. Pick a string above.</p>
      )}
      {pick && !loading && (
        <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-700">Our pick · {pick.category_label}</p>
            <p className="text-sm font-semibold text-gray-900">
              {name(pick)} · {money(pick.price_cents)} · {pick.tension_lbs} lbs
            </p>
            <ul className="mt-1 list-disc pl-4">
              {pick.reasons.map(reason => <li key={reason}>{reason}</li>)}
            </ul>
            {result.warning && <p className="mt-1 text-amber-700">{result.warning}</p>}
            <button type="button" onClick={() => use(pick)} className="mt-2 rounded-lg bg-purple-600 px-3 py-2 font-semibold text-white">
              Use {name(pick)}
            </button>
          </div>
          {alternatives.length > 0 && (
            <div className="space-y-2 border-t border-gray-100 pt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Or compare</p>
              {alternatives.map(option => (
                <div key={option.string.id} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{name(option)} · {money(option.price_cents)}</p>
                    {option.differences?.length ? <p className="text-purple-700">vs our pick: {option.differences.join(' · ')}</p> : null}
                    {option.reasons?.[0] ? <p>{option.reasons[0]}</p> : null}
                  </div>
                  <button type="button" onClick={() => use(option)} className="rounded-lg border border-purple-200 bg-white px-3 py-2 font-semibold text-purple-700">
                    Use
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const RacketInput = ({ value, onChange }) => (
  <input
    required
    value={value}
    onChange={event => onChange({ racket_make_model: event.target.value })}
    placeholder="Racket, e.g. Blade 98"
    className="w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
  />
);

// Typing a tension means the coach knows the setup, so it turns off "let the
// stringer advise". Ticking that box again greys the tension out instead of
// clearing it, so nothing typed is lost.
export const TensionInput = ({ item, onChange, advisePlaceholder = 'Set at drop-off' }) => {
  const disabled = item.advice_requested;
  const setTension = (key, value) => onChange({ [key]: value, ...(value ? { advice_requested: false } : {}) });
  const tensionField = (key, label) => (
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={MIN_TENSION_LBS}
        max={MAX_TENSION_LBS}
        step="0.5"
        required={!disabled}
        disabled={disabled}
        value={disabled ? '' : item[key]}
        onChange={event => setTension(key, event.target.value)}
        placeholder={disabled ? advisePlaceholder : 'e.g. 52'}
        className="mt-1 w-full rounded-lg border border-gray-200 p-3 text-sm disabled:bg-gray-50 disabled:text-gray-400"
      />
    </label>
  );

  return (
    <div className="mt-3">
      <div className="grid gap-3 md:grid-cols-2">
        {tensionField('tension_lbs', item.split_tension ? 'Tension, mains (lbs)' : 'Tension (lbs)')}
        {item.split_tension && !disabled && tensionField('tension_lbs_crosses', 'Tension, crosses (lbs)')}
      </div>
      {!disabled && (
        <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={item.split_tension}
            onChange={event => onChange({
              split_tension: event.target.checked,
              tension_lbs_crosses: item.tension_lbs_crosses || item.tension_lbs
            })}
          />
          Different mains / crosses tension
        </label>
      )}
    </div>
  );
};

// laborFree: a string job with a new racket, where a priced string costs the string only.
// hybridStrings: the strings a custom hybrid's crosses can be (in stock, with the shop's
// price); offered once a priced mains string is chosen. Left out, no hybrid.
// pickedAbove: the string was picked in ServiceSelect, so only its gauge and a hybrid's
// crosses are asked here.
export const StringSelection = ({ value, strings, selectedString, gauge, onChange, laborFree = false, hybridStrings = [], crossesId = '', crossesGauge = '', pickedAbove = false }) => {
  const crossesString = selectedString?.string_price_cents != null
    ? hybridStrings.find(string => String(string.id) === String(crossesId)) || null
    : null;
  if (pickedAbove && (value !== 'specified' || !selectedString)) return null;
  return (
  <fieldset className="mt-3 rounded-lg border border-gray-200 p-3">
    <legend className="px-1 text-sm font-medium text-gray-700">{pickedAbove ? 'Gauge' : 'String choice'}</legend>
    {!pickedAbove && (
    <div className="flex flex-wrap gap-4 text-sm text-gray-700">
      <label className="flex items-center gap-2">
        <input
          type="radio"
          checked={value === 'specified'}
          onChange={() => onChange({ string_selection: 'specified' })}
        />
        Choose a string
      </label>
      <label className="flex items-center gap-2">
        <input
          type="radio"
          checked={value === 'shop_choice'}
          onChange={() => onChange({ string_selection: 'shop_choice', string_id: '', gauge: '', crosses_string_id: '', crosses_gauge: '' })}
        />
        Shop&apos;s choice
      </label>
    </div>
    )}
    {value === 'specified' && (
      <div className={`${pickedAbove ? '' : 'mt-3 '}grid gap-3 sm:grid-cols-2`}>
        {!pickedAbove && (
        <select
          required
          value={selectedString ? selectedString.id : ''}
          onChange={event => onChange({ string_id: event.target.value, gauge: '', crosses_string_id: '', crosses_gauge: '' })}
          className="w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
        >
          <option value="">Choose a stocked string</option>
          {strings.map(string => (
            <option key={string.id} value={string.id}>
              {string.brand} {string.name}
              {(laborFree ? string.string_price_cents : string.restring_price_cents) != null
                ? ` · ${money(laborFree ? string.string_price_cents : string.restring_price_cents)}`
                : ''}
            </option>
          ))}
        </select>
        )}
        {selectedString?.gauges_stocked?.length ? (
          <select
            value={gauge}
            onChange={event => onChange({ gauge: event.target.value })}
            className="w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
          >
            <option value="">Gauge (stringer can advise)</option>
            {selectedString.gauges_stocked.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        ) : null}
        {selectedString?.string_price_cents != null && hybridStrings.length ? (
          <label className="text-sm text-gray-700 sm:col-span-2">
            Crosses (hybrid)
            <select
              value={crossesString ? crossesString.id : ''}
              onChange={event => onChange({ crosses_string_id: event.target.value, crosses_gauge: '' })}
              className="mt-1 w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
            >
              <option value="">Same string as mains</option>
              {hybridStrings.map(string => (
                <option key={string.id} value={string.id}>{string.brand} {string.name}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-500">Stringing plus half of each string&apos;s price.</span>
          </label>
        ) : null}
        {crossesString ? (
          <select
            required
            value={crossesGauge}
            onChange={event => onChange({ crosses_gauge: event.target.value })}
            className="w-full min-w-0 rounded-lg border border-gray-200 p-3 text-sm"
          >
            <option value="">Crosses gauge</option>
            {(crossesString.gauges_stocked || []).map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        ) : null}
      </div>
    )}
  </fieldset>
  );
};

export default PlayerOrderForm;
