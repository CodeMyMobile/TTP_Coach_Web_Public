import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import DashboardPage from './components/dashboard/DashboardPage';
import OnboardingFlow from './components/onboarding/OnboardingFlow';
import AvailabilityModal from './components/modals/AvailabilityModal';
import ConfirmationDialog from './components/modals/ConfirmationDialog';
import CreatePackageModal from './components/modals/CreatePackageModal';
import PackagePurchasesModal from './components/modals/PackagePurchasesModal';
import LessonDetailModal from './components/modals/LessonDetailModal';
import LoginPage from './components/auth/LoginPage';
import { useCoachSchedule } from './hooks/useCoachSchedule';
import useGoogleCalendarSync from './hooks/useGoogleCalendarSync';
import { useCoachStudents } from './hooks/useCoachStudents';
import useCoachProfile from './hooks/useCoachProfile';
import useAuth from './hooks/useAuth.jsx';
import { createDefaultProfile } from './constants/profile';
import {
  PURCHASE_INVOICE_ROUTE,
  REVENUE_ROUTE,
  SALE_INVOICE_ROUTE,
  clearReturnPath,
  isRevenuePath,
  peekReturnPath,
  rememberReturnPath,
  resolveAuthRedirectPath
} from './utils/authRoutes';
import {
  deleteCoachPackage,
  listCoachPackages,
  updateCoachPackage
} from './api/CoachApi/packages';
import {
  addCoachCustomLocation,
  addPlayerToLesson,
  deleteCoachLocation,
  getCoachLocations,
  removePlayerFromLessonWaitlist,
  scheduleCoachLesson
} from './api/coach';
import CreateLessonModal from './components/modals/CreateLessonModal';
import LessonCreatedSuccessModal from './components/modals/LessonCreatedSuccessModal';
import GoogleCalendarSyncPage from './components/settings/GoogleCalendarSyncPage';
import { coachStripePaymentIntent, updateCoachLessons } from './api/coach';
import NotificationsPage from './components/notifications/NotificationsPage';
import NewPlayerRequestPage from './components/dashboard/NewPlayerRequestPage';
import PrivateLessonRequestPage from './components/dashboard/PrivateLessonRequestPage';
import UpcomingLessonsPage from './components/dashboard/UpcomingLessonsPage';
import {
  DEFAULT_PRO_SHOP_TAB,
  parseProShopTab,
  PRO_SHOP_PATH,
  proShopSearch
} from './components/dashboard/sections/proShop';
import EarningsHistoryPage from './components/dashboard/sections/EarningsHistoryPage';
import RevenuePage from './components/revenue/RevenuePage';
import InvoicePage from './components/revenue/InvoicePage';
import StudentDetailModal from './components/modals/StudentDetailModal';
import LessonConfirmationSheet from './components/modals/LessonConfirmationSheet';
import {
  createCoachPlayerGroup,
  deleteCoachPlayerGroup,
  blockCoachPlayer,
  getCoachLessonById,
  getCoachPlayerById,
  getCoachPlayerBlocks,
  getCoachPlayerGroupById,
  getCoachPlayerPreviousLessons,
  getCoachPlayerGroups,
  unblockCoachPlayer,
  updateCoachRequest,
  updateCoachPlayer,
  updateCoachPlayerGroup
} from './services/coach';
import { getUniqueSelectedPlayerIds, validatePrivateLessonSelection } from './utils/lessonGroupSelection';
import { buildLessonUpdatePayload, existingLessonPlayerIds, mergeSavedLessonDetail } from './utils/lessonEdit';
import {
  createCoachLessonWaitlistCallbacks,
  createCoachLessonWaitlistController,
  loadCoachLessonDetail
} from './utils/waitlistActions';

const resolvePackagesFromPayload = (payload) => {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.packages)) {
      return payload.packages;
    }

    if (Array.isArray(payload.data?.packages)) {
      return payload.data.packages;
    }

    if (Array.isArray(payload.data)) {
      return payload.data;
    }

    if (Array.isArray(payload.result)) {
      return payload.result;
    }

    if (Array.isArray(payload.items)) {
      return payload.items;
    }
  }

  return [];
};

const resolvePackageFromPayload = (payload) => {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  return payload.package || payload.data?.package || payload.data || payload.result || payload.item || payload;
};

const getApiErrorMessage = (errorBody, fallbackMessage) =>
  errorBody?.message ||
  errorBody?.error ||
  errorBody?.detail ||
  errorBody?.errors?.[0] ||
  fallbackMessage;

const getLessonConfirmErrorMessage = (errorBody, fallbackMessage) => {
  const code = errorBody?.code || errorBody?.error;
  const detail = String(errorBody?.detail || errorBody?.message || '').toLowerCase();

  if (
    code === 'card_declined' ||
    code === 'payment_declined' ||
    code === 'blocked_by_stripe' ||
    detail.includes('card was declined') ||
    detail.includes('blocked by stripe')
  ) {
    return "The player's card was declined by Stripe, so this lesson wasn't confirmed. Ask the player to update their card or contact their bank, then try confirming again.";
  }

  if (code === 'package_charge_failed' || errorBody?.requires_action) {
    return 'Package charge failed. Lesson was not confirmed. Ask the player to update their card or complete payment authentication, then confirm again.';
  }

  return getApiErrorMessage(errorBody, fallbackMessage);
};

const defaultProfile = createDefaultProfile();

const normalizeStudentForDetail = (student) => {
  const source = student && typeof student === 'object' ? student : {};
  const playerId = source.playerId ?? source.player_id ?? source.id ?? source.user_id ?? source.userId ?? null;
  const statusValue = source.status ?? null;
  const createdBy = source.created_by ?? source.createdBy ?? null;
  const isConfirmed = statusValue === 1 || statusValue === '1' || statusValue === 'CONFIRMED';
  const isPlayerRequest = createdBy !== null && playerId !== null && String(createdBy) === String(playerId);

  return {
    ...source,
    id: source.id ?? playerId,
    name: source.name || source.full_name || source.player_name || source.student_name || '',
    email: source.email || '',
    phone: source.phone || source.phone_number || source.phoneNumber || '',
    status: statusValue,
    isConfirmed,
    isPlayerRequest,
    playerId
  };
};

const formatDuration = (duration) => {
  const hours = Math.floor(duration / 2);
  const hasHalfHour = duration % 2 === 1;

  if (hours === 0 && hasHalfHour) return '30 min';
  if (hours === 1 && !hasHalfHour) return '1 hour';
  if (hours === 1 && hasHalfHour) return '1.5 hours';
  if (hours > 1 && !hasHalfHour) return `${hours} hours`;
  if (hours > 1 && hasHalfHour) return `${hours}.5 hours`;
  return `${duration * 30} min`;
};

const addMinutesToTime = (time, minutes) => {
  const [hour, minute] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(hour, minute + minutes, 0, 0);
  return date.toTimeString().slice(0, 5);
};

