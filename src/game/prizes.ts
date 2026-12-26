import { rowNumbers, ticketNumbers } from "./ticket";
import type { PrizeId, Ticket } from "./types";

export interface PrizeDef {
  id: PrizeId;
  label: string;
  value: number;
  rule: string;
}

/** In claim order on the table; Full House ends the game. */
export const PRIZES: PrizeDef[] = [
  { id: "earlyFive", label: "Early Five", value: 100, rule: "First to mark any 5 numbers" },
  { id: "topLine", label: "Top Line", value: 150, rule: "All 5 numbers in the top row" },
  { id: "middleLine", label: "Middle Line", value: 150, rule: "All 5 numbers in the middle row" },
  { id: "bottomLine", label: "Bottom Line", value: 150, rule: "All 5 numbers in the bottom row" },
  { id: "fourCorners", label: "Four Corners", value: 200, rule: "First and last numbers of the top and bottom rows" },
  { id: "fullHouse", label: "Full House", value: 500, rule: "All 15 numbers on the ticket" },
];

export const PRIZE_BY_ID = Object.fromEntries(PRIZES.map((p) => [p.id, p])) as Record<PrizeId, PrizeDef>;

/** Fine for a false claim ("bogey"), and how long the claimant sits in jail. */
export const BOGEY_FINE = 50;
export const JAIL_MS = 10_000;

/** The numbers a prize needs. Early Five has no fixed set and returns null. */
export function requiredNumbers(ticket: Ticket, prize: PrizeId): number[] | null {
  switch (prize) {
    case "earlyFive":
      return null;
    case "topLine":
      return rowNumbers(ticket, 0);
    case "middleLine":
      return rowNumbers(ticket, 1);
    case "bottomLine":
      return rowNumbers(ticket, 2);
    case "fourCorners": {
      const top = rowNumbers(ticket, 0);
      const bottom = rowNumbers(ticket, 2);
      return [top[0], top[top.length - 1], bottom[0], bottom[bottom.length - 1]];
    }
    case "fullHouse":
      return ticketNumbers(ticket);
  }
}

/** A claim stands only on numbers that are on the ticket, were called, and were marked. */
export function isClaimValid(
  ticket: Ticket,
  prize: PrizeId,
  marked: ReadonlySet<number>,
  called: ReadonlySet<number>,
): boolean {
  const good = (n: number) => marked.has(n) && called.has(n);
  const required = requiredNumbers(ticket, prize);
  if (required === null) return ticketNumbers(ticket).filter(good).length >= 5;
  return required.every(good);
}
