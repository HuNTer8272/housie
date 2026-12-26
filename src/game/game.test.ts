import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callFor, numberWords, spokenCall } from "./calls";
import { BOGEY_FINE, isClaimValid, requiredNumbers } from "./prizes";
import { columnRange, generateTicket, groupOf, rowNumbers, shuffledDeck, ticketNumbers } from "./ticket";
import { Room, type RoomHooks } from "../server/room";

describe("generateTicket", () => {
  it("always deals 15 unique numbers from 1-90, five per row", () => {
    for (let i = 0; i < 2000; i++) {
      const t = generateTicket();
      expect(t).toHaveLength(3);
      t.forEach((row) => {
        expect(row).toHaveLength(9);
        expect(row.filter((n) => n !== null)).toHaveLength(5);
      });
      const nums = ticketNumbers(t);
      expect(new Set(nums).size).toBe(15);
      nums.forEach((n) => expect(n >= 1 && n <= 90).toBe(true));
    }
  });

  it("scrambles numbers instead of keeping them in decade columns", () => {
    let outOfColumn = 0;
    let unsortedRows = 0;
    for (let i = 0; i < 200; i++) {
      const t = generateTicket();
      t.forEach((row) => {
        row.forEach((n, c) => {
          if (n === null) return;
          const [lo, hi] = columnRange(c);
          if (n < lo || n > hi) outOfColumn++;
        });
        const nums = row.filter((n): n is number => n !== null);
        if (nums.join() !== [...nums].sort((a, b) => a - b).join()) unsortedRows++;
      });
    }
    expect(outOfColumn).toBeGreaterThan(2000); // nearly all of the 3000 numbers
    expect(unsortedRows).toBeGreaterThan(500); // nearly all of the 600 rows
  });

  it("gives each number a colour group", () => {
    expect(groupOf(5)).toBe(0);
    expect(groupOf(47)).toBe(4);
    expect(groupOf(90)).toBe(8);
  });
});