function App() {
  const { user, initialising: authInitialising, logout } = useAuth();
  const isAuthenticated = Boolean(user);
  const basePath = import.meta.env.BASE_URL || '/';
  const normalizePath = useCallback(
    (pathname) => {
      if (!pathname) {
        return '/';
      }

      if (basePath === '/') {
        return pathname;
      }

      const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;

      if (!pathname.startsWith(normalizedBase)) {
        return pathname;
      }

      const remainder = pathname.slice(normalizedBase.length);
      return remainder ? `/${remainder}` : '/';
    },
    [basePath]
  );
  const buildPath = useCallback(
    (pathname) => {
      if (basePath === '/') {
        return pathname;
      }

      const normalizedBase = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
      const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
      return `${normalizedBase}${normalizedPath}`;
    },
    [basePath]
  );
  const [currentPath, setCurrentPath] = useState(() => normalizePath(window.location.pathname));
  const {
    profile: remoteProfile,
    isComplete: remoteProfileComplete,
    hasExplicitCompletion: profileHasExplicitCompletion,
    loading: profileLoading,
    error: profileError,
    hasFetched: profileFetched,
    saveProfile,
    refreshProfile,
    canonicalProfile,
    draftWarning
  } = useCoachProfile({ enabled: isAuthenticated });
  const [isProfileComplete, setIsProfileComplete] = useState(false);
  const [profileData, setProfileData] = useState(defaultProfile);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [onboardingInitialStep, setOnboardingInitialStep] = useState(0);
  const [onboardingAvailabilityDay, setOnboardingAvailabilityDay] = useState('');
  const [dashboardTab, setDashboardTab] = useState('today');
  const [calendarView, setCalendarView] = useState('week');
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [visibleCalendarDates, setVisibleCalendarDates] = useState([]);
  const [showAddLessonModal, setShowAddLessonModal] = useState(false);
  const [showCreatePackageModal, setShowCreatePackageModal] = useState(false);
  const [selectedPackageForEdit, setSelectedPackageForEdit] = useState(null);
  const [selectedPackageForPurchases, setSelectedPackageForPurchases] = useState(null);
  const [showLessonDetailModal, setShowLessonDetailModal] = useState(false);
  const [showCreateLessonModal, setShowCreateLessonModal] = useState(false);
  const [showLessonConfirmedSheet, setShowLessonConfirmedSheet] = useState(false);
  const [lessonDraft, setLessonDraft] = useState(null);
  const [confirmedLessonDetail, setConfirmedLessonDetail] = useState(null);
  const [lessonSubmitError, setLessonSubmitError] = useState(null);
  const [lessonSubmitLoading, setLessonSubmitLoading] = useState(false);
  const [lessonCreatedSuccess, setLessonCreatedSuccess] = useState(null);
  const [selectedLessonDetail, setSelectedLessonDetail] = useState(null);
  const lessonDetailSelectionControllerRef = useRef(null);
  if (!lessonDetailSelectionControllerRef.current) {
    lessonDetailSelectionControllerRef.current = createCoachLessonWaitlistController({
      fetchLessonDetail: getCoachLessonById,
      updateSelectedLesson: setSelectedLessonDetail,
      removePlayerFromLessonWaitlist,
      addPlayerToLesson
    });
  }
  const [showCancelConfirmation, setShowCancelConfirmation] = useState(false);
  const [isEditingLesson, setIsEditingLesson] = useState(false);
  const [lessonEditData, setLessonEditData] = useState(null);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [compedPlayerSearchQuery, setCompedPlayerSearchQuery] = useState('');
  const [debouncedCompedPlayerSearchQuery, setDebouncedCompedPlayerSearchQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showStudentDetailModal, setShowStudentDetailModal] = useState(false);
  const [studentLessons, setStudentLessons] = useState([]);
  const [studentLessonsPage, setStudentLessonsPage] = useState(1);
  const [studentLessonsHasMore, setStudentLessonsHasMore] = useState(true);
  const [studentLessonsLoading, setStudentLessonsLoading] = useState(false);
  const [studentLessonsLoadingMore, setStudentLessonsLoadingMore] = useState(false);
  const [studentLessonsError, setStudentLessonsError] = useState(null);
  const [blockedPlayerIds, setBlockedPlayerIds] = useState(() => new Set());
  const [playerBlockActionId, setPlayerBlockActionId] = useState(null);
  const [playerBlockError, setPlayerBlockError] = useState(null);
  const [rosterDecisionPending, setRosterDecisionPending] = useState(null);
  const [rosterDecisionError, setRosterDecisionError] = useState(null);
  const [adHocSlot, setAdHocSlot] = useState({
    date: '',
    start: '09:00',
    end: '10:00',
    location: '',
    location_id: null
  });
  const [adHocAvailability, setAdHocAvailability] = useState({});
  const [isMobile, setIsMobile] = useState(false);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState(null);
  const packagesFetchedRef = useRef(false);
  const [coachLocations, setCoachLocations] = useState([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationsError, setLocationsError] = useState(null);
  const [coachGroups, setCoachGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState(null);
  const [groupsActionError, setGroupsActionError] = useState(null);
  const [groupsSaving, setGroupsSaving] = useState(false);
  const sessionProfileComplete = user?.onboardingComplete ?? false;
  const hasSessionProfileComplete = Boolean(user?.hasOnboardingCompleteSignal);
  const isLoginRoute = currentPath === '/';
  const isDashboardRoute = currentPath === '/dashboard';
  // /settings/payments opens Settings on Payments (invoice details), from Purchases & revenue.
  const isSettingsPaymentsRoute = currentPath === '/settings/payments';
  const isSettingsRoute = currentPath === '/settings' || isSettingsPaymentsRoute;
  const isNotificationsRoute = currentPath === '/notifications';
  const isUpcomingLessonsRoute = currentPath === '/upcoming-lessons';
  const isProShopRoute = currentPath === PRO_SHOP_PATH;
  // Restringing was a dashboard tab with no address of its own; anyone holding this path
  // goes to the Pro Shop's Restring tab.
  const isLegacyRestringingRoute = currentPath === '/restringing';
  const isGoogleCalendarRoute = currentPath === '/google-calendar';
  const isGoogleRedirectRoute = currentPath === '/redirect';
  const isTransactionsHistoryRoute = currentPath === '/earnings/transactions';
  const isPayoutHistoryRoute = currentPath === '/earnings/payouts';
  // Purchases & revenue: /revenue (Sales), /revenue/purchases, and an invoice for each row.
  const revenueRouteMatch = currentPath.match(REVENUE_ROUTE);
  const saleInvoiceRouteMatch = currentPath.match(SALE_INVOICE_ROUTE);
  const purchaseInvoiceRouteMatch = currentPath.match(PURCHASE_INVOICE_ROUTE);
  const lessonDetailRouteMatch = currentPath.match(/^\/dashboard\/lesson\/([^/]+)\/?$/);
  const isLessonDetailRoute = Boolean(lessonDetailRouteMatch);
  const lessonRouteLessonId = lessonDetailRouteMatch?.[1]
    ? decodeURIComponent(lessonDetailRouteMatch[1])
    : '';
  const playerDetailRouteMatch = currentPath.match(/^\/dashboard\/players\/([^/]+)\/?$/);
  const isPlayerDetailRoute = Boolean(playerDetailRouteMatch);
  const playerRoutePlayerId = playerDetailRouteMatch?.[1]
    ? decodeURIComponent(playerDetailRouteMatch[1])
    : '';
  const lessonRequestRouteMatch = currentPath.match(/^\/dashboard\/requests\/([^/]+)\/?$/);
  const isLessonRequestRoute = Boolean(lessonRequestRouteMatch);
  const lessonRequestRouteId = lessonRequestRouteMatch?.[1]
    ? decodeURIComponent(lessonRequestRouteMatch[1])
    : '';
  const privateRequestRouteMatch = currentPath.match(/^\/dashboard\/private-requests\/([^/]+)\/?$/);
  const isPrivateRequestRoute = Boolean(privateRequestRouteMatch);
  const privateRequestRouteId = privateRequestRouteMatch?.[1]
    ? decodeURIComponent(privateRequestRouteMatch[1])
    : '';
  const shouldShowOnboarding = (!isProfileComplete || isEditingProfile) && isAuthenticated;

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    setProfileData(remoteProfile);
  }, [remoteProfile]);

  useEffect(() => {
    if (!isEditingProfile) {
      const shouldTrustProfileCompletion = profileHasExplicitCompletion || (profileFetched && !profileError);
      setIsProfileComplete(shouldTrustProfileCompletion ? remoteProfileComplete : sessionProfileComplete);
    }
  }, [
    remoteProfileComplete,
    profileHasExplicitCompletion,
    profileFetched,
    profileError,
    sessionProfileComplete,
    isEditingProfile
  ]);

  useEffect(() => {
    if (profileError) {
      console.error('Failed to load coach profile', profileError);
    }
  }, [profileError]);

  useEffect(() => {
    if (!hasSessionProfileComplete || !profileHasExplicitCompletion) {
      return;
    }

    if (sessionProfileComplete !== remoteProfileComplete) {
      console.warn('Profile completion mismatch between auth session and onboarding profile payload', {
        sessionProfileComplete,
        remoteProfileComplete
      });
    }
  }, [
    hasSessionProfileComplete,
    profileHasExplicitCompletion,
    sessionProfileComplete,
    remoteProfileComplete
  ]);


  useEffect(() => {
    if (!isAuthenticated) {
      setProfileData(defaultProfile);
      setIsProfileComplete(false);
      setIsEditingProfile(false);
      setOnboardingInitialStep(0);
      setPackagesLoading(false);
      setPackagesError(null);
      packagesFetchedRef.current = false;
      setCoachLocations([]);
      setLocationsLoading(false);
      setLocationsError(null);
      setCoachGroups([]);
      setGroupsLoading(false);
      setGroupsError(null);
      setGroupsActionError(null);
      setGroupsSaving(false);
    }
  }, [isAuthenticated]);

  const navigate = useCallback((nextPath, { replace = false } = {}) => {
    const targetPath = buildPath(nextPath);

    if (window.location.pathname === targetPath) {
      return;
    }

    if (replace) {
      window.history.replaceState(null, '', targetPath);
    } else {
      window.history.pushState(null, '', targetPath);
    }
    setCurrentPath(normalizePath(targetPath));
  }, [buildPath, normalizePath]);

  // The Pro Shop's tab lives in "?tab=", so the Today cards and the back button reach it.
  const [proShopTab, setProShopTab] = useState(() => parseProShopTab(window.location.search));

  const openProShop = useCallback((tab, { replace = false } = {}) => {
    const nextTab = tab || DEFAULT_PRO_SHOP_TAB;
    const target = `${buildPath(PRO_SHOP_PATH)}${proShopSearch(nextTab)}`;
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history[replace ? 'replaceState' : 'pushState'](null, '', target);
    }
    setProShopTab(parseProShopTab(proShopSearch(nextTab)));
    setCurrentPath(PRO_SHOP_PATH);
  }, [buildPath]);

  const proShopHref = useCallback(
    (tab) => `${buildPath(PRO_SHOP_PATH)}${proShopSearch(tab || DEFAULT_PRO_SHOP_TAB)}`,
    [buildPath]
  );

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(normalizePath(window.location.pathname));
      setProShopTab(parseProShopTab(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [normalizePath]);

  // Every dashboard tab but the Pro Shop lives at /dashboard.
  const handleDashboardTabChange = useCallback((key) => {
    if (key === 'pro-shop' || key === 'restringing') {
      openProShop(key === 'restringing' ? 'restring' : undefined);
      return;
    }
    setDashboardTab(key);
    if (currentPath !== '/dashboard') {
      navigate('/dashboard');
    }
  }, [currentPath, navigate, openProShop]);

  useLayoutEffect(() => {
    const allowedAuthenticatedRoutes = new Set([
      '/dashboard',
      '/settings',
      '/notifications',
      '/upcoming-lessons',
      PRO_SHOP_PATH,
      '/restringing',
      '/google-calendar',
      '/redirect',
      '/earnings/transactions',
      '/earnings/payouts',
      '/settings/payments'
    ]);

    if (isLessonDetailRoute || isPlayerDetailRoute || isLessonRequestRoute || isPrivateRequestRoute || isRevenuePath(currentPath)) {
      allowedAuthenticatedRoutes.add(currentPath);
    }

    if (!authInitialising && !isAuthenticated) {
      rememberReturnPath(currentPath);
    }

    const redirectPath = resolveAuthRedirectPath({
      authInitialising,
      isAuthenticated,
      currentPath,
      allowedAuthenticatedRoutes,
      returnPath: isAuthenticated ? peekReturnPath() : null
    });

    // Signed in: the link has been followed, or the coach was already signed in.
    if (!authInitialising && isAuthenticated) {
      clearReturnPath();
    }

    if (redirectPath) {
      navigate(redirectPath, { replace: true });
    }
  }, [
    authInitialising,
    isAuthenticated,
    currentPath,
    isLessonDetailRoute,
    isLessonRequestRoute,
    isPrivateRequestRoute,
    isPlayerDetailRoute,
    navigate
  ]);

  useLayoutEffect(() => {
    if (isLegacyRestringingRoute && isAuthenticated) {
      openProShop('restring', { replace: true });
    }
  }, [isLegacyRestringingRoute, isAuthenticated, openProShop]);

  useEffect(() => {
    if (
      !isLessonDetailRoute ||
      authInitialising ||
      !isAuthenticated ||
      shouldShowOnboarding
    ) {
      return undefined;
    }

    if (!lessonRouteLessonId || lessonRouteLessonId === ':id') {
      navigate('/dashboard', { replace: true });
      return undefined;
    }

    let cancelled = false;

    setIsEditingLesson(false);
    setLessonEditData(null);
    setShowLessonDetailModal(false);
    lessonDetailSelectionControllerRef.current.adoptLesson({ id: lessonRouteLessonId });

    const fetchLessonDetail = async () => {
      try {
        const payload = await getCoachLessonById({ lessonId: lessonRouteLessonId });
        const lesson = payload?.lesson || payload?.data?.lesson || payload?.data || payload;

        if (cancelled) {
          return;
        }

        if (!lesson || typeof lesson !== 'object') {
          throw new Error('Lesson detail response was empty.');
        }

        lessonDetailSelectionControllerRef.current.adoptLesson(lesson);
        setShowLessonDetailModal(true);
      } catch (error) {
        if (cancelled) {
          return;
        }

        console.error('Failed to load lesson from route', error);
        window.alert('Unable to load this lesson.');
        navigate('/dashboard', { replace: true });
      }
    };

    fetchLessonDetail();

    return () => {
      cancelled = true;
    };
  }, [
    authInitialising,
    isAuthenticated,
    isLessonDetailRoute,
    lessonRouteLessonId,
    navigate,
    shouldShowOnboarding
  ]);

  const {
    students,
    loading: studentsLoading,
    loadingMore: studentsLoadingMore,
    error: studentsError,
    hasMore: studentsHasMore,
    loadMore: loadMoreStudents,
    page: studentsPage,
    perPage: studentsPerPage,
    refresh: refreshStudents
  } = useCoachStudents({
    enabled: isProfileComplete && isAuthenticated,
    perPage: 5,
    search: studentSearchQuery
  });
  const isSelectedOpenGroupLesson = Number(
    selectedLessonDetail?.lessontype_id ?? selectedLessonDetail?.lesson_type_id ?? selectedLessonDetail?.lessonTypeId
  ) === 3;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCompedPlayerSearchQuery(compedPlayerSearchQuery.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [compedPlayerSearchQuery]);
  const {
    students: compedRosterStudents,
    loading: compedRosterLoading,
    error: compedRosterError
  } = useCoachStudents({
    enabled: isProfileComplete && isAuthenticated && showLessonDetailModal && isSelectedOpenGroupLesson,
    perPage: 20,
    search: debouncedCompedPlayerSearchQuery
  });

  const resolvePreviousLessons = useCallback((payload) => {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (payload && Array.isArray(payload.lessons)) {
      return payload.lessons;
    }

    if (payload && Array.isArray(payload.data)) {
      return payload.data;
    }

    if (payload && Array.isArray(payload.items)) {
      return payload.items;
    }

    return [];
  }, []);

  const fetchStudentPreviousLessons = useCallback(
    async ({ playerId, page = 1, replace = false } = {}) => {
      if (!playerId) {
        return;
      }

      if (page === 1) {
        setStudentLessonsLoading(true);
      } else {
        setStudentLessonsLoadingMore(true);
      }

      setStudentLessonsError(null);

      try {
        const payload = await getCoachPlayerPreviousLessons({
          playerId,
          perPage: 10,
          page
        });
        const lessons = resolvePreviousLessons(payload);
        setStudentLessons((prev) => (replace ? lessons : [...prev, ...lessons]));
        setStudentLessonsHasMore(lessons.length >= 10);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load previous lessons.';
        setStudentLessonsError(message);
      } finally {
        setStudentLessonsLoading(false);
        setStudentLessonsLoadingMore(false);
      }
    },
    [resolvePreviousLessons]
  );

  useEffect(() => {
    if (
      !isPlayerDetailRoute ||
      authInitialising ||
      !isAuthenticated ||
      shouldShowOnboarding
    ) {
      return undefined;
    }

    if (!playerRoutePlayerId || playerRoutePlayerId === ':id') {
      navigate('/dashboard', { replace: true });
      return undefined;
    }

    let cancelled = false;

    setShowStudentDetailModal(false);
    setSelectedStudent(null);
    setStudentLessons([]);
    setStudentLessonsPage(1);
    setStudentLessonsHasMore(true);
    setStudentLessonsError(null);

    const fetchPlayerDetail = async () => {
      try {
        const payload = await getCoachPlayerById({ playerId: playerRoutePlayerId });
        const player = payload?.player || payload?.data?.player || payload?.data || payload;

        if (cancelled) {
          return;
        }

        if (!player || typeof player !== 'object') {
          throw new Error('Player detail response was empty.');
        }

        const student = normalizeStudentForDetail({
          ...player,
          playerId: player.playerId ?? player.player_id ?? player.id ?? playerRoutePlayerId
        });

        if (!student.playerId) {
          throw new Error('Player detail response did not include a player id.');
        }

        setSelectedStudent(student);
        setShowStudentDetailModal(true);
        fetchStudentPreviousLessons({ playerId: student.playerId, page: 1, replace: true });
      } catch (error) {
        if (cancelled) {
          return;
        }

        console.error('Failed to load player from route', error);
        window.alert('Unable to load this player.');
        navigate('/dashboard', { replace: true });
      }
    };

    fetchPlayerDetail();

    return () => {
      cancelled = true;
    };
  }, [
    authInitialising,
    fetchStudentPreviousLessons,
    isAuthenticated,
    isPlayerDetailRoute,
    navigate,
    playerRoutePlayerId,
    shouldShowOnboarding
  ]);

  const {
    lessons,
    upcomingLessons,
    availability: scheduleAvailability,
    stats: scheduleStats,
    googleEvents: scheduleGoogleEvents,
    loading: scheduleLoading,
    error: scheduleError,
    refresh: refreshSchedule,
    addAvailabilitySlot,
    updateLesson: persistLesson,
    mutationError: scheduleMutationError,
    mutationLoading: scheduleMutationLoading
  } = useCoachSchedule({
    enabled: isProfileComplete && isAuthenticated,
    date: currentDate,
    dates: visibleCalendarDates
  });

  const refreshSelectedLessonDetail = async (lessonId) => {
    await loadCoachLessonDetail({
      lessonId,
      fetchLessonDetail: getCoachLessonById,
      updateSelectedLesson: setSelectedLessonDetail
    });
    await refreshSchedule();
  };

  const refreshPlayerBlocks = useCallback(async () => {
    if (!isAuthenticated || shouldShowOnboarding) {
      setBlockedPlayerIds(new Set());
      return;
    }

    try {
      const payload = await getCoachPlayerBlocks();
      const rows =
        (Array.isArray(payload?.blocks) && payload.blocks) ||
        (Array.isArray(payload?.data?.blocks) && payload.data.blocks) ||
        (Array.isArray(payload?.data) && payload.data) ||
        (Array.isArray(payload) && payload) ||
        [];
      setBlockedPlayerIds(new Set(rows
        .map((row) => row?.player_id ?? row?.playerId ?? row?.id)
        .filter((id) => id !== undefined && id !== null)
        .map((id) => String(id))));
      setPlayerBlockError(null);
    } catch (error) {
      console.error('Failed to load blocked players', error);
      setPlayerBlockError(error instanceof Error ? error.message : 'Unable to load blocked players.');
    }
  }, [isAuthenticated, shouldShowOnboarding]);

  useEffect(() => {
    refreshPlayerBlocks();
  }, [refreshPlayerBlocks]);

  const isPlayerBlocked = useCallback(
    (playerId) => blockedPlayerIds.has(String(playerId)),
    [blockedPlayerIds]
  );

  const handleTogglePlayerBlock = useCallback(
    async (player, nextBlocked) => {
      const playerId = player?.playerId ?? player?.player_id ?? player?.id;
      if (!playerId) {
        return;
      }

      const playerName = player?.name || player?.full_name || 'this player';
      const confirmed = window.confirm(
        nextBlocked
          ? `Block ${playerName} from your classes? They will not see your classes or book new spots.`
          : `Unblock ${playerName}? They will be able to see and book your classes again.`
      );
      if (!confirmed) {
        return;
      }

      setPlayerBlockActionId(String(playerId));
      setPlayerBlockError(null);
      try {
        if (nextBlocked) {
          await blockCoachPlayer({ playerId });
        } else {
          await unblockCoachPlayer({ playerId });
        }
        setBlockedPlayerIds((current) => {
          const next = new Set(current);
          if (nextBlocked) {
            next.add(String(playerId));
          } else {
            next.delete(String(playerId));
          }
          return next;
        });
      } catch (error) {
        console.error('Failed to update player block', error);
        const message = error instanceof Error ? error.message : 'Unable to update this player block.';
        setPlayerBlockError(message);
        window.alert(message);
      } finally {
        setPlayerBlockActionId(null);
      }
    },
    []
  );

  // Derive Google Calendar connection state ONCE for the header sync pill.
  // Only a definitive answer flips it: the status endpoint saying connected or not, or
  // Google asking to reconnect. A transient failure (network/5xx) or an unknown answer
  // keeps the optimistic state so a blip never nags a genuinely-synced coach.
  // null = unknown ⇒ treated as synced (optimistic).
  const { getConnectionStatus } = useGoogleCalendarSync();
  const [calendarConnected, setCalendarConnected] = useState(null);
  const calendarConnectionCheckedRef = useRef(false);

  useEffect(() => {
    const token = user?.session?.access_token;
    if (!isAuthenticated || !isProfileComplete || !token) {
      return undefined;
    }
    if (calendarConnectionCheckedRef.current) {
      return undefined;
    }
    calendarConnectionCheckedRef.current = true;

    let cancelled = false;

    (async () => {
      try {
        const connected = await getConnectionStatus({ token });
        if (!cancelled && connected !== null) {
          setCalendarConnected(connected);
        }
      } catch (error) {
        const code = error?.code || error?.data?.code;
        if (!cancelled && (code === 'google_reconnect_required' || code === 'google_not_connected')) {
          setCalendarConnected(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isProfileComplete, user?.session?.access_token, getConnectionStatus]);

  const handleCalendarRangeChange = useCallback((range) => {
    if (!range) {
      setVisibleCalendarDates([]);
      return;
    }

    if (Array.isArray(range)) {
      setVisibleCalendarDates(range);
      return;
    }

    if (range instanceof Date) {
      setVisibleCalendarDates([range]);
      return;
    }

    if (range?.start && range?.end) {
      const dates = [];
      const start = new Date(range.start);
      const end = new Date(range.end);

      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        setVisibleCalendarDates([]);
        return;
      }

      const cursor = new Date(start);
      cursor.setHours(0, 0, 0, 0);
      const endCursor = new Date(end);
      endCursor.setHours(0, 0, 0, 0);

      while (cursor <= endCursor) {
        dates.push(new Date(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }

      setVisibleCalendarDates(dates);
      return;
    }

    setVisibleCalendarDates([]);
  }, []);

  const fetchPackages = useCallback(
    async ({ force = false } = {}) => {
      if (!isAuthenticated) {
        return;
      }

      if (packagesLoading && !force) {
        return;
      }

      setPackagesLoading(true);
      setPackagesError(null);

      try {
        const response = await listCoachPackages();

        if (!response) {
          throw new Error('Your session has expired. Please sign in again.');
        }

        if (!response.ok) {
          let message = 'Failed to load packages. Please try again.';
          try {
            const errorBody = await response.json();
            message =
              errorBody?.message ||
              errorBody?.error ||
              errorBody?.errors?.[0] ||
              message;
          } catch {
            // Ignore JSON parse errors.
          }

          throw new Error(message);
        }

        const payload = await response.json().catch(() => null);
        const packages = resolvePackagesFromPayload(payload);

        setProfileData((previousProfile) => ({
          ...previousProfile,
          packages
        }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load packages.';
        setPackagesError(message);
        console.error('Failed to fetch packages', error);
      } finally {
        packagesFetchedRef.current = true;
        setPackagesLoading(false);
      }
    },
    [isAuthenticated, packagesLoading, setProfileData, resolvePackagesFromPayload, packagesFetchedRef]
  );

  const refreshPackages = useCallback(() => fetchPackages({ force: true }), [fetchPackages]);

  const normalizeLocations = useCallback((payload) => {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (payload && Array.isArray(payload.locations)) {
      return payload.locations;
    }

    if (payload && Array.isArray(payload.data)) {
      return payload.data;
    }

    if (payload && Array.isArray(payload.result)) {
      return payload.result;
    }

    return [];
  }, []);

  const fetchLocations = useCallback(async () => {
    if (!isAuthenticated) {
      return;
    }

    setLocationsLoading(true);
    setLocationsError(null);

    try {
      const response = await getCoachLocations(user?.session?.access_token);

      if (!response) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      if (!response.ok) {
        let message = 'Failed to load locations. Please try again.';
        try {
          const errorBody = await response.json();
          message =
            errorBody?.message ||
            errorBody?.error ||
            errorBody?.errors?.[0] ||
            message;
        } catch {
          // Ignore JSON parse errors.
        }
        throw new Error(message);
      }

      const payload = await response.json().catch(() => null);
      setCoachLocations(normalizeLocations(payload));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load locations.';
      setLocationsError(message);
    } finally {
      setLocationsLoading(false);
    }
  }, [isAuthenticated, normalizeLocations, user?.session?.access_token]);

  const refreshLocations = useCallback(() => fetchLocations(), [fetchLocations]);

  useEffect(() => {
    if (!isAuthenticated || dashboardTab !== 'packages') {
      return;
    }

    if (!packagesFetchedRef.current) {
      fetchPackages();
    }
  }, [dashboardTab, fetchPackages, isAuthenticated, packagesFetchedRef]);

  useEffect(() => {
    if (dashboardTab !== 'packages') {
      packagesFetchedRef.current = false;
    }
  }, [dashboardTab, packagesFetchedRef]);

  const handleAddPlaceLocation = useCallback(
    async ({ name, address, latitude, longitude }) => {
      if (!name || latitude === null || longitude === null || !isAuthenticated) {
        return { error: 'A valid place selection is required.' };
      }

      try {
        const locationLabel = [name, address].filter(Boolean).join(' ').trim();
        const response = await addCoachCustomLocation({
          coachAccessToken: user?.session?.access_token,
          location: locationLabel || name,
          latitude,
          longitude
        });

        if (!response?.ok) {
          const errorBody = await response?.json().catch(() => null);
          throw new Error(errorBody?.message || errorBody?.error || 'Failed to add location.');
        }

        await fetchLocations();
        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to add location.';
        return { error: message };
      }
    },
    [fetchLocations, isAuthenticated, user?.session?.access_token]
  );

  const handleDeleteLocation = useCallback(
    async (locationId) => {
      if (!locationId || !isAuthenticated) {
        return { error: 'A location id is required.' };
      }

      try {
        const response = await deleteCoachLocation({
          coachAccessToken: user?.session?.access_token,
          location_id: locationId
        });

        if (!response?.ok) {
          const errorBody = await response?.json().catch(() => null);
          throw new Error(errorBody?.message || errorBody?.error || 'Failed to delete location.');
        }

        await fetchLocations();
        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to delete location.';
        return { error: message };
      }
    },
    [fetchLocations, isAuthenticated, user?.session?.access_token]
  );

  useEffect(() => {
    if (!isAuthenticated || (dashboardTab !== 'locations' && dashboardTab !== 'calendar')) {
      return;
    }

    fetchLocations();
  }, [dashboardTab, fetchLocations, isAuthenticated]);

  const recurringAvailability = useMemo(() => {
    if (!scheduleAvailability?.weekly || Object.keys(scheduleAvailability.weekly).length === 0) {
      return profileData.availability;
    }
    return scheduleAvailability.weekly;
  }, [scheduleAvailability, profileData.availability]);

  const recurringAvailabilityLocations = useMemo(() => {
    if (!scheduleAvailability?.weeklyLocations || Object.keys(scheduleAvailability.weeklyLocations).length === 0) {
      return profileData.availabilityLocations;
    }
    return scheduleAvailability.weeklyLocations;
  }, [scheduleAvailability, profileData.availabilityLocations]);

  const remoteAdHocAvailability = useMemo(() => {
    if (!scheduleAvailability?.adHoc) {
      return {};
    }

    return scheduleAvailability.adHoc.reduce((acc, slot) => {
      const dateKey = slot?.date;
      const startKey = slot?.start || slot?.startTime;
      if (!dateKey || !startKey) {
        return acc;
      }

      const endTime = slot.end || slot.endTime || slot.finish;
      const location = slot.location || slot.court || '';

      if (!acc[dateKey]) {
        acc[dateKey] = {};
      }

      acc[dateKey][startKey] = {
        type: slot.type || 'ad-hoc',
        location,
        endTime
      };
      return acc;
    }, {});
  }, [scheduleAvailability]);

  const combinedAdHocAvailability = useMemo(() => {
    const merged = { ...remoteAdHocAvailability };
    Object.entries(adHocAvailability).forEach(([date, slots]) => {
      merged[date] = {
        ...(merged[date] || {}),
        ...slots
      };
    });
    return merged;
  }, [remoteAdHocAvailability, adHocAvailability]);

  const handleCancelLesson = () => setShowCancelConfirmation(true);

  const confirmCancelLesson = async () => {
    if (!selectedLessonDetail?.id) {
      setShowCancelConfirmation(false);
      setShowLessonDetailModal(false);
      setSelectedLessonDetail(null);
      return;
    }

    try {
      const response = await updateCoachLessons(
        user?.session?.access_token,
        selectedLessonDetail.id,
        { status: 'CANCELLED' }
      );

      await refreshSchedule();

      if (response?.status === 200) {
        window.alert('The lesson cancelled successfully!!');
      } else {
        window.alert('Something went wrong!!');
      }
    } catch (error) {
      console.error('Failed to cancel lesson', error);
      window.alert('Something went wrong!!');
    } finally {
      setShowCancelConfirmation(false);
      setShowLessonDetailModal(false);
      setSelectedLessonDetail(null);
    }
  };

  const handleEditLesson = () => {
    if (!selectedLessonDetail) {
      return;
    }

    const existingGroupIds = Array.isArray(selectedLessonDetail.group_ids)
      ? selectedLessonDetail.group_ids
      : Array.isArray(selectedLessonDetail.groupIds)
        ? selectedLessonDetail.groupIds
        : [];

    const existingPlayerIds = existingLessonPlayerIds(selectedLessonDetail);

    setIsEditingLesson(true);
    setLessonEditData({
      ...selectedLessonDetail,
      groupIds: existingGroupIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0),
      playerIds: existingPlayerIds
    });
  };

  const handleCancelEdit = () => {
    setIsEditingLesson(false);
    setLessonEditData(null);
  };

  const handleSaveLesson = async () => {
    if (!lessonEditData?.id) {
      handleCancelEdit();
      return;
    }

    try {
      const savePayload = buildLessonUpdatePayload(lessonEditData);
      const updatedLesson = await persistLesson(lessonEditData.id, savePayload);
      setSelectedLessonDetail((previousLesson) =>
        mergeSavedLessonDetail(previousLesson, lessonEditData, savePayload, updatedLesson)
      );
      setIsEditingLesson(false);
    } catch (error) {
      console.error('Failed to save lesson', error);
    }
  };

  const handleRemoveLessonParticipant = async (participant) => {
    const lessonId = selectedLessonDetail?.id;
    const playerId = Number(participant?.playerId ?? participant?.player_id);

    if (!lessonId || !Number.isFinite(playerId) || playerId <= 0) {
      return;
    }

    const playerName = participant?.name || 'this player';
    const confirmed = window.confirm(`Remove ${playerName} from this group lesson?`);
    if (!confirmed) {
      return;
    }

    try {
      await persistLesson(lessonId, {
        playerObj: {
          player_id: playerId,
          status: participant?.rawStatus ?? participant?.status
        }
      });

      setSelectedLessonDetail((previousLesson) => {
        if (!previousLesson) {
          return previousLesson;
        }

        const removeFromList = (players = []) =>
          players.filter((player) => Number(player?.player_id ?? player?.playerId ?? player?.id) !== playerId);

        return {
          ...previousLesson,
          group_players: Array.isArray(previousLesson.group_players)
            ? removeFromList(previousLesson.group_players)
            : previousLesson.group_players,
          groupPlayers: Array.isArray(previousLesson.groupPlayers)
            ? removeFromList(previousLesson.groupPlayers)
            : previousLesson.groupPlayers
        };
      });

      await refreshSchedule();
    } catch (error) {
      console.error('Failed to remove lesson participant', error);
      window.alert('Unable to remove this player from the lesson.');
    }
  };

  const handleAddCompedGroupPlayer = async (playerId) => {
    const lessonId = selectedLessonDetail?.id ?? selectedLessonDetail?.lesson_id ?? selectedLessonDetail?.lessonId;
    if (!lessonId || !playerId) {
      throw new Error('Select a player before adding them to this lesson.');
    }

    await lessonDetailSelectionControllerRef.current.addCompedPlayer({
      coachAccessToken: user?.session?.access_token,
      lessonId,
      playerId,
      refreshSchedule
    });
  };

  const {
    onRemoveWaitlistPlayer: handleRemoveLessonWaitlistPlayer,
    onPromoteWaitlistPlayer: handlePromoteLessonWaitlistPlayer
  } = createCoachLessonWaitlistCallbacks({
    controller: lessonDetailSelectionControllerRef.current,
    selectedLesson: selectedLessonDetail,
    coachAccessToken: user?.session?.access_token,
    confirmRemoval: (message) => window.confirm(message),
    refreshSchedule
  });


  const handleLessonSelect = (lesson) => {
    setCompedPlayerSearchQuery('');
    setIsEditingLesson(false);
    setLessonEditData(null);
    setShowLessonDetailModal(true);

    lessonDetailSelectionControllerRef.current.select(lesson).catch((error) => {
      console.error('Failed to load lesson detail', error);
    });
  };

  const handleStudentSelect = (student) => {
    const normalizedStudent = normalizeStudentForDetail(student);

    if (!normalizedStudent.playerId) {
      return;
    }

    setSelectedStudent(normalizedStudent);
    setShowStudentDetailModal(true);
    setStudentLessons([]);
    setStudentLessonsPage(1);
    setStudentLessonsHasMore(true);
    fetchStudentPreviousLessons({ playerId: normalizedStudent.playerId, page: 1, replace: true });
  };

  const handleAvailabilitySlotSelect = (availability) => {
    if (availability) {
      handleCreateLessonFromAvailability(availability);
      return;
    }

    setSelectedLessonDetail(availability);
    setIsEditingLesson(false);
    setLessonEditData(null);
    setShowLessonDetailModal(true);
  };

  const parseDateTime = (date, time) => {
    if (!date || !time) {
      return null;
    }
    const [hour, minute] = String(time).split(':').map(Number);
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    parsed.setHours(hour || 0, minute || 0, 0, 0);
    return parsed;
  };

  const handleCreateLessonFromAvailability = (availability) => {
    const start = parseDateTime(availability?.date, availability?.start);
    const end = parseDateTime(availability?.date, availability?.end);
    setLessonDraft({
      start,
      end,
      location_id: availability?.location_id ?? null,
      court: availability?.court ?? null,
      lessontype_id: 1,
      playerIds: [],
      groupIds: [],
      invitees: [],
      metadata: {
        title: '',
        level: 'All',
        duration: start && end ? String(Math.max(0, Math.round((end - start) / 60000))) : '',
        description: '',
        recurrence: {
          frequency: '',
          count: ''
        }
      },
      price_per_person: '',
      player_limit: '',
      is_public: true
    });
    setShowLessonDetailModal(false);
    setShowCreateLessonModal(true);
  };

  const handleCreateLessonOpen = () => {
    const defaultLocation = resolveDefaultLocation();
    setLessonDraft({
      start: null,
      end: null,
      location_id: defaultLocation.location_id ?? null,
      court: null,
      lessontype_id: 1,
      playerIds: [],
      groupIds: [],
      invitees: [],
      metadata: {
        title: '',
        level: 'All',
        duration: '',
        description: '',
        recurrence: {
          frequency: '',
          count: ''
        }
      },
      price_per_person: '',
      player_limit: '',
      is_public: true
    });
    setShowLessonDetailModal(false);
    setShowCreateLessonModal(true);
  };

  const handleCloseStudentDetail = () => {
    setShowStudentDetailModal(false);
    setSelectedStudent(null);
    setStudentLessonsError(null);
    setRosterDecisionError(null);

    if (isPlayerDetailRoute) {
      navigate('/dashboard', { replace: true });
    }
  };

  // The roster request text and email link straight here, so the coach can answer it
  // without hunting for the request in Notifications.
  const handleStudentRosterDecision = async (status) => {
    const playerId = selectedStudent?.playerId;
    if (!playerId || rosterDecisionPending) {
      return;
    }

    setRosterDecisionPending(status);
    setRosterDecisionError(null);
    try {
      await updateCoachPlayer({ playerId, status });
      setSelectedStudent((previous) =>
        previous && String(previous.playerId) === String(playerId)
          ? normalizeStudentForDetail({ ...previous, status: status === 'CONFIRMED' ? 1 : 2 })
          : previous
      );
      refreshStudents?.();
    } catch (error) {
      console.error('Failed to update roster status', error);
      setRosterDecisionError(
        status === 'CONFIRMED' ? 'Could not accept this request. Please try again.' : 'Could not decline this request. Please try again.'
      );
    } finally {
      setRosterDecisionPending(null);
    }
  };

  const handleLoadMoreStudentLessons = () => {
    if (!selectedStudent?.playerId || studentLessonsLoadingMore || !studentLessonsHasMore) {
      return;
    }

    const nextPage = studentLessonsPage + 1;
    setStudentLessonsPage(nextPage);
    fetchStudentPreviousLessons({ playerId: selectedStudent.playerId, page: nextPage });
  };

  const handleEmptySlotSelect = ({ date, start, location }) => {
    const defaultLocation = resolveDefaultLocation();
    setAdHocSlot({
      date,
      start,
      end: addMinutesToTime(start, 60),
      location: location || defaultLocation.location,
      location_id: defaultLocation.location_id
    });
    setShowAddLessonModal(true);
  };

  const handleAddAvailabilityOpen = () => {
    const today = new Date().toISOString().split('T')[0];
    const defaultLocation = resolveDefaultLocation();
    setAdHocSlot({
      date: today,
      start: '09:00',
      end: '10:00',
      location: defaultLocation.location,
      location_id: defaultLocation.location_id
    });
    setShowAddLessonModal(true);
  };

  const handleAddAdHocAvailability = async () => {
    if (adHocSlot.date && adHocSlot.start && adHocSlot.end && adHocSlot.location) {
      const payload = {
        type: 'ad-hoc',
        date: adHocSlot.date,
        start: adHocSlot.start,
        end: adHocSlot.end,
        location: adHocSlot.location,
        location_id: adHocSlot.location_id
      };

      try {
        const createdSlot = await addAvailabilitySlot(payload);
        const resolvedEndTime = createdSlot?.end || createdSlot?.endTime || adHocSlot.end;
        setAdHocAvailability((prev) => ({
          ...prev,
          [adHocSlot.date]: {
            ...(prev[adHocSlot.date] || {}),
            [adHocSlot.start]: {
              type: createdSlot?.type || 'ad-hoc',
              location: createdSlot?.location || adHocSlot.location,
              endTime: resolvedEndTime
            }
          }
        }));
        setShowAddLessonModal(false);
        setAdHocSlot({
          date: '',
          start: '09:00',
          end: '10:00',
          location: '',
          location_id: null
        });
      } catch (error) {
        console.error('Failed to add availability slot', error);
      }
    }
  };

  const mapGroupApiError = (error, fallback) => {
    const status = Number(error?.status);
    if (status === 400) return 'Please check your group details and try again.';
    if (status === 404) return 'Group not found. Refresh and try again.';
    if (status === 409) return 'A group with this name already exists.';
    if (status >= 500) return 'Server error while saving group. Please try again.';
    return error instanceof Error ? error.message : fallback;
  };

  const refreshGroups = useCallback(async () => {
    if (!isAuthenticated) return;
    setGroupsLoading(true);
    setGroupsError(null);
    try {
      const payload = await getCoachPlayerGroups();
      const resolved = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.groups)
          ? payload.groups
          : Array.isArray(payload?.data)
            ? payload.data
            : [];
      setCoachGroups(resolved);
    } catch (error) {
      setGroupsError(error instanceof Error ? error.message : 'Failed to load groups.');
    } finally {
      setGroupsLoading(false);
    }
  }, [isAuthenticated]);

  const handleCreateGroup = async (groupPayload, onDone) => {
    setGroupsSaving(true);
    setGroupsActionError(null);
    try {
      await createCoachPlayerGroup(groupPayload);
      await refreshGroups();
      onDone?.();
    } catch (error) {
      setGroupsActionError(mapGroupApiError(error, 'Failed to create group.'));
    } finally {
      setGroupsSaving(false);
    }
  };

  const handleUpdateGroup = async (groupId, groupPayload, onDone) => {
    setGroupsSaving(true);
    setGroupsActionError(null);
    try {
      await updateCoachPlayerGroup(groupId, groupPayload);
      await refreshGroups();
      onDone?.();
    } catch (error) {
      setGroupsActionError(mapGroupApiError(error, 'Failed to update group.'));
    } finally {
      setGroupsSaving(false);
    }
  };


  const handleViewGroup = async (group) => {
    if (!group?.id) return group;

    try {
      const payload = await getCoachPlayerGroupById(group.id);
      const resolved = payload?.group || payload?.data || payload;
      return resolved && typeof resolved === 'object' ? { ...group, ...resolved } : group;
    } catch (_error) {
      return group;
    }
  };

  const handleDeleteGroup = async (group, onDone) => {
    const confirmed = window.confirm(`Delete group "${group?.name || 'this group'}"?`);
    if (!confirmed) return;
    setGroupsSaving(true);
    setGroupsActionError(null);
    try {
      await deleteCoachPlayerGroup(group?.id);
      await refreshGroups();
      onDone?.();
    } catch (error) {
      setGroupsActionError(mapGroupApiError(error, 'Failed to delete group.'));
    } finally {
      setGroupsSaving(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      refreshGroups();
    }
  }, [isAuthenticated, refreshGroups]);

  const handleCreateLessonSubmit = async (form) => {
    if (!form?.start || !form?.end) {
      setLessonSubmitError('Start and end time are required.');
      return;
    }

    const startMoment = new Date(form.start);
    const endMoment = new Date(form.end);
    if (Number.isNaN(startMoment.getTime()) || Number.isNaN(endMoment.getTime())) {
      setLessonSubmitError('Invalid date/time values.');
      return;
    }

    const durationMin = parseInt(form.metadata?.duration, 10);
    let resolvedEnd = endMoment;
    if (Number(form.lessontype_id) === 3 && Number.isFinite(durationMin) && durationMin > 0) {
      resolvedEnd = new Date(startMoment.getTime() + durationMin * 60000);
    }

    const formatLocalIso = (date) => {
      const pad = (value) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
    };

    const courtValue = form.court === '' || form.court === undefined || form.court === null
      ? null
      : Number.isFinite(Number(form.court))
        ? Number(form.court)
        : null;

    const recurrence = form.metadata?.recurrence || { frequency: 'NONE', count: '' };
    const selectedPlayerIds = Array.isArray(form.playerIds)
      ? form.playerIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0)
      : [];
    const selectedGroupIds = Array.isArray(form.groupIds)
      ? form.groupIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
      : [];

    const invitees = Array.isArray(form.invitees)
      ? form.invitees
          .map((invitee) => {
            const fullName = String(invitee?.full_name || '').trim();
            const phone = String(invitee?.phone || '').trim();
            const email = String(invitee?.email || '').trim();

            if (!fullName || (!phone && !email)) {
              return null;
            }

            return phone ? { full_name: fullName, phone } : { full_name: fullName, email };
          })
          .filter(Boolean)
      : [];

    const selectedPlayersForSummary = resolvedStudents.filter((player) =>
      selectedPlayerIds.includes(Number(player.playerId ?? player.id ?? player.user_id))
    );

    const resolveLocationLabel = () => {
      if (form.location && String(form.location).trim()) {
        return String(form.location).trim();
      }

      const locationPool = coachLocations.length > 0 ? coachLocations : profileData.home_courts;
      const matched = (Array.isArray(locationPool) ? locationPool : []).find((location) => {
        if (location && typeof location === 'object') {
          const id = location.location_id ?? location.locationId ?? location.id ?? location.value;
          return String(id ?? '') === String(form.location_id ?? '');
        }
        return false;
      });

      if (matched && typeof matched === 'object') {
        return matched.location || matched.name || matched.label || matched.address || '';
      }

      return '';
    };

    const payload = {
      start_date_time: new Date(`${formatLocalIso(startMoment)}Z`).toISOString(),
      end_date_time: new Date(`${formatLocalIso(resolvedEnd)}Z`).toISOString(),
      start_date_time_tz: startMoment.toISOString(),
      end_date_time_tz: resolvedEnd.toISOString(),
      location_id: form.location_id,
      court: courtValue,
      status: 'PENDING',
      lessontype_id: Number(form.lessontype_id),
      group_ids: selectedGroupIds,
      recurrence: {
        frequency: recurrence.frequency || 'NONE',
        count: recurrence.count ?? ''
      },
      metadata: {
        title: form.metadata?.title || '',
        level: form.metadata?.level || 'All',
        description: form.metadata?.description || '',
        duration: String(Math.round((resolvedEnd - startMoment) / 60000)),
        recurrence
      }
    };

    if (payload.lessontype_id === 1) {
      const validation = validatePrivateLessonSelection({
        playerIds: selectedPlayerIds,
        groupIds: selectedGroupIds,
        groups: coachGroups,
        invitees
      });

      if (!validation.isValid) {
        setLessonSubmitError('Private lesson must resolve to exactly one player across selected groups, manual players, and invitees.');
        return;
      }

      const resolvedPlayerIds = getUniqueSelectedPlayerIds({
        playerIds: selectedPlayerIds,
        groupIds: selectedGroupIds,
        groups: coachGroups
      });

      if (resolvedPlayerIds.length === 1) {
        payload.player_id = Number(resolvedPlayerIds[0]);
      } else {
        payload.player = invitees[0];
      }
      delete payload.recurrence;
    } else if (payload.lessontype_id === 2) {
      const dedupedSelectedPlayers = getUniqueSelectedPlayerIds({
        playerIds: selectedPlayerIds,
        groupIds: selectedGroupIds,
        groups: coachGroups
      });
      const semiPrivatePlayers = [
        ...dedupedSelectedPlayers.map((id) => ({ player_id: Number(id) })),
        ...invitees
      ];

      if (semiPrivatePlayers.length === 0) {
        setLessonSubmitError('Add at least one player for a semi-private lesson.');
        return;
      }
      if (!form.price_per_person) {
        setLessonSubmitError('Enter a price per person for a semi-private lesson.');
        return;
      }
      payload.player_ids_arr = semiPrivatePlayers;
      payload.price_per_person = Number(form.price_per_person);
      delete payload.recurrence;
    } else if (payload.lessontype_id === 3) {
      if (!form.price_per_person) {
        setLessonSubmitError('Enter a price per person for open group lessons.');
        return;
      }
      if (!form.player_limit) {
        setLessonSubmitError('Enter a player limit for open group lessons.');
        return;
      }
      if (recurrence?.frequency) {
        payload.recurrence = recurrence;
      }
      payload.price_per_person = Number(form.price_per_person);
      payload.player_limit = Number(form.player_limit);
      payload.is_public = form.is_public !== false;
      const dedupedSelectedPlayers = getUniqueSelectedPlayerIds({
        playerIds: selectedPlayerIds,
        groupIds: selectedGroupIds,
        groups: coachGroups
      });
      if (dedupedSelectedPlayers.length > 0 || invitees.length > 0) {
        payload.player_ids_arr = [
          ...dedupedSelectedPlayers.map((id) => ({ player_id: Number(id) })),
          ...invitees
        ];
      }
    }

    setLessonSubmitError(null);
    setLessonSubmitLoading(true);
    try {
      const response = await scheduleCoachLesson({
        coachAccessToken: user?.session?.access_token,
        lessonData: payload
      });

      if (!response?.ok) {
        const errorBody = await response?.json().catch(() => null);
        throw new Error(errorBody?.message || errorBody?.error || 'Failed to create lesson.');
      }

      const successBody = await response?.json().catch(() => null);

      await refreshSchedule();

      const primaryExistingPlayer = selectedPlayersForSummary[0];
      const primaryInvitee = invitees[0];
      const playerName = primaryExistingPlayer?.full_name || primaryExistingPlayer?.name || primaryInvitee?.full_name || 'Player';
      const playerFirstName = playerName.split(' ')[0] || playerName;
      const lessonTypeId = Number(payload.lessontype_id);
      const priceLabel = lessonTypeId === 1
        ? `$${Math.round(Number(profileData.hourly_rate ?? profileData.price_private ?? 0) || 0)}`
        : form.price_per_person
          ? `$${form.price_per_person} per person`
          : '$0';
      const coachName = String(
        profileData.name
          || profileData.full_name
          || profileData.first_name
          || user?.user_metadata?.full_name
          || user?.user_metadata?.name
          || user?.session?.user?.user_metadata?.full_name
          || ''
      ).trim();
      const claimLink = successBody?.claimLink || successBody?.claim_link || successBody?.link || successBody?.url || '';
      const resolvedLocation = resolveLocationLabel()
        || successBody?.location
        || successBody?.data?.location
        || 'TBD location';

      setLessonCreatedSuccess({
        lessonId: successBody?.lesson?.id || successBody?.data?.id || successBody?.id || null,
        start: startMoment,
        location: resolvedLocation,
        lessonTypeId,
        priceLabel,
        playerName,
        playerFirstName,
        playerPhone: primaryInvitee?.phone || '',
        coachName: coachName || 'Coach',
        claimLink,
        inviteMethod: primaryInvitee?.phone ? 'sms' : 'app'
      });

      setShowCreateLessonModal(false);
      setLessonDraft(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create lesson.';
      setLessonSubmitError(message);
    } finally {
      setLessonSubmitLoading(false);
    }
  };

  const resolveDefaultLocation = useCallback(() => {
    if (coachLocations.length === 0) {
      return {
        location: profileData.home_courts[0] || '',
        location_id: null
      };
    }

    const first = coachLocations[0] || {};
    const location = first.location || first.name || first.address || '';
    const locationId = first.location_id ?? first.locationId ?? null;

    return {
      location,
      location_id: locationId
    };
  }, [coachLocations, profileData.home_courts]);

  const handlePackageCreated = (newPackage) => {
    if (!newPackage) {
      return;
    }

    setProfileData((previousProfile) => {
      const previousPackages = Array.isArray(previousProfile.packages)
        ? previousProfile.packages
        : [];

      const filteredPackages = previousPackages.filter(
        (existingPackage) => existingPackage?.id !== newPackage.id
      );

      return {
        ...previousProfile,
        packages: [newPackage, ...filteredPackages]
      };
    });
    setPackagesError(null);
    packagesFetchedRef.current = true;
  };

  const handlePackageUpdated = useCallback((updatedPackage, packageId, fallbackChanges = {}) => {
    setProfileData((previousProfile) => {
      const previousPackages = Array.isArray(previousProfile.packages)
        ? previousProfile.packages
        : [];

      return {
        ...previousProfile,
        packages: previousPackages.map((existingPackage) => {
          const existingId = existingPackage?.id ?? existingPackage?.package_id;

          if (String(existingId) !== String(packageId)) {
            return existingPackage;
          }

          if (updatedPackage && typeof updatedPackage === 'object') {
            return {
              ...existingPackage,
              ...updatedPackage
            };
          }

          return {
            ...existingPackage,
            ...fallbackChanges
          };
        })
      };
    });

    setPackagesError(null);
    packagesFetchedRef.current = true;
  }, []);

  const handlePackageArchiveToggle = useCallback(async (packageId, isActive) => {
    try {
      const response = await updateCoachPackage(packageId, { isActive });

      if (!response) {
        return { ok: false, error: 'Your session has expired. Please sign in again.' };
      }

      if (!response.ok) {
        let message = 'Failed to update package. Please try again.';

        try {
          const errorBody = await response.json();
          message = getApiErrorMessage(errorBody, message);
        } catch {
          // Ignore JSON parse errors.
        }

        return { ok: false, error: message };
      }

      const payload = await response.json().catch(() => null);
      const updatedPackage = resolvePackageFromPayload(payload);

      handlePackageUpdated(updatedPackage, packageId, { is_active: isActive, isActive });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to update package.'
      };
    }
  }, [handlePackageUpdated]);

  const handlePackageDelete = useCallback(async (packageId) => {
    try {
      const response = await deleteCoachPackage(packageId);

      if (!response) {
        return { ok: false, error: 'Your session has expired. Please sign in again.' };
      }

      if (!response.ok) {
        let message = 'Failed to delete package. Please try again.';

        try {
          const errorBody = await response.json();
          message = getApiErrorMessage(errorBody, message);
        } catch {
          // Ignore JSON parse errors.
        }

        return { ok: false, error: message };
      }

      setProfileData((previousProfile) => {
        const previousPackages = Array.isArray(previousProfile.packages)
          ? previousProfile.packages
          : [];

        return {
          ...previousProfile,
          packages: previousPackages.filter((existingPackage) => {
            const existingId = existingPackage?.id ?? existingPackage?.package_id;
            return String(existingId) !== String(packageId);
          })
        };
      });

      setPackagesError(null);
      packagesFetchedRef.current = true;
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to delete package.'
      };
    }
  }, []);

  const handlePackageModalClose = useCallback(() => {
    setShowCreatePackageModal(false);
    setSelectedPackageForEdit(null);
  }, []);

  const handleOnboardingComplete = async (data) => {
    try {
      const result = await saveProfile(data);
      await refreshProfile();
      const resolvedProfile = result?.profile ? { ...result.profile } : { ...profileData, ...data };
      setProfileData(resolvedProfile);
      setIsProfileComplete(Boolean(result?.isComplete ?? true));
      setIsEditingProfile(false);
      setOnboardingInitialStep(0);
      return { data: resolvedProfile };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save profile';
      return { error: message };
    }
  };

  const handleEditProfile = () => {
    setOnboardingInitialStep(0);
    setIsEditingProfile(true);
    setIsProfileComplete(false);
  };

  const handleRequestAvailabilityOnboarding = (day = '') => {
    setOnboardingAvailabilityDay(day);
    setOnboardingInitialStep(8);
    setIsEditingProfile(true);
    setIsProfileComplete(false);
  };

  const handleCloseLessonDetail = () => {
    setShowLessonDetailModal(false);
    setCompedPlayerSearchQuery('');
    setIsEditingLesson(false);
    setLessonEditData(null);

    if (isLessonDetailRoute) {
      navigate('/dashboard', { replace: true });
    }
  };

  const selectedLessonStatus = useMemo(() => {
    const value = selectedLessonDetail?.status ?? selectedLessonDetail?.lessonStatus ?? selectedLessonDetail?.lesson_status;

    if (value === 0 || value === '0') {
      return 'pending';
    }

    if (value === 1 || value === '1') {
      return 'confirmed';
    }

    if (value === 2 || value === '2') {
      return 'cancelled';
    }

    if (value === null || value === undefined || value === '') {
      return 'confirmed';
    }

    const normalized = String(value).toLowerCase();
    if (normalized.includes('pending') || normalized.includes('request') || normalized.includes('await')) {
      return 'pending';
    }
    if (normalized.includes('cancel')) {
      return 'cancelled';
    }

    return 'confirmed';
  }, [selectedLessonDetail]);

  const isCoachCreatedSelectedLesson = useMemo(() => {
    if (!selectedLessonDetail) {
      return false;
    }

    const resolveNumericId = (...values) => {
      for (const value of values) {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
      return null;
    };

    const createdById = resolveNumericId(
      selectedLessonDetail.created_by,
      selectedLessonDetail.createdBy,
      selectedLessonDetail.created_by_id,
      selectedLessonDetail.createdById,
      selectedLessonDetail.metadata?.created_by,
      selectedLessonDetail.metadata?.createdBy
    );

    const coachId = resolveNumericId(
      selectedLessonDetail.coach_id,
      selectedLessonDetail.coachId,
      selectedLessonDetail.coach?.id,
      selectedLessonDetail.metadata?.coach_id,
      selectedLessonDetail.metadata?.coachId
    );

    return Number.isFinite(createdById) && Number.isFinite(coachId) && createdById === coachId;
  }, [selectedLessonDetail]);

  const shouldUseDeclineFlowForSelectedLesson =
    selectedLessonStatus === 'pending' && !isCoachCreatedSelectedLesson;

  const openLessonConfirmedSheet = useCallback((lessonDetail) => {
    if (!lessonDetail) {
      return;
    }

    setConfirmedLessonDetail(lessonDetail);
    setShowLessonConfirmedSheet(true);
  }, []);

  const handleAcceptRequest = async () => {
    if (!selectedLessonDetail?.id) {
      setShowLessonDetailModal(false);
      return;
    }

    if (selectedLessonStatus === 'confirmed') {
      setShowLessonDetailModal(false);
      return;
    }

    try {
      if (shouldUseDeclineFlowForSelectedLesson) {
        await updateCoachRequest({
          requestType: 'lesson_request',
          requestId: selectedLessonDetail.id,
          endpoint: selectedLessonDetail.actions?.confirm || selectedLessonDetail.actions?.endpoint,
          action: 'confirm'
        });
        await refreshSchedule();
        openLessonConfirmedSheet(selectedLessonDetail);
        return;
      }

      const response = await coachStripePaymentIntent({
        coachAccessToken: user?.session?.access_token,
        lessonId: selectedLessonDetail.id
      });

      if (response?.status === 200 || response?.status === 201) {
        await refreshSchedule();
        openLessonConfirmedSheet(selectedLessonDetail);
      } else {
        const errorBody = await response?.json?.().catch(() => null);
        window.alert(getLessonConfirmErrorMessage(errorBody, 'Unable to confirm lesson.'));
      }
    } catch (error) {
      console.error('Failed to accept lesson request', error);
      window.alert(getLessonConfirmErrorMessage(error?.body, error?.message || 'Unable to confirm lesson.'));
    } finally {
      setShowLessonDetailModal(false);
    }
  };

  const handleDeclineRequest = async () => {
    if (!selectedLessonDetail?.id) {
      setShowLessonDetailModal(false);
      return;
    }

    if (selectedLessonDetail.status === 'CANCELLED') {
      setShowLessonDetailModal(false);
      return;
    }

    try {
      const response = await updateCoachLessons(
        user?.session?.access_token,
        selectedLessonDetail.id,
        { status: 'CANCELLED' }
      );

      await refreshSchedule();

      if (response?.status === 200) {
        window.alert('The lesson cancelled successfully!!');
      } else {
        window.alert('Something went wrong!!');
      }
    } catch (error) {
      console.error('Failed to cancel lesson request', error);
      window.alert('Something went wrong!!');
    } finally {
      setShowLessonDetailModal(false);
    }
  };

  const resolvedStudents = useMemo(() => (
    Array.isArray(students) ? students : students?.students || []
  ), [students]);

  if (authInitialising) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-gray-600">
        Loading...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  if (!isEditingProfile && !profileFetched && profileLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-gray-600">
        Loading profile...
      </div>
    );
  }

  if (shouldShowOnboarding) {
    return (
      <OnboardingFlow
        initialData={profileData}
        initialStep={onboardingInitialStep}
        onComplete={handleOnboardingComplete}
        onRefreshProfile={refreshProfile}
        isMobile={isMobile}
        canonicalData={canonicalProfile}
        onboardingWarning={draftWarning}
        initialAvailabilityDay={onboardingAvailabilityDay}
      />
    );
  }

  return (
    <>
      {isSettingsRoute ? (
        <OnboardingFlow
          initialData={profileData}
          initialStep={isSettingsPaymentsRoute ? 6 : 0}
          onComplete={handleOnboardingComplete}
          onRefreshProfile={refreshProfile}
          isMobile={isMobile}
          isSettingsMode
          onBack={() => navigate('/dashboard')}
          onOpenGoogleCalendar={() => navigate('/google-calendar')}
          canonicalData={canonicalProfile}
          onboardingWarning={draftWarning}
        />
      ) : isGoogleCalendarRoute || isGoogleRedirectRoute ? (
        <GoogleCalendarSyncPage onBack={() => navigate('/settings')} />
      ) : isLessonRequestRoute ? (
        <NewPlayerRequestPage
          requestId={lessonRequestRouteId}
          onBack={() => navigate('/dashboard')}
          onAddAvailability={handleAddAvailabilityOpen}
          onEditWeeklyAvailability={() => handleRequestAvailabilityOnboarding()}
          availabilityEditorOpen={showAddLessonModal}
        />
      ) : isPrivateRequestRoute ? (
        <PrivateLessonRequestPage requestId={privateRequestRouteId} onBack={() => navigate('/dashboard')} />
      ) : isNotificationsRoute ? (
        <NotificationsPage
          onBack={() => navigate('/dashboard')}
          onOpenLesson={(lessonId) => navigate(`/dashboard/lesson/${encodeURIComponent(lessonId)}`)}
          onOpenPlayer={(playerId) => navigate(`/dashboard/players/${encodeURIComponent(playerId)}`)}
        />
      ) : isUpcomingLessonsRoute ? (
        <UpcomingLessonsPage onBack={() => navigate('/dashboard')} />
      ) : isTransactionsHistoryRoute ? (
        <EarningsHistoryPage mode="transactions" onBack={() => navigate('/dashboard')} />
      ) : isPayoutHistoryRoute ? (
        <EarningsHistoryPage mode="payouts" onBack={() => navigate('/dashboard')} />
      ) : revenueRouteMatch ? (
        <RevenuePage
          tab={revenueRouteMatch[1] ? 'purchases' : 'sales'}
          onTabChange={(tab) => navigate(tab === 'purchases' ? '/revenue/purchases' : '/revenue', { replace: true })}
          onBack={() => navigate('/dashboard')}
          onOpenInvoiceDetails={() => navigate('/settings/payments')}
          onOpenSale={(number) => navigate(`/revenue/sales/${encodeURIComponent(number)}`)}
          onOpenPurchase={(id) => navigate(`/revenue/purchases/${encodeURIComponent(id)}`)}
        />
      ) : saleInvoiceRouteMatch ? (
        <InvoicePage source="sale" id={decodeURIComponent(saleInvoiceRouteMatch[1])} onBack={() => navigate('/revenue')} />
      ) : purchaseInvoiceRouteMatch ? (
        <InvoicePage source="purchase" id={decodeURIComponent(purchaseInvoiceRouteMatch[1])} onBack={() => navigate('/revenue/purchases')} />
      ) : (
        <DashboardPage
          profile={profileData}
          isMobile={isMobile}
          calendarConnected={calendarConnected}
          onOpenGoogleCalendar={() => navigate('/google-calendar')}
          dashboardTab={isProShopRoute ? 'pro-shop' : dashboardTab}
          onDashboardTabChange={handleDashboardTabChange}
          proShopTab={proShopTab}
          proShopHref={proShopHref}
          onOpenProShop={openProShop}
          calendarView={calendarView}
          onCalendarViewChange={setCalendarView}
          currentDate={currentDate}
          onCurrentDateChange={setCurrentDate}
          onRangeChange={handleCalendarRangeChange}
          studentsData={students}
          studentsLoading={studentsLoading}
          studentsLoadingMore={studentsLoadingMore}
          studentsError={studentsError}
          onRefreshStudents={refreshStudents}
          studentsHasMore={studentsHasMore}
          onLoadMoreStudents={loadMoreStudents}
          studentsPage={studentsPage}
          studentsPerPage={studentsPerPage}
          lessonsData={lessons}
          upcomingLessonsData={upcomingLessons}
          availabilityData={scheduleAvailability}
          googleEvents={scheduleGoogleEvents}
          statsData={scheduleStats}
          scheduleLoading={scheduleLoading}
          scheduleError={scheduleError}
          onRefreshSchedule={refreshSchedule}
          mutationError={scheduleMutationError}
          mutationLoading={scheduleMutationLoading}
          onLessonSelect={handleLessonSelect}
          onLessonRequestConfirmed={openLessonConfirmedSheet}
          onAvailabilitySlotSelect={handleAvailabilitySlotSelect}
          onEmptySlotSelect={handleEmptySlotSelect}
          onOpenAddAvailability={handleAddAvailabilityOpen}
          onOpenCreateLesson={handleCreateLessonOpen}
          onOpenCreatePackage={() => {
            setSelectedPackageForEdit(null);
            setShowCreatePackageModal(true);
          }}
          onEditPackage={(lessonPackage) => {
            setSelectedPackageForEdit(lessonPackage);
            setShowCreatePackageModal(true);
          }}
          onViewPackagePurchases={(lessonPackage) => setSelectedPackageForPurchases(lessonPackage)}
          onRequestAvailabilityOnboarding={handleRequestAvailabilityOnboarding}
          onOpenSettings={() => navigate('/settings')}
          onOpenRevenue={() => navigate('/revenue')}
          onOpenNotifications={() => navigate('/notifications')}
          onOpenNewPlayerRequest={(requestId) => navigate(`/dashboard/requests/${encodeURIComponent(requestId)}`)}
          onOpenPrivateRequest={(requestId) => navigate(`/dashboard/private-requests/${encodeURIComponent(requestId)}`)}
          onOpenUpcomingLessons={() => navigate('/upcoming-lessons')}
          onOpenTransactionsHistory={() => navigate('/earnings/transactions')}
          onOpenPayoutHistory={() => navigate('/earnings/payouts')}
          onLogout={logout}
          studentSearchQuery={studentSearchQuery}
          onStudentSearchQueryChange={setStudentSearchQuery}
          onStudentSelect={handleStudentSelect}
          packagesLoading={packagesLoading}
          packagesError={packagesError}
          onRefreshPackages={refreshPackages}
          onTogglePackageActive={handlePackageArchiveToggle}
          onDeletePackage={handlePackageDelete}
          locationsData={coachLocations}
          locationsLoading={locationsLoading}
          locationsError={locationsError}
          onRefreshLocations={refreshLocations}
          onAddPlaceLocation={handleAddPlaceLocation}
          onDeleteLocation={handleDeleteLocation}
          groupsData={coachGroups}
          groupsLoading={groupsLoading}
          groupsError={groupsError}
          groupsActionError={groupsActionError}
          groupsSaving={groupsSaving}
          onRefreshGroups={refreshGroups}
          onCreateGroup={handleCreateGroup}
          onUpdateGroup={handleUpdateGroup}
          onDeleteGroup={handleDeleteGroup}
          onViewGroup={handleViewGroup}
          isPlayerBlocked={isPlayerBlocked}
          playerBlockActionId={playerBlockActionId}
          onTogglePlayerBlock={handleTogglePlayerBlock}
        />
      )}

      <StudentDetailModal
        isOpen={showStudentDetailModal}
        student={selectedStudent}
        lessons={studentLessons}
        loading={studentLessonsLoading}
        loadingMore={studentLessonsLoadingMore}
        error={studentLessonsError}
        hasMore={studentLessonsHasMore}
        onClose={handleCloseStudentDetail}
        onLoadMore={handleLoadMoreStudentLessons}
        isBlocked={selectedStudent?.playerId ? isPlayerBlocked(selectedStudent.playerId) : false}
        blockActionPending={selectedStudent?.playerId ? playerBlockActionId === String(selectedStudent.playerId) : false}
        blockError={playerBlockError}
        onToggleBlock={(nextBlocked) => handleTogglePlayerBlock(selectedStudent, nextBlocked)}
        rosterDecisionPending={rosterDecisionPending}
        rosterDecisionError={rosterDecisionError}
        onRosterDecision={handleStudentRosterDecision}
      />

      <LessonDetailModal
        isOpen={showLessonDetailModal && !!selectedLessonDetail}
        lesson={selectedLessonDetail}
        onClose={handleCloseLessonDetail}
        isEditing={isEditingLesson}
        onStartEdit={handleEditLesson}
        onCancelEdit={handleCancelEdit}
        onSaveEdit={handleSaveLesson}
        editData={lessonEditData || selectedLessonDetail}
        onEditChange={setLessonEditData}
        mutationLoading={scheduleMutationLoading}
        onCancelLesson={shouldUseDeclineFlowForSelectedLesson ? handleDeclineRequest : handleCancelLesson}
        students={isSelectedOpenGroupLesson ? compedRosterStudents : resolvedStudents}
        coachCourts={profileData.home_courts}
        coachHourlyRate={profileData.hourly_rate ?? profileData.price_private}
        formatDuration={formatDuration}
        onAcceptRequest={handleAcceptRequest}
        onDeclineRequest={handleDeclineRequest}
        onCreateLesson={handleCreateLessonFromAvailability}
        onRemoveParticipant={handleRemoveLessonParticipant}
        isPlayerBlocked={isPlayerBlocked}
        playerBlockActionId={playerBlockActionId}
        onTogglePlayerBlock={handleTogglePlayerBlock}
        onRemoveWaitlistPlayer={handleRemoveLessonWaitlistPlayer}
        onPromoteWaitlistPlayer={handlePromoteLessonWaitlistPlayer}
        onPayOnCourtMarkedPaid={refreshSchedule}
        onAddCompedPlayer={handleAddCompedGroupPlayer}
        compedPlayerSearch={compedPlayerSearchQuery}
        onCompedPlayerSearchChange={setCompedPlayerSearchQuery}
        compedPlayersLoading={compedRosterLoading}
        compedPlayersError={compedRosterError}
        groups={coachGroups}
      />


      <LessonConfirmationSheet
        isOpen={showLessonConfirmedSheet}
        lesson={confirmedLessonDetail}
        coachHourlyRate={profileData.hourly_rate ?? profileData.price_private}
        onDone={() => {
          setShowLessonConfirmedSheet(false);
          setConfirmedLessonDetail(null);
        }}
      />

      <ConfirmationDialog
        isOpen={showCancelConfirmation}
        title={shouldUseDeclineFlowForSelectedLesson ? 'Decline Lesson Request' : 'Cancel Lesson'}
        description={
          shouldUseDeclineFlowForSelectedLesson
            ? 'Are you sure you want to decline this lesson request? The player will be notified.'
            : 'Are you sure you want to cancel this lesson? This action cannot be undone and the student will be notified.'
        }
        confirmLabel={shouldUseDeclineFlowForSelectedLesson ? 'Decline Request' : 'Cancel Lesson'}
        cancelLabel="Keep Lesson"
        onConfirm={shouldUseDeclineFlowForSelectedLesson ? handleDeclineRequest : confirmCancelLesson}
        onCancel={() => setShowCancelConfirmation(false)}
      />

      <CreatePackageModal
        isOpen={showCreatePackageModal}
        onClose={handlePackageModalClose}
        onCreated={handlePackageCreated}
        onUpdated={handlePackageUpdated}
        packageToEdit={selectedPackageForEdit}
      />

      <PackagePurchasesModal
        isOpen={Boolean(selectedPackageForPurchases)}
        onClose={() => setSelectedPackageForPurchases(null)}
        lessonPackage={selectedPackageForPurchases}
      />

      <AvailabilityModal
        isOpen={showAddLessonModal}
        slot={adHocSlot}
        onChange={setAdHocSlot}
        onClose={() => setShowAddLessonModal(false)}
        onSubmit={handleAddAdHocAvailability}
        isSubmitting={scheduleMutationLoading}
        locations={coachLocations.length > 0 ? coachLocations : profileData.home_courts}
      />

      <CreateLessonModal
        isOpen={showCreateLessonModal}
        draft={lessonDraft}
        onClose={() => {
          setShowCreateLessonModal(false);
          setLessonDraft(null);
          setLessonSubmitError(null);
        }}
        onSubmit={handleCreateLessonSubmit}
        isSubmitting={lessonSubmitLoading}
        submitError={lessonSubmitError}
        players={resolvedStudents}
        locations={coachLocations.length > 0 ? coachLocations : profileData.home_courts}
        groups={coachGroups}
      />

      <LessonCreatedSuccessModal
        isOpen={!!lessonCreatedSuccess}
        data={lessonCreatedSuccess}
        onClose={() => setLessonCreatedSuccess(null)}
      />
    </>
  );
}

export default App;
