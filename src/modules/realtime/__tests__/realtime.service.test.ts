import { describe, it, expect } from "vitest";
import { RealtimeBus, type RealtimeEvent } from "../realtime.service";

describe("RealtimeBus (Stage 6: Monotonic IDs, Replay Buffer, Subscriber Isolation)", () => {
  it("assigns monotonic event IDs, notifies subscribers, and replays missed events via getEventsSince", () => {
    const bus = new RealtimeBus();
    const received: RealtimeEvent[] = [];

    const unsub = bus.subscribe((e) => received.push(e));
    const e1 = bus.publish("signup.created", { userId: "u1" });
    const e2 = bus.publish("log.created", { logId: "l1" });
    unsub();
    const e3 = bus.publish("fuel.created", { entryId: "f1" });

    expect(e1.id).toBe(1);
    expect(e2.id).toBe(2);
    expect(e3.id).toBe(3);
    expect(received.map((e) => e.id)).toEqual([1, 2]);
    expect(bus.getLatestEventId()).toBe(3);
    expect(bus.getEventsSince(1).map((e) => e.type)).toEqual([
      "log.created",
      "fuel.created",
    ]);
  });

  it("isolates throwing subscribers so healthy subscribers still receive events", () => {
    const bus = new RealtimeBus();
    const okEvents: RealtimeEvent[] = [];

    bus.subscribe(() => {
      throw new Error("broken stream");
    });
    bus.subscribe((e) => okEvents.push(e));

    bus.publish("log.updated", { logId: "l2" });
    expect(okEvents).toHaveLength(1);
    expect(okEvents[0].type).toBe("log.updated");
  });
});
