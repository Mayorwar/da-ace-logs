export type RealtimeEventType =
  | "signup.created"
  | "realtor.status_changed"
  | "log.created"
  | "log.updated"
  | "log.reverted"
  | "fuel.created"
  | "fuel.reverted";

export interface RealtimeEvent {
  id: number;
  type: RealtimeEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}

type Listener = (event: RealtimeEvent) => void;

const MAX_BUFFER_SIZE = 100;

export class RealtimeBus {
  private readonly listeners = new Set<Listener>();
  private readonly buffer: RealtimeEvent[] = [];
  private seq = 0;

  publish(
    type: RealtimeEventType,
    payload: Record<string, unknown> = {}
  ): RealtimeEvent {
    const event: RealtimeEvent = {
      id: ++this.seq,
      type,
      timestamp: new Date().toISOString(),
      payload,
    };

    this.buffer.push(event);
    if (this.buffer.length > MAX_BUFFER_SIZE) {
      this.buffer.splice(0, this.buffer.length - MAX_BUFFER_SIZE);
    }

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors so one broken stream never breaks others
      }
    }

    return event;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getLatestEventId(): number {
    return this.seq;
  }

  getEventsSince(sinceId: number): RealtimeEvent[] {
    if (!Number.isFinite(sinceId) || sinceId < 0) return [];
    return this.buffer.filter((e) => e.id > sinceId);
  }

  getSubscriberCount(): number {
    return this.listeners.size;
  }

  reset(): void {
    this.listeners.clear();
    this.buffer.length = 0;
    this.seq = 0;
  }
}

const globalForRealtime = globalThis as unknown as {
  realtimeBus: RealtimeBus | undefined;
};

export const realtimeBus = globalForRealtime.realtimeBus ?? new RealtimeBus();

if (process.env.NODE_ENV !== "production") {
  globalForRealtime.realtimeBus = realtimeBus;
}
