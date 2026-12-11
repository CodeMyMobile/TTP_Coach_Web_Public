// A player's private lesson request (private lessons v2), as the coach app shows it: the
// Requests list item and its page. Times are the venue's wall clock ("2026-12-08T07:00:00"),
// read as written. The fields are the API's (ttp-api src/services/privateRequestResponses.js).

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const asDate = (wall) => new Date(`${String(wall).slice(0, 10)}T00:00:00Z`);
const hourMinute = (wall) => {
  const [hour, minute] = String(wall).slice(11, 16).split(':').map(Number);
  return { hour, minute };
};

/** "Tue Dec 8". */
export const dayLabel = (wall) => {
  const date = asDate(wall);
  return `${DAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
};

/** "7:00 AM". */
export const clockLabel = (wall) => {
  const { hour, minute } = hourMinute(wall);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};

/** "7:00–8:00 AM", or "11:30 AM–12:30 PM" across noon. */
export const rangeLabel = ({ start, end }) => {
  const from = clockLabel(start);
  const to = clockLabel(end);
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)}–${to}` : `${from}–${to}`;
};

/** "Tue Dec 8 · 7:00–8:00 AM". */
export const slotLabel = (time) => `${dayLabel(time.start)} · ${rangeLabel(time)}`;

/** "Confirm Tue 7:00 AM". */
export const confirmLabel = (start) => `Confirm ${DAYS[asDate(start).getUTCDay()]} ${clockLabel(start)}`;

/** "1 hr", "1.5 hr", "45 min". */
export const lengthLabel = (minutes) => {
  const value = Number(minutes) || 0;
  if (value < 60) return `${value} min`;
  return `${String(value / 60).replace(/\.0+$/, '')} hr`;
};

/** "1 pack lesson" or "Card". */
export const paymentLabel = (payment) => (payment === 'pack' ? '1 pack lesson' : 'Card');

export const playerFirstName = (player) =>
  String(player?.short_name || player?.full_name || player?.name || '').split(/\s+/)[0] || 'The player';

/** The Requests list item's lines, from GET /coach/requests's `private_requests`. */
export const listItemLines = (item) => {
  const times = Array.isArray(item?.times) ? item.times : [];
  const when = times.length === 1 ? `${dayLabel(times[0].start)}, ${clockLabel(times[0].start)}` : times.length ? `${times.length} times` : 'Other times';
  const details = [when, lengthLabel(item?.duration_minutes), item?.location?.name, item?.payment === 'pack' ? 'pack' : 'card']
    .filter(Boolean)
    .join(' · ');
  return item?.waiting_on === 'player'
    ? { detail: `waiting for ${playerFirstName(item?.player)} to pick a time`, info: details, waiting: true }
    : { detail: 'requested a private lesson', info: details, waiting: false };
};

/** The coach's open times grouped by day: [{ day: "Wed Dec 9", slots: [...] }]. */
export const slotsByDay = (slots = []) => {
  const days = [];
  for (const slot of slots) {
    const day = dayLabel(slot.start);
    const last = days[days.length - 1];
    if (last && last.day === day) last.slots.push(slot);
    else days.push({ day, slots: [slot] });
  }
  return days;
};

/** Up to `max` picks: tap to add, tap again to take off. */
export const togglePick = (picks, start, max = 3) => {
  if (picks.includes(start)) return picks.filter((pick) => pick !== start);
  if (picks.length >= max) return picks;
  return [...picks, start].sort();
};

/** When the request isn't waiting on the coach any more. */
export const closedLines = (view) => {
  const first = playerFirstName(view?.player);
  switch (view?.status) {
    case 'accepted':
      return {
        title: 'Lesson booked',
        body: view?.booked ? `${slotLabel(view.booked)} with ${first}. It's in your lessons.` : `It's in your lessons.`
      };
    case 'suggested':
      return { title: `Waiting for ${first}`, body: `${first} has your suggested times and picks one with a tap.` };
    case 'declined':
      return { title: 'Declined', body: `We let ${first} know.` };
    case 'expired':
      return { title: 'This request has expired', body: `${first} can send another one.` };
    case 'cancelled':
      return { title: `${first} cancelled this request`, body: 'Nothing to do.' };
    default:
      return { title: 'This request has closed', body: 'Nothing to do.' };
  }
};

/** "You suggested Mon Dec 14 · 10:00–11:00 AM or Tue Dec 15 · 10:00–11:00 AM", while the player picks. */
export const suggestedLine = (view) => {
  const sent = Array.isArray(view?.suggested) ? view.suggested : [];
  return sent.length ? `You suggested ${sent.map(slotLabel).join(' or ')}` : null;
};

/** When an answer is refused. */
export const actionErrorMessage = (code, first = 'The player') => {
  switch (code) {
    case 'time_taken':
      return "That time isn't free in your calendar any more. Suggest other times.";
    case 'time_not_offered':
      return `${first} didn't ask for that time.`;
    case 'link_closed':
    case 'request_closed':
      return 'This request was answered or closed already.';
    case 'request_expired':
      return 'This request has expired.';
    case 'request_being_booked':
      return 'This request is being booked. Refresh in a moment.';
    case 'hold_expired':
      return `${first}'s card couldn't be charged, so nothing was booked.`;
    case 'times_one_to_three':
      return 'Pick 1 to 3 times.';
    case 'times_unchanged':
      return 'Those are the times you already sent. Pick different ones.';
    case 'time_too_soon':
      return 'Suggest times at least 6 hours from now.';
    case 'link_used':
      return 'This request was answered already.';
    default:
      return "That didn't go through. Try again.";
  }
};
