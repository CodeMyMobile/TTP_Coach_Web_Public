// What to tell a coach when pricing or placing a restring / racket order fails. The API sends a
// code (`detail`), which request() puts in error.body and error.message; anything not listed keeps that message
// or the screen's own fallback.
const MESSAGES = {
  string_not_stocked: 'That string just went out of stock. Pick another.',
  vendor_string_not_stocked: 'That string just went out of stock. Pick another.',
  gauge_not_stocked: "The shop doesn't stock that gauge. Pick another.",
  gauge_required: 'Pick a gauge for that string.',
};

export function restringOrderErrorMessage(error, fallback) {
  const code = error?.body?.detail || error?.data?.detail || error?.message;
  return (typeof code === 'string' && MESSAGES[code]) || error?.message || fallback;
}
