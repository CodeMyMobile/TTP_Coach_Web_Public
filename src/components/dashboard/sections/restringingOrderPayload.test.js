import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOnUnitCents,
  buildCoachRestringingOrderPayload,
  buildCoachSelfPurchasePayload,
  estimateCoachPurchase,
  stringPickGroups,
  stringPickPatch,
  stringPickValue,
  restringUnitCents,
  stringOnlyCents,
  newCoachSupplyRacket,
  racketNeedsTension,
  isCoachPurchase,
  coachCommissionStatusText,
  initialRestringingForm,
  isTextablePhone,
  filterRosterPlayers,
  normalizeRestringingEarnings,
  vendorImageUrl,
  getRestringingOrderSummary,
  serviceTierRequiresOwnString,
  serviceTierForCategory,
  serviceTierStringsText,
  STRING_QUIZ_QUESTIONS,
  stringQuizComplete,
  stringsForServiceTier
} from './restringingOrderPayload.js';

test('buildCoachRestringingOrderPayload sends new player details instead of a roster id', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'new',
      new_player_name: 'Alex Lee',
      new_player_phone: '+1 512 555 0123',
      service_tier_id: '3',
      racket_make_model: 'Blade 98',
      advice_requested: true
    },
    vendorId: 1
  });

  assert.deepEqual(payload, {
    new_player: {
      display_name: 'Alex Lee',
      phone: '+1 512 555 0123'
    },
    vendor_id: 1,
    contact_party: 'player',
    commission_choice: 'keep',
    items: [
      {
        service_tier_id: 3,
        racket_make_model: 'Blade 98',
        advice_requested: true
      }
    ]
  });
  assert.equal('player_user_id' in payload, false);
});

test('buildCoachRestringingOrderPayload sends selected roster player id by default', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      service_tier_id: '3',
      racket_make_model: 'Blade 98',
      advice_requested: false
    },
    vendorId: 1
  });

  assert.deepEqual(payload, {
    player_user_id: 501,
    vendor_id: 1,
    contact_party: 'player',
    commission_choice: 'keep',
    items: [
      {
        service_tier_id: 3,
        racket_make_model: 'Blade 98',
        advice_requested: false
      }
    ]
  });
  assert.equal('new_player' in payload, false);
});

test('buildCoachRestringingOrderPayload sends player supplied string text', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      service_tier_id: '5',
      racket_make_model: 'Ezone 100',
      advice_requested: true,
      own_string_text: 'Solinco Hyper-G 16L'
    },
    vendorId: 1
  });

  assert.deepEqual(payload.items[0], {
    service_tier_id: 5,
    racket_make_model: 'Ezone 100',
    advice_requested: true,
    string_selection: 'player_supplied',
    own_string_text: 'Solinco Hyper-G 16L'
  });
});

test('buildCoachRestringingOrderPayload sends a specified stocked string', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster', player_user_id: '501', service_tier_id: '3',
      racket_make_model: 'Blade 98', advice_requested: true,
      string_selection: 'specified', string_id: '8', gauge: '16L'
    },
    vendorId: 1
  });

  assert.deepEqual(payload.items[0], {
    service_tier_id: 3,
    racket_make_model: 'Blade 98',
    advice_requested: true,
    string_selection: 'specified',
    string_id: 8,
    gauge: '16L'
  });
});

test('buildCoachRestringingOrderPayload sends multiple rackets with vendor notes', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      items: [
        {
          service_tier_id: '3',
          racket_make_model: 'Blade 98',
          advice_requested: false,
          string_selection: 'specified',
          string_id: '8',
          gauge: '16L',
          notes: 'Check grommets before restringing'
        },
        {
          service_tier_id: '5',
          racket_make_model: 'Ezone 100',
          advice_requested: true,
          string_selection: 'player_supplied',
          own_string_text: 'Hyper-G 16L',
          notes: 'Add stencil if possible'
        }
      ]
    },
    vendorId: 1
  });

  assert.deepEqual(payload.items, [
    {
      service_tier_id: 3,
      racket_make_model: 'Blade 98',
      advice_requested: false,
      string_selection: 'specified',
      string_id: 8,
      gauge: '16L',
      notes: 'Check grommets before restringing'
    },
    {
      service_tier_id: 5,
      racket_make_model: 'Ezone 100',
      advice_requested: true,
      string_selection: 'player_supplied',
      own_string_text: 'Hyper-G 16L',
      notes: 'Add stencil if possible'
    }
  ]);
});

