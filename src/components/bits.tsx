"use client";

import {
  CrownIcon,
  GameControllerIcon,
  GhostIcon,
  HeadphonesIcon,
  PizzaIcon,
  PlanetIcon,
  RocketLaunchIcon,
  SneakerMoveIcon,
  type Icon,
} from "@phosphor-icons/react";
import { TOKENS, TOKEN_BY_ID } from "@/game/tokens";
import type { TokenId } from "@/game/types";

const TOKEN_ICONS: Record<TokenId, Icon> = {
  headphones: HeadphonesIcon,
  sneaker: SneakerMoveIcon,
  gamepad: GameControllerIcon,
  rocket: RocketLaunchIcon,
  pizza: PizzaIcon,
  ghost: GhostIcon,
  crown: CrownIcon,
  planet: PlanetIcon,
};

export function Token({ id, size = "md" }: { id: TokenId; size?: "sm" | "md" | "lg" | "xl" }) {
  const t = TOKEN_BY_ID[id] ?? TOKENS[0];
  const Glyph = TOKEN_ICONS[t.id];
  return (
    <span className={`token ${t.group} ${size === "md" ? "" : `token-${size}`}`} title={t.label} aria-label={t.label} role="img">
      <Glyph weight="duotone" />
    </span>
  );
}

export function TokenPicker({ value, onChange }: { value: TokenId; onChange: (t: TokenId) => void }) {
  return (
    <div className="token-picker" role="radiogroup" aria-label="Choose your token">
      {TOKENS.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={value === t.id} onClick={() => onChange(t.id)}>
          <Token id={t.id} size="lg" />
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Money({ amount, big }: { amount: number; big?: boolean }) {
  return (
    <span className={`note ${amount < 0 ? "neg" : ""} ${big ? "big" : ""}`}>
      {amount < 0 ? "−" : ""}₹{Math.abs(amount)}
    </span>
  );
}

/** The house dropped on a marked number. */
export function House() {
  return (
    <svg className="house" viewBox="0 0 24 22" aria-hidden="true">
      <path d="M12 1.5 1.5 10.2h3V20.5h15V10.2h3Z" fill="#1c9d55" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />
      <rect x="9.5" y="13" width="5" height="7.5" fill="#fffcf1" stroke="#141414" strokeWidth="1.6" />
    </svg>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const SPEEDS = [
  { value: 3000, label: "Fast · 3s" },
  { value: 5000, label: "Normal · 5s" },
  { value: 8000, label: "Relaxed · 8s" },
];
