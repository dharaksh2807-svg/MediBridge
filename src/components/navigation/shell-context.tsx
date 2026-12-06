"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type {
  CanonicalRoleCode,
  ForecastHorizonDays,
  GlobalSearchItem,
  ShellFacilitySummary,
  ShellNotificationItem,
  ShellUserProfile,
} from "../shared/types";
import {
  MOCK_DEMO_USERS,
  MOCK_FACILITIES,
  MOCK_NAV_BADGE_COUNTS,
  MOCK_NOTIFICATIONS,
  MOCK_SEARCH_ITEMS,
} from "./mock-shell-data";
import type { NavBadgeKey } from "./nav-config";

export type RoutingEngineHealth = "SIMULATED_FALLBACK" | "OSRM_LIVE";

export interface ShellContextValue {
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  user: ShellUserProfile;
  switchDemoRole: (role: CanonicalRoleCode) => void;
  facilities: ShellFacilitySummary[];
  accessibleFacilities: ShellFacilitySummary[];
  /** Null means "All Accessible Facilities". */
  activeFacilityId: string | null;
  selectedFacility: ShellFacilitySummary | null;
  setActiveFacilityId: (facilityId: string | null) => void;
  forecastHorizon: ForecastHorizonDays;
  setForecastHorizon: (days: ForecastHorizonDays) => void;
  hasActiveFilters: boolean;
  resetGlobalFilters: () => void;
  withShellParams: (href: string) => string;
  notifications: ShellNotificationItem[];
  unreadCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  searchItems: GlobalSearchItem[];
  navBadges: Partial<Record<NavBadgeKey, number>>;
  routingHealth: RoutingEngineHealth;
  customBreadcrumbLabels: Record<string, string>;
  setCustomBreadcrumbLabel: (pathOrSegment: string, label: string) => void;
}

const ShellContext = React.createContext<ShellContextValue | null>(null);

export interface ShellProviderProps {
  children: React.ReactNode;
  initialUser?: ShellUserProfile;
  initialFacilities?: ShellFacilitySummary[];
  initialNotifications?: ShellNotificationItem[];
  initialSearchItems?: GlobalSearchItem[];
  initialBadges?: Partial<Record<NavBadgeKey, number>>;
  routingHealth?: RoutingEngineHealth;
}

function parseHorizon(raw: string | null): ForecastHorizonDays {
  if (raw === "7" || raw === "7d") return 7;
  if (raw === "30" || raw === "30d") return 30;
  return 14;
}

