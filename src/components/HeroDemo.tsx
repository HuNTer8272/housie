"use client";

import { useEffect, useState } from "react";
import { callFor } from "@/game/calls";
import { groupOf } from "@/game/ticket";
import { House } from "./bits";

// A fixed scrambled ticket and a call sequence that completes its top row.
const TICKET: (number | null)[][] = [
  [null, 47, null, 12, 88, null, 5, null, 63],
  [31, null, 76, null, null, 9, null, 54, 22],
  [null, 68, 3, null, 40, null, 85, 17, null],
];
const CALLS = [33, 47, 31, 12, 71, 88, 40, 5, 26, 63];
const STEP_MS = 1300;
const HOLD_MS = 2800;

/** The looping table on the home page: calls roll in, houses drop, a prize gets stamped. */
export function HeroDemo() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const done = step >= CALLS.length;
    const t = setTimeout(() => setStep(done ? 0 : step + 1), done ? HOLD_MS : step === 0 ? 900 : STEP_MS);
    return () => clearTimeout(t);
  }, [step]);

  const called = CALLS.slice(0, step);
  const current = called.at(-1);
  const marked = new Set(called);
  const won = step >= CALLS.length;

  return (
    <div className="demo" aria-hidden="true">
      <span className="demo-chip c1 g6">66</span>
      <span className="demo-chip c2 g2">22</span>
      <span className="demo-chip c3 g7">77</span>
      <span className="demo-chip c4 g5">50</span>

      <div className="demo-board">
        <div className="demo-caller">
          <div className="ball-wrap" key={current ?? "none"}>
            {current && <span className="ball-burst" />}
            <div className={`ball ball-sm ${current ? `g${groupOf(current)} fresh` : "empty"}`}>{current ?? "?"}</div>
          </div>
          <div>
            <span className="label">{current ? `Number ${called.length}` : "Eyes down"}</span>
            <strong key={current ?? "none"} className="call-line">
              {current ? callFor(current) : "Get ready…"}
            </strong>
          </div>
        </div>

        <div className="demo-ticket card deed">
          <div className="band">
            <h2>Your ticket</h2>
            <span className="label">{TICKET.flat().filter((n) => n && marked.has(n)).length} / 15</span>
          </div>
          <div className="deed-grid" key={step === 0 ? "deal" : "play"}>
            {TICKET.flatMap((row, r) =>
              row.map((n, c) => {
                const i = r * 9 + c;
                const style = { "--i": i } as React.CSSProperties;
                if (n === null) return <span key={i} className="cell blank" style={style} />;
                const on = marked.has(n);
                return (
                  <span key={i} style={style} className={`cell num g${groupOf(n)} ${on ? "marked" : ""} ${won && r === 0 ? "win-row" : ""}`}>
                    <span className="n">{n}</span>
                    {on && <House />}
                  </span>
                );
              }),
            )}
          </div>
        </div>

        {won && (
          <div className="stamp mine demo-stamp">
            Top line!
            <small>collect ₹150</small>
          </div>
        )}
      </div>
    </div>
  );
}