test('buildCoachRestringingOrderPayload sends shop choice independently from advice', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster', player_user_id: '501', service_tier_id: '3',
      racket_make_model: 'Blade 98', advice_requested: false,
      string_selection: 'shop_choice'
    },
    vendorId: 1
  });

  assert.equal(payload.items[0].string_selection, 'shop_choice');
  assert.equal('string_id' in payload.items[0], false);
});

test('buildCoachRestringingOrderPayload marks an order the coach drops off', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      contact_party: 'coach',
      items: [{ service_tier_id: '3', racket_make_model: 'Blade 98', advice_requested: true }]
    },
    vendorId: 1
  });

  assert.equal(payload.contact_party, 'coach');
});

test('buildCoachRestringingOrderPayload falls back to the player as the contact', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      contact_party: 'someone_else',
      items: [{ service_tier_id: '3', racket_make_model: 'Blade 98', advice_requested: true }]
    },
    vendorId: 1
  });

  assert.equal(payload.contact_party, 'player');
});

test('buildCoachRestringingOrderPayload sends a coach giving their commission to the player', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      commission_choice: 'player',
      items: [{ service_tier_id: '3', racket_make_model: 'Blade 98', advice_requested: true }]
    },
    vendorId: 1
  });

  assert.equal(payload.commission_choice, 'player');
});

test('buildCoachRestringingOrderPayload keeps the commission unless the coach gives it away', () => {
  const payload = buildCoachRestringingOrderPayload({
    form: {
      player_mode: 'roster',
      player_user_id: '501',
      commission_choice: 'something_else',
      items: [{ service_tier_id: '3', racket_make_model: 'Blade 98', advice_requested: true }]
    },
    vendorId: 1
  });

  assert.equal(payload.commission_choice, 'keep');
});

test('initialRestringingForm starts with the coach keeping the commission', () => {
  assert.equal(initialRestringingForm.commission_choice, 'keep');
});

test('coachCommissionStatusText shows what the player saves when the coach gives the commission', () => {
  assert.equal(
    coachCommissionStatusText({ coach_commission_choice: 'player', coach_discount_cents: 450, payment_status: 'unpaid' }),
    'Player gets $4.50 off'
  );
  assert.equal(
    coachCommissionStatusText({ coach_commission_choice: 'player', coach_discount_cents: 450, payment_status: 'paid' }),
    'Player saved $4.50'
  );
});

test('initialRestringingForm starts with the player dropping off', () => {
  assert.equal(initialRestringingForm.contact_party, 'player');
});

test('serviceTierRequiresOwnString detects player supplied string tiers', () => {
  assert.equal(
    serviceTierRequiresOwnString({ string_category: null, string_composition: null }),
    true
  );
  assert.equal(
    serviceTierRequiresOwnString({ string_category: 'std_poly', string_composition: null }),
    false
  );
  assert.equal(
    serviceTierRequiresOwnString({ string_category: null, string_composition: 'hybrid' }),
    false
  );
});

test('coachCommissionStatusText distinguishes paid transfer state', () => {
  assert.equal(
    coachCommissionStatusText({
      payment_status: 'paid',
      coach_transfer_id: 'tr_coach',
      coach_commission_cents: 450
    }),
    'Earned $4.50'
  );
  assert.equal(
    coachCommissionStatusText({
      payment_status: 'paid',
      coach_transfer_id: null,
      coach_commission_cents: 450
    }),
    'Paid · transfer pending $4.50'
  );
  assert.equal(
    coachCommissionStatusText({
      payment_status: 'unpaid',
      coach_commission_cents: 450
    }),
    'You earn $4.50 when paid'
  );
});

test('getRestringingOrderSummary counts drop-offs and ready orders', () => {
  const summary = getRestringingOrderSummary([
    { fulfillment_status: 'awaiting_drop_off' },
    { fulfillment_status: 'awaiting_dropoff' },
    { fulfillment_status: 'ready_for_pickup' },
    { fulfillment_status: 'completed' }
  ]);

  assert.deepEqual(summary, {
    awaitingDropOff: 2,
    ready: 1
  });
});

