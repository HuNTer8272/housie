import { randomUUID } from "node:crypto";
import { BOGEY_FINE, JAIL_MS, PRIZES, PRIZE_BY_ID, isClaimValid } from "../game/prizes";
import { generateTicket, shuffledDeck, ticketNumbers } from "../game/ticket";
import { TOKEN_IDS } from "../game/tokens";
import { clean } from "./filter";
import type {
  ChatMessage,
  LogEntry,
  Phase,
  PrivateState,
  PrizeClaim,
  PrizeId,
  RoomSnapshot,
  RoomSummary,
  Ticket,
  TokenId,
} from "../game/types";

const BOT_NAMES = ["NightOwl", "Kai", "Zoya", "neon_rook", "Ivy", "Rey", "lofi.luna", "Ace", "Mira", "Vik", "pixelpanda", "Sana"];

export const MIN_INTERVAL_MS = 2_500;
export const MAX_INTERVAL_MS = 12_000;
export const MAX_PLAYERS = 8;
/** Pause before the first number, so everyone sees their ticket first. */
const FIRST_CALL_DELAY_MS = 3_000;
/** The fastest the caller ever goes, even at full tension. */
const MIN_TENSE_INTERVAL_MS = 2_000;
/** After the 90th number, how long players have to make last claims. */
const LAST_CALL_GRACE_MS = 12_000;
/** A dropped player keeps their seat in the lobby for this long. */
const RECONNECT_GRACE_MS = 20_000;

type Timer = ReturnType<typeof setTimeout>;

interface PlayerRecord {
  id: string;
  name: string;
  token: TokenId;
  isBot: boolean;
  connected: boolean;
  socketId: string | null;
  joinedAt: number;
  balance: number;
  wins: PrizeId[];
  ticket: Ticket | null;
  marks: Set<number>;
  jailedUntil: number;
}

export interface RoomHooks {
  /** Public or private state changed: push fresh state to everyone. */
  changed(): void;
  /** to = null means everyone at the table. */
  toast(to: string | null, kind: "prize" | "bogey" | "info", text: string): void;
  chat(msg: ChatMessage): void;
  kicked(playerId: string, socketId: string | null): void;
}

export interface RoomOptions {
  code: string;
  name: string;
  isPrivate: boolean;
  maxPlayers: number;
  callIntervalMs: number;
}

const emptyPrizes = (): Record<PrizeId, PrizeClaim | null> =>
  Object.fromEntries(PRIZES.map((p) => [p.id, null])) as Record<PrizeId, PrizeClaim | null>;

export const clampInterval = (ms: number) =>
  Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, Math.round(Number(ms) || 5000)));
export const clampPlayers = (n: number) => Math.min(MAX_PLAYERS, Math.max(2, Math.round(Number(n) || 6)));

export class Room {
  readonly code: string;
  name: string;
  readonly isPrivate: boolean;
  maxPlayers: number;
  callIntervalMs: number;

  phase: Phase = "lobby";
  hostId = "";
  called: number[] = [];
  prizes = emptyPrizes();
  log: LogEntry[] = [];
  chat: ChatMessage[] = [];
  nextCallAt: number | null = null;
  callWaitMs = 0;
  /** When the last connected human left; the registry uses it to close empty tables. */
  emptySince: number | null = null;

  private players = new Map<string, PlayerRecord>();
  private deck: number[] = [];
  private pausedRemaining = 0;
  private callTimer: Timer | null = null;
  private botTimers = new Set<Timer>();
  private otherTimers = new Set<Timer>();
  private seq = 0;

  constructor(
    opts: RoomOptions,
    private hooks: RoomHooks,
    private rand: () => number = Math.random,
  ) {
    this.code = opts.code;
    this.name = opts.name;
    this.isPrivate = opts.isPrivate;
    this.maxPlayers = clampPlayers(opts.maxPlayers);
    this.callIntervalMs = clampInterval(opts.callIntervalMs);
  }

  // ---------- seating ----------

  addPlayer(input: { name: string; token: TokenId; isBot?: boolean; socketId?: string }): PlayerRecord | string {
    if (this.phase === "playing" || this.phase === "paused") {
      return "That game is already under way. Join when the round ends.";
    }
    if (this.players.size >= this.maxPlayers) return "That table is full.";

    const p: PlayerRecord = {
      id: randomUUID(),
      name: this.uniqueName(input.name),
      token: this.freeToken(input.token),
      isBot: !!input.isBot,
      connected: true,
      socketId: input.socketId ?? null,
      joinedAt: Date.now() + this.players.size, // keeps seat order stable when several join in one tick
      balance: 0,
      wins: [],
      ticket: null,
      marks: new Set(),
      jailedUntil: 0,
    };
    this.players.set(p.id, p);
    if (!this.hostId && !p.isBot) this.hostId = p.id;
    if (!p.isBot) this.emptySince = null;
    return p;
  }

