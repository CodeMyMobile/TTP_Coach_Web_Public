export const SIGN_IN_PATH = '/';
export const DASHBOARD_PATH = '/dashboard';

// Purchases & revenue: the list (Sales, or Your purchases) and an invoice for each row. App.jsx
// routes with these, and lets a signed-in coach stay on them (a path matching none of the
// allowed routes is sent to the dashboard).
export const REVENUE_ROUTE = /^\/revenue(?:\/(purchases))?\/?$/;
export const SALE_INVOICE_ROUTE = /^\/revenue\/sales\/([^/]+)\/?$/;
export const PURCHASE_INVOICE_ROUTE = /^\/revenue\/purchases\/([^/]+)\/?$/;

export const isRevenuePath = (path) =>
  typeof path === 'string' && [REVENUE_ROUTE, SALE_INVOICE_ROUTE, PURCHASE_INVOICE_ROUTE].some((route) => route.test(path));

// Links in texts and emails open one lesson, player or request. A coach who has to sign in
// first is brought back to it instead of the dashboard.
const RETURNABLE_PATH = /^\/dashboard\/(lesson|players|requests|private-requests)\/[^/]+\/?$/;
const RETURN_PATH_KEY = 'coachSignInReturnPath';

export const isReturnablePath = (path) => typeof path === 'string' && RETURNABLE_PATH.test(path);

const sessionStore = () => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch (error) {
    return null;
  }
};

export const rememberReturnPath = (path) => {
  if (!isReturnablePath(path)) {
    return;
  }
  try {
    sessionStore()?.setItem(RETURN_PATH_KEY, path);
  } catch (error) {
    // Without storage the coach lands on the dashboard after signing in, as before.
  }
};

export const peekReturnPath = () => {
  try {
    const path = sessionStore()?.getItem(RETURN_PATH_KEY);
    return isReturnablePath(path) ? path : null;
  } catch (error) {
    return null;
  }
};

export const clearReturnPath = () => {
  try {
    sessionStore()?.removeItem(RETURN_PATH_KEY);
  } catch (error) {
    // Nothing to clear.
  }
};

export const resolveAuthRedirectPath = ({
  authInitialising,
  isAuthenticated,
  currentPath,
  allowedAuthenticatedRoutes = new Set(),
  returnPath = null
} = {}) => {
  if (authInitialising) {
    return null;
  }

  if (!isAuthenticated) {
    return currentPath === SIGN_IN_PATH ? null : SIGN_IN_PATH;
  }

  if (currentPath === SIGN_IN_PATH && isReturnablePath(returnPath)) {
    return returnPath;
  }

  return allowedAuthenticatedRoutes.has(currentPath) ? null : DASHBOARD_PATH;
};

export default {
  DASHBOARD_PATH,
  isRevenuePath,
  SIGN_IN_PATH,
  clearReturnPath,
  isReturnablePath,
  peekReturnPath,
  rememberReturnPath,
  resolveAuthRedirectPath
};
