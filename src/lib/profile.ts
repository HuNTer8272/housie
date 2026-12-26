"use client";

import { useEffect, useState } from "react";
import { isTokenId } from "@/game/tokens";
import type { TokenId } from "@/game/types";

export interface Profile {
  name: string;
  token: TokenId;
}

export interface Prefs {
  voice: boolean;
  sound: boolean;
}

const PROFILE_KEY = "housie:profile";
const PREFS_KEY = "housie:prefs";

function read<T>(key: string, fallback: T, check: (v: unknown) => v is T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return check(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

const isProfile = (v: unknown): v is Profile =>
  !!v && typeof (v as Profile).name === "string" && isTokenId((v as Profile).token);
const isPrefs = (v: unknown): v is Prefs => !!v && typeof (v as Prefs).voice === "boolean";

/** Persisted in localStorage; `ready` is false until it has been read on the client. */
export function useStored<T>(kind: "profile" | "prefs") {
  const key = kind === "profile" ? PROFILE_KEY : PREFS_KEY;
  const fallback = (kind === "profile"
    ? { name: "", token: "headphones" }
    : { voice: true, sound: true }) as T;
  const [value, setValue] = useState<T>(fallback);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setValue(read(key, fallback, (kind === "profile" ? isProfile : isPrefs) as (v: unknown) => v is T));
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = (next: T) => {
    setValue(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [value, update, ready] as const;
}

/** The seat id is per tab, so two tabs can sit at one table as two players. */
export const seatKey = (code: string) => `housie:seat:${code.toUpperCase()}`;
export const getSeat = (code: string) =>
  typeof window === "undefined" ? undefined : (sessionStorage.getItem(seatKey(code)) ?? undefined);
export const setSeat = (code: string, id: string) => sessionStorage.setItem(seatKey(code), id);
export const clearSeat = (code: string) => sessionStorage.removeItem(seatKey(code));
