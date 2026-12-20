import { categoryInFilter } from './stringQuiz.js';
export const newRestringingOrderItem = () => ({
  service_tier_id: '',
  racket_make_model: '',
  own_string_text: '',
  string_selection: 'shop_choice',
  string_id: '',
  gauge: '',
  // A custom hybrid's crosses; string_id/gauge are then the mains.
  crosses_string_id: '',
  crosses_gauge: '',
  advice_requested: true,
  tension_lbs: '',
  split_tension: false,
  tension_lbs_crosses: '',
  notes: ''
});

// Same range the API accepts (validateTensionLbs).
export const MIN_TENSION_LBS = 40;
export const MAX_TENSION_LBS = 70;

export const parseTensionLbs = value => {
  if (value === '' || value === null || value === undefined) return null;
  const tension = Number(value);
  return Number.isFinite(tension) && tension >= MIN_TENSION_LBS && tension <= MAX_TENSION_LBS
    ? tension
    : null;
};

// A racket the coach sells a player, optionally strung. The string job's fields
// are a restring item's; its labor is free.
export const newRacketSaleItem = () => ({
  ...newRestringingOrderItem(),
  racket_product_id: '',
  grip_size: '',
  with_string: false
});

export const initialRestringingForm = {
  // 'restring': the player's own rackets. 'racket': selling the player a new one.
  order_kind: 'restring',
  rackets: [newRacketSaleItem()],
  player_mode: 'roster',
  contact_party: 'player',
  // 'keep': the coach earns the commission. 'player': the player gets it as
  // a discount instead.
  commission_choice: 'keep',
  player_user_id: '',
  new_player_name: '',
  new_player_phone: '',
  player_query: '',
  items: [newRestringingOrderItem()]
};

export const playerLabel = player =>
  String(player?.display_name || player?.name || 'Unnamed player').trim();

export const vendorImageUrl = catalog =>
  String(catalog?.vendor?.image_url || '').trim();