  /** Re-seat a human who refreshed or dropped. */
  reconnect(playerId: string, socketId: string): PlayerRecord | null {
    const p = this.players.get(playerId);
    if (!p || p.isBot) return null;
    p.connected = true;
    p.socketId = socketId;
    this.emptySince = null;
    if (!this.hostId) this.hostId = p.id;
    return p;
  }

  /** socketId guards against a stale socket dropping after the player already rejoined on a new one. */
  disconnect(playerId: string, socketId: string) {
    const p = this.players.get(playerId);
    if (!p || p.socketId !== socketId) return;
    p.connected = false;
    p.socketId = null;
    if (this.humansConnected() === 0) this.emptySince = Date.now();
    this.later(this.otherTimers, RECONNECT_GRACE_MS, () => {
      if (p.connected || !this.players.has(p.id)) return;
      if (this.phase === "lobby" || this.phase === "finished") this.removePlayer(p.id);
      else if (this.hostId === p.id) this.transferHost();
      this.hooks.changed();
    });
  }

  leave(playerId: string) {
    const p = this.players.get(playerId);
    if (!p) return;
    if (this.phase === "lobby" || this.phase === "finished") {
      this.removePlayer(playerId);
    } else {
      // Mid-game the seat stays for the scoreboard, but it no longer acts.
      p.connected = false;
      p.socketId = null;
      if (this.hostId === playerId) this.transferHost();
    }
    if (this.humansConnected() === 0) this.emptySince = Date.now();
  }

  addBot(byId: string): string | null {
    if (byId !== this.hostId) return "Only the host can add players.";
    const taken = new Set([...this.players.values()].map((p) => p.name));
    const free = BOT_NAMES.filter((n) => !taken.has(n));
    const name = free.length ? free[Math.floor(this.rand() * free.length)] : "Bot";
    const res = this.addPlayer({ name, token: TOKEN_IDS[Math.floor(this.rand() * TOKEN_IDS.length)], isBot: true });
    return typeof res === "string" ? res : null;
  }

  kick(byId: string, targetId: string): string | null {
    if (byId !== this.hostId) return "Only the host can remove players.";
    if (byId === targetId) return "You can't remove yourself. Leave the table instead.";
    if (this.phase === "playing" || this.phase === "paused") return "Players can be removed between rounds.";
    const p = this.players.get(targetId);
    if (!p) return null;
    this.players.delete(targetId);
    if (!p.isBot) this.hooks.kicked(p.id, p.socketId);
    return null;
  }

  updateSettings(byId: string, s: { callIntervalMs?: number; maxPlayers?: number }) {
    if (byId !== this.hostId) return;
    if (s.callIntervalMs !== undefined) this.callIntervalMs = clampInterval(s.callIntervalMs);
    if (s.maxPlayers !== undefined) this.maxPlayers = Math.max(clampPlayers(s.maxPlayers), this.players.size);
  }

  // ---------- the round ----------

  start(byId: string): string | null {
    if (byId !== this.hostId) return "Only the host can start the game.";
    if (this.phase === "playing" || this.phase === "paused") return "The game is already running.";

    // Seats left empty after the last round go now.
    for (const p of this.players.values()) if (!p.isBot && !p.connected) this.players.delete(p.id);

    this.clearTimers(this.botTimers);
    this.deck = shuffledDeck(this.rand);
    this.called = [];
    this.prizes = emptyPrizes();
    this.log = [];
    for (const p of this.players.values()) {
      p.ticket = generateTicket(this.rand);
      p.marks = new Set();
      p.balance = 0;
      p.wins = [];
      p.jailedUntil = 0;
    }
    this.phase = "playing";
    this.addLog("info", "Tickets dealt. First number coming up.");
    this.scheduleCall(FIRST_CALL_DELAY_MS);
    return null;
  }

  pause(byId: string) {
    if (byId !== this.hostId || this.phase !== "playing" || this.nextCallAt === null) return;
    this.pausedRemaining = Math.max(0, this.nextCallAt - Date.now());
    this.stopCalling();
    this.phase = "paused";
    this.addLog("info", "The host paused the game.");
  }

  resume(byId: string) {
    if (byId !== this.hostId || this.phase !== "paused") return;
    this.phase = "playing";
    this.addLog("info", "Back to the game.");
    this.scheduleCall(Math.max(1_500, this.pausedRemaining));
  }

