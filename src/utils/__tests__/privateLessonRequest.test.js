import test from 'node:test';
import assert from 'node:assert/strict';

import {
  actionErrorMessage,
  closedLines,
  confirmLabel,
  lengthLabel,
  listItemLines,
  slotLabel,
  slotsByDay,
  suggestedLine,
  togglePick
} from '../privateLessonRequest.js';

const item = (over = {}) => ({
  request_id: 12,
  waiting_on: 'coach',
  player: { id: 1, full_name: 'Paul Cochrane', short_name: 'Paul C.' },
  times: [{ start: '2026-12-08T10:00:00', end: '2026-12-08T11:00:00' }],
  location: { name: 'Penmar Rec Center' },
  duration_minutes: 60,
  payment: 'pack',
  ...over
});

test('times read as written: day, range, the Confirm button', () => {
  assert.equal(slotLabel({ start: '2026-12-08T07:00:00', end: '2026-12-08T08:00:00' }), 'Tue Dec 8 · 7:00–8:00 AM');
  assert.equal(slotLabel({ start: '2026-12-08T11:30:00', end: '2026-12-08T12:30:00' }), 'Tue Dec 8 · 11:30 AM–12:30 PM');
  assert.equal(confirmLabel('2026-12-08T10:00:00'), 'Confirm Tue 10:00 AM');
  assert.equal(lengthLabel(60), '1 hr');
  assert.equal(lengthLabel(90), '1.5 hr');
});

test('the Requests list item: waiting on the coach, or on the player', () => {
  assert.deepEqual(listItemLines(item()), {
    detail: 'requested a private lesson',
    info: 'Tue Dec 8, 10:00 AM · 1 hr · Penmar Rec Center · pack',
    waiting: false
  });
  const waiting = listItemLines(item({ waiting_on: 'player', payment: 'card', times: [item().times[0], { start: '2026-12-09T07:00:00', end: '2026-12-09T08:00:00' }] }));
  assert.deepEqual(waiting, { detail: 'waiting for Paul to pick a time', info: '2 times · 1 hr · Penmar Rec Center · card', waiting: true });
});

test('suggestions: grouped by day, up to 3 picks', () => {
  const slots = [
    { start: '2026-12-09T07:00:00', end: '2026-12-09T08:00:00' },
    { start: '2026-12-09T18:00:00', end: '2026-12-09T19:00:00' },
    { start: '2026-12-11T07:00:00', end: '2026-12-11T08:00:00' }
  ];
  assert.deepEqual(slotsByDay(slots).map((day) => [day.day, day.slots.length]), [['Wed Dec 9', 2], ['Fri Dec 11', 1]]);
  assert.deepEqual(togglePick(['b'], 'a'), ['a', 'b']);
  assert.deepEqual(togglePick(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(togglePick(['a', 'b', 'c'], 'd'), ['a', 'b', 'c']);
});

test('closed and refused', () => {
  const booked = { status: 'accepted', player: { short_name: 'Paul C.' }, booked: { start: '2026-12-08T10:00:00', end: '2026-12-08T11:00:00' } };
  assert.deepEqual(closedLines(booked), { title: 'Lesson booked', body: "Tue Dec 8 · 10:00–11:00 AM with Paul. It's in your lessons." });
  assert.equal(closedLines({ status: 'suggested', player: { short_name: 'Paul C.' } }).title, 'Waiting for Paul');
  assert.equal(actionErrorMessage('time_taken'), "That time isn't free in your calendar any more. Suggest other times.");
  assert.equal(actionErrorMessage('nope'), "That didn't go through. Try again.");
});

test('changing suggested times: names the times sent, and the refusal for sending the same ones', () => {
  assert.equal(
    suggestedLine({ suggested: [{ start: '2026-12-14T10:00:00', end: '2026-12-14T11:00:00' }, { start: '2026-12-15T10:00:00', end: '2026-12-15T11:00:00' }] }),
    'You suggested Mon Dec 14 · 10:00–11:00 AM or Tue Dec 15 · 10:00–11:00 AM'
  );
  assert.equal(suggestedLine({ suggested: [] }), null);
  assert.equal(suggestedLine({}), null);
  assert.equal(actionErrorMessage('times_unchanged'), 'Those are the times you already sent. Pick different ones.');
});