describe("deck and calls", () => {
  it("deals 1-90 once each", () => {
    expect([...shuffledDeck()].sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
  });
  it("reads every number in words, with a punchline for some", () => {
    for (let n = 1; n <= 90; n++) {
      expect(numberWords(n)).toMatch(/^[A-Z][a-z-]+$/);
      expect(callFor(n).length).toBeGreaterThan(0);
    }
    expect(numberWords(47)).toBe("Forty-seven");
    expect(numberWords(90)).toBe("Ninety");
    expect(callFor(69)).toBe("Nice");
    expect(callFor(52)).toBe("Fifty-two"); // no punchline: plain
    expect(spokenCall(69)).toBe("Sixty-nine. Nice.");
    expect(spokenCall(47)).toBe("Agent Forty-seven"); // doesn't say the number twice
  });
});

describe("isClaimValid", () => {
  const t = generateTicket();
  const all = new Set(ticketNumbers(t));

  it("needs the numbers to be called and marked", () => {
    const top = new Set(rowNumbers(t, 0));
    expect(isClaimValid(t, "topLine", top, top)).toBe(true);
    expect(isClaimValid(t, "topLine", top, new Set())).toBe(false); // marked but never called
    expect(isClaimValid(t, "topLine", new Set(), top)).toBe(false); // called but not marked
    expect(isClaimValid(t, "middleLine", top, top)).toBe(false);
  });

  it("early five counts any five", () => {
    const five = new Set(ticketNumbers(t).slice(0, 5));
    const four = new Set(ticketNumbers(t).slice(0, 4));
    expect(isClaimValid(t, "earlyFive", five, five)).toBe(true);
    expect(isClaimValid(t, "earlyFive", four, all)).toBe(false);
  });

  it("four corners uses the ends of the top and bottom rows", () => {
    const corners = requiredNumbers(t, "fourCorners")!;
    expect(corners).toEqual([
      rowNumbers(t, 0)[0],
      rowNumbers(t, 0)[4],
      rowNumbers(t, 2)[0],
      rowNumbers(t, 2)[4],
    ]);
    expect(isClaimValid(t, "fourCorners", new Set(corners), new Set(corners))).toBe(true);
  });

  it("full house needs all fifteen", () => {
    expect(isClaimValid(t, "fullHouse", all, all)).toBe(true);
    const fourteen = new Set([...all].slice(1));
    expect(isClaimValid(t, "fullHouse", fourteen, all)).toBe(false);
  });
});

describe("Room", () => {
  let hooks: RoomHooks & { toasts: string[] };
  beforeEach(() => {
    vi.useFakeTimers();
    const toasts: string[] = [];
    hooks = { toasts, changed: () => {}, chat: () => {}, kicked: () => {}, toast: (_to, _k, text) => toasts.push(text) };
  });
  afterEach(() => vi.useRealTimers());

  const newRoom = () => new Room({ code: "ABCDE", name: "Test", isPrivate: false, maxPlayers: 4, callIntervalMs: 3000 }, hooks);

  it("makes the first human the host and only lets the host start", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "Kai", token: "rocket" });
    const b = room.addPlayer({ name: "Kai", token: "rocket" });
    if (typeof a === "string" || typeof b === "string") throw new Error("seat failed");
    expect(room.hostId).toBe(a.id);
    expect(b.name).toBe("Kai 2");
    expect(b.token).not.toBe("rocket");
    expect(room.start(b.id)).toMatch(/host/);
    expect(room.start(a.id)).toBeNull();
    expect(room.phase).toBe("playing");
    expect(room.addPlayer({ name: "Late", token: "pizza" })).toMatch(/under way/);
  });

  it("calls numbers on the server timer", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.start(a.id);
    expect(room.called).toHaveLength(0);
    vi.advanceTimersByTime(3000);
    expect(room.called).toHaveLength(1);
    vi.advanceTimersByTime(3000 * 4);
    expect(room.called).toHaveLength(5);
    room.pause(a.id);
    vi.advanceTimersByTime(30_000);
    expect(room.called).toHaveLength(5);
    room.resume(a.id);
    vi.advanceTimersByTime(3000);
    expect(room.called).toHaveLength(6);
  });

  it("refuses to mark numbers that were not called", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.start(a.id);
    const n = ticketNumbers(room.privateFor(a.id).ticket!)[0];
    expect(room.daub(a.id, n)).toBe(false);
  });

  it("fines and jails a false claim, then pays a true one", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.start(a.id);

    room.claim(a.id, "topLine");
    expect(room.snapshot().players[0].balance).toBe(-BOGEY_FINE);
    expect(room.snapshot().players[0].inJail).toBe(true);
    expect(room.prizes.topLine).toBeNull();

    // Call until the whole top row is out, marking along the way.
    const top = rowNumbers(room.privateFor(a.id).ticket!, 0);
    vi.advanceTimersByTime(3000);
    while (!top.every((n) => room.called.includes(n))) vi.advanceTimersByTime(3000);
    top.forEach((n) => room.daub(a.id, n));

    room.claim(a.id, "topLine"); // still in jail?
    if (room.prizes.topLine === null) {
      vi.advanceTimersByTime(10_000);
      room.claim(a.id, "topLine");
    }
    expect(room.prizes.topLine?.winnerId).toBe(a.id);
    expect(room.snapshot().players[0].balance).toBe(150 - BOGEY_FINE);

    room.claim(a.id, "topLine");
    expect(room.snapshot().players[0].balance).toBe(150 - BOGEY_FINE); // no double pay
  });

  it("ends when every number is out, and bots claim prizes on their own", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.addBot(a.id);
    room.addBot(a.id);
    room.start(a.id);
    vi.advanceTimersByTime(3000 * 95 + 20_000);
    expect(room.phase).toBe("finished");
    const won = Object.values(room.prizes).filter(Boolean);
    expect(won.length).toBeGreaterThan(0);
    expect(room.prizes.fullHouse).not.toBeNull();
  });

  it("speeds the caller up a little near the end", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.start(a.id);
    vi.advanceTimersByTime(3000);
    expect(room.tension()).toBe(0);
    const early = room.snapshot().callWaitMs;
    expect(early).toBe(3000);
    // Nobody marks, so the game runs through the deck.
    while (room.called.length < 88) vi.advanceTimersByTime(500);
    const late = room.snapshot();
    expect(late.tension).toBeGreaterThan(0.8);
    expect(late.callWaitMs).toBeLessThan(2500);
    expect(late.callWaitMs).toBeGreaterThanOrEqual(2000);
  });

  it("freezes marking while in jail", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.start(a.id);
    const nums = ticketNumbers(room.privateFor(a.id).ticket!);
    vi.advanceTimersByTime(3000);
    while (!nums.some((n) => room.called.includes(n))) vi.advanceTimersByTime(3000);
    const hit = nums.find((n) => room.called.includes(n))!;
    room.claim(a.id, "fullHouse"); // bogey
    expect(room.daub(a.id, hit)).toBe(false);
    room.pause(a.id);
    vi.advanceTimersByTime(10_100);
    expect(room.daub(a.id, hit)).toBe(true);
  });

  it("cleans swearing out of chat", () => {
    const msgs: string[] = [];
    hooks.chat = (m) => msgs.push(m.text);
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.sendChat(a.id, "you fuck");
    room.sendChat(a.id, "f u c k this");
    room.sendChat(a.id, "chutiya hai");
    room.sendChat(a.id, "gg well played");
    expect(msgs[0]).not.toMatch(/fuck/i);
    expect(msgs[1]).not.toMatch(/f\s*u\s*c\s*k/i);
    expect(msgs[2]).not.toMatch(/chutiya/i);
    expect(msgs[3]).toBe("gg well played");
  });

  it("ignores a stale socket dropping after a rejoin", () => {
    const room = newRoom();
    const a = room.addPlayer({ name: "A", token: "rocket", socketId: "s1" }) as Exclude<ReturnType<Room["addPlayer"]>, string>;
    room.reconnect(a.id, "s2");
    room.disconnect(a.id, "s1");
    expect(room.snapshot().players[0].connected).toBe(true);
  });
});
