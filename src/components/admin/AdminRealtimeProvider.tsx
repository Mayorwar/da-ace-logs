"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useToast } from "@/components/ui";
import type { RealtimeEvent, RealtimeEventType } from "@/modules/realtime";

export type RealtimeConnectionMode = "connecting" | "live" | "polling";

type Subscriber = (event: {
  type: RealtimeEventType | "poll.changed";
  payload?: Record<string, unknown>;
}) => void;

interface AdminRealtimeContextValue {
  mode: RealtimeConnectionMode;
  pendingCount: number;
  subscribe: (fn: Subscriber) => () => void;
}

const AdminRealtimeContext = createContext<AdminRealtimeContextValue | null>(
  null
);

const ALL_EVENT_TYPES: RealtimeEventType[] = [
  "signup.created",
  "realtor.status_changed",
  "log.created",
  "log.updated",
  "log.reverted",
  "fuel.created",
  "fuel.reverted",
];

const POLL_INTERVAL_MS = 5000;
const SSE_RETRY_MS = 20_000;

export function AdminRealtimeProvider({
  initialPendingCount,
  children,
}: {
  initialPendingCount: number;
  children: React.ReactNode;
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<RealtimeConnectionMode>("connecting");
  const [pendingCount, setPendingCount] = useState<number>(initialPendingCount);

  const listenersRef = useRef<Set<Subscriber>>(new Set());
  const lastEventIdRef = useRef<number>(0);
  const watermarkRef = useRef<string | null>(null);
  const seenEventIdsRef = useRef<Set<number>>(new Set());

  const emitToSubscribers = useCallback(
    (event: {
      type: RealtimeEventType | "poll.changed";
      payload?: Record<string, unknown>;
    }) => {
      for (const fn of listenersRef.current) {
        try {
          fn(event);
        } catch {
          // Isolate consumer errors
        }
      }
    },
    []
  );

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      if (seenEventIdsRef.current.has(event.id)) return;
      seenEventIdsRef.current.add(event.id);
      if (seenEventIdsRef.current.size > 200) {
        const first = seenEventIdsRef.current.values().next().value;
        if (typeof first === "number") seenEventIdsRef.current.delete(first);
      }
      lastEventIdRef.current = Math.max(lastEventIdRef.current, event.id);

      if (event.type === "signup.created") {
        showToast("New realtor sign-up received!", "info");
        setPendingCount((c) => c + 1);
      } else if (event.type === "log.created") {
        showToast("New daily log submitted.", "info");
      } else if (event.type === "fuel.created" || event.type === "fuel.reverted") {
        showToast("Company fuel record updated.", "info");
      }

      emitToSubscribers({ type: event.type, payload: event.payload });
    },
    [emitToSubscribers, showToast]
  );

  useEffect(() => {
    setPendingCount(initialPendingCount);
  }, [initialPendingCount]);

  useEffect(() => {
    let active = true;
    let eventSource: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const runPollOnce = async () => {
      if (!active || document.visibilityState === "hidden") return;
      try {
        const res = await fetch(
          `/api/v1/admin/realtime/poll?sinceId=${lastEventIdRef.current}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          latestEventId?: number;
          events?: RealtimeEvent[];
          pendingCount?: number;
          watermark?: string;
        };

        if (!active) return;

        if (typeof data.pendingCount === "number") {
          setPendingCount(data.pendingCount);
        }

        const receivedEvents = data.events ?? [];
        if (receivedEvents.length > 0) {
          for (const ev of receivedEvents) {
            handleRealtimeEvent(ev);
          }
        } else if (
          data.watermark &&
          watermarkRef.current !== null &&
          watermarkRef.current !== data.watermark
        ) {
          // Cross-process DB change detected via audit watermark
          emitToSubscribers({ type: "poll.changed" });
        }

        if (typeof data.latestEventId === "number") {
          lastEventIdRef.current = Math.max(
            lastEventIdRef.current,
            data.latestEventId
          );
        }
        if (data.watermark) {
          watermarkRef.current = data.watermark;
        }
      } catch {
        // Silent retry on next interval
      }
    };

    const startPollingFallback = () => {
      if (!active) return;
      setMode("polling");
      if (!pollTimer) {
        runPollOnce();
        pollTimer = setInterval(runPollOnce, POLL_INTERVAL_MS);
      }
      if (!retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          connectSse();
        }, SSE_RETRY_MS);
      }
    };

    const connectSse = () => {
      if (!active) return;
      if (typeof EventSource === "undefined") {
        startPollingFallback();
        return;
      }

      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      const url =
        lastEventIdRef.current > 0
          ? `/api/v1/admin/realtime/stream?sinceId=${lastEventIdRef.current}`
          : "/api/v1/admin/realtime/stream";

      const es = new EventSource(url);
      eventSource = es;

      es.addEventListener("connected", (e) => {
        if (!active) return;
        stopPolling();
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        setMode("live");
        try {
          const parsed = JSON.parse((e as MessageEvent).data) as {
            latestEventId?: number;
          };
          if (typeof parsed.latestEventId === "number") {
            lastEventIdRef.current = Math.max(
              lastEventIdRef.current,
              parsed.latestEventId
            );
          }
        } catch {
          // Ignore malformed connected frame
        }
      });

      for (const eventType of ALL_EVENT_TYPES) {
        es.addEventListener(eventType, (e) => {
          if (!active) return;
          try {
            const parsed = JSON.parse((e as MessageEvent).data) as RealtimeEvent;
            handleRealtimeEvent(parsed);
          } catch {
            // Ignore malformed event
          }
        });
      }

      es.onerror = () => {
        if (!active) return;
        es.close();
        if (eventSource === es) {
          eventSource = null;
        }
        startPollingFallback();
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        runPollOnce();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    connectSse();

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      stopPolling();
      if (retryTimer) clearTimeout(retryTimer);
      if (eventSource) eventSource.close();
    };
  }, [emitToSubscribers, handleRealtimeEvent]);

  const subscribe = useCallback((fn: Subscriber) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  return (
    <AdminRealtimeContext.Provider value={{ mode, pendingCount, subscribe }}>
      {children}
    </AdminRealtimeContext.Provider>
  );
}

/**
 * Subscribe a Super Admin view to specific realtime event types (plus polling fallback changes).
 */
export function useAdminRealtime(
  eventTypes: RealtimeEventType[],
  onMatch: () => void
) {
  const ctx = useContext(AdminRealtimeContext);
  const callbackRef = useRef(onMatch);
  const typesKey = eventTypes.join(",");

  useEffect(() => {
    callbackRef.current = onMatch;
  }, [onMatch]);

  useEffect(() => {
    if (!ctx) return;
    const allowed = new Set<string>(typesKey.split(",").filter(Boolean));
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const unsub = ctx.subscribe((event) => {
      if (event.type === "poll.changed" || allowed.has(event.type)) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          callbackRef.current();
        }, 250);
      }
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsub();
    };
  }, [ctx, typesKey]);

  return {
    mode: ctx?.mode ?? "connecting",
    pendingCount: ctx?.pendingCount ?? 0,
  };
}

export function LiveStatusPill() {
  const ctx = useContext(AdminRealtimeContext);
  const mode = ctx?.mode ?? "connecting";

  const config =
    mode === "live"
      ? {
          label: "Live",
          dotColor: "var(--accent-emerald)",
          bg: "var(--accent-emerald-soft)",
          textColor: "var(--accent-emerald)",
          pulse: true,
        }
      : mode === "polling"
        ? {
            label: "Auto-sync",
            dotColor: "var(--accent-sky)",
            bg: "var(--accent-sky-soft)",
            textColor: "var(--accent-sky)",
            pulse: false,
          }
        : {
            label: "Connecting",
            dotColor: "var(--accent-gold)",
            bg: "var(--accent-gold-soft)",
            textColor: "var(--accent-gold)",
            pulse: true,
          };

  return (
    <span
      title={
        mode === "live"
          ? "Connected via Server-Sent Events (live updates)"
          : mode === "polling"
            ? "Short-polling fallback active (every 5s)"
            : "Establishing live connection..."
      }
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
      style={{ background: config.bg, color: config.textColor }}
    >
      <span
        className={`h-2 w-2 rounded-full ${config.pulse ? "animate-pulse" : ""}`}
        style={{ background: config.dotColor }}
      />
      <span className="hidden sm:inline">{config.label}</span>
    </span>
  );
}
