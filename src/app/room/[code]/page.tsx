"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Money, Segmented, SPEEDS, Token, TokenPicker } from "@/components/bits";
import { CallerCard, Feed, NumberBoard, PlayerTray, PrizeDeck, TicketDeed, Toasts } from "@/components/table";
import { spokenCall } from "@/game/calls";
import { PRIZE_BY_ID } from "@/game/prizes";
import type { StatePayload } from "@/game/types";
import { sfx, speakCall } from "@/lib/audio";
import { confetti, shake } from "@/lib/fx";
import { useStored, type Prefs, type Profile } from "@/lib/profile";
import { useTable } from "@/lib/useTable";

export default function RoomPage() {
  const { code: raw } = useParams<{ code: string }>();
  const code = String(raw).toUpperCase();
  const [profile, setProfile, ready] = useStored<Profile>("profile");
  const [confirmed, setConfirmed] = useState<Profile | null>(null);

  // Players arriving from a shared link may not have a name yet.
  useEffect(() => {
    if (ready && profile.name.trim()) setConfirmed(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!ready) return null;
  if (!confirmed) {
    return (
      <ProfileGate
        code={code}
        profile={profile}
        onChange={setProfile}
        onDone={() => profile.name.trim() && setConfirmed({ ...profile, name: profile.name.trim() })}
      />
    );
  }
  return <Table code={code} profile={confirmed} />;
}

function ProfileGate({
  code,
  profile,
  onChange,
  onDone,
}: {
  code: string;
  profile: Profile;
  onChange: (p: Profile) => void;
  onDone: () => void;
}) {
  return (
    <main className="gate">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          onDone();
        }}
      >
        <div className="band band-chest">
          <h2>Join table {code}</h2>
        </div>
        <div className="card-body stack">
          <label className="field">
            <span className="label">Your name</span>
            <input
              className="input"
              autoFocus
              maxLength={16}
              placeholder="e.g. Priya"
              value={profile.name}
              onChange={(e) => onChange({ ...profile, name: e.target.value })}
            />
          </label>
          <div className="field">
            <span className="label">Your token</span>
            <TokenPicker value={profile.token} onChange={(token) => onChange({ ...profile, token })} />
          </div>
          <button className="btn btn-red btn-lg btn-block" type="submit" disabled={!profile.name.trim()}>
            Take a seat
          </button>
        </div>
      </form>
    </main>
  );
}

