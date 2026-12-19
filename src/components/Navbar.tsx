import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Compass,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PieChart,
  Plus,
  Route,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../App';
import { DESTINATIONS } from '../data/sampleData';
import { PageId, SavedTripRecord } from '../types/trip';

interface NavbarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onCreateNewTrip: () => void;
  savedTrips: SavedTripRecord[];
  activeTripId: string | null;
  onSelectTrip: (tripId: string) => void;
  tripTitle: string;
  travellers: number;
  itineraryCount: number;
  userDisplayName: string;
  userEmail: string;
  onSignOut: () => Promise<void> | void;
  onLoadPreset: (preset: 'jaipur' | 'rishikesh' | 'goa') => Promise<void> | void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const NAV_ITEMS: {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'setup', label: 'Trip Setup', icon: SlidersHorizontal },
  { id: 'explore', label: 'Explore Places', icon: Compass },
  { id: 'itinerary', label: 'Itinerary', icon: Route },
  { id: 'budget', label: 'Budget Summary', icon: PieChart },
];

export function DesktopSidebar({
  activePage,
  onNavigate,
  onCreateNewTrip,
  savedTrips,
  activeTripId,
  onSelectTrip,
  itineraryCount,
  userDisplayName,
  userEmail,
  onSignOut,
  onLoadPreset,
  theme,
  onToggleTheme,
}: NavbarProps) {
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [busyPreset, setBusyPreset] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const accountLabel = userDisplayName || userEmail.split('@')[0] || 'Account';
  const activeRecord =
    savedTrips.find((r) => r.config.id === activeTripId) ?? savedTrips[0] ?? null;

  const handlePresetClick = async (preset: 'jaipur' | 'rishikesh' | 'goa') => {
    setBusyPreset(preset);
    try {
      await onLoadPreset(preset);
      setSamplesOpen(false);
    } finally {
      setBusyPreset(null);
    }
  };

  const handleLogoutClick = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <aside
      aria-label="Workspace Sidebar"
      className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-surface border-r border-line transition-colors duration-200"
    >
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-lg py-1"
        >
          <span className="w-8 h-8 rounded-lg bg-accent-tint border border-line-accent text-accent-ink flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-accent-ink" />
          </span>
          <span className="font-display text-base font-bold tracking-tight text-ink whitespace-nowrap">
            AI Travel Planner
          </span>
        </button>
      </div>

      {/* Primary Sidebar Navigation */}
      <div className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6">
        <nav aria-label="Primary Navigation" className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-ink-muted">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  isActive
                    ? 'bg-accent-tint text-accent-ink font-semibold border border-line-accent/60'
                    : 'text-ink-secondary font-medium hover:bg-surface-subtle hover:text-ink border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-accent-ink' : 'text-ink-muted'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'itinerary' && itineraryCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-accent-ink shrink-0">
                    {itineraryCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Trip Context */}
        <div className="pt-4 border-t border-divider space-y-2.5">
          <div className="px-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold tracking-wider text-ink-muted">
              Active Trip
            </p>
            <button
              type="button"
              onClick={onCreateNewTrip}
              className="text-[11px] font-semibold text-accent-ink hover:underline whitespace-nowrap"
            >
              + New
            </button>
          </div>

          {savedTrips.length > 0 && activeRecord ? (
            <div className="px-2 space-y-2">
              {savedTrips.length > 1 ? (
                <div className="relative">
                  <label htmlFor="sidebar-trip-switcher" className="sr-only">
                    Select active trip
                  </label>
                  <select
                    id="sidebar-trip-switcher"
                    value={activeRecord.config.id}
                    onChange={(e) => onSelectTrip(e.target.value)}
                    className="w-full appearance-none pl-3 pr-8 py-2 rounded-xl border border-input-border bg-surface-subtle text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-focus truncate"
                  >
                    {savedTrips.map((record) => (
                      <option key={record.config.id} value={record.config.id}>
                        {record.config.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-ink-muted pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              ) : (
                <div className="px-3 py-2.5 rounded-xl bg-surface-subtle border border-line">
                  <p className="text-xs font-semibold text-ink truncate">
                    {activeRecord.config.title}
                  </p>
                </div>
              )}
              <div className="px-1.5 flex items-center gap-1.5 text-[11px] text-ink-secondary">
                <MapPin className="w-3 h-3 text-accent shrink-0" />
                <span className="truncate">
                  {DESTINATIONS[activeRecord.config.destinationId].name} ·{' '}
                  <span className="tabular-nums">{activeRecord.config.travellers}</span> travellers
                </span>
              </div>
            </div>
          ) : (
            <div className="px-3">
              <p className="text-xs text-ink-muted leading-relaxed">
                No saved trip selected yet.
              </p>
            </div>
          )}
        </div>

        {/* Quick Sample Trip Launcher */}
        <div className="pt-4 border-t border-divider px-2">
          <button
            type="button"
            onClick={() => setSamplesOpen((prev) => !prev)}
            aria-expanded={samplesOpen}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            <span>Quick Sample Trips</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                samplesOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {samplesOpen && (
            <div className="mt-2 grid grid-cols-3 gap-1.5 px-1">
              {(['jaipur', 'rishikesh', 'goa'] as const).map((presetKey) => (
                <button
                  key={presetKey}
                  type="button"
                  disabled={Boolean(busyPreset)}
                  onClick={() => void handlePresetClick(presetKey)}
                  className="px-2 py-1.5 text-[11px] font-medium rounded-lg border border-line-strong bg-surface-subtle text-ink hover:border-line-accent hover:text-accent-ink disabled:opacity-60 transition-colors capitalize"
                >
                  {busyPreset === presetKey ? '...' : presetKey}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sidebar Bottom Account & Theme Controls */}
      <div className="p-3.5 border-t border-line space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-accent" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-accent-ink" />
            )}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </span>
          <span className="text-[11px] text-ink-muted">
            {theme === 'dark' ? 'Dark' : 'Light'}
          </span>
        </button>

        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-accent text-on-accent flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink truncate">
                {accountLabel}
              </p>
              <p className="text-[11px] text-ink-muted truncate">
                {userEmail}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            disabled={isSigningOut}
            aria-label="Sign out"
            title="Sign out"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-status-danger hover:bg-status-danger-bg transition-colors shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            {isSigningOut ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogOut className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}

export function Navbar(props: NavbarProps) {
  const {
    activePage,
    onNavigate,
    onCreateNewTrip,
    savedTrips,
    activeTripId,
    onSelectTrip,
    tripTitle,
    travellers,
    itineraryCount,
    userDisplayName,
    userEmail,
    onSignOut,
    onLoadPreset,
    theme,
    onToggleTheme,
  } = props;

  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busyPreset, setBusyPreset] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const popoverContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileOpen && !mobileMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        profileOpen &&
        popoverContainerRef.current &&
        !popoverContainerRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen, mobileMenuOpen]);

  const handleNav = (page: PageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
    setProfileOpen(false);
  };

  const handlePresetClick = async (preset: 'jaipur' | 'rishikesh' | 'goa') => {
    setBusyPreset(preset);
    try {
      await onLoadPreset(preset);
      setProfileOpen(false);
      setMobileMenuOpen(false);
    } finally {
      setBusyPreset(null);
    }
  };

  const handleLogoutClick = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
      setProfileOpen(false);
      setMobileMenuOpen(false);
    } finally {
      setIsSigningOut(false);
    }
  };

  const accountLabel = userDisplayName || userEmail.split('@')[0] || 'Account';
  const activeNavItem = NAV_ITEMS.find((i) => i.id === activePage) ?? NAV_ITEMS[0];
  const activeRecord =
    savedTrips.find((r) => r.config.id === activeTripId) ?? savedTrips[0] ?? null;

  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-surface/95 backdrop-blur-sm border-b border-line transition-colors duration-200">
        <div className="h-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Left: Mobile Drawer Button + Brand (on < lg) | Contextual Breadcrumb (on lg+) */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-line bg-surface-subtle text-ink hover:bg-surface-hover shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="lg:hidden flex items-center gap-2 text-left whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-lg py-1"
            >
              <span className="w-7 h-7 rounded-lg bg-accent-tint border border-line-accent text-accent-ink flex items-center justify-center shrink-0">
                <Compass className="w-4 h-4 text-accent-ink" />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-ink truncate">
                AI Travel Planner
              </span>
            </button>

            {/* Desktop Contextual Breadcrumb */}
            <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
              <span className="text-ink-secondary whitespace-nowrap">
                {tripTitle || 'Workspace'}
              </span>
              <span className="text-line-emphasis" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-ink whitespace-nowrap truncate">
                {activeNavItem.label}
              </span>
            </div>
          </div>

          {/* Right: Primary Action + Mobile/Tablet Theme & Account Controls */}
          <div ref={popoverContainerRef} className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:w-auto sm:h-auto sm:px-3 sm:py-2 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-ink transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-accent" />
                  <span className="hidden sm:inline sm:ml-1.5">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-accent-ink" />
                  <span className="hidden sm:inline sm:ml-1.5">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 gap-2 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-sm text-ink transition-colors shrink-0 max-w-[170px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Open account menu"
              aria-expanded={profileOpen}
              aria-haspopup="dialog"
            >
              <span className="w-6 h-6 rounded-md bg-accent text-on-accent flex items-center justify-center shrink-0">
                <User className="w-3.5 h-3.5" />
              </span>
              <span className="hidden sm:inline text-xs font-medium truncate">
                {accountLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setProfileOpen(false);
                onCreateNewTrip();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Trip</span>
            </button>

            {/* Mobile/Tablet Account Popover */}
            {profileOpen && (
              <div
                role="dialog"
                aria-label="Account and Workspace Controls"
                className="lg:hidden absolute right-0 top-12 w-72 sm:w-80 bg-surface border border-line-strong rounded-2xl shadow-[var(--shadow-popover)] p-4 z-50"
              >
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-divider">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">
                      {accountLabel}
                    </p>
                    <p className="text-xs text-ink-secondary truncate">
                      {userEmail}
                    </p>
                    <p className="text-[11px] text-accent-ink mt-1 truncate">
                      {tripTitle
                        ? `${tripTitle} · ${travellers} ${travellers === 1 ? 'traveller' : 'travellers'}`
                        : 'No active trip selected'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileOpen(false)}
                    className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle rounded-xl transition-colors shrink-0"
                    aria-label="Close account menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-medium text-ink-secondary mb-2">
                    Create Quick Sample Trip
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['jaipur', 'rishikesh', 'goa'] as const).map((presetKey) => (
                      <button
                        key={presetKey}
                        type="button"
                        disabled={Boolean(busyPreset)}
                        onClick={() => void handlePresetClick(presetKey)}
                        className="px-2 py-1.5 text-xs font-medium rounded-lg border border-line-strong bg-surface-subtle text-ink hover:border-line-accent hover:text-accent-ink disabled:opacity-60 transition-colors capitalize"
                      >
                        {busyPreset === presetKey ? 'Saving...' : presetKey}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleLogoutClick()}
                  disabled={isSigningOut}
                  className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl bg-surface-subtle hover:bg-status-danger-bg border border-line hover:border-[var(--status-danger-border)] text-ink hover:text-status-danger disabled:opacity-60 transition-colors"
                >
                  {isSigningOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[#112523]/70 backdrop-blur-[2px]"
          />

          <nav
            aria-label="Mobile Navigation"
            className="relative z-10 w-72 max-w-[85vw] h-full bg-surface border-r border-line flex flex-col justify-between overflow-y-auto"
          >
            <div>
              <div className="h-16 px-4 flex items-center justify-between border-b border-line">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-accent-tint border border-line-accent text-accent-ink flex items-center justify-center shrink-0">
                    <Compass className="w-4 h-4 text-accent-ink" />
                  </span>
                  <span className="font-display text-base font-bold text-ink">
                    AI Travel Planner
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3.5 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const isActive = activePage === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                        isActive
                          ? 'bg-accent-tint text-accent-ink font-semibold border border-line-accent/60'
                          : 'text-ink-secondary font-medium hover:bg-surface-subtle hover:text-ink border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-accent-ink' : 'text-ink-muted'
                          }`}
                        />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'itinerary' && itineraryCount > 0 && (
                        <span className="text-xs font-mono tabular-nums text-accent-ink">
                          {itineraryCount} stops
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {savedTrips.length > 0 && activeRecord && (
                <div className="px-4 py-3 border-t border-divider space-y-2">
                  <label
                    htmlFor="mobile-trip-switcher"
                    className="block text-[11px] font-semibold tracking-wider text-ink-muted"
                  >
                    Active Trip
                  </label>
                  <select
                    id="mobile-trip-switcher"
                    value={activeRecord.config.id}
                    onChange={(e) => {
                      onSelectTrip(e.target.value);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-input-border bg-surface-subtle text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    {savedTrips.map((record) => (
                      <option key={record.config.id} value={record.config.id}>
                        {record.config.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="px-4 py-3 border-t border-divider">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onCreateNewTrip();
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-on-accent text-xs font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Trip</span>
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-line space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">
                    {accountLabel}
                  </p>
                  <p className="text-[11px] text-ink-muted truncate">
                    {userEmail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogoutClick()}
                  disabled={isSigningOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-status-danger hover:bg-status-danger-bg shrink-0 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
