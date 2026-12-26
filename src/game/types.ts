// Shared between the Socket.io server and the browser client.

/** 3 rows x 9 columns; null is a blank square. */
export type Ticket = (number | null)[][];

export type PrizeId =
  | "earlyFive"
  | "topLine"
  | "middleLine"
  | "bottomLine"
  | "fourCorners"
  | "fullHouse";

export type TokenId =
  | "headphones"
  | "sneaker"
  | "gamepad"
  | "rocket"
  | "pizza"
  | "ghost"
  | "crown"
  | "planet";

export type Phase = "lobby" | "playing" | "paused" | "finished";

export interface PublicPlayer {
  id: string;
  name: string;
  token: TokenId;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  balance: number;
  wins: PrizeId[];
  inJail: boolean;
  /** How many of this player's ticket numbers they have marked. Public, like a table you can glance at. */
  marked: number;
}

export interface PrizeClaim {
  winnerId: string;
  winnerName: string;
  /** How many numbers had been called when it was won. */
  atCall: number;
}

export interface LogEntry {
  id: number;
  kind: "prize" | "bogey" | "info";
  text: string;
  at: number;
}

export interface ChatMessage {
  id: number;
  playerId: string;
  name: string;
  token: TokenId;
  text: string;
  at: number;
}

export interface RoomSnapshot {
  code: string;
  name: string;
  isPrivate: boolean;
  maxPlayers: number;
  callIntervalMs: number;
  phase: Phase;
  hostId: string;
  players: PublicPlayer[];
  called: number[];
  /** Epoch ms of the next call, so clients can draw a countdown. */
  nextCallAt: number | null;
  /** Length of the current wait, for the countdown bar (it shrinks near the end). */
  callWaitMs: number;
  /** 0 = calm, 1 = final stretch. Drives the faster calls and higher-pitched sound. */
  tension: number;
  prizes: Record<PrizeId, PrizeClaim | null>;
  log: LogEntry[];
}

/** The part of the state only one player sees. */
export interface PrivateState {
  playerId: string;
  ticket: Ticket | null;
  marks: number[];
  jailedUntil: number;
}

export interface StatePayload {
  room: RoomSnapshot;
  me: PrivateState;
}

export interface RoomSummary {
  code: string;
  name: string;
  phase: Phase;
  players: number;
  maxPlayers: number;
  hostName: string;
}

export interface CreateRoomInput {
  name: string;
  token: TokenId;
  roomName: string;
  isPrivate: boolean;
  maxPlayers: number;
  callIntervalMs: number;
  bots: number;
}

export interface JoinRoomInput {
  code: string;
  name: string;
  token: TokenId;
  /** Sent when rejoining after a refresh or dropped connection. */
  playerId?: string;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface ClientToServer {
  "room:list": (ack: (rooms: RoomSummary[]) => void) => void;
  "room:create": (input: CreateRoomInput, ack: Ack<{ code: string; playerId: string }>) => void;
  "room:join": (input: JoinRoomInput, ack: Ack<{ code: string; playerId: string }>) => void;
  "room:leave": () => void;
  "room:addBot": () => void;
  "room:kick": (playerId: string) => void;
  "room:settings": (s: { callIntervalMs?: number; maxPlayers?: number }) => void;
  "game:start": () => void;
  "game:pause": () => void;
  "game:resume": () => void;
  "ticket:daub": (n: number) => void;
  "prize:claim": (prize: PrizeId) => void;
  "chat:send": (text: string) => void;
}

export interface ServerToClient {
  state: (payload: StatePayload) => void;
  chat: (msg: ChatMessage) => void;
  "chat:history": (msgs: ChatMessage[]) => void;
  toast: (t: { kind: "prize" | "bogey" | "info"; text: string }) => void;
  kicked: () => void;
}
