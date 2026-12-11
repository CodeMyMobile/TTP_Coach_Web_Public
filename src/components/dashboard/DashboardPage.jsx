import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import moment from 'moment';
import {
  AlertCircle,
  Bell,
  Calendar,
  CalendarPlus,
  Clock,
  DollarSign,
  LogOut,
  Package,
  Plus,
  Settings,
  ShoppingBag,
  Receipt,
  Edit,
  User,
  Users,
  MapPin
} from 'lucide-react';
import {
  getCoachRequests,
  updateCoachPlayer,
  updateCoachRequest
} from '../../services/coach';
import { listItemLines } from '../../utils/privateLessonRequest';
import TodayPage from './sections/TodayPage';
import CalendarSection from './sections/CalendarSection';
import AvailabilityReminderSheet from '../modals/AvailabilityReminderSheet';
import { hasReviewedRecently, markAvailabilityReviewed } from '../../utils/availabilityReview';
import { getLessonDateKey, getLessonMoments, getLessonStatus } from '../../utils/lessonDisplay';
import { resolveBookingPaymentState } from '../../utils/bookingPaymentState';
import StudentsSection from './sections/StudentsSection';
import EarningsSection from './sections/EarningsSection';
import PackagesSection from './sections/PackagesSection';
import LocationsSection from './sections/LocationsSection';
import CoachGroupsSection from './sections/CoachGroupsSection';
import PayOnCourtSection from './sections/PayOnCourtSection';
import ProShopSection from './sections/ProShopSection';
import './DashboardPage.css';