  /**
   * How close the round is to ending, 0-1. Rises over the last numbers in the deck,
   * and when any ticket is 4 or fewer numbers from Full House.
   */
  tension(): number {
    if (this.phase !== "playing" && this.phase !== "paused") return 0;
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    const byDeck = clamp((this.called.length - 65) / 25);
    let byTicket = 0;
    if (!this.prizes.fullHouse) {
      const called = new Set(this.called);
      let need = Infinity;
      for (const p of this.players.values()) {
        if (p.ticket) need = Math.min(need, ticketNumbers(p.ticket).filter((n) => !called.has(n)).length);
      }
      byTicket = clamp((5 - need) / 4);
    }
    return Math.round(Math.max(byDeck, byTicket) * 100) / 100;
  }

  private scheduleCall(ms: number) {
    if (this.callTimer) clearTimeout(this.callTimer);
    this.callWaitMs = ms;
    this.nextCallAt = Date.now() + ms;
    this.callTimer = setTimeout(() => this.callNext(), ms);
  }

  private stopCalling() {
    if (this.callTimer) clearTimeout(this.callTimer);
    this.callTimer = null;
    this.nextCallAt = null;
  }

  private callNext() {
    this.callTimer = null;
    if (this.phase !== "playing") return;
    const n = this.deck.pop();
    if (n === undefined) return;
    this.called.push(n);

    if (this.deck.length === 0) {
      this.nextCallAt = null;
      this.addLog("info", "That's all 90 numbers. Last chance to claim!");
      this.later(this.otherTimers, LAST_CALL_GRACE_MS, () => {
        if (this.phase === "playing" || this.phase === "paused") {
          this.finish("Every number has been called.");
          this.hooks.changed();
        }
      });
    } else {
      // Up to 25% quicker in the final stretch.
      this.scheduleCall(Math.max(MIN_TENSE_INTERVAL_MS, Math.round(this.callIntervalMs * (1 - 0.25 * this.tension()))));
    }
    this.botsHear(n);
    this.hooks.changed();
  }

  private finish(reason: string) {
    this.stopCalling();
    this.clearTimers(this.botTimers);
    this.phase = "finished";
    this.addLog("info", reason);
  }

  /** Mark or unmark a called number on the player's own ticket. */
  daub(playerId: string, n: number): boolean {
    const p = this.players.get(playerId);
    if (!p?.ticket || (this.phase !== "playing" && this.phase !== "paused")) return false;
    if (p.jailedUntil > Date.now()) return false; // jail freezes the ticket too
    if (!ticketNumbers(p.ticket).includes(n) || !this.called.includes(n)) return false;
    if (p.marks.has(n)) p.marks.delete(n);
    else p.marks.add(n);
    return true;
  }

  claim(playerId: string, prizeId: PrizeId) {
    const p = this.players.get(playerId);
    const prize = PRIZE_BY_ID[prizeId];
    if (!p?.ticket || !prize || (this.phase !== "playing" && this.phase !== "paused")) return;

    const existing = this.prizes[prizeId];
    if (existing) {
      if (!p.isBot) this.hooks.toast(p.id, "info", `${prize.label} already went to ${existing.winnerName}.`);
      return;
    }
    const now = Date.now();
    if (p.jailedUntil > now) {
      this.hooks.toast(p.id, "info", `You're in jail for ${Math.ceil((p.jailedUntil - now) / 1000)} more seconds.`);
      return;
    }

    if (isClaimValid(p.ticket, prizeId, p.marks, new Set(this.called))) {
      this.prizes[prizeId] = { winnerId: p.id, winnerName: p.name, atCall: this.called.length };
      p.balance += prize.value;
      p.wins.push(prizeId);
      const text = `${p.name} wins ${prize.label}: collect ₹${prize.value}`;
      this.addLog("prize", text);
      this.hooks.toast(null, "prize", text);
      if (prizeId === "fullHouse" || PRIZES.every((d) => this.prizes[d.id])) {
        this.finish(`${p.name} called Full House. Game over!`);
      }
    } else {
      p.balance -= BOGEY_FINE;
      p.jailedUntil = now + JAIL_MS;
      const text = `Bogey! ${p.name} claimed ${prize.label} too early: pay ₹${BOGEY_FINE} and go to jail.`;
      this.addLog("bogey", text);
      this.hooks.toast(null, "bogey", text);
      // Push state again when the jail time runs out so the badge clears.
      this.later(this.otherTimers, JAIL_MS + 50, () => this.hooks.changed());
    }
    this.hooks.changed();
  }

