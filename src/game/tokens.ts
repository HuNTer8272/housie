import type { TokenId } from "./types";

export interface TokenDef {
  id: TokenId;
  label: string;
  /** Colour-group class for the token disc (see globals.css). */
  group: string;
}

export const TOKENS: TokenDef[] = [
  { id: "headphones", label: "Headphones", group: "g2" },
  { id: "sneaker", label: "Sneaker", group: "g3" },
  { id: "gamepad", label: "Gamepad", group: "g7" },
  { id: "rocket", label: "Rocket", group: "g4" },
  { id: "pizza", label: "Pizza", group: "g5" },
  { id: "ghost", label: "Ghost", group: "g1" },
  { id: "crown", label: "Crown", group: "g6" },
  { id: "planet", label: "Planet", group: "g8" },
];

export const TOKEN_IDS = TOKENS.map((t) => t.id);
export const TOKEN_BY_ID = Object.fromEntries(TOKENS.map((t) => [t.id, t])) as Record<TokenId, TokenDef>;

export function isTokenId(v: unknown): v is TokenId {
  return typeof v === "string" && (TOKEN_IDS as string[]).includes(v);
}

/** Display names for the colour groups, one per ticket column. */
export const GROUPS = [
  { name: "Brown", range: "1–9" },
  { name: "Sky", range: "10–19" },
  { name: "Magenta", range: "20–29" },
  { name: "Orange", range: "30–39" },
  { name: "Red", range: "40–49" },
  { name: "Yellow", range: "50–59" },
  { name: "Green", range: "60–69" },
  { name: "Navy", range: "70–79" },
  { name: "Station", range: "80–90" },
];
