import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BedSnapshot, SimAction, SseEvent } from "@drip-sense/contracts";
import {
  IVBagSVG,
  PrototypeBanner,
  STATE_META,
  formatElapsed,
  formatEta,
  formatRate,
  formatVolume,
} from "@drip-sense/ui";
import {
  Activity,
  BarChart3,
  Battery,
  Bell,
  Box,
  Grid,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Moon,
  Search,
  Settings,
  Sun,
  Table2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ApiClientError, api, playStationChime } from "./api.js";
import { AdminView } from "./components/AdminView.js";
import { AlarmsView } from "./components/AlarmsView.js";
import { AnalyticsView } from "./components/AnalyticsView.js";
import { BedDetailDrawer } from "./components/BedDetailDrawer.js";
import { WardFloorplan } from "./components/WardFloorplan.js";
import { useUiStore } from "./store.js";

const Ward3D = lazy(() => import("./components/Ward3D.js"));

function LoginScreen({ onSuccess }: { onSuccess: () => void }) {
  const isDev = import.meta.env.DEV;
  const [username, setUsername] = useState(isDev ? "nurse" : "");
  const [password, setPassword] = useState(isDev ? "nurse12345" : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(username, password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--ds-bg)]">
      <PrototypeBanner />
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="ds-card w-full max-w-md p-7 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ds-accent)] text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Drip-Sense Ward Station</h1>
              <p className="text-xs text-[var(--ds-text-muted)]">Offline-first local hub dashboard</p>
            </div>
          </div>

          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">
                Username
              </label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2 text-sm focus:border-[var(--ds-accent)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ds-text-muted)]">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] px-3 py-2 text-sm focus:border-[var(--ds-accent)] focus:outline-none"
              />
            </div>
            {error && (
              <div className="rounded-lg bg-[var(--ds-crit-soft)] px-3 py-2 text-xs font-medium text-[var(--ds-crit)]">
                {error}
              </div>
            )}
            <button
              disabled={busy}
              type="submit"
              className="w-full rounded-lg bg-[var(--ds-accent)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--ds-accent-hover)] disabled:opacity-60"
            >
              {busy ? "Signing in…" : "Sign In to Ward Station"}
            </button>
          </form>

          {isDev && (
            <div className="mt-5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface-muted)] p-3 text-[11px] text-[var(--ds-text-muted)]">
              <div className="font-semibold text-[var(--ds-text)]">Local Dev Accounts</div>
              <div className="mt-1 flex justify-between font-mono">
                <span>nurse / nurse12345</span>
                <button type="button" onClick={() => { setUsername("nurse"); setPassword("nurse12345"); }} className="text-[var(--ds-accent)] hover:underline">Fill</button>
              </div>
              <div className="mt-0.5 flex justify-between font-mono">
                <span>admin / admin12345</span>
                <button type="button" onClick={() => { setUsername("admin"); setPassword("admin12345"); }} className="text-[var(--ds-accent)] hover:underline">Fill</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function App() {
  const qc = useQueryClient();
  const ui = useUiStore();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [sseState, setSseState] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [nowTick, setNowTick] = useState(Date.now());
  const [simSpeed, setSimSpeed] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const audioMutedRef = useRef(ui.audioMuted);

  useEffect(() => {
    audioMutedRef.current = ui.audioMuted;
  }, [ui.audioMuted]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", ui.nightMode);
  }, [ui.nightMode]);

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    retry: (count, err) => !(err instanceof ApiClientError && err.status === 401) && count < 1,
  });

  const authed = !!meQuery.data?.user;

  const bedsQuery = useQuery({
    queryKey: ["beds"],
    queryFn: api.beds,
    enabled: authed,
  });
  const profilesQuery = useQuery({
    queryKey: ["profiles"],
    queryFn: api.profiles,
    enabled: authed,
  });
  const alarmsQuery = useQuery({
    queryKey: ["alarms"],
    queryFn: () => api.alarms(),
    enabled: authed,
    refetchInterval: 20_000,
  });
  const analyticsQuery = useQuery({
    queryKey: ["analytics"],
    queryFn: () => api.analytics(),
    enabled: authed,
    refetchInterval: 30_000,
  });

  // Live Server-Sent Events stream with automatic reconnect
  useEffect(() => {
    if (!authed) return;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    function connect() {
      if (closed) return;
      setSseState("connecting");
      source = new EventSource("/api/events", { withCredentials: true });
      source.onopen = () => setSseState("live");
      source.onmessage = (msg) => {
        try {
          const ev = JSON.parse(msg.data) as SseEvent;
          if (ev.type === "bed.updated") {
            qc.setQueryData<{ beds: BedSnapshot[]; at: number; simulatorEnabled: boolean; simSpeed: number }>(
              ["beds"],
              (prev) => {
                if (!prev) return prev;
                const exists = prev.beds.some((b) => b.id === ev.bed.id);
                const nextBeds = exists
                  ? prev.beds.map((b) => (b.id === ev.bed.id ? ev.bed : b))
                  : [...prev.beds, ev.bed];
                return { ...prev, beds: nextBeds, at: Date.now() };
              },
            );
          } else if (ev.type === "alarm.updated") {
            void qc.invalidateQueries({ queryKey: ["alarms"] });
            void qc.invalidateQueries({ queryKey: ["analytics"] });
            if (!ev.alarm.clearedAt && !ev.alarm.ackedAt && !audioMutedRef.current) {
              if (ev.alarm.severity === "critical" || ev.alarm.severity === "warning") {
                playStationChime(ev.alarm.severity);
              }
            }
          } else if (ev.type === "sim.speed") {
            setSimSpeed(ev.speed);
          }
        } catch {
          // Ignore malformed event
        }
      };
      source.onerror = () => {
        source?.close();
        setSseState("reconnecting");
        retryTimer = setTimeout(() => {
          void qc.invalidateQueries({ queryKey: ["beds"] });
          connect();
        }, 3000);
      };
    }

    connect();
    return () => {
      closed = true;
      source?.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [authed, qc]);

  // Sync simulator speed from hub
  useEffect(() => {
    if (bedsQuery.data?.simSpeed) setSimSpeed(bedsQuery.data.simSpeed);
  }, [bedsQuery.data?.simSpeed]);

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT";
      const store = useUiStore.getState();
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        store.setSelectedBedId(null);
      } else if (!typing && e.key.toLowerCase() === "d") {
        store.toggleNightMode();
      } else if (!typing && e.key.toLowerCase() === "m") {
        store.toggleAudioMuted();
      } else if (!typing && e.key.toLowerCase() === "f") {
        if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {});
        else void document.exitFullscreen().catch(() => {});
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const beds = bedsQuery.data?.beds ?? [];
  const simulatorEnabled = meQuery.data?.simulatorEnabled ?? false;

  const sortedBeds = useMemo(() => {
    const q = ui.search.trim().toLowerCase();
    return [...beds]
      .filter((b) => {
        if (q && !b.label.toLowerCase().includes(q) && !b.zone.toLowerCase().includes(q) && !(b.device?.serial.toLowerCase().includes(q))) {
          return false;
        }
        if (ui.filter === "attention") return STATE_META[b.state].rank <= 6;
        if (ui.filter === "critical") return STATE_META[b.state].tone === "critical";
        if (ui.filter === "offline") return !b.online;
        if (ui.filter === "empty") return !b.infusion;
        return true;
      })
      .sort((a, b) => {
        const ra = STATE_META[a.state].rank;
        const rb = STATE_META[b.state].rank;
        if (ra !== rb) return ra - rb;
        return (a.minutesLeft ?? 9999) - (b.minutesLeft ?? 9999);
      });
  }, [beds, ui.filter, ui.search]);

  const unackedCritical = useMemo(
    () =>
      (alarmsQuery.data?.alarms ?? []).filter(
        (a) => a.clearedAt === null && a.ackedAt === null && a.severity === "critical",
      ),
    [alarmsQuery.data],
  );

  const selectedBed = beds.find((b) => b.id === ui.selectedBedId) ?? null;

  if (meQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--ds-bg)] text-sm text-[var(--ds-text-muted)]">
        Connecting to Drip-Sense local hub…
      </div>
    );
  }

  if (!authed) {
    return <LoginScreen onSuccess={() => void qc.invalidateQueries({ queryKey: ["me"] })} />;
  }

  async function handleAck(alarmId: number) {
    setActionError(null);
    try {
      await api.ackAlarm(alarmId);
      await qc.invalidateQueries({ queryKey: ["alarms"] });
      await qc.invalidateQueries({ queryKey: ["beds"] });
      await qc.invalidateQueries({ queryKey: ["analytics"] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to acknowledge alarm");
    }
  }

  async function handleSimAction(action: SimAction) {
    setActionError(null);
    try {
      const res = await api.simAction(action);
      if (res.speed) setSimSpeed(res.speed);
      await qc.invalidateQueries({ queryKey: ["beds"] });
      await qc.invalidateQueries({ queryKey: ["alarms"] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Simulator action failed");
    }
  }

  async function handleLogout() {
    setActionError(null);
    try {
      await api.logout();
    } catch {
      // Clear local session state even if hub logout request fails
    } finally {
      qc.clear();
      void qc.invalidateQueries({ queryKey: ["me"] });
    }
  }

  const critCount = beds.filter((b) => STATE_META[b.state].tone === "critical").length;
  const warnCount = beds.filter((b) => STATE_META[b.state].tone === "warning").length;
  const offlineCount = beds.filter((b) => !b.online).length;
  const disturbedCount = beds.filter((b) => STATE_META[b.state].tone === "disturbed").length;

  return (
    <div className="min-h-screen bg-[var(--ds-bg)] pb-10">
      <div className="no-print">
        <PrototypeBanner compact />
        {simulatorEnabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" /> SIMULATOR ACTIVE — SYNTHETIC TELEMETRY
            </span>
            <div className="flex items-center gap-1.5">
              <span>Speed:</span>
              {[1, 10, 30, 60].map((sp) => (
                <button
                  key={sp}
                  onClick={() => void handleSimAction({ action: "set_speed", speed: sp })}
                  className={`rounded px-2 py-0.5 font-mono ${
                    simSpeed === sp ? "bg-amber-600 text-white" : "bg-[var(--ds-surface)]/80 hover:bg-[var(--ds-surface)]"
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top Navigation */}
      <header className="no-print sticky top-0 z-30 border-b border-[var(--ds-border)] bg-[var(--ds-surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ds-accent)] text-white">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold leading-none">Drip-Sense</div>
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--ds-text-muted)]">
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      sseState === "live" ? "bg-emerald-500" : sseState === "reconnecting" ? "bg-amber-500 animate-pulse" : "bg-slate-400"
                    }`}
                  />
                  {sseState === "live" ? "Live SSE" : sseState === "reconnecting" ? "Reconnecting…" : "Connecting"}
                </div>
              </div>
            </div>

            <nav className="flex gap-1">
              {[
                { id: "ward", label: "Ward", icon: Grid },
                { id: "alarms", label: "Alarms", icon: Bell, badge: unackedCritical.length },
                { id: "analytics", label: "Analytics & Handover", icon: BarChart3 },
                { id: "admin", label: "Fleet & Admin", icon: Settings },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = ui.activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => ui.setActiveTab(tab.id as typeof ui.activeTab)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]"
                        : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{tab.label}</span>
                    {tab.badge ? (
                      <span className="rounded-full bg-[var(--ds-crit)] px-1.5 py-0.2 text-[10px] font-bold text-white ds-tabular">
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={ui.toggleAudioMuted}
              title="Toggle station audio chime (M)"
              className="rounded-lg border border-[var(--ds-border)] p-1.5 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
            >
              {ui.audioMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              onClick={ui.toggleNightMode}
              title="Toggle Day/Night Shift theme (D)"
              className="rounded-lg border border-[var(--ds-border)] p-1.5 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
            >
              {ui.nightMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => {
                if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {});
                else void document.exitFullscreen().catch(() => {});
              }}
              title="Toggle wallboard fullscreen (F)"
              className="hidden rounded-lg border border-[var(--ds-border)] p-1.5 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)] sm:inline-flex"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <span className="ml-1 hidden rounded-md bg-[var(--ds-surface-muted)] px-2 py-1 font-mono text-[11px] sm:inline">
              {meQuery.data?.user.username} ({meQuery.data?.user.role})
            </span>
            <button
              onClick={() => void handleLogout()}
              title="Sign out"
              className="rounded-lg border border-[var(--ds-border)] p-1.5 text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Sticky Critical Alarm Ticker */}
      {unackedCritical.length > 0 && (
        <div className="no-print border-b border-[var(--ds-crit-border)]/40 bg-[var(--ds-crit-soft)] px-4 py-2">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--ds-crit)]">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--ds-crit)] animate-pulse" />
              <span>
                {unackedCritical.length} unacknowledged critical alarm(s):{" "}
                {unackedCritical.slice(0, 3).map((a) => `${a.bedLabel ?? "?"} (${a.type.replaceAll("_", " ")}, ${formatElapsed(nowTick - a.raisedAt)})`).join(" · ")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const first = unackedCritical[0];
                  if (first?.bedId) ui.setSelectedBedId(first.bedId);
                }}
                className="rounded bg-[var(--ds-crit)] px-2.5 py-1 font-semibold text-white hover:opacity-90"
              >
                Inspect Bed
              </button>
              <button
                onClick={() => {
                  const first = unackedCritical[0];
                  if (first) void handleAck(first.id);
                }}
                className="rounded border border-[var(--ds-crit-border)]/50 bg-[var(--ds-surface)] px-2.5 py-1 font-semibold text-[var(--ds-crit)]"
              >
                Ack Top (Log Only)
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1600px] px-4 pt-5">
        {actionError && (
          <div role="alert" className="no-print mb-4 flex items-center justify-between rounded-lg border border-[var(--ds-crit-border)]/50 bg-[var(--ds-crit-soft)] px-4 py-2 text-xs font-medium text-[var(--ds-crit)]">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} className="ml-4 font-semibold underline">Dismiss</button>
          </div>
        )}
        {ui.activeTab === "ward" && (
          <div className="space-y-4">
            {/* Summary Strip + Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {[
                  { id: "all", label: `All (${beds.length})` },
                  { id: "attention", label: `Needs Attention (${critCount + warnCount + offlineCount + disturbedCount})` },
                  { id: "critical", label: `Critical (${critCount})` },
                  { id: "offline", label: `Offline (${offlineCount})` },
                  { id: "empty", label: `Idle (${beds.filter((b) => !b.infusion).length})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => ui.setFilter(f.id as typeof ui.filter)}
                    className={`rounded-full px-3 py-1 font-semibold ds-tabular ${
                      ui.filter === f.id
                        ? "bg-[var(--ds-accent)] text-white"
                        : "border border-[var(--ds-border)] bg-[var(--ds-surface)] text-[var(--ds-text-muted)] hover:bg-[var(--ds-surface-muted)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ds-text-subtle)]" />
                  <input
                    ref={searchRef}
                    value={ui.search}
                    onChange={(e) => ui.setSearch(e.target.value)}
                    placeholder="Search bed (/)"
                    className="w-40 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] py-1.5 pl-8 pr-2.5 text-xs focus:border-[var(--ds-accent)] focus:outline-none sm:w-52"
                  />
                </div>
                <div className="flex rounded-lg border border-[var(--ds-border)] bg-[var(--ds-surface)] p-0.5">
                  {[
                    { id: "3d", icon: Box, title: "3D ward" },
                    { id: "cards", icon: Grid, title: "Priority cards" },
                    { id: "table", icon: Table2, title: "Compact matrix" },
                    { id: "floorplan", icon: MapIcon, title: "Ward floorplan" },
                  ].map((v) => {
                    const Icon = v.icon;
                    return (
                      <button
                        key={v.id}
                        title={v.title}
                        onClick={() => ui.setViewMode(v.id as typeof ui.viewMode)}
                        className={`rounded-md p-1.5 ${
                          ui.viewMode === v.id
                            ? "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]"
                            : "text-[var(--ds-text-muted)]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {ui.viewMode === "3d" && (
              <Suspense fallback={<div className="ds-card p-10 text-center text-sm text-[var(--ds-text-muted)]">Loading 3D ward…</div>}>
                <Ward3D
                  beds={sortedBeds}
                  selectedId={ui.selectedBedId}
                  nightMode={ui.nightMode}
                  onSelect={(id) => ui.setSelectedBedId(id)}
                />
              </Suspense>
            )}

            {ui.viewMode === "cards" && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {sortedBeds.map((bed) => {
                  const meta = STATE_META[bed.state];
                  const borderTone =
                    meta.tone === "critical"
                      ? "border-[var(--ds-crit-border)] ds-crit-pulse"
                      : meta.tone === "warning"
                        ? "border-[var(--ds-warn-border)]"
                        : meta.tone === "offline"
                          ? "border-dashed border-[var(--ds-offline)]"
                          : meta.tone === "disturbed"
                            ? "border-[var(--ds-disturbed)]/60"
                            : "border-[var(--ds-border)]";

                  return (
                    <button
                      key={bed.id}
                      onClick={() => ui.setSelectedBedId(bed.id)}
                      className={`ds-card group flex flex-col justify-between border-2 p-4 text-left transition-transform hover:-translate-y-0.5 hover:shadow-md ${borderTone}`}
                    >
                      <div className="flex w-full items-start justify-between">
                        <div>
                          <div className="text-lg font-bold tracking-tight">{bed.label}</div>
                          <div className="text-[10px] text-[var(--ds-text-subtle)]">{bed.zone}</div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            meta.tone === "critical"
                              ? "bg-[var(--ds-crit-soft)] text-[var(--ds-crit)]"
                              : meta.tone === "warning"
                                ? "bg-[var(--ds-warn-soft)] text-[var(--ds-warn)]"
                                : meta.tone === "disturbed"
                                  ? "bg-[var(--ds-disturbed-soft)] text-[var(--ds-disturbed)]"
                                  : meta.tone === "offline"
                                    ? "bg-[var(--ds-offline-soft)] text-[var(--ds-offline)]"
                                    : meta.tone === "ok"
                                      ? "bg-[var(--ds-ok-soft)] text-[var(--ds-ok)]"
                                      : "bg-[var(--ds-surface-muted)] text-[var(--ds-text-muted)]"
                          }`}
                        >
                          {meta.symbol} {meta.shortLabel}
                        </span>
                      </div>

                      <div className="my-3 flex items-center gap-3">
                        <IVBagSVG
                          volumeMl={bed.volumeMl}
                          nominalMl={bed.nominalMl}
                          rateMlH={bed.rateMlH}
                          state={bed.state}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1 ds-tabular">
                          <div className="font-mono text-2xl font-bold leading-none">
                            {bed.volumeMl !== null ? Math.round(bed.volumeMl) : "—"}
                            <span className="ml-0.5 text-xs font-medium text-[var(--ds-text-subtle)]">
                              mL
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ds-text-muted)]">
                            <span>{formatRate(bed.rateMlH)}</span>
                            <span className="font-semibold">{formatEta(bed.minutesLeft)}</span>
                          </div>
                          <div className="mt-1 truncate text-[10px] text-[var(--ds-text-subtle)]">
                            {bed.infusion?.profileName ?? "No active bag"}
                          </div>
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between border-t border-[var(--ds-border)] pt-2 text-[10px] text-[var(--ds-text-subtle)] ds-tabular">
                        <span className="inline-flex items-center gap-1">
                          {bed.online ? (
                            <Wifi className="h-3 w-3 text-[var(--ds-ok)]" />
                          ) : (
                            <WifiOff className="h-3 w-3 text-[var(--ds-offline)]" />
                          )}
                          {bed.device?.serial ?? "—"}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            bed.battery !== null && bed.battery <= 15
                              ? "font-bold text-[var(--ds-warn)]"
                              : ""
                          }`}
                        >
                          <Battery className="h-3 w-3" />
                          {bed.battery !== null ? `${Math.round(bed.battery)}%` : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {ui.viewMode === "table" && (
              <div className="ds-card overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--ds-border)] bg-[var(--ds-surface-muted)] text-[11px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
                    <tr>
                      <th className="px-4 py-2.5">Bed</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Container</th>
                      <th className="px-4 py-2.5">Volume</th>
                      <th className="px-4 py-2.5">Rate</th>
                      <th className="px-4 py-2.5">ETA</th>
                      <th className="px-4 py-2.5">Battery</th>
                      <th className="px-4 py-2.5">Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ds-border)] ds-tabular">
                    {sortedBeds.map((bed) => {
                      const meta = STATE_META[bed.state];
                      return (
                        <tr
                          key={bed.id}
                          onClick={() => ui.setSelectedBedId(bed.id)}
                          className="cursor-pointer hover:bg-[var(--ds-surface-muted)]/70"
                        >
                          <td className="px-4 py-2.5 font-bold">{bed.label}</td>
                          <td className="px-4 py-2.5 text-xs font-semibold">{meta.symbol} {meta.label}</td>
                          <td className="px-4 py-2.5 text-xs text-[var(--ds-text-muted)]">{bed.infusion?.profileName ?? "—"}</td>
                          <td className="px-4 py-2.5 font-mono">{formatVolume(bed.volumeMl)}</td>
                          <td className="px-4 py-2.5 font-mono">{formatRate(bed.rateMlH)}</td>
                          <td className="px-4 py-2.5 font-mono">{formatEta(bed.minutesLeft)}</td>
                          <td className="px-4 py-2.5 font-mono">{bed.battery !== null ? `${Math.round(bed.battery)}%` : "—"}</td>
                          <td className="px-4 py-2.5 text-xs">{bed.online ? "Online" : "Offline"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {ui.viewMode === "floorplan" && (
              <WardFloorplan
                beds={sortedBeds}
                onSelect={(id) => ui.setSelectedBedId(id)}
                onMove={async (bedId, x, y, zone) => {
                  await api.saveLayout(bedId, { x, y, zone });
                  await qc.invalidateQueries({ queryKey: ["beds"] });
                }}
              />
            )}
          </div>
        )}

        {ui.activeTab === "alarms" && (
          <AlarmsView alarms={alarmsQuery.data?.alarms ?? []} onAck={handleAck} />
        )}

        {ui.activeTab === "analytics" && (
          <AnalyticsView summary={analyticsQuery.data} beds={beds} nightMode={ui.nightMode} />
        )}

        {ui.activeTab === "admin" && (
          <AdminView isAdmin={meQuery.data?.user.role === "admin"} />
        )}
      </main>

      {selectedBed && (
        <BedDetailDrawer
          key={selectedBed.id}
          bed={selectedBed}
          profiles={profilesQuery.data?.profiles ?? []}
          simulatorEnabled={simulatorEnabled}
          nightMode={ui.nightMode}
          onClose={() => ui.setSelectedBedId(null)}
          onAck={handleAck}
          onSimAction={handleSimAction}
        />
      )}
    </div>
  );
}
