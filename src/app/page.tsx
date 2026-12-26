"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Segmented, SPEEDS, TokenPicker } from "@/components/bits";
import { HeroDemo } from "@/components/HeroDemo";
import { PRIZE_GROUP } from "@/components/table";
import { PRIZES } from "@/game/prizes";
import type { RoomSummary } from "@/game/types";
import { setSeat, useStored, type Profile } from "@/lib/profile";
import { getSocket } from "@/lib/socket";

const TABLE_IDEAS = ["Friday night", "The group chat", "Hostel 4B", "Squad lobby", "Sunday reset", "Off-campus crew"];

const STEPS = [
  { n: "01", title: "Grab a seat", body: "Open a table, drop the code in the group chat, fill empty seats with bots.", group: "g7" },
  { n: "02", title: "Spot the call", body: "Numbers are scattered across your ticket. Find the call and drop a house on it.", group: "g3" },
  { n: "03", title: "Claim it first", body: "Hit claim the moment you've got it. Claim too early and you're in jail.", group: "g4" },
];

export default function Home() {
  const router = useRouter();
  const [profile, setProfile, ready] = useStored<Profile>("profile");
  const [roomName, setRoomName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [speed, setSpeed] = useState(5000);
  const [bots, setBots] = useState(2);
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tableIdea, setTableIdea] = useState(TABLE_IDEAS[0]);

  useEffect(() => setTableIdea(TABLE_IDEAS[Math.floor(Math.random() * TABLE_IDEAS.length)]), []);

  // Keep the list of open tables fresh while the page is open.
  useEffect(() => {
    const socket = getSocket();
    const load = () => socket.emit("room:list", setRooms);
    load();
    socket.on("connect", load);
    const t = setInterval(load, 4000);
    return () => {
      clearInterval(t);
      socket.off("connect", load);
    };
  }, []);

  const needName = () => {
    if (profile.name.trim()) return false;
    setError("Write your name on your player card first.");
    document.getElementById("player-name")?.focus();
    return true;
  };

  const create = () => {
    if (needName()) return;
    setBusy(true);
    setError("");
    getSocket().emit(
      "room:create",
      { name: profile.name, token: profile.token, roomName, isPrivate, maxPlayers, callIntervalMs: speed, bots },
      (res) => {
        setBusy(false);
        if (!res.ok) return setError(res.error);
        setSeat(res.code, res.playerId);
        router.push(`/room/${res.code}`);
      },
    );
  };

  const join = (c: string) => {
    if (needName()) return;
    const clean = c.trim().toUpperCase();
    if (clean.length < 5) return setError("Table codes are 5 characters.");
    router.push(`/room/${clean}`);
  };

  return (
    <main className="home">
      <header className="hero2">
        <div className="hero-copy">
          {rooms.length > 0 && (
            <span className="live-pill">
              <i className="pulse" />
              {rooms.length} table{rooms.length === 1 ? "" : "s"} open right now
            </span>
          )}
          <h1 className="logo logo-hero">Housie</h1>
          <p className="hero-title">
            Eyes down. <span>Numbers up.</span>
          </p>
          <p className="hero-sub">
            Open a table, share the code, and race your friends to Full House. No sign-up, nothing to install.
          </p>
          <div className="hero-cta">
            <a className="btn btn-red btn-lg" href="#start" onClick={() => setTimeout(() => document.getElementById("player-name")?.focus(), 350)}>
              Start a table
            </a>
            <a className="btn btn-lg" href="#join">
              Join with a code
            </a>
          </div>
          <ul className="hero-facts">
            <li><b>90</b> balls</li>
            <li><b>6</b> prizes</li>
            <li><b>₹1,250</b> in the bank</li>
          </ul>
        </div>
        <HeroDemo />
      </header>

      {error && (
        <p role="alert" className="toast toast-bogey" style={{ maxWidth: 520, margin: "0 auto 22px" }}>
          <span className="kind">Hold on</span>
          {error}
        </p>
      )}

      <div className="home-grid" id="start">
        <section className="card g7" aria-labelledby="pc">
          <div className="band">
            <h2 id="pc">Player card</h2>
            <span className="label">You</span>
          </div>
          <div className="card-body stack">
            <label className="field">
              <span className="label">Your name</span>
              <input
                id="player-name"
                className="input"
                maxLength={16}
                placeholder="Your name or gamertag"
                value={ready ? profile.name : ""}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              />
            </label>
            <div className="field">
              <span className="label">Your token</span>
              <TokenPicker value={profile.token} onChange={(token) => setProfile({ ...profile, token })} />
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="open">
          <div className="band band-chance">
            <h2 id="open">Open a table</h2>
            <span className="label">Host</span>
          </div>
          <div className="card-body stack">
            <label className="field">
              <span className="label">Table name</span>
              <input
                className="input"
                maxLength={16}
                placeholder={tableIdea}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
              />
            </label>
            <div className="field">
              <span className="label">Who can join</span>
              <Segmented
                label="Who can join"
                value={isPrivate ? "private" : "public"}
                onChange={(v) => setIsPrivate(v === "private")}
                options={[
                  { value: "public", label: "Anyone" },
                  { value: "private", label: "Code only" },
                ]}
              />
            </div>
            <div className="field">
              <span className="label">Calling speed</span>
              <Segmented label="Calling speed" value={speed} onChange={setSpeed} options={SPEEDS} />
            </div>
            <div className="row" style={{ gap: 14 }}>
              <div className="field" style={{ flex: 1 }}>
                <span className="label">Seats</span>
                <Segmented
                  label="Seats"
                  value={maxPlayers}
                  onChange={(v) => {
                    setMaxPlayers(v);
                    setBots((b) => Math.min(b, v - 1));
                  }}
                  options={[4, 6, 8].map((n) => ({ value: n, label: String(n) }))}
                />
              </div>
              <div className="field" style={{ flex: 1.3 }}>
                <span className="label">Bots</span>
                <Segmented
                  label="Bots"
                  value={bots}
                  onChange={setBots}
                  options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
                />
              </div>
            </div>
            <button className="btn btn-red btn-lg btn-block" onClick={create} disabled={busy}>
              {busy ? "Setting up…" : "Open table"}
            </button>
          </div>
        </section>

        <section className="card" aria-labelledby="join" id="join">
          <div className="band band-chest">
            <h2 id="join">Join a table</h2>
            <span className="label">Guest</span>
          </div>
          <div className="card-body stack">
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                join(code);
              }}
            >
              <label className="field">
                <span className="label">Table code</span>
                <input
                  className="input input-code"
                  maxLength={5}
                  placeholder="ABCDE"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())}
                />
              </label>
              <button className="btn btn-ink btn-block" type="submit">
                Take a seat
              </button>
            </form>

            <div className="field">
              <span className="label">Open tables</span>
              {rooms.length === 0 ? (
                <p className="empty-note">No open tables right now. Open one and invite your friends.</p>
              ) : (
                <ul className="table-list">
                  {rooms.map((r) => (
                    <li key={r.code}>
                      <div>
                        <strong>{r.name}</strong>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {r.players}/{r.maxPlayers} seated · {r.phase === "lobby" ? "waiting" : r.phase === "finished" ? "between rounds" : "in play"}
                        </span>
                      </div>
                      <button
                        className="btn btn-sm btn-chest"
                        onClick={() => join(r.code)}
                        disabled={r.players >= r.maxPlayers || r.phase === "playing" || r.phase === "paused"}
                      >
                        Join
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="steps" aria-labelledby="how">
        <h2 id="how" className="section-title">How it plays</h2>
        <div className="steps-row">
          {STEPS.map((st) => (
            <article key={st.n} className={`step card ${st.group}`}>
              <span className="step-n">{st.n}</span>
              <h3>{st.title}</h3>
              <p>{st.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rules" aria-labelledby="prizes">
        <div className="rules-head">
          <h2 id="prizes" className="section-title">The prizes</h2>
          <p className="muted" style={{ margin: 0 }}>
            Mark each number as it&apos;s called, then claim. A false claim is a <b>bogey</b>: pay ₹50 and sit in jail for 10 seconds.
          </p>
        </div>
        <div className="deed-row">
          {PRIZES.map((p) => (
            <article key={p.id} className={`mini-deed ${PRIZE_GROUP[p.id]}`}>
              <div className="band">
                <h3>{p.label}</h3>
              </div>
              <div className="body">
                {p.rule}
                <span className="price">₹{p.value}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="home-foot">
        <span className="logo logo-sm">Housie</span>
        <span className="muted">Made for game night. Play nice in the chat.</span>
      </footer>
    </main>
  );
}