test('filterRosterPlayers only returns matches after the coach types a query', () => {
  const players = [
    { player_user_id: 501, display_name: 'Alex Lee', phone: '+1 512 555 0123', status: 'invited' },
    { player_user_id: 502, display_name: 'Sarah Chen', phone: '+1 512 555 0456', status: 'linked' },
    { player_user_id: 503, display_name: 'Jordan Miles', phone: '+1 310 555 0123', status: 'linked' }
  ];

  assert.deepEqual(
    filterRosterPlayers(players, 'sarah').map(player => player.player_user_id),
    [502]
  );
  assert.deepEqual(
    filterRosterPlayers(players, '310').map(player => player.player_user_id),
    [503]
  );
  assert.deepEqual(
    filterRosterPlayers(players, '').map(player => player.player_user_id),
    []
  );
});

test('normalizeRestringingEarnings reads the API commission total', () => {
  assert.deepEqual(
    normalizeRestringingEarnings({
      total_commission_cents: 1350,
      pending_commission_cents: 450
    }),
    { earned_cents: 1350, pending_cents: 450 }
  );
});

test('normalizeRestringingEarnings handles an unavailable earnings response', () => {
  assert.deepEqual(
    normalizeRestringingEarnings(null),
    { earned_cents: 0, pending_cents: 0 }
  );
});

test('vendorImageUrl returns the saved vendor profile image', () => {
  assert.equal(
    vendorImageUrl({ vendor: { image_url: 'https://images.example.test/tennis-garage.png' } }),
    'https://images.example.test/tennis-garage.png'
  );
  assert.equal(vendorImageUrl({ vendor: { image_url: '' } }), '');
});

test('isTextablePhone accepts numbers the pay link text can reach', () => {
  for (const phone of ['(310) 709-6545', '310.709.6545', '1 310 709 6545', '+1 310 709 6545', '+44 7911 123456']) {
    assert.equal(isTextablePhone(phone), true, phone);
  }
});

test('isTextablePhone rejects numbers the API would refuse as player_phone_invalid', () => {
  for (const phone of ['', '   ', '555 1234', '310 709 654', '+1 555 1234', '2 310 709 6545', '+12']) {
    assert.equal(isTextablePhone(phone), false, phone);
  }
});

const tensionForm = item => ({
  player_mode: 'roster',
  player_user_id: '7',
  items: [{ service_tier_id: '3', racket_make_model: 'Blade 98', ...item }]
});

test('buildCoachRestringingOrderPayload sends the coach-entered tension for mains and crosses', () => {
  const [item] = buildCoachRestringingOrderPayload({
    form: tensionForm({ advice_requested: false, tension_lbs: '52' }),
    vendorId: 1
  }).items;

  assert.equal(item.tension_lbs_mains, 52);
  assert.equal(item.tension_lbs_crosses, 52);
});

test('buildCoachRestringingOrderPayload sends a separate crosses tension when split', () => {
  const [item] = buildCoachRestringingOrderPayload({
    form: tensionForm({ advice_requested: false, tension_lbs: '55', split_tension: true, tension_lbs_crosses: '52.5' }),
    vendorId: 1
  }).items;

  assert.equal(item.tension_lbs_mains, 55);
  assert.equal(item.tension_lbs_crosses, 52.5);
});

test('buildCoachRestringingOrderPayload leaves tension to the stringer when advice is requested', () => {
  const [item] = buildCoachRestringingOrderPayload({
    form: tensionForm({ advice_requested: true, tension_lbs: '52' }),
    vendorId: 1
  }).items;

  assert.equal('tension_lbs_mains' in item, false);
  assert.equal('tension_lbs_crosses' in item, false);
});

test('buildCoachRestringingOrderPayload drops tension outside the 40-70 lbs range', () => {
  const [item] = buildCoachRestringingOrderPayload({
    form: tensionForm({ advice_requested: false, tension_lbs: '90' }),
    vendorId: 1
  }).items;

  assert.equal('tension_lbs_mains' in item, false);
});

// ─── A coach buying for themselves ──────────────────────────────────────

const balls = { id: 5, name: 'Case of balls', regular_price_cents: 9000, bundle_price_cents: 8000 };
const tiers = [{ id: 2, price_cents: 3000 }];