function Table({ code, profile }: { code: string; profile: Profile }) {
  const router = useRouter();
  const { state, chat, toasts, status, error, connected, leave, socket, pushToast } = useTable(code, profile);
  const [prefs, setPrefs] = useStored<Prefs>("prefs");

  useCallerEffects(state, prefs);
  useWinEffects(state);

  // Fanfare and buzzer for prize/bogey toasts.
  const lastToast = useRef(0);
  useEffect(() => {
    const t = toasts.at(-1);
    if (!t || t.id === lastToast.current) return;
    lastToast.current = t.id;
    if (!prefs.sound) return;
    if (t.kind === "prize") sfx.prize();
    if (t.kind === "bogey") sfx.bogey();
  }, [toasts, prefs.sound]);

  const exit = () => {
    leave();
    router.push("/");
  };

  if (status === "error" || status === "kicked") {
    return (
      <main className="center-note">
        <span className="logo logo-sm">Housie</span>
        <section className="card" style={{ width: "100%" }}>
          <div className="band band-red">
            <h2>{status === "kicked" ? "You were removed" : "Can't join"}</h2>
          </div>
          <div className="card-body stack">
            <p style={{ margin: 0 }}>{status === "kicked" ? "The host took you off this table." : error}</p>
            <Link className="btn btn-ink btn-block" href="/">
              Back to the lobby
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="center-note">
        <span className="logo logo-sm">Housie</span>
        <p className="label">Finding table {code}…</p>
      </main>
    );
  }

  const { room, me } = state;
  const isHost = room.hostId === me.playerId;
  const inPlay = room.phase === "playing" || room.phase === "paused";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/room/${room.code}`);
      pushToast("info", "Invite link copied. Send it to your friends.");
    } catch {
      pushToast("info", `Share the code ${room.code}.`);
    }
  };

  return (
    <>
      <header className="topbar">
        <Link href="/" className="logo logo-sm" style={{ textDecoration: "none" }} onClick={(e) => (e.preventDefault(), exit())}>
          Housie
        </Link>
        <div className="grow">
          <h1>{room.name}</h1>
        </div>
        <button className="code-chip" onClick={copyLink} title="Copy invite link">
          <span className="label">Code</span>
          {room.code}
        </button>
        <div className="topbar-toggles">
          <button className="switch" aria-pressed={prefs.voice} onClick={() => setPrefs({ ...prefs, voice: !prefs.voice })}>
            Caller voice
          </button>
          <button className="switch" aria-pressed={prefs.sound} onClick={() => setPrefs({ ...prefs, sound: !prefs.sound })}>
            Sound
          </button>
        </div>
        {isHost && room.phase === "playing" && (
          <button className="btn btn-sm" onClick={() => socket.emit("game:pause")}>
            Pause
          </button>
        )}
        {isHost && room.phase === "paused" && (
          <button className="btn btn-sm btn-green" onClick={() => socket.emit("game:resume")}>
            Resume
          </button>
        )}
        <button className="btn btn-sm btn-red" onClick={exit}>
          Leave
        </button>
      </header>
      {!connected && <div className="offline-bar">Connection lost. Reconnecting…</div>}
      <Toasts toasts={toasts} />

      {room.phase === "lobby" ? (
        <WaitingRoom state={state} chat={chat} onCopy={copyLink} socket={socket} />
      ) : (
        <main className="table">
          <NumberBoard called={room.called} />
          <div className="table-center">
            <CallerCard room={room} />
            {me.ticket ? (
              <>
                <TicketDeed
                  me={me}
                  called={room.called}
                  canMark={inPlay}
                  onMark={(n) => {
                    if (prefs.sound) sfx.mark();
                    socket.emit("ticket:daub", n);
                  }}
                />
                <PrizeDeck room={room} me={me} onClaim={(p) => socket.emit("prize:claim", p)} />
              </>
            ) : (
              <section className="card card-body">
                <p style={{ margin: 0 }}>You joined between rounds. You&apos;ll get a ticket when the host deals again.</p>
              </section>
            )}
          </div>
          <div className="table-side">
            <PlayerTray room={room} meId={me.playerId} title="The bank" />
            <Feed log={room.log} chat={chat} meId={me.playerId} onSend={(t) => socket.emit("chat:send", t)} />
          </div>
        </main>
      )}

      {room.phase === "finished" && <Results state={state} onAgain={() => socket.emit("game:start")} onLeave={exit} />}
    </>
  );
}

/** Confetti when you win a prize (and for everyone on Full House); a shake when you're sent to jail. */
function useWinEffects(state: StatePayload | null) {
  const seen = useRef<Set<string> | null>(null);
  const jail = useRef(0);
  const prizes = state?.room.prizes;
  const meId = state?.me.playerId;
  const jailedUntil = state?.me.jailedUntil ?? 0;

  useEffect(() => {
    if (!prizes) return;
    const won = Object.entries(prizes).filter(([, c]) => c);
    const keys = new Set(won.map(([id, c]) => `${id}:${c!.winnerId}:${c!.atCall}`));
    if (seen.current === null) {
      seen.current = keys; // first state after joining: nothing is "new"
      return;
    }
    for (const [id, c] of won) {
      const k = `${id}:${c!.winnerId}:${c!.atCall}`;
      if (seen.current.has(k)) continue;
      if (c!.winnerId === meId) confetti(id === "fullHouse" ? 220 : 110);
      else if (id === "fullHouse") confetti(60);
    }
    seen.current = keys;
  }, [prizes, meId]);

  useEffect(() => {
    if (jailedUntil > jail.current && jail.current !== 0) shake(document.querySelector(".table-center"));
    jail.current = Math.max(jailedUntil, 1);
  }, [jailedUntil]);
}

/** Speaks and chimes each new number. */
function useCallerEffects(state: StatePayload | null, prefs: Prefs) {
  const lastCalled = useRef<number | null>(null);
  const current = state?.room.called.at(-1) ?? null;
  const count = state?.room.called.length ?? 0;

  useEffect(() => {
    if (current === null) {
      lastCalled.current = null; // new round
      return;
    }
    if (current === lastCalled.current) return;
    const first = lastCalled.current === null && count > 1; // joined mid-game: don't replay
    lastCalled.current = current;
    if (first) return;
    const tension = state?.room.tension ?? 0;
    if (prefs.sound) sfx.call(tension);
    if (prefs.voice) speakCall(spokenCall(current), tension);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);
}

function WaitingRoom({
  state,
  chat,
  onCopy,
  socket,
}: {
  state: StatePayload;
  chat: ReturnType<typeof useTable>["chat"];
  onCopy: () => void;
  socket: ReturnType<typeof useTable>["socket"];
}) {
  const { room, me } = state;
  const isHost = room.hostId === me.playerId;
  const host = room.players.find((p) => p.isHost);
  const empty = Math.max(0, room.maxPlayers - room.players.length);

  return (
    <main className="waiting">
      <div className="stack" style={{ gap: 22 }}>
        <section className="card">
          <div className="band band-chest">
            <h2>Invite your table</h2>
            <span className="label">{room.isPrivate ? "Code only" : "Open to all"}</span>
          </div>
          <div className="card-body invite">
            <div className="big-code" aria-label={`Table code ${room.code.split("").join(" ")}`}>
              {room.code}
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <p style={{ margin: 0 }}>
                Friends join with this code on the home page, or straight from the link.
              </p>
              <div>
                <button className="btn btn-sm btn-ink" onClick={onCopy}>
                  Copy invite link
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="band band-red">
            <h2>Seats</h2>
            <span className="label">
              {room.players.length} / {room.maxPlayers}
            </span>
          </div>
          <div className="card-body">
            <div className="seats">
              {room.players.map((p) => (
                <div key={p.id} className="seat">
                  {isHost && p.id !== me.playerId && (
                    <button className="kick" aria-label={`Remove ${p.name}`} title="Remove" onClick={() => socket.emit("room:kick", p.id)}>
                      ✕
                    </button>
                  )}
                  <Token id={p.token} size="lg" />
                  <b>{p.name}</b>
                  <span className="row" style={{ gap: 4, justifyContent: "center", flexWrap: "wrap" }}>
                    {p.id === me.playerId && <span className="tag">You</span>}
                    {p.isHost && <span className="tag tag-host">Host</span>}
                    {p.isBot && <span className="tag">Bot</span>}
                    {!p.connected && <span className="tag">Away</span>}
                  </span>
                </div>
              ))}
              {Array.from({ length: empty }, (_, i) =>
                isHost && i === 0 ? (
                  <button key="add" className="seat empty" onClick={() => socket.emit("room:addBot")}>
                    + Add a bot
                  </button>
                ) : (
                  <div key={i} className="seat empty">
                    Empty seat
                  </div>
                ),
              )}
            </div>
          </div>
        </section>
      </div>

      <div className="stack" style={{ gap: 22 }}>
        <section className="card">
          <div className="band band-chance">
            <h2>House rules</h2>
            <span className="label">{isHost ? "You're the host" : `Host: ${host?.name ?? "—"}`}</span>
          </div>
          <div className="card-body stack">
            <div className="field">
              <span className="label">Calling speed</span>
              <Segmented
                label="Calling speed"
                value={room.callIntervalMs}
                options={SPEEDS}
                disabled={!isHost}
                onChange={(v) => socket.emit("room:settings", { callIntervalMs: v })}
              />
            </div>
            <div className="field">
              <span className="label">Seats</span>
              <Segmented
                label="Seats"
                value={room.maxPlayers}
                disabled={!isHost}
                options={[4, 6, 8].map((n) => ({ value: n, label: String(n) }))}
                onChange={(v) => socket.emit("room:settings", { maxPlayers: v })}
              />
            </div>
            {isHost ? (
              <button className="btn btn-red btn-lg btn-block" onClick={() => socket.emit("game:start")}>
                Deal tickets
              </button>
            ) : (
              <p className="empty-note" style={{ margin: 0 }}>
                Waiting for {host?.name ?? "the host"} to deal the tickets.
              </p>
            )}
          </div>
        </section>
        <Feed log={room.log} chat={chat} meId={me.playerId} startOn="chat" onSend={(t) => socket.emit("chat:send", t)} />
      </div>
    </main>
  );
}

function Results({ state, onAgain, onLeave }: { state: StatePayload; onAgain: () => void; onLeave: () => void }) {
  const { room, me } = state;
  const [hidden, setHidden] = useState(false);
  const isHost = room.hostId === me.playerId;
  const ranked = [...room.players].sort((a, b) => b.balance - a.balance);
  const top = ranked[0];

  if (hidden) {
    return (
      <div style={{ position: "fixed", bottom: 18, left: "50%", transform: "translateX(-50%)", zIndex: 40 }}>
        <button className="btn btn-red" onClick={() => setHidden(false)}>
          Show results
        </button>
      </div>
    );
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="res-title">
      <section className="card modal">
        <div className="band band-ink">
          <h2 id="res-title">Bank statement</h2>
          <span className="label">{room.called.length} numbers called</span>
        </div>
        <div className="card-body" style={{ textAlign: "center", paddingBottom: 8 }}>
          {top && top.balance > 0 ? (
            <>
              <span className="label muted">Richest player</span>
              <h2 style={{ fontSize: 30, marginTop: 4 }}>
                {top.id === me.playerId ? "You win the table!" : `${top.name} wins the table`}
              </h2>
            </>
          ) : (
            <h2 style={{ fontSize: 26 }}>Nobody collected this time</h2>
          )}
        </div>
        <ol className="statement">
          {ranked.map((p, i) => (
            <li key={p.id}>
              <span className="rank">{i + 1}</span>
              <Token id={p.token} />
              <div style={{ minWidth: 0 }}>
                <b>
                  {p.name}
                  {p.id === me.playerId ? " (you)" : ""}
                </b>
                <div className="won-list">
                  {p.wins.length ? p.wins.map((w) => PRIZE_BY_ID[w].label).join(" · ") : "No prizes"}
                </div>
              </div>
              <Money amount={p.balance} big={i === 0} />
            </li>
          ))}
        </ol>
        <div className="card-body row" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => setHidden(true)}>
            See the board
          </button>
          <button className="btn btn-sm btn-red" onClick={onLeave}>
            Leave table
          </button>
          {isHost ? (
            <button className="btn btn-green" onClick={onAgain}>
              Deal again
            </button>
          ) : (
            <span className="label muted">Waiting for the host to deal again</span>
          )}
        </div>
      </section>
    </div>
  );
}
