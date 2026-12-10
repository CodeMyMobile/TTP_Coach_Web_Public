import { apiRequest } from '../apiRequest.js';

// Who a coach is good for (coaches page). The API returns
// { options: [{ value, label }], types: [...saved], confirmed_at, suggested: [...] }.
const readJson = async (response, fallback) => {
  if (!response) throw new Error('Please sign in again.');
  const body = await response.json().catch(() => null);
  if (response.status === 404) throw new Error('Save your profile first, then choose who you coach.');
  if (!response.ok) throw new Error(fallback);
  return body;
};

export const getPlayerTypes = async () =>
  readJson(await apiRequest('/coach/player-types', { method: 'GET' }), 'Could not load who you coach.');

export const savePlayerTypes = async (types) =>
  readJson(
    await apiRequest('/coach/player-types', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify({ types })
    }),
    'Could not save who you coach.'
  );

/** What the boxes start as: saved types once confirmed, otherwise the suggestions. */
export const initialSelection = (data) =>
  data?.confirmed_at ? [...(data?.types || [])] : [...(data?.suggested || [])];