export function ShellProvider({
  children,
  initialUser,
  initialFacilities,
  initialNotifications,
  initialSearchItems,
  initialBadges,
  routingHealth = "SIMULATED_FALLBACK",
}: ShellProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [mobileNavPath, setMobileNavPath] = React.useState<string | null>(null);
  const mobileNavOpen = mobileNavPath === pathname;
  const setMobileNavOpen = React.useCallback(
    (open: boolean) => {
      setMobileNavPath(open ? pathname : null);
    },
    [pathname],
  );
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);

  const [user, setUser] = React.useState<ShellUserProfile>(
    () => initialUser ?? MOCK_DEMO_USERS.PLATFORM_ADMIN,
  );
  const [notifications, setNotifications] = React.useState<ShellNotificationItem[]>(
    () => initialNotifications ?? MOCK_NOTIFICATIONS,
  );
  const [customBreadcrumbLabels, setCustomBreadcrumbLabels] = React.useState<
    Record<string, string>
  >({});

  const facilities = initialFacilities ?? MOCK_FACILITIES;
  const searchItems = initialSearchItems ?? MOCK_SEARCH_ITEMS;

  const accessibleFacilities = React.useMemo(() => {
    if (user.roles.includes("PLATFORM_ADMIN")) {
      return facilities;
    }
    if (user.facilityIds.length === 0) {
      return [];
    }
    return facilities.filter((f) => user.facilityIds.includes(f.id));
  }, [facilities, user]);

  const urlFacilityId = searchParams.get("facilityId");
  const activeFacilityId = React.useMemo(() => {
    if (
      urlFacilityId &&
      accessibleFacilities.some((f) => f.id === urlFacilityId)
    ) {
      return urlFacilityId;
    }
    if (!user.roles.includes("PLATFORM_ADMIN") && accessibleFacilities.length === 1) {
      return accessibleFacilities[0].id;
    }
    return null;
  }, [urlFacilityId, accessibleFacilities, user.roles]);

  const selectedFacility = React.useMemo(
    () =>
      activeFacilityId
        ? accessibleFacilities.find((f) => f.id === activeFacilityId) ?? null
        : null,
    [accessibleFacilities, activeFacilityId],
  );

  const forecastHorizon = parseHorizon(searchParams.get("horizon"));

  const updateUrlParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value) next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const setActiveFacilityId = React.useCallback(
    (facilityId: string | null) => {
      updateUrlParams({ facilityId });
    },
    [updateUrlParams],
  );

  const setForecastHorizon = React.useCallback(
    (days: ForecastHorizonDays) => {
      updateUrlParams({ horizon: days === 14 ? null : `${days}d` });
    },
    [updateUrlParams],
  );

  const hasActiveFilters =
    Boolean(searchParams.get("facilityId")) ||
    Boolean(searchParams.get("horizon"));

  const resetGlobalFilters = React.useCallback(() => {
    updateUrlParams({ facilityId: null, horizon: null });
  }, [updateUrlParams]);

  const withShellParams = React.useCallback(
    (href: string) => {
      const facilityParam = searchParams.get("facilityId");
      const horizonParam = searchParams.get("horizon");
      if (!facilityParam && !horizonParam) return href;

      const [basePath, existingQuery] = href.split("?");
      const params = new URLSearchParams(existingQuery ?? "");
      if (facilityParam && !params.has("facilityId")) {
        params.set("facilityId", facilityParam);
      }
      if (horizonParam && !params.has("horizon")) {
        params.set("horizon", horizonParam);
      }
      const qs = params.toString();
      return qs ? `${basePath}?${qs}` : basePath;
    },
    [searchParams],
  );

  // Global Cmd+K / Ctrl+K shortcut for Command Search
  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const unreadCount = React.useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications],
  );

  const markNotificationRead = React.useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }, []);

  const markAllNotificationsRead = React.useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const switchDemoRole = React.useCallback((role: CanonicalRoleCode) => {
    setUser(MOCK_DEMO_USERS[role]);
  }, []);

  const setCustomBreadcrumbLabel = React.useCallback(
    (pathOrSegment: string, label: string) => {
      setCustomBreadcrumbLabels((prev) => {
        if (prev[pathOrSegment] === label) return prev;
        return { ...prev, [pathOrSegment]: label };
      });
    },
    [],
  );

  const navBadges: Partial<Record<NavBadgeKey, number>> = React.useMemo(
    () =>
      initialBadges !== undefined
        ? { ...initialBadges, unreadNotifications: unreadCount }
        : {
            ...MOCK_NAV_BADGE_COUNTS,
            unreadNotifications: unreadCount,
          },
    [initialBadges, unreadCount],
  );

  const value: ShellContextValue = {
    mobileNavOpen,
    setMobileNavOpen,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebarCollapsed: () => setSidebarCollapsed((prev) => !prev),
    searchOpen,
    setSearchOpen,
    user,
    switchDemoRole,
    facilities,
    accessibleFacilities,
    activeFacilityId,
    selectedFacility,
    setActiveFacilityId,
    forecastHorizon,
    setForecastHorizon,
    hasActiveFilters,
    resetGlobalFilters,
    withShellParams,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    searchItems,
    navBadges,
    routingHealth,
    customBreadcrumbLabels,
    setCustomBreadcrumbLabel,
  };

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShell(): ShellContextValue {
  const ctx = React.useContext(ShellContext);
  if (!ctx) {
    throw new Error("useShell must be used inside ShellProvider");
  }
  return ctx;
}
