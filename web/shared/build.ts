// The big build's picture (ld-j09.3; docs/DATA.md §The big build and the
// prize shelf): where each drawn piece goes, in the order stickers fill
// them. Pure and deterministic (the same goal always draws the same way),
// shared by the page (BuildPicture.tsx draws it as SVG) and the tests. No
// image, no asset, no brand: generic studded toy bricks, generic toy cars,
// or a jar of round pieces.
//
// A goal is 5 to 500 stickers. Up to MAX_DRAWN of them each get a piece of
// their own; above that one drawn piece stands for several stickers
// (`filledPieces`), so 300 stickers still draw as a model a child can read
// and every new sticker still moves it on soon. The exact count is the
// page's text, never the picture's.

import type { BuildKind } from "./rewards.ts";

/** Drawn pieces at most, whatever the goal. */
export const MAX_DRAWN = 60;
/** A toy car is built from this many pieces. */
export const CAR_PARTS = 4;

export type PieceShape = "brick" | "body" | "cabin" | "wheel" | "bead";

export interface BuildPiece {
  /** Its place in the filling order (0: the first sticker's). */
  i: number;
  shape: PieceShape;
  x: number;
  y: number;
  w: number;
  h: number;
  /** A toy colour, the same in light and dark theme (the ghost of an
   *  empty piece is drawn in the text colour instead). */
  color: string;
}

export interface BuildLayout {
  kind: BuildKind;
  width: number;
  height: number;
  pieces: BuildPiece[];
}

/** Toy colours: bright, distinct, readable on both themes' panels. */
const TOY = ["#e5484d", "#3e8ed0", "#f5b81c", "#46a758", "#f76b15", "#8e4ec6"];

/** How many pieces a goal of `pieces` stickers draws. Cars come in whole
 *  cars, so their count is a multiple of CAR_PARTS. */
export function drawnCount(kind: BuildKind, pieces: number): number {
  const p = Math.max(1, Math.floor(pieces));
  const d = Math.min(p, MAX_DRAWN);
  if (kind !== "cars") return d;
  return Math.max(CAR_PARTS, d - (d % CAR_PARTS));
}

/**
 * How many drawn pieces are filled with `have` stickers on a goal of
 * `pieces` drawn as `drawn`: piece i fills at ceil((i + 1) * pieces / drawn)
 * stickers, so the last one fills exactly when the goal is complete and
 * none fills early.
 */
export function filledPieces(pieces: number, drawn: number, have: number): number {
  const p = Math.max(1, Math.floor(pieces));
  const h = Math.max(0, Math.min(p, Math.floor(have)));
  return Math.min(drawn, Math.floor((h * drawn) / p));
}

/* ---------------------------------- bricks --------------------------------- */

const BW = 24; // a brick's width
const BH = 12; // and height
const STUD = 3; // the studs' height above a brick

/** A stepped pyramid of bricks, laid from the bottom row up, left to right,
 *  each row half a brick in from the one below (a brick wall's bond). */
function bricks(n: number): BuildLayout {
  let base = 1;
  while ((base * (base + 1)) / 2 < n) base += 1;
  const rows: number[] = [];
  for (let left = n, w = base; left > 0; w -= 1) {
    rows.push(Math.min(w, left));
    left -= Math.min(w, left);
  }
  const width = base * BW;
  const height = rows.length * BH + STUD;
  const out: BuildPiece[] = [];
  rows.forEach((count, r) => {
    // Centred over the row below: a full row steps in half a brick; a short
    // last row sits in the middle.
    const x0 = (width - count * BW) / 2;
    for (let k = 0; k < count; k++) {
      const i = out.length;
      out.push({ i, shape: "brick", x: x0 + k * BW, y: height - (r + 1) * BH, w: BW, h: BH, color: TOY[(i * 5 + r * 2) % TOY.length] });
    }
  });
  return { kind: "bricks", width, height, pieces: out };
}

/* ----------------------------------- cars ---------------------------------- */

const CW = 44; // a car's parking space
const CH = 30;

/** A car park filling car by car, each car body, cabin, back wheel, front
 *  wheel; at most five cars a row. */
function cars(n: number): BuildLayout {
  const count = Math.max(1, Math.round(n / CAR_PARTS));
  const cols = Math.min(count, 5);
  const rowsN = Math.ceil(count / cols);
  const out: BuildPiece[] = [];
  for (let c = 0; c < count; c++) {
    const x = (c % cols) * CW;
    const y = Math.floor(c / cols) * CH;
    const color = TOY[(c * 7 + 1) % TOY.length];
    const parts: Omit<BuildPiece, "i">[] = [
      { shape: "body", x: x + 3, y: y + 11, w: 38, h: 10, color },
      { shape: "cabin", x: x + 11, y: y + 3, w: 20, h: 10, color },
      { shape: "wheel", x: x + 8, y: y + 17, w: 9, h: 9, color: "#2b2b2b" },
      { shape: "wheel", x: x + 27, y: y + 17, w: 9, h: 9, color: "#2b2b2b" },
    ];
    for (const p of parts) out.push({ i: out.length, ...p });
  }
  return { kind: "cars", width: cols * CW, height: rowsN * CH, pieces: out };
}

/* ---------------------------------- a jar ---------------------------------- */

const BEAD = 12;

/** A jar filling with round pieces from the bottom, each row half a piece
 *  over from the one below. */
function jar(n: number): BuildLayout {
  const cols = Math.max(3, Math.ceil(Math.sqrt(n * 0.8)));
  const rowsN = Math.ceil(n / cols);
  const pad = 6;
  const width = cols * BEAD + BEAD / 2 + pad * 2;
  const height = rowsN * BEAD + pad * 2 + 8;
  const out: BuildPiece[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const k = i % cols;
    const shift = r % 2 ? BEAD / 2 : 0;
    out.push({ i, shape: "bead", x: pad + shift + k * BEAD, y: height - pad - (r + 1) * BEAD, w: BEAD, h: BEAD, color: TOY[(i * 5 + r) % TOY.length] });
  }
  return { kind: "other", width, height, pieces: out };
}

/** The picture of a goal of `pieces` stickers drawn as `kind`. */
export function buildLayout(kind: BuildKind, pieces: number): BuildLayout {
  const n = drawnCount(kind, pieces);
  if (kind === "cars") return cars(n);
  if (kind === "other") return jar(n);
  return bricks(n);
}