test('a coach purchase sends for_self with restrings and add-on quantities, and no player', () => {
  const payload = buildCoachSelfPurchasePayload({
    rackets: [{ service_tier_id: '2', racket_make_model: ' Blade 98 ', advice_requested: true, string_selection: 'shop_choice' }],
    addOns: [balls, { id: 6, name: 'Grips' }],
    quantities: { 5: 2, 6: 0 },
    vendorId: '1'
  });
  assert.deepEqual(payload, {
    for_self: true,
    vendor_id: 1,
    items: [
      { service_tier_id: 2, racket_make_model: 'Blade 98', advice_requested: true, string_selection: 'shop_choice' },
      { item_type: 'add_on', add_on_offer_id: 5, item_qty: 2 }
    ]
  });
  assert.equal('player_user_id' in payload, false);
  assert.equal('commission_choice' in payload, false);
});

test('add-ons cost the bundle price with a restring and the regular price without', () => {
  assert.equal(addOnUnitCents(balls, true), 8000);
  assert.equal(addOnUnitCents(balls, false), 9000);
  assert.equal(addOnUnitCents({ bundle_price_cents: 700 }, false), 700);
});

test('the estimate takes the coach discount off everything, rounding half up', () => {
  assert.deepEqual(
    estimateCoachPurchase({ rackets: [{ service_tier_id: 2 }], tiers, addOns: [balls], quantities: { 5: 1 }, coachDiscountPct: 15 }),
    { subtotalCents: 11000, discountCents: 1650, totalBeforeTaxCents: 9350, pct: 15 }
  );
  assert.deepEqual(
    estimateCoachPurchase({ addOns: [balls], quantities: { 5: 1 }, coachDiscountPct: '12.5' }),
    { subtotalCents: 9000, discountCents: 1125, totalBeforeTaxCents: 7875, pct: 12.5 }
  );
  assert.equal(estimateCoachPurchase({ rackets: [], addOns: [balls], quantities: {} }).subtotalCents, 0);
});

test('a coaches-only offer costs its one price, with no coach discount off it', () => {
  const coachCase = { id: 7, name: 'Dunlop Grand Prix', regular_price_cents: 8000, bundle_price_cents: 8000, coaches_only: true };
  assert.equal(addOnUnitCents({ ...coachCase, bundle_price_cents: 7000 }, true), 8000);
  // A $30 restring at 20% off, plus two $80 cases at their price.
  assert.deepEqual(
    estimateCoachPurchase({ rackets: [{ service_tier_id: 2 }], tiers, addOns: [coachCase], quantities: { 7: 2 }, coachDiscountPct: 20 }),
    { subtotalCents: 19000, discountCents: 600, totalBeforeTaxCents: 18400, pct: 20 }
  );
});

test("a coach's own purchases are told apart from orders for players", () => {
  assert.equal(isCoachPurchase({ is_coach_purchase: true }), true);
  assert.equal(isCoachPurchase({ is_coach_purchase: false }), false);
  assert.equal(isCoachPurchase({}), false);
});

const tierStrings = [
  { id: 1, brand: 'Luxilon', name: 'ALU Power', category: 'premium_poly', gauge: '16L' },
  { id: 2, brand: 'Luxilon', name: 'ALU Power', category: 'premium_poly', gauge: '17' },
  { id: 3, brand: 'Solinco', name: 'Hyper-G', category: 'premium_poly' },
  { id: 4, brand: 'Gamma', name: 'Moto', category: 'standard_poly' }
];

test('stringsForServiceTier lists a category once per string, not per gauge', () => {
  const premium = stringsForServiceTier({ string_category: 'premium_poly' }, tierStrings);
  assert.deepEqual(premium.map(string => string.id), [1, 3]);
  assert.deepEqual(stringsForServiceTier({ string_category: 'standard_poly' }, tierStrings).map(s => s.id), [4]);
  assert.deepEqual(stringsForServiceTier({ string_category: null }, tierStrings), []);
  assert.deepEqual(stringsForServiceTier(undefined, tierStrings), []);
});

