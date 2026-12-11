const resolveBaseUrl = () => {
  const browserCandidate =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL
      : '';

  const nodeCandidate =
    typeof process !== 'undefined' && process.env
      ? process.env.VITE_API_BASE_URL || process.env.VITE_API_URL
      : '';

  const candidate = browserCandidate || nodeCandidate || '';

  if (!candidate) {
    return '';
  }

  return candidate.endsWith('/') ? candidate.slice(0, -1) : candidate;
};

const BASE_URL = resolveBaseUrl();

const buildUrl = (path) => {
  if (!path) {
    throw new Error('A path must be provided when making a service request.');
  }

  if (!BASE_URL) {
    return path.startsWith('/') ? path : `/${path}`;
  }

  return `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
};

const parseJsonSafely = async (response) => {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
};

import { getAccessToken } from '../utils/tokenHelper.js';
import { redirectToSignInOnForbidden } from '../utils/authRedirect.js';

const normalizeScheduleTime = (value) => {
  if (!value) {
    return value;
  }

  const raw = String(value).trim();
  if (/^\d{2}:\d{2}$/.test(raw)) {
    return `${raw}:00`;
  }
  return raw;
};

const buildSchedulePayload = (payload = {}) => {
  const dayValue = payload.day || payload.dayOfWeek;
  const dateValue = payload.date;
  let day = dayValue ? String(dayValue).toUpperCase() : '';

  if (!day && dateValue) {
    const parsed = new Date(dateValue);
    if (!Number.isNaN(parsed.getTime())) {
      day = parsed.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
    }
  }

  const normalized = {
    from: normalizeScheduleTime(payload.from || payload.start || payload.startTime),
    to: normalizeScheduleTime(payload.to || payload.end || payload.endTime || payload.finish),
    day,
    location_id:
      payload.location_id ??
      payload.locationId ??
      payload.location?.id ??
      payload.location?.location_id,
    court: payload.court ?? payload.courtId ?? payload.court_id ?? null
  };

  Object.keys(normalized).forEach((key) => {
    if (normalized[key] === undefined || normalized[key] === '') {
      delete normalized[key];
    }
  });

  return normalized;
};

const request = async (path, options = {}) => {
  const { headers = {}, body, method = 'GET', authType = 'bearer', ...rest } = options;
  const accessToken = await getAccessToken();

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const payload =
    body && typeof body === 'object' && !isFormData && !(body instanceof ArrayBuffer)
      ? JSON.stringify(body)
      : body;
  const resolvedHeaders = {
    ...(payload && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...headers
  };

  if (accessToken && !('Authorization' in resolvedHeaders) && !('authorization' in resolvedHeaders)) {
    resolvedHeaders.Authorization = authType === 'token' ? `token ${accessToken}` : `Bearer ${accessToken}`;
  }

  const response = await fetch(buildUrl(path), {
    method,
    body: payload,
    headers: resolvedHeaders,
    ...rest
  });

  await redirectToSignInOnForbidden(response);

  if (!response.ok) {
    const errorBody = await parseJsonSafely(response);
    const message =
      errorBody?.message ||
      errorBody?.error ||
      errorBody?.detail ||
      response.statusText ||
      'An unknown error occurred while communicating with the server.';
    const error = new Error(message);
    error.status = response.status;
    error.body = errorBody;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return parseJsonSafely(response);
};

export const getCoachStudents = ({ perPage, page, search } = {}) => {
  const params = new URLSearchParams();

  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }

  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  if (search) {
    params.set('search', search);
  }

  const query = params.toString();
  const path = query ? `/coach/players?${query}` : '/coach/players';
  return request(path);
};

export const getCoachStudentsAll = ({ perPage, page, search } = {}) => {
  const params = new URLSearchParams();

  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }

  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  if (search) {
    params.set('search', search);
  }

  const query = params.toString();
  const path = query ? `/coach/players/all?${query}` : '/coach/players/all';
  return request(path);
};

export const getCoachPlayerById = ({ playerId } = {}) => {
  if (!playerId) {
    throw new Error('A player id is required to fetch player details.');
  }

  return request(`/coach/players/${playerId}`);
};

export const getCoachLessons = ({ perPage = 50, page = 1, date, search } = {}) => {
  if (date) {
    return request(`/coach/lessons/${date}`);
  }

  const params = new URLSearchParams();
  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }
  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  if (search) {
    params.set('search', search);
  }

  const query = params.toString();
  const path = query ? `/coach/lessons?${query}` : '/coach/lessons';
  return request(path);
};

export const getCoachLessonById = ({ lessonId } = {}) => {
  if (!lessonId) {
    throw new Error('A lesson id is required to fetch lesson details.');
  }

  return request(`/coach/lesson/${lessonId}`);
};

export const getCoachLessonsByDate = ({ date } = {}) => {
  if (!date) {
    throw new Error('A date is required to fetch lessons by date.');
  }

  return request(`/coach/lessons/date/${date}`);
};

export const getCoachPlayerPreviousLessons = ({ playerId, perPage, page } = {}) => {
  if (!playerId) {
    throw new Error('A player id is required to fetch previous lessons.');
  }

  const params = new URLSearchParams();
  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }
  if (typeof page === 'number') {
    params.set('page', String(page));
  }
  const query = params.toString();
  const path = query
    ? `/coach/player_previous_lessons/${playerId}?${query}`
    : `/coach/player_previous_lessons/${playerId}`;
  return request(path);
};

export const getCoachPlayerBlocks = () => request('/coach/player-blocks');

// How many lessons each player has had with this coach: { counts: { [playerId]: n } }.
export const getCoachPlayerLessonCounts = (playerIds = []) => {
  const ids = [...new Set(playerIds.filter(Boolean).map(String))];
  if (!ids.length) return Promise.resolve({ counts: {} });
  return request(`/coach/player-lesson-counts?player_ids=${encodeURIComponent(ids.join(','))}`);
};

export const blockCoachPlayer = ({ playerId, reason } = {}) => {
  if (!playerId) {
    throw new Error('A player id is required to block a player.');
  }

  return request('/coach/player-blocks', {
    method: 'POST',
    body: {
      player_id: playerId,
      ...(reason ? { reason } : {})
    }
  });
};

export const unblockCoachPlayer = ({ playerId } = {}) => {
  if (!playerId) {
    throw new Error('A player id is required to unblock a player.');
  }

  return request(`/coach/player-blocks/${playerId}`, {
    method: 'DELETE'
  });
};

export const getActivePlayerPackages = ({ playerId, player_id, search, perPage, page } = {}) => {
  const params = new URLSearchParams();
  const resolvedPlayerId = playerId ?? player_id;

  if (resolvedPlayerId !== undefined && resolvedPlayerId !== null && resolvedPlayerId !== '') {
    params.set('playerId', String(resolvedPlayerId));
  }

  if (search) {
    params.set('search', search);
  }

  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }

  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  const query = params.toString();
  const path = query ? `/players/packages/active?${query}` : '/players/packages/active';
  return request(path);
};

export const getCoachPlayerPackageUsage = ({
  playerId,
  player_id,
  purchaseId,
  purchase_id,
  lessonId,
  lesson_id,
  usageStatus,
  usage_status,
  search,
  perPage,
  page
} = {}) => {
  const params = new URLSearchParams();
  const resolvedPlayerId = playerId ?? player_id;
  const resolvedPurchaseId = purchaseId ?? purchase_id;
  const resolvedLessonId = lessonId ?? lesson_id;
  const resolvedUsageStatus = usageStatus ?? usage_status;

  if (resolvedPlayerId !== undefined && resolvedPlayerId !== null && resolvedPlayerId !== '') {
    params.set('playerId', String(resolvedPlayerId));
  }

  if (resolvedPurchaseId !== undefined && resolvedPurchaseId !== null && resolvedPurchaseId !== '') {
    params.set('purchaseId', String(resolvedPurchaseId));
  }

  if (resolvedLessonId !== undefined && resolvedLessonId !== null && resolvedLessonId !== '') {
    params.set('lessonId', String(resolvedLessonId));
  }

  if (resolvedUsageStatus) {
    params.set('usageStatus', String(resolvedUsageStatus));
  }

  if (search) {
    params.set('search', String(search));
  }

  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }

  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  const query = params.toString();
  const path = query ? `/coach/players/packages/usage?${query}` : '/coach/players/packages/usage';
  return request(path);
};

export const updateCoachPlayer = ({ playerId, status = 'PENDING', discountPercentage } = {}) => {
  if (!playerId) {
    throw new Error('A player id is required to update roster status.');
  }

  const payload = {
    status
  };

  if (typeof discountPercentage === 'number') {
    payload.discount_percentage = discountPercentage;
  }

  return request(`/coach/players/${playerId}`, {
    method: 'PATCH',
    body: payload
  });
};

export const updateCoachLesson = (lessonId, payload) => {
  if (!lessonId) {
    throw new Error('A lesson id is required to update a lesson.');
  }

  return request(`/coach/lesson/${lessonId}`, {
    method: 'PATCH',
    body: payload
  });
};

export const markPayOnCourtLessonPaid = ({ lessonId, playerId } = {}) => {
  if (!lessonId) {
    throw new Error('A lesson id is required to mark pay-on-court paid.');
  }

  const path = playerId
    ? `/coach/lesson/${lessonId}/participants/${playerId}/pay-on-court/paid`
    : `/coach/lesson/${lessonId}/pay-on-court/paid`;

  return request(path, {
    method: 'PATCH'
  });
};

const normalizeCoachRequestType = (type) => {
  if (!type) {
    return 'lesson_request';
  }

  const normalized = String(type).toLowerCase();
  if (normalized === 'lesson') {
    return 'lesson_request';
  }
  if (normalized === 'roster') {
    return 'roster_request';
  }

  return normalized;
};

const normalizeCoachRequestEndpoint = (endpoint) => {
  if (!endpoint || typeof endpoint !== 'string') {
    return '';
  }

  let value = endpoint.trim();
  if (!value) {
    return '';
  }

  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).pathname || '';
    } catch (error) {
      return '';
    }
  }

  if (!value.startsWith('/')) {
    value = `/${value}`;
  }

  if (value.startsWith('/api/')) {
    return value.slice(4);
  }

  return value;
};

export const getCoachRequests = ({ perPage = 20, page = 1, search } = {}) => {
  const params = new URLSearchParams();

  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }

  if (typeof page === 'number') {
    params.set('page', String(page));
  }

  const query = params.toString();
  const path = query ? `/coach/requests?${query}` : '/coach/requests';
  return request(path);
};

// A player who isn't on the roster yet asking for lessons. The coach answers on the
// request's own page: saying yes needs them to confirm their calendar is up to date,
// because the player is then texted a link to book one of their open times.
export const getCoachLessonRequest = (requestId) => {
  if (!requestId) {
    throw new Error('A request id is required to load a lesson request.');
  }
  return request(`/coach/lesson-requests/${encodeURIComponent(requestId)}`);
};

export const answerCoachLessonRequest = (requestId, action, { calendarConfirmed = false } = {}) => {
  if (!requestId) {
    throw new Error('A request id is required to answer a lesson request.');
  }
  return request(`/coach/lesson-requests/${encodeURIComponent(requestId)}/${action}`, {
    method: 'POST',
    body: action === 'accept' ? { calendar_confirmed: calendarConfirmed === true } : {}
  });
};

// A player's private lesson request (v2), answered as the signed-in coach.
const privateRequestPath = (requestId, action = '') => {
  if (!requestId) {
    throw new Error('A request id is required for a private lesson request.');
  }
  return `/coach/private-requests/${encodeURIComponent(requestId)}${action ? `/${action}` : ''}`;
};

export const getCoachPrivateRequest = (requestId) => request(privateRequestPath(requestId));

export const confirmCoachPrivateRequest = (requestId, start) =>
  request(privateRequestPath(requestId, 'accept'), { method: 'POST', body: { start } });

export const suggestCoachPrivateRequest = (requestId, times) =>
  request(privateRequestPath(requestId, 'suggest'), { method: 'POST', body: { times } });

export const declineCoachPrivateRequest = (requestId) =>
  request(privateRequestPath(requestId, 'decline'), { method: 'POST', body: {} });

// Swap the times already suggested, before the player picks one (ttp-api #605).
export const changeCoachPrivateRequestSuggestions = (requestId, times) =>
  request(privateRequestPath(requestId, 'change-suggestions'), { method: 'POST', body: { times } });

// Purchases & revenue (ttp-api #606-#608): what players bought from the coach, what the coach
// bought, each as a printable invoice, and the coach's invoice details.
const periodQuery = ({ from, to } = {}) => {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const query = params.toString();
  return query ? `?${query}` : '';
};

export const getCoachSales = (period) => request(`/coach/sales${periodQuery(period)}`);

export const getCoachSaleInvoice = (number) => request(`/coach/sales/${encodeURIComponent(number)}`);

export const getCoachPurchases = (period) => request(`/coach/purchases${periodQuery(period)}`);

export const getCoachPurchaseInvoice = (orderId) => request(`/coach/purchases/${encodeURIComponent(orderId)}`);

export const getCoachInvoiceDetails = () => request('/coach/invoice-details');

export const saveCoachInvoiceDetails = (details) => request('/coach/invoice-details', { method: 'PUT', body: details });

export const updateCoachRequest = ({
  requestType,
  requestId,
  endpoint,
  action,
  status,
  reason,
  declineReason,
  message,
  declineMessage,
  suggestAlternativeTime,
  alternativeTime
} = {}) => {
  if (!requestId) {
    throw new Error('A request id is required to update a coach request.');
  }

  const normalizedType = normalizeCoachRequestType(requestType);
  const normalizedEndpoint = normalizeCoachRequestEndpoint(endpoint);
  const resolvedEndpoint = normalizedEndpoint || `/coach/requests/${normalizedType}/${requestId}`;

  if (!action && !status) {
    throw new Error('Either action or status is required to update a coach request.');
  }

  const payload = action ? { action } : { status };

  if (reason || declineReason) {
    payload.reason = reason || declineReason;
  }

  if (typeof message === 'string' || typeof declineMessage === 'string') {
    payload.message = typeof message === 'string' ? message : declineMessage;
  }

  if (typeof suggestAlternativeTime === 'boolean') {
    payload.suggest_alternative_time = suggestAlternativeTime;
  }

  if (typeof alternativeTime === 'string' && alternativeTime.trim()) {
    payload.alternative_time = alternativeTime.trim();
  }

  return request(resolvedEndpoint, {
    method: 'PATCH',
    body: payload
  });
};

export const getCoachPlayerGroups = () => request('/coach/player-groups');

export const getCoachPlayerGroupById = (groupId) => {
  if (!groupId) {
    throw new Error('A group id is required to fetch group details.');
  }

  return request(`/coach/player-groups/${groupId}`);
};

export const createCoachPlayerGroup = (payload = {}) =>
  request('/coach/player-groups', {
    method: 'POST',
    body: payload
  });

export const updateCoachPlayerGroup = (groupId, payload = {}) => {
  if (!groupId) {
    throw new Error('A group id is required to update a player group.');
  }

  return request(`/coach/player-groups/${groupId}`, {
    method: 'PATCH',
    body: payload
  });
};

export const deleteCoachPlayerGroup = (groupId) => {
  if (!groupId) {
    throw new Error('A group id is required to delete a player group.');
  }

  return request(`/coach/player-groups/${groupId}`, {
    method: 'DELETE'
  });
};

export const getCoachAvailability = () => request('/coach/schedule');

export const createCoachAvailability = (payload) =>
  request('/coach/schedule', {
    method: 'POST',
    body: buildSchedulePayload(payload)
  });

export const createCoachAvailabilityBulk = (payload = []) => {
  if (!Array.isArray(payload) || payload.length === 0) {
    return Promise.resolve([]);
  }

  return request('/coach/schedule/bulk', {
    method: 'POST',
    body: payload.map((item) => buildSchedulePayload(item))
  });
};

export const updateCoachAvailability = (scheduleId, payload = {}) => {
  if (!scheduleId) {
    throw new Error('A schedule id is required to update availability.');
  }

  return request(`/coach/schedule/${scheduleId}`, {
    method: 'PATCH',
    body: buildSchedulePayload(payload)
  });
};

export const replaceCoachAvailability = (scheduleId, payload = {}) => {
  if (!scheduleId) {
    throw new Error('A schedule id is required to replace availability.');
  }

  return request(`/coach/schedule/${scheduleId}`, {
    method: 'PUT',
    body: buildSchedulePayload(payload)
  });
};

export const deleteCoachAvailability = (availabilityId) => {
  if (!availabilityId) {
    throw new Error('An availability id is required to delete a slot.');
  }

  return request(`/coach/schedule/${availabilityId}`, {
    method: 'DELETE'
  });
};

export const getCoachStats = () => request('/coach/stats');


const buildEarningsQuery = ({ range, from, to, transactionsLimit, topStudentsLimit, page, perPage, limit, startingAfter, search, type, status } = {}) => {
  const params = new URLSearchParams();

  if (range) {
    params.set('range', range);
  }
  if (from) {
    params.set('from', from);
  }
  if (to) {
    params.set('to', to);
  }
  if (typeof transactionsLimit === 'number') {
    params.set('transactionsLimit', String(transactionsLimit));
  }
  if (typeof topStudentsLimit === 'number') {
    params.set('topStudentsLimit', String(topStudentsLimit));
  }
  if (typeof page === 'number') {
    params.set('page', String(page));
  }
  if (typeof perPage === 'number') {
    params.set('perPage', String(perPage));
  }
  if (typeof limit === 'number') {
    params.set('limit', String(limit));
  }
  if (startingAfter) {
    params.set('starting_after', startingAfter);
  }
  if (search) {
    params.set('search', search);
  }
  if (type) {
    params.set('type', type);
  }
  if (status) {
    params.set('status', status);
  }

  return params.toString();
};

export const getCoachEarningsDashboard = (filters = {}) => {
  const query = buildEarningsQuery(filters);
  const path = query ? `/coach/earnings/dashboard?${query}` : '/coach/earnings/dashboard';
  return request(path);
};

export const getCoachEarningsTransactions = (filters = {}) => {
  const query = buildEarningsQuery(filters);
  const path = query ? `/coach/earnings/transactions?${query}` : '/coach/earnings/transactions';
  return request(path);
};

export const getCoachEarningsPayouts = (filters = {}) => {
  const query = buildEarningsQuery(filters);
  const path = query ? `/coach/earnings/payouts?${query}` : '/coach/earnings/payouts';
  return request(path);
};

export const exportCoachEarningsTransactions = async (filters = {}) => {
  const query = buildEarningsQuery(filters);
  const path = query
    ? `/coach/earnings/transactions/export?${query}`
    : '/coach/earnings/transactions/export';

  const accessToken = await getAccessToken();
  const headers = {};

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(buildUrl(path), {
    method: 'GET',
    headers
  });

  if (!response.ok) {
    const errorBody = await parseJsonSafely(response);
    const message =
      errorBody?.message ||
      errorBody?.error ||
      response.statusText ||
      'Unable to export earnings transactions.';
    const error = new Error(message);
    error.status = response.status;
    error.body = errorBody;
    throw error;
  }

  return response.blob();
};

export const getGoogleCalendarSyncedEvents = ({ timeMin, timeMax } = {}) => {
  const params = new URLSearchParams();
  if (timeMin) {
    params.set('timeMin', timeMin);
  }
  if (timeMax) {
    params.set('timeMax', timeMax);
  }
  const query = params.toString();
  const path = query
    ? `/coach/google-calendar/synced-events?${query}`
    : '/coach/google-calendar/synced-events';
  return request(path);
};

export const sendLessonInvites = (lessonId, payload = {}) => {
  if (!lessonId) {
    throw new Error('A lesson id is required to send invites.');
  }

  return request(`/coach/lessons/${lessonId}/invites`, {
    method: 'POST',
    authType: 'token',
    body: payload
  });
};

export const createLessonShareLink = (lessonId, payload = {}) => {
  if (!lessonId) {
    throw new Error('A lesson id is required to create a share link.');
  }

  return request(`/coach/lessons/${lessonId}/share-link`, {
    method: 'POST',
    authType: 'token',
    body: payload
  });
};

export const getCoachRestringingCatalog = () => request('/coach/restringing/catalog');
// The string questionnaire players get on the vendor page; answers use the API's values.
export const getRestringingStringRecommendation = (answers = {}) => request('/restringing/wizard/recommend', {
  method: 'POST',
  body: answers
});
// The string recommendation engine shared with the player app: the client's five answers and
// the shop in, { options: [pick, ...alternatives], warning } out.
export const recommendRestringStrings = ({ vendorId, answers }) => request('/restringing/recommendations', {
  method: 'POST',
  body: { vendor_id: vendorId, answers }
});
export const getCoachRestringingPlayers = () => request('/coach/restringing/players');
// A client's strings and ratings, and their game profile (roster players only).
export const getCoachPlayerStrings = playerId => request(`/coach/restringing/players/${encodeURIComponent(playerId)}/strings`);
// "Help me choose" answers, kept on the client's game profile.
export const saveCoachPlayerGameProfile = (playerId, answers) => request(`/coach/restringing/players/${encodeURIComponent(playerId)}/game-profile`, {
  method: 'POST',
  body: { answers }
});
export const getCoachRestringingOrders = () => request('/coach/restringing/orders');
export const getCoachRestringingEarnings = () => request('/coach/restringing/earnings');
export const createCoachRestringingOrder = (payload = {}) => request('/coach/restringing/orders', {
  method: 'POST',
  authType: 'token',
  body: payload
});
// The player's total and the coach's earnings for a racket order, before it's sent.
export const quoteCoachRacketOrder = (payload = {}) => request('/coach/restringing/racket-quote', {
  method: 'POST',
  authType: 'token',
  body: payload
});
export const cancelCoachRestringingOrder = orderId => request(`/coach/restringing/orders/${orderId}/cancel`, {
  method: 'POST',
  authType: 'token'
});

export default {
  getCoachStudents,
  getCoachLessons,
  getCoachLessonById,
  getCoachLessonsByDate,
  getActivePlayerPackages,
  getCoachPlayerPackageUsage,
  createCoachAvailability,
  createCoachAvailabilityBulk,
  updateCoachAvailability,
  replaceCoachAvailability,
  updateCoachPlayer,
  updateCoachLesson,
  markPayOnCourtLessonPaid,
  getCoachRequests,
  getCoachSales,
  getCoachSaleInvoice,
  getCoachPurchases,
  getCoachPurchaseInvoice,
  getCoachInvoiceDetails,
  saveCoachInvoiceDetails,
  getCoachLessonRequest,
  answerCoachLessonRequest,
  getCoachPrivateRequest,
  confirmCoachPrivateRequest,
  suggestCoachPrivateRequest,
  declineCoachPrivateRequest,
  changeCoachPrivateRequestSuggestions,
  updateCoachRequest,
  getCoachPlayerGroups,
  getCoachPlayerGroupById,
  createCoachPlayerGroup,
  updateCoachPlayerGroup,
  deleteCoachPlayerGroup,
  getCoachAvailability,
  deleteCoachAvailability,
  getCoachStats,
  getCoachEarningsDashboard,
  getCoachEarningsTransactions,
  getCoachEarningsPayouts,
  exportCoachEarningsTransactions,
  getGoogleCalendarSyncedEvents,
  sendLessonInvites,
  createLessonShareLink
  ,getCoachRestringingCatalog,
  getCoachRestringingPlayers,
  getCoachRestringingOrders,
  getCoachRestringingEarnings,
  createCoachRestringingOrder
};