const parseNumber = (value) => {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseLessonDisplayMoment = (dateInput, { treatUtcAsLocal = false } = {}) => {
  if (!dateInput) {
    return null;
  }

  if (treatUtcAsLocal && typeof dateInput === 'string' && /z$/i.test(dateInput)) {
    const parsedLocal = moment(dateInput.replace(/z$/i, ''));
    return parsedLocal.isValid() ? parsedLocal : null;
  }

  const parsed = moment(dateInput);
  return parsed.isValid() ? parsed : null;
};

const formatLessonTypeLabel = (value) => {
  if (typeof value !== 'string') {
    return '';
  }

  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const formatValidityLabel = (months) => {
  if (months === null || months === undefined || months <= 0) {
    return 'No expiration';
  }

  if (months === 1) {
    return '1 month';
  }

  return `${months} months`;
};


const resolveLessonPlayerStatus = (player) => {
  const state = resolveBookingPaymentState({
    status: player?.status,
    paymentStatus: player?.payment_status ?? player?.paymentStatus,
    paymentMethod: player?.payment_method ?? player?.paymentMethod
  });

  if (state.key === 'booked' || state.key === 'pay_on_court') {
    return 'confirmed';
  }

  if (state.key === 'cancelled') {
    return 'cancelled';
  }

  const rawStatus = player?.payment_status ?? player?.paymentStatus ?? player?.status;
  const normalizedStatus = typeof rawStatus === 'string' ? rawStatus.toLowerCase() : '';
  if (normalizedStatus.includes('confirm') || normalizedStatus.includes('accept')) {
    return 'confirmed';
  }
  if (normalizedStatus.includes('cancel') || normalizedStatus.includes('decline')) {
    return 'cancelled';
  }
  return 'pending';
};

const getPlayerName = (player) => {
  if (!player || typeof player !== 'object') {
    return '';
  }

  return (
    player.full_name ||
    player.player_name ||
    player.student_name ||
    player.name ||
    ''
  );
};

const toUniqueNames = (players = []) => {
  const names = players
    .map((player) => getPlayerName(player).trim())
    .filter(Boolean);

  return [...new Set(names)];
};

const getLessonTypeId = (lesson) =>
  Number(lesson?.lessontype_id ?? lesson?.lesson_type_id ?? lesson?.lessonTypeId);

const getLessonGroupPlayers = (lesson) => {
  if (Array.isArray(lesson?.group_players)) {
    return lesson.group_players;
  }
  if (Array.isArray(lesson?.groupPlayers)) {
    return lesson.groupPlayers;
  }
  return [];
};

const getPendingInvitationNames = (lesson) => {
  const groupPlayers = getLessonGroupPlayers(lesson);
  const pendingNames = toUniqueNames(
    groupPlayers.filter((player) => resolveLessonPlayerStatus(player) === 'pending')
  );

  if (pendingNames.length > 0) {
    return pendingNames;
  }

  return toUniqueNames(groupPlayers);
};

const getLessonMergeKey = (lesson) => {
  const groupLessonPriceId = lesson?.group_lesson_price_id ?? lesson?.groupLessonPriceId;
  if (groupLessonPriceId !== null && groupLessonPriceId !== undefined && String(groupLessonPriceId).trim() !== '') {
    return `semi-private-group-price:${groupLessonPriceId}`;
  }

  const startRaw = lesson?.start_date_time ?? lesson?.startDateTime ?? lesson?.start_time ?? '';
  const endRaw = lesson?.end_date_time ?? lesson?.endDateTime ?? lesson?.end_time ?? '';
  const locationRaw = lesson?.location ?? lesson?.courtName ?? lesson?.court ?? '';
  const coachRaw = lesson?.coach_id ?? lesson?.coachId ?? '';
  const typeRaw = getLessonTypeId(lesson);

  return `semi-private-fallback:${typeRaw}:${startRaw}:${endRaw}:${locationRaw}:${coachRaw}`;
};

const getLessonActionName = (lesson) => {
  if (!lesson) {
    return 'Lesson request';
  }

  const lessonTypeId = Number(lesson.lessontype_id ?? lesson.lesson_type_id ?? lesson.lessonTypeId);
  const groupPlayers = Array.isArray(lesson.group_players)
    ? lesson.group_players
    : Array.isArray(lesson.groupPlayers)
      ? lesson.groupPlayers
      : [];

  const pendingPlayerNames = toUniqueNames(
    groupPlayers.filter((player) => resolveLessonPlayerStatus(player) === 'pending')
  );
  const allGroupPlayerNames = toUniqueNames(groupPlayers);

  const primaryName =
    lesson.full_name ||
    lesson.player_name ||
    lesson.student_name ||
    lesson.studentName ||
    lesson.playerName ||
    '';

  if (lessonTypeId === 1) {
    return primaryName || allGroupPlayerNames[0] || 'Private lesson request';
  }

  if (lessonTypeId === 2) {
    const semiPrivateNames = pendingPlayerNames.length > 0 ? pendingPlayerNames : allGroupPlayerNames;
    if (semiPrivateNames.length > 0) {
      return semiPrivateNames.join(', ');
    }
    return primaryName || 'Semi private lesson request';
  }

  if (pendingPlayerNames.length > 0) {
    return pendingPlayerNames.join(', ');
  }

  if (allGroupPlayerNames.length > 0) {
    return allGroupPlayerNames.join(', ');
  }

  return primaryName || lesson.title || 'Lesson request';
};

const formatLessonInfo = (lesson) => {
  if (!lesson) {
    return '';
  }

  const startWithTimezone = lesson.start_date_time_tz || lesson.startDateTimeTz || lesson.startDateTime;
  const endWithTimezone = lesson.end_date_time_tz || lesson.endDateTimeTz || lesson.endDateTime;
  const startRaw = startWithTimezone || lesson.start_date_time || lesson.start_time;
  const endRaw = endWithTimezone || lesson.end_date_time || lesson.end_time;
  // Both fields hold the court's wall clock stamped with a `Z`; the `_tz`
  // column is a copy of the other, not an instant, so never convert it.
  const wallClock = { treatUtcAsLocal: true };
  const startMoment = parseLessonDisplayMoment(startRaw, wallClock);
  const endMoment = endRaw
    ? parseLessonDisplayMoment(endRaw, wallClock)
    : startMoment?.isValid()
      ? startMoment.clone().add(1, 'hour')
      : null;
  const hasStart = Boolean(startMoment?.isValid?.());
  const hasEnd = Boolean(endMoment?.isValid?.());

  const dateLabel = hasStart ? startMoment.format('MMM D') : '';
  const startTime = hasStart ? startMoment.format('hh:mm a') : '';
  const endTime = hasEnd ? endMoment.format('hh:mm a') : '';
  const timeRange = startTime && endTime ? `${startTime} - ${endTime}` : startTime;

  const lessonTypeId = Number(lesson.lessontype_id ?? lesson.lesson_type_id ?? lesson.lessonTypeId);
  const lessonTypeLabel =
    lesson.lesson_type_name ||
    lesson.lessonTypeName ||
    (lessonTypeId === 1
      ? 'Private'
      : lessonTypeId === 2
        ? 'Semi Private'
        : lessonTypeId === 3
          ? 'Open Group'
          : '');

  const locationLabel = lesson.court
    ? `${lesson.location || ''} · Court ${lesson.court}`
    : lesson.location || lesson.courtName || '';

  const groupPlayers = Array.isArray(lesson.group_players)
    ? lesson.group_players
    : Array.isArray(lesson.groupPlayers)
      ? lesson.groupPlayers
      : [];

  const confirmedPlayerCount = groupPlayers.filter(
    (player) => resolveLessonPlayerStatus(player) === 'confirmed'
  ).length;
  const pendingPlayerCount = groupPlayers.filter(
    (player) => resolveLessonPlayerStatus(player) === 'pending'
  ).length;
  const cancelledPlayerCount = groupPlayers.filter(
    (player) => resolveLessonPlayerStatus(player) === 'cancelled'
  ).length;

  const joinedPlayerCount = groupPlayers.length;
  const playerLimit = Number(lesson.player_limit ?? lesson.playerLimit);

  const groupMeta = [];
  if (joinedPlayerCount > 0) {
    groupMeta.push(
      `${confirmedPlayerCount} confirmed • ${pendingPlayerCount} pending` +
        (cancelledPlayerCount > 0 ? ` • ${cancelledPlayerCount} cancelled` : '')
    );
  }
  if (Number.isFinite(playerLimit) && playerLimit > 0) {
    const filledSpots = Math.min(confirmedPlayerCount, playerLimit);
    const availableSpots = Math.max(playerLimit - filledSpots, 0);
    groupMeta.push(`spots ${filledSpots}/${playerLimit} filled (${availableSpots} open)`);
  }

  const groupDetails = groupMeta.length > 0 ? `Players: ${groupMeta.join(' • ')}` : '';
  const displayType = lessonTypeLabel ? `${lessonTypeLabel} lesson` : '';

  return [displayType, dateLabel, timeRange, locationLabel, groupDetails].filter(Boolean).join(' • ');
};

const formatRelativeNotificationTime = (value) => {
  if (!value) {
    return 'Recently';
  }

  const time = moment(value);
  if (!time.isValid()) {
    return 'Recently';
  }

  return time.fromNow();
};

const getRequestErrorMessage = (error, fallbackMessage) => {
  const apiDetail = error?.body?.detail;
  if (typeof apiDetail === 'string' && apiDetail.trim()) {
    return apiDetail;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallbackMessage;
};

const isGroupLessonType = (lesson) => {
  const lessonTypeId = getLessonTypeId(lesson);
  if (lessonTypeId === 3) {
    return true;
  }

  const lessonTypeName = String(lesson?.lesson_type_name ?? lesson?.lessonTypeName ?? '').toLowerCase();
  return lessonTypeName.includes('group');
};

const DECLINE_REASON_OPTIONS = [
  { value: 'schedule_conflict', label: 'Schedule conflict' },
  { value: 'location_doesnt_work', label: "Location doesn\'t work" },
  { value: 'not_taking_new_students', label: 'Not taking new students' },
  { value: 'other', label: 'Other' }
];

const getInitials = (name) => {
  if (!name) {
    return '🔔';
  }

  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return '🔔';
  }

  return parts.map((part) => part.charAt(0).toUpperCase()).join('');
};

const buildRequestLessonDetails = (lesson = {}, player = {}) => {
  const lessonMetadata = lesson?.metadata && typeof lesson.metadata === 'object' ? lesson.metadata : {};
  const sessionPrep =
    lessonMetadata.session_prep ??
    lessonMetadata.sessionPrep ??
    lesson?.session_prep ??
    lesson?.sessionPrep;

  return {
    ...(lesson || {}),
    metadata: sessionPrep
      ? {
          ...lessonMetadata,
          session_prep: sessionPrep
        }
      : lessonMetadata,
    player_id: lesson?.player_id ?? lesson?.playerId ?? player?.id ?? player?.player_id ?? null,
    playerId: lesson?.playerId ?? lesson?.player_id ?? player?.id ?? player?.player_id ?? null,
    full_name: player?.full_name || lesson?.full_name || lesson?.player_name || lesson?.student_name || lesson?.studentName,
    player_name: player?.full_name || lesson?.player_name || lesson?.full_name || lesson?.student_name || lesson?.studentName,
    student_name: player?.full_name || lesson?.student_name || lesson?.full_name || lesson?.player_name || lesson?.studentName,
    studentName: player?.full_name || lesson?.studentName || lesson?.full_name || lesson?.player_name || lesson?.student_name,
    profile_picture: player?.profile_picture || lesson?.profile_picture || lesson?.profilePicture || '',
    player_skill_level: player?.skill_level || lesson?.player_skill_level || lesson?.skill_level || lesson?.level || '',
    status: lesson?.status,
    lessonStatus: lesson?.lessonStatus ?? lesson?.status ?? lesson?.lesson_status,
    lesson_status: lesson?.lesson_status ?? lesson?.status ?? lesson?.lessonStatus
  };
};

const DashboardPage = ({
  profile,
  calendarConnected = null,
  onOpenGoogleCalendar = () => {},
  dashboardTab,
  onDashboardTabChange,
  calendarView,
  onCalendarViewChange,
  currentDate,
  onCurrentDateChange,
  onRangeChange,
  studentsData,
  studentsLoading,
  studentsLoadingMore = false,
  studentsError,
  onRefreshStudents,
  studentsHasMore = false,
  onLoadMoreStudents = () => {},
  studentsPage = 1,
  studentsPerPage = 5,
  lessonsData,
  upcomingLessonsData = [],
  availabilityData,
  googleEvents,
  statsData,
  scheduleLoading,
  scheduleError,
  onRefreshSchedule,
  mutationError,
  mutationLoading,
  onLessonSelect,
  onLessonRequestConfirmed = () => {},
  onAvailabilitySlotSelect,
  onEmptySlotSelect,
  onOpenAddAvailability,
  onOpenCreatePackage,
  onEditPackage = () => {},
  onViewPackagePurchases = () => {},
  onOpenCreateLesson,
  onRequestAvailabilityOnboarding,
  onOpenSettings,
  onOpenRevenue,
  onOpenNotifications = () => {},
  onOpenNewPlayerRequest = () => {},
  onOpenPrivateRequest = () => {},
  onLogout,
  studentSearchQuery,
  onStudentSearchQueryChange,
  onStudentSelect = () => {},
  packagesLoading = false,
  packagesError = null,
  onRefreshPackages = () => {},
  onTogglePackageActive = async () => ({ ok: false }),
  onDeletePackage = async () => ({ ok: false }),
  locationsData = [],
  locationsLoading = false,
  locationsError = null,
  onRefreshLocations = () => {},
  onAddPlaceLocation = () => {},
  onDeleteLocation = () => {},
  groupsData = [],
  groupsLoading = false,
  groupsError = null,
  groupsActionError = null,
  groupsSaving = false,
  onRefreshGroups = () => {},
  onCreateGroup = () => {},
  onUpdateGroup = () => {},
  onDeleteGroup = () => {},
  onViewGroup = async () => null,
  onOpenUpcomingLessons = () => {},
  proShopTab = 'restring',
  proShopHref = () => '/pro-shop',
  onOpenProShop = () => {},
  onOpenTransactionsHistory = () => {},
  onOpenPayoutHistory = () => {},
  isPlayerBlocked = () => false,
  playerBlockActionId = null,
  onTogglePlayerBlock = null
}) => {
  const bookedLessons = Array.isArray(lessonsData)
    ? lessonsData
    : lessonsData?.lessons || [];
  const upcomingLessons = Array.isArray(upcomingLessonsData)
    ? upcomingLessonsData
    : upcomingLessonsData?.lessons || [];

  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 2
      }),
    []
  );

  const packages = useMemo(() => {
    if (!Array.isArray(profile?.packages)) {
      return [];
    }

    return profile.packages
      .map((entry, index) => {
        const lessonCount = parseNumber(entry.lessonCount ?? entry.lesson_count);
        const totalPrice = parseNumber(entry.totalPrice ?? entry.total_price ?? entry.price);
        const validity = parseNumber(entry.validityMonths ?? entry.validity_months);

        const lessonTypesSource =
          Array.isArray(entry.lessonTypesAllowed) && entry.lessonTypesAllowed.length > 0
            ? entry.lessonTypesAllowed
            : Array.isArray(entry.lesson_types_allowed)
              ? entry.lesson_types_allowed
              : [];

        const lessonTypes = lessonTypesSource
          .map((type) => (typeof type === 'string' ? type.trim() : ''))
          .filter((type) => type.length > 0);

        return {
          id: entry.id ?? entry.package_id ?? `package-${index}`,
          name: entry.name || entry.title || 'Untitled Package',
          description: typeof entry.description === 'string' ? entry.description : '',
          lessonCount,
          totalPrice,
          validityMonths: validity,
          perLessonPrice:
            lessonCount !== null && lessonCount > 0 && totalPrice !== null
              ? totalPrice / lessonCount
              : null,
          lessonTypes,
          isActive: entry.is_active ?? entry.isActive ?? true,
          hasPurchaseHistory: Boolean(
            entry.has_purchase_history ?? entry.hasPurchaseHistory ?? false
          ),
          purchaseCount: parseNumber(entry.purchase_count ?? entry.purchaseCount) ?? 0,
          lastPurchasedAt:
            entry.last_purchased_at ??
            entry.lastPurchasedAt ??
            null
        };
      })
      .sort((a, b) => {
        if (a.isActive === b.isActive) {
          return 0;
        }
        return a.isActive ? -1 : 1;
      });
  }, [profile]);

  const todayKey = moment().format('YYYY-MM-DD');
  const mergedLessons = (() => {
    const byId = new Map();
    [...bookedLessons, ...upcomingLessons].forEach((lesson) => {
      const id = lesson?.id ?? lesson?.lesson_id ?? lesson?.lessonId;
      if (id == null || byId.has(id)) {
        return;
      }
      byId.set(id, lesson);
    });
    return [...byId.values()];
  })();

  const sortByStart = (a, b) => {
    const startA = getLessonMoments(a).start;
    const startB = getLessonMoments(b).start;
    return (startA?.valueOf() ?? 0) - (startB?.valueOf() ?? 0);
  };

  const todayLessons = mergedLessons
    .filter((lesson) => getLessonDateKey(lesson) === todayKey && getLessonStatus(lesson) !== 'cancelled')
    .sort(sortByStart);

  const cancelledLessons = mergedLessons
    .filter((lesson) => getLessonStatus(lesson) === 'cancelled' && (getLessonDateKey(lesson) || '') >= todayKey)
    .sort(sortByStart);

  // Rolling list: the next ~10 upcoming (today onward), non-cancelled, time-ordered.
  const upcomingForList = mergedLessons
    .filter((lesson) => getLessonStatus(lesson) !== 'cancelled' && (getLessonDateKey(lesson) || '') >= todayKey)
    .sort(sortByStart)
    .slice(0, 10);

  const coachDisplayName = profile?.name || profile?.full_name || profile?.first_name || '';
  const coachAvatarUrl = profile?.profile_picture || profile?.profilePicture || profile?.avatar || '';
  const coachInitials = getInitials(coachDisplayName) || 'C';

  const handleAvailabilitySelect = (availability) => {
    if (!availability) {
      return;
    }

    const dateValue = availability.date instanceof Date
      ? availability.date.toISOString().split('T')[0]
      : availability.date || '';
    const startValue = availability.start || availability.startTime || availability.from || '';
    const endValue = availability.end || availability.endTime || availability.to || availability.finish || '';

    onAvailabilitySlotSelect({
      ...availability,
      date: dateValue,
      start: startValue,
      end: endValue,
      location: availability.location || profile.home_courts[0] || ''
    });
  };

  const [rosterAction, setRosterAction] = useState(null);
  const [locationAction, setLocationAction] = useState(null);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showAvailabilityReminder, setShowAvailabilityReminder] = useState(false);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [dismissedActionBar, setDismissedActionBar] = useState(false);
  const [requestItems, setRequestItems] = useState([]);
  const [awaitingPlayerItems, setAwaitingPlayerItems] = useState([]);
  const [newPlayerRequestItems, setNewPlayerRequestItems] = useState([]);
  const [privateRequestItems, setPrivateRequestItems] = useState([]);
  const [requestsPage, setRequestsPage] = useState(1);
  const [requestsPerPage] = useState(20);
  const [requestsCount, setRequestsCount] = useState(0);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState(null);
  const [requestActionLoading, setRequestActionLoading] = useState({});
  const [requestFeedback, setRequestFeedback] = useState(null);
  const [declineModal, setDeclineModal] = useState({
    isOpen: false,
    requestItem: null,
    reason: '',
    message: '',
    suggestAlternativeTime: false,
    alternativeTime: '',
    error: '',
    submitting: false
  });
  const notificationRef = useRef(null);
  const quickActionsRef = useRef(null);
  const settingsMenuRef = useRef(null);
  const addMenuRef = useRef(null);
  const availabilityReminderShownRef = useRef(false);

  const resolvedStudents = Array.isArray(studentsData)
    ? studentsData
    : studentsData?.students || [];

  const normalizeStudent = (student) => {
    const name = student?.full_name || student?.name || '';
    const email = student?.email || '';
    const phone = student?.phone || '';
    const statusValue = student?.status ?? null;
    const createdBy = student?.created_by ?? null;
    const playerId = student?.player_id ?? student?.id ?? null;
    const isConfirmed = statusValue === 1 || statusValue === 'CONFIRMED';
    const isPlayerRequest = createdBy !== null && playerId !== null && createdBy === playerId;

    return {
      id: student?.id || playerId || student?.email || name,
      name,
      email,
      phone,
      status: statusValue,
      isConfirmed,
      isPlayerRequest,
      playerId,
      avatar: student?.profile_picture || student?.avatar || '',
      hasActivePackage: Boolean(student?.has_active_package ?? student?.hasActivePackage),
      activePackageCount: parseNumber(student?.active_package_count ?? student?.activePackageCount) ?? 0,
      activePackageCreditsRemainingTotal:
        parseNumber(student?.active_package_credits_remaining_total ?? student?.activePackageCreditsRemainingTotal) ?? 0,
      activePackages: Array.isArray(student?.active_packages)
        ? student.active_packages
        : Array.isArray(student?.activePackages)
          ? student.activePackages
          : []
    };
  };

  const normalizedStudents = resolvedStudents.map(normalizeStudent);

  const filteredStudents = normalizedStudents.filter((student) => {
    const searchValue = studentSearchQuery.toLowerCase();
    return (
      student.name.toLowerCase().includes(searchValue) ||
      student.email.toLowerCase().includes(searchValue) ||
      student.phone.includes(studentSearchQuery)
    );
  });

  const normalizedLocations = useMemo(() => {
    const source = Array.isArray(locationsData)
      ? locationsData
      : locationsData?.locations || locationsData?.data || [];

    return source.map((location) => {
      const relationId = location?.id ?? location?.coach_location_id ?? location?.relation_id ?? null;
      const placeId = location?.place_id ?? location?.placeId ?? location?.location_id ?? location?.locationId ?? null;
      const name = location?.location || location?.name || location?.label || '';
      const address = location?.address || location?.formatted_address || location?.formattedAddress || '';

      return {
        relationId,
        placeId,
        name,
        address
      };
    });
  }, [locationsData]);


  const handleRosterUpdate = useCallback(
    async (playerId, status) => {
      if (!playerId) {
        return;
      }

      setRosterAction({ playerId, status });
      try {
        await updateCoachPlayer({ playerId, status });
        onRefreshStudents?.();
      } catch (error) {
        console.error('Failed to update roster status', error);
      } finally {
        setRosterAction(null);
      }
    },
    [onRefreshStudents]
  );

  const handleAddPlaceLocation = useCallback(async ({ name, address, latitude, longitude }) => {
    setLocationAction(null);
    const result = await onAddPlaceLocation({ name, address, latitude, longitude });
    if (result?.ok) {
      setLocationAction({ type: 'success', message: 'Location added.' });
    } else if (result?.error) {
      setLocationAction({ type: 'error', message: result.error });
    }
    return result;
  }, [onAddPlaceLocation]);

  const handleDeleteLocation = useCallback(async (relationId) => {
    if (!relationId || !window.confirm('Remove this location from your list?')) {
      return;
    }

    setLocationAction(null);
    const result = await onDeleteLocation(relationId);
    if (result?.ok) {
      setLocationAction({ type: 'success', message: 'Location removed.' });
    } else if (result?.error) {
      setLocationAction({ type: 'error', message: result.error });
    }
  }, [onDeleteLocation]);

  const fetchCoachRequestItems = useCallback(
    async ({ page = requestsPage, silent = false } = {}) => {
      if (!silent) {
        setRequestsLoading(true);
      }
      setRequestsError(null);

      try {
        const response = await getCoachRequests({ perPage: requestsPerPage, page });
        const list = Array.isArray(response?.requests) ? response.requests : [];
        const awaitingList = Array.isArray(response?.awaiting_player_confirmation)
          ? response.awaiting_player_confirmation
          : [];
        // New players' requests aren't paged; they lead the first page.
        const newPlayerList =
          page === 1 && Array.isArray(response?.new_player_requests) ? response.new_player_requests : [];
        const newPlayerCount = Array.isArray(response?.new_player_requests) ? response.new_player_requests.length : 0;
        // Players' private lesson requests: not paged either, they lead the first page too.
        const privateList =
          page === 1 && Array.isArray(response?.private_requests) ? response.private_requests : [];
        const privateCount = Array.isArray(response?.private_requests) ? response.private_requests.length : 0;
        const breakdownCount =
          typeof response?.breakdown?.awaiting_player_confirmation === 'number'
            ? (response?.count || 0) + response.breakdown.awaiting_player_confirmation
            : null;

        setRequestItems(list);
        setAwaitingPlayerItems(awaitingList);
        setNewPlayerRequestItems(newPlayerList);
        setPrivateRequestItems(privateList);
        setRequestsCount(
          (typeof breakdownCount === 'number'
            ? breakdownCount
            : list.length + awaitingList.length) + newPlayerCount + privateCount
        );
      } catch (error) {
        setRequestsError(getRequestErrorMessage(error, 'Failed to load requests.'));
      } finally {
        if (!silent) {
          setRequestsLoading(false);
        }
      }
    },
    [requestsPage, requestsPerPage]
  );

  useEffect(() => {
    fetchCoachRequestItems({ page: requestsPage });
  }, [fetchCoachRequestItems, requestsPage]);

  const handleRequestAction = useCallback(async (requestItem, action, extraPayload = {}) => {
    if (!requestItem?.request_id || !action) {
      return false;
    }

    const actionKey = `${requestItem.request_type}-${requestItem.request_id}`;
    const existingIndex = requestItems.findIndex(
      (item) => item.request_id === requestItem.request_id && item.request_type === requestItem.request_type
    );
    const rollbackItem = existingIndex >= 0 ? requestItems[existingIndex] : null;

    setRequestActionLoading((previous) => ({ ...previous, [actionKey]: action }));
    setRequestItems((previous) =>
      previous.filter(
        (item) => !(item.request_id === requestItem.request_id && item.request_type === requestItem.request_type)
      )
    );
    setRequestsCount((previous) => Math.max(previous - 1, 0));

    try {
      await updateCoachRequest({
        requestType: requestItem.request_type,
        requestId: requestItem.request_id,
        endpoint: requestItem?.actions?.endpoint,
        action,
        ...extraPayload
      });

      if (action === 'confirm' && requestItem?.request_type === 'lesson_request') {
        const lesson = requestItem?.lesson || {};
        const player = requestItem?.player || {};
        const lessonForConfirmation = {
          ...lesson,
          player_id: lesson?.player_id ?? lesson?.playerId ?? player?.id ?? player?.player_id ?? null,
          playerId: lesson?.playerId ?? lesson?.player_id ?? player?.id ?? player?.player_id ?? null,
          full_name: player?.full_name || lesson?.full_name || lesson?.player_name || lesson?.student_name || lesson?.studentName,
          player_name: player?.full_name || lesson?.player_name || lesson?.full_name || lesson?.student_name || lesson?.studentName,
          student_name: player?.full_name || lesson?.student_name || lesson?.full_name || lesson?.player_name || lesson?.studentName,
          studentName: player?.full_name || lesson?.studentName || lesson?.full_name || lesson?.player_name || lesson?.student_name,
          profile_picture: player?.profile_picture || lesson?.profile_picture || lesson?.profilePicture || '',
          player_skill_level: player?.skill_level || lesson?.player_skill_level || lesson?.skill_level || lesson?.level || '',
          status: 1,
          lessonStatus: 1,
          lesson_status: 1
        };

        onLessonRequestConfirmed?.(lessonForConfirmation);
      }

      // After a successful confirm/approve (never decline), nudge the coach to
      // re-check availability — throttled to once per session and ~14 days, and
      // strictly after the confirm so it never blocks/delays it.
      if (
        (action === 'confirm' || action === 'approve') &&
        !availabilityReminderShownRef.current &&
        !hasReviewedRecently()
      ) {
        availabilityReminderShownRef.current = true;
        setShowAvailabilityReminder(true);
      }

      return true;
    } catch (error) {
      const status = Number(error?.status);

      if (status === 404) {
        setRequestFeedback({ type: 'warning', message: 'Request no longer available.' });
        fetchCoachRequestItems({ page: requestsPage, silent: true });
      } else if (status === 409) {
        fetchCoachRequestItems({ page: requestsPage, silent: true });
      } else {
        if (rollbackItem) {
          setRequestItems((previous) => {
            const next = [...previous];
            next.splice(Math.max(existingIndex, 0), 0, rollbackItem);
            return next;
          });
          setRequestsCount((previous) => previous + 1);
        }
        setRequestFeedback({
          type: 'error',
          message: getRequestErrorMessage(error, 'Failed to update request.')
        });
      }
      return false;
    } finally {
      setRequestActionLoading((previous) => {
        const next = { ...previous };
        delete next[actionKey];
        return next;
      });
    }
  }, [fetchCoachRequestItems, onLessonRequestConfirmed, requestItems, requestsPage]);

  const openDeclineModal = useCallback((requestItem) => {
    setDeclineModal({
      isOpen: true,
      requestItem,
      reason: '',
      message: '',
      suggestAlternativeTime: false,
      alternativeTime: '',
      error: '',
      submitting: false
    });
  }, []);

  const closeDeclineModal = useCallback(() => {
    setDeclineModal((previous) => ({ ...previous, isOpen: false }));
  }, []);

  const submitDeclineModal = useCallback(async () => {
    if (!declineModal.requestItem) {
      return;
    }

    if (!declineModal.reason) {
      setDeclineModal((previous) => ({ ...previous, error: 'Please select a reason.' }));
      return;
    }

    setDeclineModal((previous) => ({ ...previous, submitting: true, error: '' }));

    try {
      const wasSuccessful = await handleRequestAction(declineModal.requestItem, 'decline', {
        reason: declineModal.reason,
        message: declineModal.message.trim() || undefined,
        suggestAlternativeTime:
          declineModal.requestItem?.request_type === 'lesson_request' ? declineModal.suggestAlternativeTime : undefined,
        alternativeTime:
          declineModal.requestItem?.request_type === 'lesson_request'
            ? declineModal.alternativeTime.trim() || undefined
            : undefined
      });
      if (wasSuccessful) {
        setDeclineModal({
          isOpen: false,
          requestItem: null,
          reason: '',
          message: '',
          suggestAlternativeTime: false,
          alternativeTime: '',
          error: '',
          submitting: false
        });
      } else {
        setDeclineModal((previous) => ({ ...previous, submitting: false }));
      }
      return true;
    } catch (error) {
      setDeclineModal((previous) => ({ ...previous, submitting: false }));
    }
  }, [declineModal, handleRequestAction]);


  useEffect(() => {
    if (!showNotificationsDropdown) {
      return;
    }

    const handleClickOutside = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setShowNotificationsDropdown(false);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [showNotificationsDropdown]);

  useEffect(() => {
    if (!showQuickActions) {
      return;
    }

    const handleClickOutside = (event) => {
      if (quickActionsRef.current && !quickActionsRef.current.contains(event.target)) {
        setShowQuickActions(false);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [showQuickActions]);

  useEffect(() => {
    if (!showSettingsMenu) {
      return;
    }

    const handleClickOutside = (event) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(event.target)) {
        setShowSettingsMenu(false);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [showSettingsMenu]);

  useEffect(() => {
    if (!showAddMenu) {
      return;
    }

    const handleClickOutside = (event) => {
      if (addMenuRef.current && !addMenuRef.current.contains(event.target)) {
        setShowAddMenu(false);
      }
    };

    // The add-menu is an anchored popover (no full-screen overlay), so dismiss on an
    // outside tap directly — listen for touch too, for reliable mobile dismissal.
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('touchstart', handleClickOutside);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('touchstart', handleClickOutside);
    };
  }, [showAddMenu]);

  const actionableItems = requestItems.map((requestItem, index) => {
    const isLessonRequest = requestItem.request_type === 'lesson_request';
    const lesson = requestItem.lesson;
    const player = requestItem?.player || {};
    const lessonForDetails = isLessonRequest ? buildRequestLessonDetails({
      ...lesson,
      status: requestItem?.status ?? lesson?.status ?? lesson?.lessonStatus ?? lesson?.lesson_status,
      lessonStatus: requestItem?.status ?? lesson?.lessonStatus ?? lesson?.status ?? lesson?.lesson_status,
      lesson_status: requestItem?.status ?? lesson?.lesson_status ?? lesson?.status ?? lesson?.lessonStatus
    }, player) : null;
    const actionKey = `${requestItem.request_type}-${requestItem.request_id}`;
    const activeAction = requestActionLoading[actionKey] || null;

    return {
      id: `${requestItem.request_type}-${requestItem.request_id}-${index}`,
      type: isLessonRequest ? 'lesson' : 'roster',
      name: requestItem?.player?.full_name || 'Player',
      detail: isLessonRequest ? 'requested a lesson' : 'wants to join your roster',
      info: isLessonRequest
        ? formatLessonInfo(lesson)
        : requestItem?.player?.email || requestItem?.player?.phone || 'Pending roster request',
      timestamp: requestItem.created_at,
      avatarUrl: '',
      acceptLabel: isLessonRequest ? 'Confirm' : 'Approve',
      declineLabel: 'Decline',
      activeAction,
      onDetails: () => {
        if (isLessonRequest) {
          onLessonSelect?.(lessonForDetails || lesson);
          return;
        }

        onStudentSelect?.(requestItem?.player || null);
      },
      onAccept: () => handleRequestAction(requestItem, isLessonRequest ? 'confirm' : 'approve'),
      onDecline: () => openDeclineModal(requestItem)
    };
  });

  const awaitingItems = awaitingPlayerItems.map((requestItem, index) => {
    const player = requestItem?.player || {};
    const lesson = requestItem?.lesson || {};
    const lessonForDetails = buildRequestLessonDetails({
      ...lesson,
      status: requestItem?.status ?? lesson?.status ?? lesson?.lessonStatus ?? lesson?.lesson_status,
      lessonStatus: requestItem?.status ?? lesson?.lessonStatus ?? lesson?.status ?? lesson?.lesson_status,
      lesson_status: requestItem?.status ?? lesson?.lesson_status ?? lesson?.status ?? lesson?.lessonStatus
    }, player);

    return {
      id: `awaiting-${requestItem.request_id}-${index}`,
      type: 'lesson',
      name: requestItem?.player?.full_name || 'Player',
      detail: 'awaiting player confirmation',
      info: formatLessonInfo(requestItem.lesson),
      timestamp: requestItem.created_at,
      avatarUrl: '',
      acceptLabel: 'View',
      hideDecline: true,
      onDetails: () => onLessonSelect?.(lessonForDetails),
      onAccept: () => onLessonSelect?.(lessonForDetails),
      onDecline: null
    };
  });

  // Answered on their own page, where the coach checks their calendar first.
  const newPlayerItems = newPlayerRequestItems.map((requestItem, index) => ({
    id: `new-player-${requestItem.request_id}-${index}`,
    type: 'new-player',
    name: requestItem?.player?.full_name || 'Player',
    detail: requestItem?.summary || 'wants lessons',
    info: 'New player',
    timestamp: requestItem.created_at,
    avatarUrl: '',
    acceptLabel: 'Review request',
    plainAcceptLabel: true,
    hideDecline: true,
    onDetails: () => onOpenNewPlayerRequest(requestItem.request_id),
    onAccept: () => onOpenNewPlayerRequest(requestItem.request_id),
    onDecline: null
  }));

  // Players' private lesson requests: answered on their own page, like the text link's.
  const privateItems = privateRequestItems.map((requestItem, index) => {
    const lines = listItemLines(requestItem);
    return {
      id: `private-${requestItem.request_id}-${index}`,
      type: 'private',
      waiting: lines.waiting,
      name: requestItem?.player?.full_name || 'Player',
      detail: lines.detail,
      info: lines.info,
      timestamp: requestItem.created_at,
      avatarUrl: '',
      acceptLabel: lines.waiting ? 'View or change' : 'Review request',
      plainAcceptLabel: true,
      hideDecline: true,
      onDetails: () => onOpenPrivateRequest(requestItem.request_id),
      onAccept: () => onOpenPrivateRequest(requestItem.request_id),
      onDecline: null
    };
  });

  const actionItems = [
    ...privateItems.filter((item) => !item.waiting),
    ...newPlayerItems,
    ...actionableItems,
    ...awaitingItems,
    ...privateItems.filter((item) => item.waiting)
  ];
  const notificationItems = actionItems;
  const canGoToPrevRequestPage = requestsPage > 1;
  const canGoToNextRequestPage = !requestsLoading && requestsPage * requestsPerPage < requestsCount;

  const goToPrevRequestPage = useCallback(() => {
    if (!canGoToPrevRequestPage || requestsLoading) {
      return;
    }
    setRequestsPage((prev) => Math.max(prev - 1, 1));
  }, [canGoToPrevRequestPage, requestsLoading]);

  const goToNextRequestPage = useCallback(() => {
    if (!canGoToNextRequestPage || requestsLoading) {
      return;
    }
    setRequestsPage((prev) => prev + 1);
  }, [canGoToNextRequestPage, requestsLoading]);

  const handleNotificationsClick = useCallback(() => {
    const isMobileViewport =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 430px)').matches;

    if (isMobileViewport) {
      onOpenNotifications();
      return;
    }

    setShowNotificationsDropdown((prev) => !prev);
    setShowQuickActions(false);
    setShowSettingsMenu(false);
    setShowAddMenu(false);
  }, [onOpenNotifications]);

  useEffect(() => {
    if (actionItems.length > 0) {
      setDismissedActionBar(false);
    }
  }, [actionItems.length]);

  useEffect(() => {
    setCarouselIndex(0);
  }, [actionItems.length]);

  useEffect(() => {
    if (dismissedActionBar || actionItems.length === 0) {
      return;
    }

    const handleArrowPagination = (event) => {
      const targetTag = event.target?.tagName?.toLowerCase?.();
      if (targetTag === 'input' || targetTag === 'textarea') {
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToNextRequestPage();
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToPrevRequestPage();
      }
    };

    window.addEventListener('keydown', handleArrowPagination);
    return () => window.removeEventListener('keydown', handleArrowPagination);
  }, [actionItems.length, dismissedActionBar, goToNextRequestPage, goToPrevRequestPage]);

  return (
    <div className="min-h-screen bg-gray-50">
      {(mutationError || requestFeedback || requestsError) && (
        <div className="border-b border-red-200 bg-red-50">
          <div className="mx-auto flex max-w-7xl items-center space-x-2 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4" />
            <span>
              {requestFeedback?.message || requestsError || mutationError?.message || 'An unexpected error occurred. Please try again.'}
            </span>
          </div>
        </div>
      )}

      <nav className="dashboard-header border-b border-gray-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex h-16 items-center justify-between">
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => onDashboardTabChange('today')}
                aria-label="Go to home"
                className="flex items-center rounded-lg dashboard-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-purple-600 to-purple-700 text-lg">
                  🎾
                </div>
                <div className="ml-3 text-lg font-semibold text-gray-900 dashboard-brand-text">
                  The Tennis <span className="text-purple-600">Plan</span>
                </div>
              </button>
            </div>
            <div className="flex items-center space-x-2 dashboard-header-actions">
              {calendarConnected === false ? (
                <button
                  type="button"
                  onClick={onOpenGoogleCalendar}
                  aria-label="Google Calendar not synced — connect"
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Not synced</span>
                  <span className="font-semibold underline">Sync</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenGoogleCalendar}
                  aria-label="Google Calendar synced — manage sync"
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Synced</span>
                </button>
              )}
              <div className="relative dashboard-header-add" ref={quickActionsRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickActions((prev) => !prev);
                    setShowNotificationsDropdown(false);
                    setShowAddMenu(false);
                  }}
                  className={`dashboard-header-btn dashboard-quick-action-btn ${
                    showQuickActions ? 'dashboard-quick-action-active' : ''
                  }`}
                  aria-expanded={showQuickActions}
                  aria-haspopup="true"
                >
                  <Plus className="h-5 w-5" />
                  <span className="sr-only">Open quick actions</span>
                </button>
                {showQuickActions && (
                  <div className="dashboard-quick-actions-dropdown">
                    <button
                      type="button"
                      className="dashboard-quick-actions-item"
                      onClick={() => {
                        onOpenCreateLesson?.();
                        setShowQuickActions(false);
                      }}
                    >
                      <span className="dashboard-quick-actions-icon">
                        <CalendarPlus className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="dashboard-quick-actions-title">Add Lesson</span>
                        <span className="dashboard-quick-actions-subtitle">
                          Book a lesson with a student
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-quick-actions-item"
                      onClick={() => {
                        onRequestAvailabilityOnboarding?.();
                        setShowQuickActions(false);
                      }}
                    >
                      <span className="dashboard-quick-actions-icon">
                        <Edit className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="dashboard-quick-actions-title">Set Availability</span>
                        <span className="dashboard-quick-actions-subtitle">
                          Edit recurring days and times
                        </span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
              <div className="relative" ref={notificationRef}>
                <button
                  type="button"
                  onClick={handleNotificationsClick}
                  className="dashboard-header-btn"
                >
                  <Bell className="h-5 w-5" />
                  {notificationItems.length > 0 && (
                    <span className="notification-badge">{notificationItems.length}</span>
                  )}
                </button>
                {showNotificationsDropdown && (
                  <div className="notification-dropdown">
                    <div className="notification-dropdown-header">
                      <span className="notification-dropdown-title">Requests ({requestsCount})</span>
                      <button
                        type="button"
                        className="notification-mark-read"
                        onClick={() => fetchCoachRequestItems({ page: requestsPage })}
                        disabled={requestsLoading}
                      >
                        {requestsLoading ? "Reloading..." : "Reload"}
                      </button>
                    </div>
                    <div className="notification-dropdown-body">
                      {requestsLoading && (
                        <div className="notification-empty">Loading requests...</div>
                      )}
                      {!requestsLoading && notificationItems.length === 0 && (
                        <div className="notification-empty">No pending requests.</div>
                      )}
                      {notificationItems.map((item) => (
                        <div key={item.id} className="notification-item notification-item-unread">
                          <div className={`notification-icon notification-icon-${item.type}`}>
                            {item.avatarUrl ? (
                              <img src={item.avatarUrl} alt={item.name} className="notification-avatar-image" />
                            ) : (
                              <span className="notification-avatar-fallback">{getInitials(item.name)}</span>
                            )}
                          </div>
                          <div className="notification-content">
                            <div className="notification-text">
                              <strong>{item.name}</strong> {item.detail}
                            </div>
                            {item.info && <div className="notification-subtext">{item.info}</div>}
                            <div className="notification-actions">
                              {item.acceptLabel !== '' && (
                                <button
                                  type="button"
                                  className="notification-btn approve"
                                  onClick={item.onAccept || undefined}
                                  disabled={!item.onAccept || Boolean(item.activeAction)}
                                >
                                  {item.activeAction === 'confirm' || item.activeAction === 'approve'
                                    ? 'Processing...'
                                    : item.acceptLabel || (item.type === 'lesson' ? 'Confirm' : 'Accept')}
                                </button>
                              )}
                              {!item.hideDecline && (
                                <button
                                  type="button"
                                  className="notification-btn decline"
                                  onClick={item.onDecline || undefined}
                                  disabled={!item.onDecline || Boolean(item.activeAction)}
                                >
                                  {item.activeAction === 'decline' ? 'Processing...' : item.declineLabel || 'Decline'}
                                </button>
                              )}
                            </div>
                            <div className="notification-time">{formatRelativeNotificationTime(item.timestamp)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="notification-dropdown-footer">
                      <button
                        type="button"
                        className="notification-view-all"
                        onClick={goToPrevRequestPage}
                        disabled={!canGoToPrevRequestPage || requestsLoading}
                      >
                        Prev
                      </button>
                      <button type="button" className="notification-view-all" onClick={onOpenNotifications}>
                        View all notifications
                      </button>
                      <button
                        type="button"
                        className="notification-view-all"
                        onClick={goToNextRequestPage}
                        disabled={!canGoToNextRequestPage}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="relative" ref={settingsMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsMenu((prev) => !prev);
                    setShowQuickActions(false);
                    setShowNotificationsDropdown(false);
                    setShowAddMenu(false);
                  }}
                  className={`rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                    showSettingsMenu ? 'ring-2 ring-purple-300' : ''
                  }`}
                  aria-expanded={showSettingsMenu}
                  aria-haspopup="menu"
                >
                  {coachAvatarUrl ? (
                    <img
                      src={coachAvatarUrl}
                      alt={coachDisplayName || 'Coach'}
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-purple-100 text-sm font-semibold text-purple-700">
                      {coachInitials}
                    </span>
                  )}
                  <span className="sr-only">Open profile menu</span>
                </button>
                {showSettingsMenu && (
                  <div className="dashboard-settings-menu" role="menu">
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onOpenSettings?.();
                      }}
                    >
                      <User className="h-4 w-4" />
                      <span>View profile</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onDashboardTabChange('packages');
                      }}
                    >
                      <Package className="h-4 w-4" />
                      <span>Packages</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onOpenRevenue?.();
                      }}
                    >
                      <Receipt className="h-4 w-4" />
                      <span>Purchases &amp; revenue</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onDashboardTabChange('groups');
                      }}
                    >
                      <Users className="h-4 w-4" />
                      <span>Groups</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onDashboardTabChange('locations');
                      }}
                    >
                      <MapPin className="h-4 w-4" />
                      <span>Locations</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onOpenSettings?.();
                      }}
                    >
                      <Settings className="h-4 w-4" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onOpenProShop('supplies');
                      }}
                    >
                      <ShoppingBag className="h-4 w-4" />
                      <span>Coach supplies</span>
                    </button>
                    <button
                      type="button"
                      className="dashboard-settings-menu-item dashboard-settings-menu-item-danger"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        onLogout?.();
                      }}
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </nav>

      {showQuickActions && (
        <button
          type="button"
          aria-label="Close quick actions"
          className="dashboard-quick-actions-overlay"
          onClick={() => setShowQuickActions(false)}
        />
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 dashboard-main">
        <div className="flex flex-wrap items-center justify-between gap-3 dashboard-tabs-row">
          <div className="hidden w-full flex-wrap gap-2 dashboard-tabs sm:flex">
            {[
              { key: 'today', label: 'Today', icon: CalendarPlus },
              { key: 'calendar', label: 'Calendar', icon: Calendar },
              { key: 'students', label: 'Students', icon: Users },
              { key: 'groups', label: 'Groups', icon: Users },
              { key: 'packages', label: 'Packages', icon: Package },
              { key: 'locations', label: 'Locations', icon: MapPin },
              // Restrings, racket sales and coach supplies. Pay on court now lives under
              // Earnings, and Upcoming is linked from Today.
              { key: 'pro-shop', label: 'Pro Shop', icon: ShoppingBag },
              { key: 'earnings', label: 'Earnings', icon: DollarSign }
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-current={dashboardTab === tab.key ? 'page' : undefined}
                onClick={() => onDashboardTabChange(tab.key)}
                className={`flex w-full items-center justify-center space-x-2 rounded-lg px-4 py-2 text-sm font-medium sm:w-auto sm:justify-start ${
                  dashboardTab === tab.key
                    ? 'bg-purple-600 text-white shadow'
                    : 'border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                <tab.icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {actionItems.length > 0 && !dismissedActionBar && dashboardTab !== 'today' && (
          <div className="requests-alert-shell">
            <div className="notif-banner desktop-notif-banner">
              <div className="notif-header">
                <div className="notif-title">
                  <span>⚡</span>
                  <span>Requests</span>
                  <span className="notif-count">{requestsCount || actionItems.length}</span>
                </div>
                <button
                  type="button"
                  className="notif-dismiss"
                  onClick={() => setDismissedActionBar(true)}
                >
                  ×
                </button>
              </div>
              <div className="notif-body desktop-requests-list">
                {actionItems.map((item) => (
                  <div key={item.id} className="request-card">
                    <div className="request-top">
                      <div className="request-row">
                        <div className="request-avatar">{getInitials(item.name)}</div>
                        <div className="request-info">
                          <div className={`request-type-tag ${item.type === 'lesson' ? 'lesson' : item.type === 'new-player' ? 'new-player' : item.type === 'private' ? 'private' : 'roster'}`}>
                            {item.type === 'lesson' ? '🎾 Lesson Request' : item.type === 'new-player' ? '🌱 New Player' : item.type === 'private' ? '🎾 Private Lesson' : '👤 Roster Request'}
                          </div>
                          <div className="request-name">{item.name}</div>
                          {item.type === 'new-player'
                            ? <div className="request-meta">{item.detail}</div>
                            : item.info && <div className="request-meta">{item.info}</div>}
                          {item.type === 'private' && item.waiting ? <div className="request-meta">{item.detail}</div> : null}
                        </div>
                        <div className={`request-badge ${item.type === 'lesson' ? 'new' : item.type === 'new-player' ? 'new-player' : item.type === 'private' ? 'private' : 'roster'}`}>
                          {item.type === 'lesson' ? 'Lesson' : item.type === 'new-player' ? 'New player' : item.type === 'private' ? (item.waiting ? 'Waiting' : 'Private') : 'Roster'}
                        </div>
                      </div>
                    </div>
                    <div className="request-actions">
                      <button
                        type="button"
                        className="action-btn details"
                        onClick={item.onDetails || undefined}
                        disabled={!item.onDetails || Boolean(item.activeAction)}
                      >
                        Details
                      </button>
                      {!item.hideDecline && (
                        <button
                          type="button"
                          className="action-btn decline"
                          onClick={item.onDecline || undefined}
                          disabled={!item.onDecline || Boolean(item.activeAction)}
                        >
                          {item.activeAction === 'decline' ? 'Processing...' : item.declineLabel || 'Decline'}
                        </button>
                      )}
                      {item.acceptLabel !== '' && (
                        <button
                          type="button"
                          className={`action-btn ${item.acceptLabel === 'Approve' ? 'approve' : 'confirm'}`}
                          onClick={item.onAccept || undefined}
                          disabled={!item.onAccept || Boolean(item.activeAction)}
                        >
                          {item.activeAction === 'confirm' || item.activeAction === 'approve'
                            ? 'Processing...'
                            : `${item.plainAcceptLabel ? '' : '✓ '}${item.acceptLabel || (item.type === 'lesson' ? 'Confirm' : 'Approve')}`}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="notif-pagination">
                <button
                  type="button"
                  className="notif-page-btn"
                  onClick={goToPrevRequestPage}
                  disabled={!canGoToPrevRequestPage || requestsLoading}
                >
                  ← Prev
                </button>
                <span className="notif-page-indicator">Page {requestsPage}</span>
                <button
                  type="button"
                  className="notif-page-btn"
                  onClick={goToNextRequestPage}
                  disabled={!canGoToNextRequestPage}
                >
                  Next →
                </button>
              </div>
            </div>

            <div className="notif-banner mobile-notif-banner">
              <div className="notif-header">
                <div className="notif-title">
                  <span>⚡</span>
                  <span>Requests</span>
                  <span className="notif-count">{requestsCount || actionItems.length}</span>
                </div>
                <button
                  type="button"
                  className="notif-dismiss"
                  onClick={() => setDismissedActionBar(true)}
                >
                  ×
                </button>
              </div>
              <div className="notif-body">
                {actionItems.map((item) => (
                  <div key={`mobile-${item.id}`} className="request-card">
                    <div className="request-top">
                      <div className="request-row">
                        <div className="request-avatar">{getInitials(item.name)}</div>
                        <div className="request-info">
                          <div className={`request-type-tag ${item.type === 'lesson' ? 'lesson' : item.type === 'new-player' ? 'new-player' : item.type === 'private' ? 'private' : 'roster'}`}>
                            {item.type === 'lesson' ? '🎾 Lesson' : item.type === 'new-player' ? '🌱 New Player' : item.type === 'private' ? '🎾 Private Lesson' : '👤 Roster'}
                          </div>
                          <div className="request-name">{item.name}</div>
                          {item.type === 'new-player'
                            ? <div className="request-meta">{item.detail}</div>
                            : item.info && <div className="request-meta">{item.info}</div>}
                          {item.type === 'private' && item.waiting ? <div className="request-meta">{item.detail}</div> : null}
                        </div>
                        <div className={`request-badge ${item.type === 'lesson' ? 'new' : item.type === 'new-player' ? 'new-player' : item.type === 'private' ? 'private' : 'roster'}`}>
                          {item.type === 'lesson' ? 'New' : item.type === 'new-player' ? 'New player' : item.type === 'private' ? (item.waiting ? 'Waiting' : 'Private') : 'Roster'}
                        </div>
                      </div>
                    </div>
                    <div className="request-actions">
                      <button
                        type="button"
                        className="action-btn details"
                        onClick={item.onDetails || undefined}
                        disabled={!item.onDetails || Boolean(item.activeAction)}
                      >
                        Details
                      </button>
                      {!item.hideDecline && (
                        <button
                          type="button"
                          className="action-btn decline"
                          onClick={item.onDecline || undefined}
                          disabled={!item.onDecline || Boolean(item.activeAction)}
                        >
                          {item.activeAction === 'decline' ? 'Processing...' : item.declineLabel || 'Decline'}
                        </button>
                      )}
                      {item.acceptLabel !== '' && (
                        <button
                          type="button"
                          className={`action-btn ${item.acceptLabel === 'Approve' ? 'approve' : 'confirm'}`}
                          onClick={item.onAccept || undefined}
                          disabled={!item.onAccept || Boolean(item.activeAction)}
                        >
                          {item.activeAction === 'confirm' || item.activeAction === 'approve'
                            ? 'Processing...'
                            : `${item.plainAcceptLabel ? '' : '✓ '}${item.acceptLabel || (item.type === 'lesson' ? 'Confirm' : 'Approve')}`}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="notif-pagination">
                <button
                  type="button"
                  className="notif-page-btn"
                  onClick={goToPrevRequestPage}
                  disabled={!canGoToPrevRequestPage || requestsLoading}
                >
                  ← Prev
                </button>
                <span className="notif-page-indicator">Page {requestsPage}</span>
                <button
                  type="button"
                  className="notif-page-btn"
                  onClick={goToNextRequestPage}
                  disabled={!canGoToNextRequestPage}
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
        )}

        {dashboardTab === 'today' && (
          <TodayPage
            upcomingLessons={upcomingForList}
            todayLessonCount={todayLessons.length}
            cancelledLessons={cancelledLessons}
            requests={actionItems}
            googleEvents={googleEvents}
            calendarConnected={calendarConnected}
            onLessonSelect={onLessonSelect}
            coachName={profile?.name || profile?.full_name || profile?.first_name || ''}
            onViewFullCalendar={() => onDashboardTabChange('calendar')}
            onOpenUpcomingLessons={onOpenUpcomingLessons}
            proShopHref={proShopHref}
            onOpenProShop={onOpenProShop}
          />
        )}

        {dashboardTab === 'calendar' && (
          <CalendarSection
            calendarView={calendarView}
            onCalendarViewChange={onCalendarViewChange}
            currentDate={currentDate}
            onCurrentDateChange={onCurrentDateChange}
            onRangeChange={onRangeChange}
            lessons={bookedLessons}
            availability={
              Array.isArray(availabilityData?.schedule) && availabilityData.schedule.length > 0
                ? availabilityData.schedule
                : availabilityData
            }
            googleEvents={googleEvents}
            onLessonSelect={onLessonSelect}
            onAvailabilitySelect={handleAvailabilitySelect}
            onEmptySlotSelect={onEmptySlotSelect}
            onOpenAddAvailability={onOpenAddAvailability}
            onEditAvailabilityDay={onRequestAvailabilityOnboarding}
          />
        )}

        {dashboardTab === 'students' && (
          <StudentsSection
            studentSearchQuery={studentSearchQuery}
            onStudentSearchQueryChange={onStudentSearchQueryChange}
            studentsLoading={studentsLoading}
            studentsError={studentsError}
            onRefreshStudents={onRefreshStudents}
            filteredStudents={filteredStudents}
            rosterAction={rosterAction}
            onRosterUpdate={handleRosterUpdate}
            onStudentSelect={onStudentSelect}
            studentsHasMore={studentsHasMore}
            studentsLoadingMore={studentsLoadingMore}
            onLoadMoreStudents={onLoadMoreStudents}
            isPlayerBlocked={isPlayerBlocked}
            playerBlockActionId={playerBlockActionId}
            onTogglePlayerBlock={onTogglePlayerBlock}
          />
        )}

        {dashboardTab === 'earnings' && (
          <>
            <EarningsSection
              stats={statsData}
              onOpenTransactionsHistory={onOpenTransactionsHistory}
              onOpenPayoutHistory={onOpenPayoutHistory}
            />
            <PayOnCourtSection
              lessons={mergedLessons}
              onLessonSelect={onLessonSelect}
              onMarkedPaid={onRefreshSchedule}
            />
          </>
        )}

        {dashboardTab === 'pro-shop' && (
          <ProShopSection tab={proShopTab} onTabChange={tab => onOpenProShop(tab, { replace: true })} />
        )}

        {dashboardTab === 'pay-on-court' && (
          <PayOnCourtSection
            lessons={mergedLessons}
            onLessonSelect={onLessonSelect}
            onMarkedPaid={onRefreshSchedule}
          />
        )}

        {dashboardTab === 'packages' && (
          <PackagesSection
            packages={packages}
            packagesLoading={packagesLoading}
            packagesError={packagesError}
            onRefreshPackages={onRefreshPackages}
            onOpenCreatePackage={onOpenCreatePackage}
            onEditPackage={onEditPackage}
            onViewPackagePurchases={onViewPackagePurchases}
            onTogglePackageActive={onTogglePackageActive}
            onDeletePackage={onDeletePackage}
            currencyFormatter={currencyFormatter}
            formatLessonTypeLabel={formatLessonTypeLabel}
            formatValidityLabel={formatValidityLabel}
          />
        )}

        {dashboardTab === 'locations' && (
          <LocationsSection
            locationAction={locationAction}
            locationsLoading={locationsLoading}
            locationsError={locationsError}
            normalizedLocations={normalizedLocations}
            onDeleteLocation={handleDeleteLocation}
            onRefreshLocations={onRefreshLocations}
            onAddPlaceLocation={handleAddPlaceLocation}
          />
        )}


        {dashboardTab === 'groups' && (
          <CoachGroupsSection
            groups={Array.isArray(groupsData) ? groupsData : []}
            groupsLoading={groupsLoading}
            groupsError={groupsError}
            groupsActionError={groupsActionError}
            groupsSaving={groupsSaving}
            onRefreshGroups={onRefreshGroups}
            onCreateGroup={onCreateGroup}
            onUpdateGroup={onUpdateGroup}
            onDeleteGroup={onDeleteGroup}
            onViewGroup={onViewGroup}
            players={filteredStudents}
          />
        )}


      {declineModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Decline request</h3>
            <p className="mt-1 text-sm text-gray-500">Select a reason (required) and optionally include a message.</p>

            <label className="mt-4 block text-sm font-medium text-gray-700" htmlFor="decline-reason">Reason</label>
            <select
              id="decline-reason"
              value={declineModal.reason}
              onChange={(event) => setDeclineModal((previous) => ({ ...previous, reason: event.target.value, error: '' }))}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">Select reason</option>
              {DECLINE_REASON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>

            {declineModal.requestItem?.request_type === 'lesson_request' && (
              <div className="mt-4">
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={declineModal.suggestAlternativeTime}
                    onChange={(event) =>
                      setDeclineModal((previous) => ({ ...previous, suggestAlternativeTime: event.target.checked }))
                    }
                  />
                  Suggest alternative time
                </label>
                <input
                  type="text"
                  value={declineModal.alternativeTime}
                  onChange={(event) =>
                    setDeclineModal((previous) => ({ ...previous, alternativeTime: event.target.value }))
                  }
                  placeholder="Tuesday 6:00 PM"
                  className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <label className="mt-4 block text-sm font-medium text-gray-700" htmlFor="decline-message">Message (optional)</label>
            <textarea
              id="decline-message"
              value={declineModal.message}
              onChange={(event) => setDeclineModal((previous) => ({ ...previous, message: event.target.value }))}
              rows={3}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="Add a note for the player"
            />

            {declineModal.error && <p className="mt-2 text-sm text-red-600">{declineModal.error}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDeclineModal}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitDeclineModal}
                disabled={declineModal.submitting}
                className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-purple-300"
              >
                {declineModal.submitting ? 'Declining...' : 'Submit decline'}
              </button>
            </div>
          </div>
        </div>
      )}

      </main>

      <nav className="dashboard-bottom-nav">
        {[
          { key: 'today', label: 'Home', icon: '🏠' },
          { key: 'calendar', label: 'Calendar', icon: '📅' }
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => onDashboardTabChange(tab.key)}
            className={`dashboard-bottom-nav-item ${dashboardTab === tab.key ? 'active' : ''}`}
          >
            <span className="dashboard-bottom-nav-icon">{tab.icon}</span>
            <span className="dashboard-bottom-nav-label">{tab.label}</span>
          </button>
        ))}

        <div className="dashboard-bottom-nav-fab-slot" ref={addMenuRef}>
          <button
            type="button"
            className={`dashboard-bottom-nav-fab ${showAddMenu ? 'active' : ''}`}
            onClick={() => {
              setShowAddMenu((prev) => !prev);
              setShowSettingsMenu(false);
              setShowQuickActions(false);
              setShowNotificationsDropdown(false);
            }}
            aria-expanded={showAddMenu}
            aria-haspopup="menu"
          >
            <Plus className="h-6 w-6" />
            <span className="sr-only">Add</span>
          </button>
          {showAddMenu && (
            <div className="dashboard-add-menu" role="menu">
              <button
                type="button"
                className="dashboard-add-menu-item"
                onClick={() => {
                  setShowAddMenu(false);
                  onOpenCreateLesson?.();
                }}
              >
                <CalendarPlus className="h-4 w-4" />
                <span>Add lesson</span>
              </button>
              <button
                type="button"
                className="dashboard-add-menu-item"
                onClick={() => {
                  setShowAddMenu(false);
                  onRequestAvailabilityOnboarding?.();
                }}
              >
                <Edit className="h-4 w-4" />
                <span>Set availability</span>
              </button>
              <button
                type="button"
                className="dashboard-add-menu-item"
                onClick={() => {
                  setShowAddMenu(false);
                  onOpenAddAvailability?.();
                }}
              >
                <Clock className="h-4 w-4" />
                <span>Add one-off hours</span>
              </button>
            </div>
          )}
        </div>

        {[
          { key: 'students', label: 'Students', icon: '👥' },
          { key: 'earnings', label: 'Earnings', icon: '💵' },
          { key: 'pay-on-court', label: 'Pay court', icon: '💵' }
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => onDashboardTabChange(tab.key)}
            className={`dashboard-bottom-nav-item ${dashboardTab === tab.key ? 'active' : ''}`}
          >
            <span className="dashboard-bottom-nav-icon">{tab.icon}</span>
            <span className="dashboard-bottom-nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>

      <AvailabilityReminderSheet
        isOpen={showAvailabilityReminder}
        availability={availabilityData}
        onLooksGood={() => {
          markAvailabilityReviewed();
          setShowAvailabilityReminder(false);
        }}
        onUpdate={() => {
          markAvailabilityReviewed();
          setShowAvailabilityReminder(false);
          onOpenAddAvailability?.();
        }}
        onClose={() => setShowAvailabilityReminder(false)}
      />
    </div>
  );
};

export default DashboardPage;
