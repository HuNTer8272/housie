import type { Ticket } from "./types";

export const ROWS = 3;
export const COLS = 9;
export const NUMBERS_PER_ROW = 5;
export const MAX_NUMBER = 90;

type Rand = () => number;

/** Column 0 holds 1-9, columns 1-7 hold 10-19 ... 70-79, column 8 holds 80-90. */
export function columnRange(col: number): [number, number] {
  if (col === 0) return [1, 9];
  if (col === COLS - 1) return [80, 90];
  return [col * 10, col * 10 + 9];
}

/** Which colour group (0-8) a number belongs to: the same as its ticket column. */
export function groupOf(n: number): number {
  if (n < 10) return 0;
  if (n >= 80) return 8;
  return Math.floor(n / 10);
}

function shuffle<T>(arr: T[], rand: Rand): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * A scrambled ticket: 3x9, 5 numbers per row (15 in all) drawn from 1-90.
 * Unlike a classic ticket, numbers are NOT kept to their column's range or sorted,
 * so finding a called number takes a real scan of the whole ticket.
 */
export function generateTicket(rand: Rand = Math.random): Ticket {
  const numbers = shuffle(
    Array.from({ length: MAX_NUMBER }, (_, i) => i + 1),
    rand,
  ).slice(0, ROWS * NUMBERS_PER_ROW);

  return Array.from({ length: ROWS }, (_, r) => {
    const cols = new Set(shuffle([...Array(COLS).keys()], rand).slice(0, NUMBERS_PER_ROW));
    const rowNums = numbers.slice(r * NUMBERS_PER_ROW, (r + 1) * NUMBERS_PER_ROW);
    let k = 0;
    return [...Array(COLS).keys()].map((c) => (cols.has(c) ? rowNums[k++] : null));
  });
}

export function rowNumbers(ticket: Ticket, row: number): number[] {
  return ticket[row].filter((n): n is number => n !== null);
}

export function ticketNumbers(ticket: Ticket): number[] {
  return ticket.flat().filter((n): n is number => n !== null);
}

export function shuffledDeck(rand: Rand = Math.random): number[] {
  return shuffle(
    Array.from({ length: MAX_NUMBER }, (_, i) => i + 1),
    rand,
  );
}