export const filterRosterPlayers = (players = [], query = '') => {
  const normalizedQuery = String(query || '').trim().toLowerCase();
  if (!normalizedQuery) return [];

  return players.filter(player => {
    const searchable = [
      playerLabel(player),
      player?.phone,
      player?.status === 'invited' ? 'invited' : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return searchable.includes(normalizedQuery);
  });
};

// GET /coach/restringing/earnings answers { earnings: { total_commission_cents, ... } }.
// Read unwrapped, every total came out as $0.
export const normalizeRestringingEarnings = (earnings = {}) => {
  const summary = earnings?.earnings || earnings || {};
  return {
    earned_cents: summary.total_commission_cents ?? summary.earned_cents ?? summary.earned ?? 0,
    pending_cents: summary.pending_commission_cents ?? summary.pending_cents ?? summary.pending ?? 0
  };
};

export const serviceTierRequiresOwnString = tier =>
  tier?.string_category === null && !tier?.string_composition;

// The stocked strings a service covers, so a coach can tell "Standard polyester"
// from "Premium polyester" by what is in them. The catalog has a row per gauge,
// so a string stocked in two gauges is listed once.
export const stringsForServiceTier = (tier, strings = []) => {
  if (!tier?.string_category) return [];
  const seen = new Set();
  return strings.filter(string => {
    if (string.category !== tier.string_category) return false;
    const key = `${string.brand || ''} ${string.name || ''}`.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// The same four questions as the player string quiz, with the values
// POST /restringing/wizard/recommend expects.
export const STRING_QUIZ_QUESTIONS = [
  {
    key: 'armDiscomfort',
    label: 'Arm, elbow or shoulder discomfort?',
    options: [{ value: 'yes', label: 'Yes' }, { value: 'sometimes', label: 'Sometimes' }, { value: 'no', label: 'No' }]
  },
  {
    key: 'breakFrequency',
    label: 'How often do they break strings?',
    options: [
      { value: 'rarely', label: 'Rarely' },
      { value: 'every_2_3_months', label: 'Every couple of months' },
      { value: 'monthly_or_more', label: 'Monthly or more' }
    ]
  },
  {
    key: 'priority',
    label: 'What matters most?',
    options: [
      { value: 'spin_control', label: 'Spin & control' },
      { value: 'comfort_power', label: 'Power & comfort' },
      { value: 'reliable_affordable', label: 'Reliable & affordable' }
    ]
  },
  {
    key: 'premiumPreference',
    label: 'Premium or standard?',
    options: [{ value: 'premium', label: 'Best performance' }, { value: 'standard', label: 'Good value' }]
  }
];

export const stringQuizComplete = answers =>
  STRING_QUIZ_QUESTIONS.every(question => Boolean(answers?.[question.key]));

// The shop's service for a recommended category (e.g. prem_poly), skipping
// hybrids, which share a category name space but are a different setup.
export const serviceTierForCategory = (tiers = [], category) =>
  tiers.find(tier => tier.string_category === category && !tier.string_composition) || null;

export const stringDisplayName = string =>
  `${string.brand || ''} ${string.name || ''}`.trim();

// One line for what a service strings with. Null when there is nothing to say.
export const serviceTierStringsText = (tier, strings = []) => {
  if (!tier) return null;
  if (serviceTierRequiresOwnString(tier)) return 'You supply the string.';
  if (tier.string_composition) return "Shop's choice of string.";
  const names = stringsForServiceTier(tier, strings).map(stringDisplayName);
  return names.length ? names.join(', ') : null;
};

export const formatCoachCommission = cents =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    Number(cents || 0) / 100
  );

export const coachCommissionStatusText = order => {
  if (order?.coach_commission_choice === 'player') {
    const saved = formatCoachCommission(order?.coach_discount_cents);
    return order?.payment_status === 'paid'
      ? `Player saved ${saved}`
      : `Player gets ${saved} off`;
  }
  const amount = formatCoachCommission(order?.coach_commission_cents);
  if (order?.payment_status === 'paid') {
    return order?.coach_transfer_id
      ? `Earned ${amount}`
      : `Paid · transfer pending ${amount}`;
  }
  return `You earn ${amount} when paid`;
};

export const getRestringingOrderSummary = (orders = []) =>
  orders.reduce(
    (summary, order) => {
      const status = String(order?.fulfillment_status || '').toLowerCase();
      if (status === 'awaiting_drop_off' || status === 'awaiting_dropoff') {
        summary.awaitingDropOff += 1;
      }
      if (status === 'ready_for_pickup') {
        summary.ready += 1;
      }
      return summary;
    },
    { awaitingDropOff: 0, ready: 0 }
  );

// The pay link is texted to this number, so it has to be one a text can reach.
// Same rule as the API's player_phone_invalid: a US number (10 digits, or 11
// starting with 1) or an international one written with "+".
export const isTextablePhone = value => {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 || (digits.length === 11 && digits.startsWith('1'))) return true;
  return raw.startsWith('+') && !digits.startsWith('1') && digits.length >= 8 && digits.length <= 15;
};

// The API's restring items for the rackets on a form.
export const buildRestringItems = formItems =>
  formItems.map(formItem => {
    const item = {
      service_tier_id: Number(formItem.service_tier_id),
      racket_make_model: String(formItem.racket_make_model || '').trim(),
      advice_requested: Boolean(formItem.advice_requested)
    };
    const ownStringText = String(formItem.own_string_text || '').trim();
    const stringSelection = String(formItem.string_selection || '').trim() || (
      ownStringText ? 'player_supplied' : ''
    );
    if (stringSelection) {
      item.string_selection = stringSelection;
    }
    if (ownStringText) {
      item.own_string_text = ownStringText;
      // The catalog string the player's own string is, when it's one (ownStringSearch.js).
      const ownStringId = Number(formItem.string_id);
      if (stringSelection === 'player_supplied' && Number.isInteger(ownStringId) && ownStringId > 0) {
        item.string_id = ownStringId;
      }
    }
    if (stringSelection === 'specified') {
      const stringId = Number(formItem.string_id);
      if (Number.isInteger(stringId) && stringId > 0) item.string_id = stringId;
      const gauge = String(formItem.gauge || '').trim();
      if (gauge) item.gauge = gauge;
      const crossesId = Number(formItem.crosses_string_id);
      if (item.string_id && Number.isInteger(crossesId) && crossesId > 0) {
        item.crosses_string_id = crossesId;
        const crossesGauge = String(formItem.crosses_gauge || '').trim();
        if (crossesGauge) item.crosses_gauge = crossesGauge;
      }
    }
    // The stringer sets the tension at drop-off when advice is requested, and
    // the API ignores any tension sent with it.
    const mains = item.advice_requested ? null : parseTensionLbs(formItem.tension_lbs);
    if (mains !== null) {
      const crosses = formItem.split_tension ? parseTensionLbs(formItem.tension_lbs_crosses) : null;
      item.tension_lbs_mains = mains;
      item.tension_lbs_crosses = crosses ?? mains;
    }
    const notes = String(formItem.notes || '').trim();
    if (notes) item.notes = notes;
    return item;
  });

export const buildCoachRestringingOrderPayload = ({ form, vendorId, catalogRackets = [] }) => {
  const formItems = Array.isArray(form.items) && form.items.length ? form.items : [form];
  const items = form.order_kind === 'racket'
    ? buildRacketSaleItems(form.rackets, catalogRackets)
    : buildRestringItems(formItems);

  const payload = {
    vendor_id: Number(vendorId),
    // Who the shop deals with about the rackets. The pay link goes to the
    // player either way.
    contact_party: form.contact_party === 'coach' ? 'coach' : 'player',
    commission_choice: form.commission_choice === 'player' ? 'player' : 'keep',
    items
  };

  if (form.player_mode === 'new') {
    payload.new_player = {
      display_name: String(form.new_player_name || '').trim(),
      phone: String(form.new_player_phone || '').trim()
    };
    return payload;
  }

  payload.player_user_id = Number(form.player_user_id);
  return payload;
};

// ─── A coach buying for themselves ──────────────────────────────────────

// Add-ons cost their bundle price in an order with a restring, and their
// regular price on their own: the API's rule.
export const addOnUnitCents = (offer, withRestring) => {
  const regular = Number(offer?.regular_price_cents);
  const bundle = Number(offer?.bundle_price_cents);
  // A coaches-only offer has one price, the coach's.
  if ((!withRestring || offer?.coaches_only) && Number.isInteger(regular) && regular > 0) return regular;
  return Number.isFinite(bundle) ? bundle : 0;
};

const centsOrNull = value => (value === null || value === undefined || value === '' ? null : Number(value));

// The string a racket names, when the coach picked one ("specified").
export const racketString = (racket, strings = []) =>
  racket?.string_selection === 'specified' && racket?.string_id
    ? strings.find(string => String(string.id) === String(racket.string_id)) || null
    : null;

// One restring's price, the API's rule: a string the shop has priced costs
// labor plus the string (the catalog's restring_price_cents); otherwise the
// service's price.
export const restringUnitCents = (tier, string = null, crosses = null) => {
  const restring = centsOrNull(string?.restring_price_cents);
  // A custom hybrid: labor plus half of each string, the halves rounded half-up once.
  const mainsPrice = centsOrNull(string?.string_price_cents);
  const crossesPrice = centsOrNull(crosses?.string_price_cents);
  if (tier?.string_category && crosses && restring !== null && mainsPrice !== null && crossesPrice !== null) {
    return restring - mainsPrice + Math.floor((mainsPrice + crossesPrice) / 2 + 0.5);
  }
  if (tier?.string_category && restring !== null && centsOrNull(string?.string_price_cents) !== null) return restring;
  return Number(tier?.price_cents || 0);
};

// What the coach pays before sales tax, which the checkout adds: each racket's
// restring price, add-ons as above, less the shop's coach discount. The
// discount doesn't come off coaches-only offers, whose price is already the coach's.
export const estimateCoachPurchase = ({ rackets = [], tiers = [], strings = [], addOns = [], quantities = {}, coachDiscountPct = 0 }) => {
  const withRestring = rackets.length > 0;
  const racketCents = rackets.reduce((sum, racket) => {
    const tier = tiers.find(entry => String(entry.id) === String(racket.service_tier_id));
    const crosses = racketString(racket, strings) && racket.crosses_string_id
      ? strings.find(string => String(string.id) === String(racket.crosses_string_id)) || null
      : null;
    return sum + restringUnitCents(tier, racketString(racket, strings), crosses);
  }, 0);
  const addOnCents = addOns.reduce(
    (sum, offer) => sum + addOnUnitCents(offer, withRestring) * Number(quantities[offer.id] || 0),
    0
  );
  const coachPricedCents = addOns
    .filter(offer => offer.coaches_only)
    .reduce((sum, offer) => sum + addOnUnitCents(offer, withRestring) * Number(quantities[offer.id] || 0), 0);
  const subtotalCents = racketCents + addOnCents;
  const pct = Math.min(Math.max(Number(coachDiscountPct) || 0, 0), 100);
  // Same rounding as the API: half up.
  const discountCents = Math.floor((subtotalCents - coachPricedCents) * pct / 100 + 0.5);
  return { subtotalCents, discountCents, totalBeforeTaxCents: subtotalCents - discountCents, pct };
};

export const buildCoachSelfPurchasePayload = ({ rackets = [], addOns = [], quantities = {}, vendorId }) => ({
  for_self: true,
  vendor_id: Number(vendorId),
  items: [
    ...buildRestringItems(rackets),
    ...addOns
      .filter(offer => Number(quantities[offer.id] || 0) > 0)
      .map(offer => ({
        item_type: 'add_on',
        add_on_offer_id: Number(offer.id),
        item_qty: Number(quantities[offer.id])
      }))
  ]
});

// A coach buying for themselves knows their tension, so their racket starts
// with the tension box open rather than left to the stringer.
export const newCoachSupplyRacket = () => ({ ...newRestringingOrderItem(), advice_requested: false });

// A racket with neither a tension nor the stringer asked to advise. The API
// would take it, leaving the shop with no tension to string at.
export const racketNeedsTension = racket => {
  if (!racket || racket.advice_requested) return false;
  if (parseTensionLbs(racket.tension_lbs) === null) return true;
  return Boolean(racket.split_tension) && parseTensionLbs(racket.tension_lbs_crosses) === null;
};

// A coach's own purchases, apart from the orders they placed for players.
export const isCoachPurchase = order => order?.is_coach_purchase === true;

// ─── Selling a player a racket ──────────────────────────────────────────

export const racketName = racket =>
  `${racket?.brand || ''} ${racket?.name || ''}`.trim();

// "Head 98 · 305 g · 18x20": the specs coaches compare rackets on.
export const racketSpecSummary = (specs = {}) =>
  [
    specs?.head_size_sq_in ? `Head ${specs.head_size_sq_in}` : null,
    specs?.unstrung_weight_g ? `${specs.unstrung_weight_g} g` : null,
    specs?.string_pattern || null
  ].filter(Boolean).join(' · ');

// What a string job costs with a new racket: labor is free, so the string only.
// A string the shop has priced costs that price. Otherwise labor is the cheapest
// service with no string in it, the API's rule; a service with no string costs
// nothing. With no labor-only service, the whole price.
export const stringOnlyCents = (tier, tiers = [], string = null) => {
  if (!tier) return 0;
  const stringPrice = centsOrNull(string?.string_price_cents);
  if (tier.string_category && stringPrice !== null) return stringPrice;
  const price = Number(tier.price_cents || 0);
  if (!tier.string_category && !tier.string_composition) return 0;
  const laborPrices = tiers
    .filter(entry => !entry.string_category && !entry.string_composition)
    .map(entry => Number(entry.price_cents));
  if (!laborPrices.length) return price;
  return Math.max(0, price - Math.min(...laborPrices));
};

// What the coach earns on the rackets at list price, from the API's estimates.
// A string job adds about half its price; a discount code takes some off.
export const estimateRacketCommission = (formRackets = [], catalogRackets = []) =>
  formRackets.reduce((sum, item) => {
    const racket = catalogRackets.find(entry => String(entry.id) === String(item.racket_product_id));
    return sum + Number(racket?.estimated_commission_cents || 0);
  }, 0);

export const racketSaleReady = (formRackets = []) =>
  formRackets.length > 0 &&
  formRackets.every(item => item.racket_product_id && item.grip_size && (!item.with_string || item.service_tier_id));

// The API's items for a racket order: each racket, then its string job.
export const buildRacketSaleItems = (formRackets = [], catalogRackets = []) =>
  formRackets.flatMap(item => {
    const racket = catalogRackets.find(entry => String(entry.id) === String(item.racket_product_id));
    const racketItem = {
      item_type: 'racket',
      racket_product_id: Number(item.racket_product_id),
      grip_size: String(item.grip_size || '').trim(),
      item_qty: 1
    };
    if (!item.with_string) return [racketItem];
    const [stringJob] = buildRestringItems([{ ...item, racket_make_model: racketName(racket) }]);
    return [racketItem, { item_type: 'restring', ...stringJob }];
  });

// "1 new racket · Solinco Whiteout 305 (grip 4 3/8)" for a racket order on the
// coach's list; null for a restring order.
export const racketSaleSummary = order => {
  const count = Number(order?.racket_sale_count || 0);
  if (!count || !order?.racket_sale_label) return null;
  return `${count} new racket${count === 1 ? '' : 's'} · ${order.racket_sale_label}`;
};

// ─── Picking the string first ───────────────────────────────────────────
// One "String" pick instead of a service and then a string: the shop's strings
// grouped by category, then the services with no string to name. Picking a string
// fills in its category's service, which every order line needs.

const formatCents = cents =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(cents || 0) / 100);
const serviceLabel = tier => String(tier?.name || '').replace(/^restring(ing)?\s*\+\s*/i, '').trim() || 'Restring';
const stringTitle = string => `${string?.brand || ''} ${string?.name || ''}`.trim();

// filterKey narrows the strings to a type (STRING_TYPE_FILTERS); the category of the string
// already picked (keepCategory) always stays, so the pick never disappears from the list.
// ownLabel: "Player's own string" on a player's order, "My own string" on the coach's own.
// Bringing your own string comes first, in its own group, so it isn't missed at the
// bottom of a long list of the shop's strings.
export const stringPickGroups = (tiers = [], strings = [], filterKey = 'all', keepCategory = null, { ownLabel = "Player's own string" } = {}) => {
  const categoryTiers = tiers.filter(tier => tier.string_category && !tier.string_composition);
  const groups = categoryTiers
    .filter(tier => tier.string_category === keepCategory || categoryInFilter(tier.string_category, filterKey))
    .map(tier => ({
      label: serviceLabel(tier),
      options: strings
        .filter(string => string.category === tier.string_category && string.in_stock !== false)
        .sort((left, right) => stringTitle(left).localeCompare(stringTitle(right)))
        .map(string => ({ value: `s:${string.id}`, label: `${stringTitle(string)} · ${formatCents(restringUnitCents(tier, string))}` }))
    }))
    .filter(group => group.options.length);
  const own = tiers
    .filter(tier => serviceTierRequiresOwnString(tier))
    .map(tier => ({ value: `t:${tier.id}`, label: `${ownLabel} · ${formatCents(tier.price_cents)}` }));
  const other = [
    ...categoryTiers.map(tier => ({ value: `t:${tier.id}`, label: `Shop's choice: ${serviceLabel(tier)} · ${formatCents(tier.price_cents)}` })),
    ...tiers
      .filter(tier => tier.string_composition)
      .map(tier => ({ value: `t:${tier.id}`, label: `${serviceLabel(tier)}, shop picks · ${formatCents(tier.price_cents)}` }))
  ];
  return [
    ...(own.length ? [{ label: 'Bring your own string', options: own }] : []),
    ...groups,
    ...(other.length ? [{ label: 'No string to name', options: other }] : [])
  ];
};

// The pick a racket's fields stand for.
export const stringPickValue = item => {
  if (item?.string_selection === 'specified' && item?.string_id) return `s:${item.string_id}`;
  return item?.service_tier_id ? `t:${item.service_tier_id}` : '';
};

// The racket fields a pick sets.
export const stringPickPatch = (value, tiers = [], strings = []) => {
  const cleared = { string_id: '', gauge: '', own_string_text: '', crosses_string_id: '', crosses_gauge: '' };
  if (String(value).startsWith('s:')) {
    const string = strings.find(row => String(row.id) === String(value).slice(2));
    const tier = string && tiers.find(row => row.string_category === string.category && !row.string_composition);
    if (!tier) return { ...cleared, service_tier_id: '', string_selection: 'shop_choice' };
    return { ...cleared, service_tier_id: String(tier.id), string_selection: 'specified', string_id: String(string.id) };
  }
  if (String(value).startsWith('t:')) {
    const tier = tiers.find(row => String(row.id) === String(value).slice(2));
    return {
      ...cleared,
      service_tier_id: tier ? String(tier.id) : '',
      string_selection: serviceTierRequiresOwnString(tier) ? 'player_supplied' : 'shop_choice'
    };
  }
  return { ...cleared, service_tier_id: '', string_selection: 'shop_choice' };
};
