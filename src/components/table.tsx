"use client";

import { useEffect, useRef, useState } from "react";
import { callFor } from "@/game/calls";
import { BOGEY_FINE, PRIZES } from "@/game/prizes";
import { groupOf, ticketNumbers } from "@/game/ticket";
import { GROUPS } from "@/game/tokens";
import type { ChatMessage, LogEntry, PrizeId, PrivateState, PublicPlayer, RoomSnapshot } from "@/game/types";
import type { Toast } from "@/lib/useTable";
import { House, Money, Token } from "./bits";

export const PRIZE_GROUP: Record<PrizeId, string> = {
  earlyFive: "g0",
  topLine: "g1",
  middleLine: "g2",
  bottomLine: "g3",
  fourCorners: "g6",
  fullHouse: "g7",
};

const g = (n: number) => `g${groupOf(n)}`;

/** Re-renders a few times a second while a deadline is pending. */
function useNow(active: boolean, every = 200) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [active, every]);
  return now;
}

// ---------- caller ----------

export function CallerCard({ room }: { room: RoomSnapshot }) {
  const current = room.called.at(-1);
  const recent = room.called.slice(-6, -1).reverse();
  const now = useNow(room.nextCallAt !== null, 100);
  const left = room.nextCallAt ? Math.max(0, room.nextCallAt - now) : 0;
  const frac = room.nextCallAt ? Math.min(1, left / room.callWaitMs) : 0;

  let heading: string;
  if (current) heading = callFor(current);
  else if (room.phase === "playing") heading = "Eyes down…";
  else heading = "Waiting to start";

  return (
    <section className="card caller" aria-live="polite" aria-label="Number caller">
      <div className="caller-inner">
        <div className="ball-wrap" key={current ?? "none"}>
          {current && <span className="ball-burst" aria-hidden="true" />}
          <div className={`ball ${current ? `${g(current)} fresh` : "empty"}`}>{current ?? "?"}</div>
        </div>
        <div className="caller-text">
          <span className="label">
            {current ? `Number ${room.called.length} of 90` : "Caller"}
            {room.tension >= 0.5 && room.phase === "playing" && " · final stretch"}
            {room.phase === "paused" && " · paused"}
          </span>
          <h2 key={heading} className="call-line">
            {heading}
          </h2>
          <div className="caller-meta">
            {recent.length > 0 && (
              <div className="recent" aria-label="Previous numbers">
                {recent.map((n) => (
                  <span key={n} className={`chip ${g(n)}`}>
                    {n}
                  </span>
                ))}
              </div>
            )}
            {room.nextCallAt && (
              <div className={`countdown ${room.tension > 0 ? "hot" : ""}`} aria-label={`Next number in ${Math.ceil(left / 1000)} seconds`}>
                <div style={{ transform: `scaleX(${frac})` }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- 1-90 board ----------

export function NumberBoard({ called }: { called: number[] }) {
  const set = new Set(called);
  const latest = called.at(-1);
  const rows = GROUPS.map((grp, i) => {
    const lo = i === 0 ? 1 : i * 10;
    const hi = i === 0 ? 9 : i === 8 ? 90 : i * 10 + 9;
    return { ...grp, i, nums: Array.from({ length: hi - lo + 1 }, (_, k) => lo + k) };
  });
  return (
    <section className="card table-board" aria-labelledby="nb-title">
      <div className="band band-ink">
        <h2 id="nb-title">Called board</h2>
        <span className="label">{called.length} / 90</span>
      </div>
      <div className="numboard">
        {rows.map((r) => (
          <div key={r.i} className={`numrow g${r.i}`} aria-label={`${r.name} ${r.range}`}>
            <span className="swatch" />
            {r.nums.map((n) => (
              <span
                key={n}
                className={`nb ${set.has(n) ? "on" : ""} ${n === latest ? "latest" : ""}`}
                aria-label={`${n}${set.has(n) ? " called" : ""}`}
              >
                {n}
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- ticket ----------

export function TicketDeed({
  me,
  called,
  canMark,
  onMark,
}: {
  me: PrivateState;
  called: number[];
  canMark: boolean;
  onMark: (n: number) => void;
}) {
  const now = useNow(me.jailedUntil > Date.now(), 250);
  if (!me.ticket) return null;
  const marks = new Set(me.marks);
  const calledSet = new Set(called);
  const total = ticketNumbers(me.ticket).length;
  const jailLeft = Math.ceil((me.jailedUntil - now) / 1000);
  const jailed = jailLeft > 0;

  return (
    <section className={`card deed ${jailed ? "jailed" : ""}`} aria-labelledby="deed-title">
      <div className="band">
        <h2 id="deed-title">Your ticket</h2>
        <span className="label">
          {marks.size} / {total} marked
        </span>
      </div>
      {/* Keyed on the numbers, so a fresh ticket plays the deal animation again. */}
      <div className="deed-grid" role="grid" aria-label="Your ticket" key={ticketNumbers(me.ticket).join()}>
        {me.ticket.flatMap((row, r) =>
          row.map((n, c) => {
            const i = r * 9 + c;
            const style = { "--i": i } as React.CSSProperties;
            if (n === null) return <span key={i} className="cell blank" style={style} aria-hidden="true" />;
            const marked = marks.has(n);
            const isCalled = calledSet.has(n);
            return (
              <button
                key={i}
                type="button"
                style={style}
                className={`cell num ${g(n)} ${marked ? "marked" : ""}`}
                aria-pressed={marked}
                aria-label={`${n}${marked ? ", marked" : ""}`}
                disabled={!canMark || jailed || !isCalled}
                onClick={() => onMark(n)}
              >
                <span className="n">{n}</span>
                {marked && <House />}
              </button>
            );
          }),
        )}
        {jailed && <div className="jail-bars" aria-hidden="true" />}
      </div>
      {jailed ? (
        <div className="jail-banner" role="status">
          <span>In jail · ticket frozen for {jailLeft}s</span>
        </div>
      ) : (
        <div className="deed-foot">
          <span>Spot the called number on your ticket and tap it to drop a house.</span>
          <span className="muted">False claims send you to jail.</span>
        </div>
      )}
    </section>
  );
}

// ---------- prizes ----------

export function PrizeDeck({
  room,
  me,
  onClaim,
}: {
  room: RoomSnapshot;
  me: PrivateState;
  onClaim: (p: PrizeId) => void;
}) {
  const live = room.phase === "playing" || room.phase === "paused";
  const jailed = me.jailedUntil > Date.now();

  return (
    <section aria-label="Prizes" className="prize-grid">
      {PRIZES.map((p, i) => {
        const claim = room.prizes[p.id];
        const mine = claim?.winnerId === me.playerId;
        return (
          <article
            key={p.id}
            style={{ "--i": i } as React.CSSProperties}
            className={`prize ${PRIZE_GROUP[p.id]} ${claim ? "sold" : ""}`}
          >
            <div className="band">
              <h3>{p.label}</h3>
            </div>
            <div className="prize-body">
              <span className="prize-price">₹{p.value}</span>
              {p.rule}
            </div>
            <div className="prize-foot">
              <button
                className="btn btn-sm btn-block"
                disabled={!live || !!claim || jailed || !me.ticket}
                onClick={() => onClaim(p.id)}
                title={`Claiming too early costs ₹${BOGEY_FINE}`}
              >
                Claim
              </button>
            </div>
            {claim && (
              <div className={`stamp ${mine ? "mine" : ""}`}>
                {mine ? "Yours!" : "Sold"}
                <small>{mine ? `on call ${claim.atCall}` : `to ${claim.winnerName}`}</small>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

// ---------- players ----------

export function PlayerTray({
  room,
  meId,
  title = "Players",
}: {
  room: RoomSnapshot;
  meId: string;
  title?: string;
}) {
  const showProgress = room.phase !== "lobby";
  return (
    <section className="card" aria-labelledby="pl-title">
      <div className="band band-red">
        <h2 id="pl-title">{title}</h2>
        <span className="label">
          {room.players.length} / {room.maxPlayers}
        </span>
      </div>
      <ul className="players">
        {room.players.map((p) => (
          <PlayerRow key={p.id} p={p} me={p.id === meId} showProgress={showProgress} />
        ))}
      </ul>
    </section>
  );
}

function PlayerRow({ p, me, showProgress }: { p: PublicPlayer; me: boolean; showProgress: boolean }) {
  return (
    <li className={`player ${me ? "me" : ""} ${!p.connected ? "away" : ""}`}>
      <Token id={p.token} />
      <div style={{ minWidth: 0 }}>
        <div className="player-name">
          <span>{p.name}</span>
          {me && <span className="tag">You</span>}
          {p.isHost && <span className="tag tag-host">Host</span>}
          {p.isBot && <span className="tag">Bot</span>}
          {p.inJail && <span className="tag tag-jail">Jail</span>}
          {!p.connected && <span className="tag">Away</span>}
        </div>
        {showProgress && (
          <div className="houses" aria-label={`${p.marked} of 15 marked`}>
            {Array.from({ length: 15 }, (_, i) => (
              <i key={i} className={i < p.marked ? "on" : ""} />
            ))}
          </div>
        )}
      </div>
      {showProgress && (
        <span key={p.balance} className="bump">
          <Money amount={p.balance} />
        </span>
      )}
    </li>
  );
}

// ---------- log + chat ----------

export function Feed({
  log,
  chat,
  meId,
  onSend,
  startOn = "log",
}: {
  log: LogEntry[];
  chat: ChatMessage[];
  meId: string;
  onSend: (text: string) => void;
  startOn?: "log" | "chat";
}) {
  const [tab, setTab] = useState<"log" | "chat">(startOn);
  const [text, setText] = useState("");
  const [seenChat, setSeenChat] = useState(chat.length);
  const box = useRef<HTMLDivElement>(null);
  const lastSent = useRef(0);
  const unread = tab === "chat" ? 0 : chat.length - seenChat;

  useEffect(() => {
    if (tab === "chat") setSeenChat(chat.length);
  }, [tab, chat.length]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [tab, log.length, chat.length]);

  return (
    <section className="card">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "log"} onClick={() => setTab("log")}>
          Game log
        </button>
        <button role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}>
          Chat{unread > 0 ? ` (${unread})` : ""}
        </button>
      </div>
      <div className="feed" ref={box} role="log">
        {tab === "log" ? (
          log.length === 0 ? (
            <p className="muted">Prizes, bogeys and table news show up here.</p>
          ) : (
            log.map((e) => (
              <div key={e.id} className={`feed-item feed-${e.kind}`}>
                <span className="dot" />
                <span>{e.text}</span>
              </div>
            ))
          )
        ) : chat.length === 0 ? (
          <p className="muted">No messages yet. Say hello to the table.</p>
        ) : (
          chat.map((m) => (
            <div key={m.id} className="feed-item msg">
              <Token id={m.token} size="sm" />
              <span>
                <b>{m.playerId === meId ? "You" : m.name}</b>
                {m.text}
              </span>
            </div>
          ))
        )}
      </div>
      {tab === "chat" && (
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            // Match the server's 400ms limit so a quick second message isn't lost.
            if (!text.trim() || Date.now() - lastSent.current < 450) return;
            lastSent.current = Date.now();
            onSend(text);
            setText("");
          }}
        >
          <input
            className="input"
            maxLength={200}
            placeholder="Message the table"
            aria-label="Chat message"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="btn btn-sm btn-ink" type="submit">
            Send
          </button>
        </form>
      )}
    </section>
  );
}

// ---------- toasts ----------

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="toasts" aria-live="assertive">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="kind">{t.kind === "prize" ? "Collect" : t.kind === "bogey" ? "Go to jail" : "Note"}</span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