test('serviceTierStringsText describes what a service strings with', () => {
  assert.equal(
    serviceTierStringsText({ string_category: 'premium_poly' }, tierStrings),
    'Luxilon ALU Power, Solinco Hyper-G'
  );
  assert.equal(serviceTierStringsText({ string_category: null }, tierStrings), 'You supply the string.');
  assert.equal(
    serviceTierStringsText({ string_category: 'premium_poly', string_composition: 'hybrid' }, tierStrings),
    "Shop's choice of string."
  );
  assert.equal(serviceTierStringsText({ string_category: 'multifilament' }, tierStrings), null);
  assert.equal(serviceTierStringsText(null, tierStrings), null);
});

test('serviceTierForCategory picks the plain service for a recommended category', () => {
  const tiers = [
    { id: 1, string_category: null },
    { id: 2, string_category: 'prem_poly', string_composition: 'hybrid' },
    { id: 3, string_category: 'prem_poly', string_composition: null },
    { id: 4, string_category: 'std_poly' }
  ];
  assert.equal(serviceTierForCategory(tiers, 'prem_poly')?.id, 3);
  assert.equal(serviceTierForCategory(tiers, 'std_poly')?.id, 4);
  assert.equal(serviceTierForCategory(tiers, 'nat_gut'), null);
});

test('stringQuizComplete needs an answer to every question', () => {
  const answers = Object.fromEntries(STRING_QUIZ_QUESTIONS.map(question => [question.key, question.options[0].value]));
  assert.equal(stringQuizComplete(answers), true);
  assert.equal(stringQuizComplete({ ...answers, priority: '' }), false);
  assert.equal(stringQuizComplete(undefined), false);
  assert.deepEqual(STRING_QUIZ_QUESTIONS.map(question => question.key), ['armDiscomfort', 'breakFrequency', 'priority', 'premiumPreference']);
});

test('a coach supply racket starts asking for a tension, not left to the stringer', () => {
  const racket = newCoachSupplyRacket();
  assert.equal(racket.advice_requested, false);
  assert.equal(racket.tension_lbs, '');
  assert.equal(racketNeedsTension(racket), true);
});

test('a racket needs a tension in range unless the stringer advises', () => {
  const racket = newCoachSupplyRacket();
  assert.equal(racketNeedsTension({ ...racket, tension_lbs: '52' }), false);
  assert.equal(racketNeedsTension({ ...racket, tension_lbs: '90' }), true);
  assert.equal(racketNeedsTension({ ...racket, advice_requested: true }), false);
  assert.equal(racketNeedsTension({ ...racket, tension_lbs: '52', split_tension: true, tension_lbs_crosses: '' }), true);
  assert.equal(racketNeedsTension({ ...racket, tension_lbs: '52', split_tension: true, tension_lbs_crosses: '50' }), false);
});

test('a string the shop has priced costs labor plus the string; otherwise the service price', () => {
  const tier = { id: 2, price_cents: 4499, string_category: 'std_poly' };
  const own = { id: 1, price_cents: 2999, string_category: null };
  const priced = { id: 7, string_price_cents: 2200, restring_price_cents: 5199 };
  assert.equal(restringUnitCents(tier, priced), 5199);
  assert.equal(restringUnitCents(tier, { id: 8, string_price_cents: null, restring_price_cents: null }), 4499);
  assert.equal(restringUnitCents(tier, null), 4499);
  assert.equal(restringUnitCents(own, priced), 2999);
  // With a new racket labor is free: the string's own price.
  assert.equal(stringOnlyCents(tier, [own, tier], priced), 2200);
  assert.equal(stringOnlyCents(tier, [own, tier]), 1500);
  // The coach's own purchase: only a racket that names the priced string uses it.
  const rackets = [
    { service_tier_id: 2, string_selection: 'specified', string_id: '7' },
    { service_tier_id: 2, string_selection: 'shop_choice', string_id: '7' },
  ];
  assert.equal(estimateCoachPurchase({ rackets, tiers: [own, tier], strings: [priced] }).subtotalCents, 5199 + 4499);
});

