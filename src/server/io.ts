import type { Server, Socket } from "socket.io";
import { PRIZE_BY_ID } from "../game/prizes";
import { isTokenId } from "../game/tokens";
import type { ClientToServer, PrizeId, ServerToClient, TokenId } from "../game/types";
import { clean, isProfane } from "./filter";
import { MAX_PLAYERS, Room } from "./room";

type IO = Server<ClientToServer, ServerToClient>;
type S = Socket<ClientToServer, ServerToClient>;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I
/** Tables with nobody connected close after this long. */
const EMPTY_ROOM_TTL_MS = 60_000;

const channel = (code: string) => `room:${code}`;

function cleanName(v: unknown): string | null {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 16) : "";
  return s.length ? s : null;
}

/** A player name, or an error to show them. */
function playerName(v: unknown): { name: string } | { error: string } {
  const name = cleanName(v);
  if (!name) return { error: "Enter your name first." };
  if (isProfane(name)) return { error: "Keep it clean: pick a different name." };
  return { name };
}

export function attachGameServer(io: IO) {
  const rooms = new Map<string, Room>();

  const newCode = () => {
    for (;;) {
      const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
      if (!rooms.has(code)) return code;
    }
  };

  const push = (room: Room) => {
    const snap = room.snapshot();
    for (const { playerId, socketId } of room.connectedSockets()) {
      io.to(socketId).emit("state", { room: snap, me: room.privateFor(playerId) });
    }
  };

  const makeRoom = (opts: ConstructorParameters<typeof Room>[0]) => {
    const room: Room = new Room(opts, {
      changed: () => push(room),
      toast: (to, kind, text) => {
        if (to === null) io.to(channel(room.code)).emit("toast", { kind, text });
        else {
          const target = room.connectedSockets().find((s) => s.playerId === to);
          if (target) io.to(target.socketId).emit("toast", { kind, text });
        }
      },
      chat: (msg) => io.to(channel(room.code)).emit("chat", msg),
      kicked: (_playerId, socketId) => {
        if (!socketId) return;
        io.to(socketId).emit("kicked");
        io.in(socketId).socketsLeave(channel(room.code));
      },
    });
    rooms.set(room.code, room);
    return room;
  };

  // Close tables nobody is sitting at.
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.humansConnected() === 0 && room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        room.dispose();
        rooms.delete(code);
      }
    }
  }, 15_000).unref();

  io.on("connection", (socket: S) => {
    let room: Room | null = null;
    let playerId: string | null = null;
    // Simple per-socket throttles.
    let lastChat = 0;
    let lastClaim = 0;

    const leaveCurrent = () => {
      if (room && playerId) {
        room.leave(playerId);
        socket.leave(channel(room.code));
        push(room);
      }
      room = null;
      playerId = null;
    };

    const seat = (r: Room, id: string) => {
      room = r;
      playerId = id;
      socket.join(channel(r.code));
      socket.emit("chat:history", r.chat);
      push(r);
    };

    /** Run fn as the seated player, then push state if it reports a change. */
    const asPlayer = (fn: (r: Room, id: string) => void) => {
      if (!room || !playerId) return;
      if (!room.has(playerId)) {
        room = null;
        playerId = null;
        return;
      }
      fn(room, playerId);
    };

    const hostError = (err: string | null) => {
      if (err) socket.emit("toast", { kind: "info", text: err });
    };

    socket.on("room:list", (ack) => {
      if (typeof ack !== "function") return;
      ack(
        [...rooms.values()]
          .filter((r) => !r.isPrivate && r.humansConnected() > 0)
          .map((r) => r.summary())
          .sort((a, b) => Number(a.phase !== "lobby") - Number(b.phase !== "lobby")),
      );
    });

    socket.on("room:create", (input, ack) => {
      if (typeof ack !== "function") return;
      const named = playerName(input?.name);
      if ("error" in named) return ack({ ok: false, error: named.error });
      const name = named.name;
      const token: TokenId = isTokenId(input?.token) ? input.token : "headphones";

      leaveCurrent();
      const code = newCode();
      const r = makeRoom({
        code,
        name: clean(cleanName(input?.roomName) ?? `${name}'s table`),
        isPrivate: !!input?.isPrivate,
        maxPlayers: Number(input?.maxPlayers) || 6,
        callIntervalMs: Number(input?.callIntervalMs) || 5000,
      });
      const p = r.addPlayer({ name, token, socketId: socket.id });
      if (typeof p === "string") return ack({ ok: false, error: p });
      const bots = Math.min(Math.max(0, Math.floor(Number(input?.bots) || 0)), MAX_PLAYERS - 1);
      for (let i = 0; i < bots; i++) r.addBot(p.id);

      ack({ ok: true, code, playerId: p.id });
      seat(r, p.id);
    });

    socket.on("room:join", (input, ack) => {
      if (typeof ack !== "function") return;
      const code = String(input?.code ?? "").trim().toUpperCase();
      const r = rooms.get(code);
      if (!r) return ack({ ok: false, error: "No table with that code. Check it and try again." });

      // Rejoining after a refresh keeps the same seat, ticket and money.
      if (typeof input?.playerId === "string") {
        if (room === r && playerId === input.playerId) {
          ack({ ok: true, code, playerId });
          return seat(r, playerId);
        }
        const back = r.reconnect(input.playerId, socket.id);
        if (back) {
          if (room !== r) leaveCurrent();
          ack({ ok: true, code, playerId: back.id });
          return seat(r, back.id);
        }
      }

      const named = playerName(input?.name);
      if ("error" in named) return ack({ ok: false, error: named.error });
      const name = named.name;
      const token: TokenId = isTokenId(input?.token) ? input.token : "headphones";
      leaveCurrent();
      const p = r.addPlayer({ name, token, socketId: socket.id });
      if (typeof p === "string") return ack({ ok: false, error: p });
      ack({ ok: true, code, playerId: p.id });
      seat(r, p.id);
    });

    socket.on("room:leave", leaveCurrent);

    socket.on("room:addBot", () =>
      asPlayer((r, id) => {
        hostError(r.addBot(id));
        push(r);
      }),
    );

    socket.on("room:kick", (target) =>
      asPlayer((r, id) => {
        hostError(r.kick(id, String(target)));
        push(r);
      }),
    );

    socket.on("room:settings", (s) =>
      asPlayer((r, id) => {
        r.updateSettings(id, {
          callIntervalMs: s?.callIntervalMs !== undefined ? Number(s.callIntervalMs) : undefined,
          maxPlayers: s?.maxPlayers !== undefined ? Number(s.maxPlayers) : undefined,
        });
        push(r);
      }),
    );

    socket.on("game:start", () =>
      asPlayer((r, id) => {
        hostError(r.start(id));
        push(r);
      }),
    );
    socket.on("game:pause", () =>
      asPlayer((r, id) => {
        r.pause(id);
        push(r);
      }),
    );
    socket.on("game:resume", () =>
      asPlayer((r, id) => {
        r.resume(id);
        push(r);
      }),
    );

    socket.on("ticket:daub", (n) =>
      asPlayer((r, id) => {
        if (r.daub(id, Number(n))) push(r);
      }),
    );

    socket.on("prize:claim", (prize) =>
      asPlayer((r, id) => {
        const now = Date.now();
        if (now - lastClaim < 300 || !PRIZE_BY_ID[prize as PrizeId]) return;
        lastClaim = now;
        r.claim(id, prize as PrizeId);
      }),
    );

    socket.on("chat:send", (text) =>
      asPlayer((r, id) => {
        const now = Date.now();
        if (now - lastChat < 400) {
          socket.emit("toast", { kind: "info", text: "Easy, you're typing faster than the caller. Send that again." });
          return;
        }
        lastChat = now;
        r.sendChat(id, String(text ?? ""));
      }),
    );

    socket.on("disconnect", () => {
      if (room && playerId) {
        room.disconnect(playerId, socket.id);
        push(room);
      }
    });
  });
}