  sendChat(playerId: string, raw: string) {
    const p = this.players.get(playerId);
    const text = clean(String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
    if (!p || !text) return;
    const msg: ChatMessage = { id: ++this.seq, playerId: p.id, name: p.name, token: p.token, text, at: Date.now() };
    this.chat.push(msg);
    if (this.chat.length > 60) this.chat.shift();
    this.hooks.chat(msg);
  }

  // ---------- bots ----------

  /** Bots are good but not perfect: they sometimes miss a number and catch it a few calls later. */
  private botsHear(n: number) {
    for (const bot of this.players.values()) {
      if (!bot.isBot || !bot.ticket) continue;
      const nums = ticketNumbers(bot.ticket);
      const toMark: number[] = [];
      if (nums.includes(n) && this.rand() < 0.88) toMark.push(n);
      for (const missed of nums) {
        if (missed !== n && this.called.includes(missed) && !bot.marks.has(missed) && this.rand() < 0.3) {
          toMark.push(missed);
        }
      }
      if (toMark.length === 0) continue;
      this.later(this.botTimers, 900 + this.rand() * 2_400, () => {
        if (this.phase !== "playing" && this.phase !== "paused") return;
        toMark.forEach((m) => bot.marks.add(m));
        this.botTryClaims(bot);
        this.hooks.changed();
      });
    }
  }

  private botTryClaims(bot: PlayerRecord) {
    const called = new Set(this.called);
    for (const prize of PRIZES) {
      if (this.prizes[prize.id] || !bot.ticket) continue;
      if (isClaimValid(bot.ticket, prize.id, bot.marks, called)) {
        this.later(this.botTimers, 600 + this.rand() * 1_600, () => this.claim(bot.id, prize.id));
      }
    }
  }

  // ---------- views ----------

  snapshot(): RoomSnapshot {
    const now = Date.now();
    return {
      code: this.code,
      name: this.name,
      isPrivate: this.isPrivate,
      maxPlayers: this.maxPlayers,
      callIntervalMs: this.callIntervalMs,
      phase: this.phase,
      hostId: this.hostId,
      players: this.seated().map((p) => ({
        id: p.id,
        name: p.name,
        token: p.token,
        isBot: p.isBot,
        isHost: p.id === this.hostId,
        connected: p.connected,
        balance: p.balance,
        wins: p.wins,
        inJail: p.jailedUntil > now,
        marked: p.marks.size,
      })),
      called: this.called,
      nextCallAt: this.nextCallAt,
      callWaitMs: this.callWaitMs || this.callIntervalMs,
      tension: this.tension(),
      prizes: this.prizes,
      log: this.log.slice(-40),
    };
  }

  privateFor(playerId: string): PrivateState {
    const p = this.players.get(playerId);
    return {
      playerId,
      ticket: p?.ticket ?? null,
      marks: p ? [...p.marks] : [],
      jailedUntil: p?.jailedUntil ?? 0,
    };
  }

  summary(): RoomSummary {
    return {
      code: this.code,
      name: this.name,
      phase: this.phase,
      players: this.players.size,
      maxPlayers: this.maxPlayers,
      hostName: this.players.get(this.hostId)?.name ?? "",
    };
  }

  /** Humans with a live socket, for delivering state. */
  connectedSockets(): { playerId: string; socketId: string }[] {
    return this.seated()
      .filter((p) => p.socketId)
      .map((p) => ({ playerId: p.id, socketId: p.socketId! }));
  }

  humansConnected(): number {
    return this.seated().filter((p) => !p.isBot && p.connected).length;
  }

  has(playerId: string): boolean {
    return this.players.has(playerId);
  }

  dispose() {
    this.stopCalling();
    this.clearTimers(this.botTimers);
    this.clearTimers(this.otherTimers);
  }

  // ---------- helpers ----------

  private seated() {
    return [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private removePlayer(id: string) {
    this.players.delete(id);
    if (this.hostId === id) this.transferHost();
  }

  private transferHost() {
    const next = this.seated().find((p) => !p.isBot && p.connected);
    this.hostId = next?.id ?? "";
    if (next) this.addLog("info", `${next.name} is now the host.`);
  }

  private uniqueName(raw: string) {
    const base = raw.trim().slice(0, 16) || "Player";
    const taken = new Set([...this.players.values()].map((p) => p.name));
    if (!taken.has(base)) return base;
    for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
  }

  private freeToken(wanted: TokenId): TokenId {
    const taken = new Set([...this.players.values()].map((p) => p.token));
    if (!taken.has(wanted)) return wanted;
    return TOKEN_IDS.find((t) => !taken.has(t)) ?? wanted;
  }

  private addLog(kind: LogEntry["kind"], text: string) {
    this.log.push({ id: ++this.seq, kind, text, at: Date.now() });
    if (this.log.length > 80) this.log.shift();
  }

  private later(set: Set<Timer>, ms: number, fn: () => void) {
    const t = setTimeout(() => {
      set.delete(t);
      fn();
    }, ms);
    set.add(t);
  }

  private clearTimers(set: Set<Timer>) {
    set.forEach(clearTimeout);
    set.clear();
  }
}