test('a custom hybrid sends the crosses and costs labor plus half of each string', () => {
  const tier = { id: 2, price_cents: 4499, string_category: 'std_poly' };
  const own = { id: 1, price_cents: 2999, string_category: null };
  const mains = { id: 7, string_price_cents: 2299, restring_price_cents: 5298 };
  const crosses = { id: 8, string_price_cents: 1800, restring_price_cents: 4799 };
  assert.equal(restringUnitCents(tier, mains, crosses), 2999 + 2050);
  const racket = { ...newCoachSupplyRacket(), service_tier_id: '2', racket_make_model: 'Blade', string_selection: 'specified', string_id: '7', gauge: '16', crosses_string_id: '8', crosses_gauge: '17', tension_lbs: '52' };
  const [item] = buildCoachSelfPurchasePayload({ rackets: [racket], vendorId: 1 }).items;
  assert.equal(item.string_id, 7);
  assert.equal(item.crosses_string_id, 8);
  assert.equal(item.crosses_gauge, '17');
  assert.equal(estimateCoachPurchase({ rackets: [racket], tiers: [own, tier], strings: [mains, crosses] }).subtotalCents, 5049);
  // Shop's choice: no crosses sent.
  const [shop] = buildCoachSelfPurchasePayload({ rackets: [{ ...racket, string_selection: 'shop_choice' }], vendorId: 1 }).items;
  assert.equal('crosses_string_id' in shop, false);
});

test('own string first, then strings by category with prices, then services with no string to name', () => {
  const tiers = [
    { id: 1, name: 'Restringing Only', price_cents: 2999, string_category: null },
    { id: 2, name: 'Restringing + Premium Polyester', price_cents: 4999, string_category: 'prem_poly' },
    { id: 9, name: 'Restring + Natural Gut Hybrid', price_cents: 6999, string_category: null, string_composition: 'natural_gut_hybrid' },
  ];
  const strings = [
    { id: 12, brand: 'Babolat', name: 'RPM Blast', category: 'prem_poly', string_price_cents: 2200, restring_price_cents: 5199 },
    { id: 11, brand: 'Solinco', name: 'Hyper-G', category: 'prem_poly', string_price_cents: null, restring_price_cents: null },
  ];
  const groups = stringPickGroups(tiers, strings);
  assert.deepEqual(groups[0], { label: 'Bring your own string', options: [{ value: 't:1', label: "Player's own string · $29.99" }] });
  assert.deepEqual(groups[1], {
    label: 'Premium Polyester',
    options: [
      { value: 's:12', label: 'Babolat RPM Blast · $51.99' },
      { value: 's:11', label: 'Solinco Hyper-G · $49.99' },
    ],
  });
  assert.deepEqual(groups[2], { label: 'No string to name', options: groups[2].options });
  assert.deepEqual(groups[2].options.map(option => option.value), ['t:2', 't:9']);
  // The coach's own order names it as theirs.
  assert.equal(stringPickGroups(tiers, strings, 'all', null, { ownLabel: 'My own string' })[0].options[0].label, 'My own string · $29.99');

  assert.deepEqual(stringPickPatch('s:12', tiers, strings), {
    string_id: '12', gauge: '', own_string_text: '', crosses_string_id: '', crosses_gauge: '',
    service_tier_id: '2', string_selection: 'specified',
  });
  assert.equal(stringPickPatch('t:1', tiers, strings).string_selection, 'player_supplied');
  assert.equal(stringPickPatch('t:2', tiers, strings).string_selection, 'shop_choice');
  assert.equal(stringPickValue({ string_selection: 'specified', string_id: '12', service_tier_id: '2' }), 's:12');
  assert.equal(stringPickValue({ string_selection: 'shop_choice', string_id: '', service_tier_id: '2' }), 't:2');
  assert.equal(stringPickValue({ service_tier_id: '' }), '');
});

test('buildCoachRestringingOrderPayload sends the catalog string a player supplied string names', () => {
  const ownItem = string_id => ({
    service_tier_id: '1',
    racket_make_model: 'Ezone 100',
    advice_requested: true,
    string_selection: 'player_supplied',
    own_string_text: 'Solinco Hyper-G',
    string_id
  });
  const payload = buildCoachRestringingOrderPayload({
    form: { player_mode: 'roster', player_user_id: '501', items: [ownItem('11'), ownItem('')] },
    vendorId: 1
  });

  assert.deepEqual(payload.items[0], {
    service_tier_id: 1,
    racket_make_model: 'Ezone 100',
    advice_requested: true,
    string_selection: 'player_supplied',
    own_string_text: 'Solinco Hyper-G',
    string_id: 11
  });
  assert.equal('string_id' in payload.items[1], false);
});
