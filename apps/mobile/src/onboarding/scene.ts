export type Subject = 'face' | 'screen' | 'papers';
export type Mosaic = { subject: Subject; cols: number; rows: number; left: number; top: number; width: number; height: number };

// Percentages of the viewfinder. Everything the Lens hides on the phone, where it sits in the room.
export const mosaics: readonly Mosaic[] = [
  { subject: 'face', cols: 6, rows: 6, left: 61, top: 17, width: 26, height: 20 },
  { subject: 'screen', cols: 8, rows: 6, left: 9, top: 37, width: 42, height: 25 },
  { subject: 'papers', cols: 6, rows: 2, left: 57, top: 65, width: 30, height: 7 },
];

// A fixed, uneven block pattern: reads as pixelated without random values that differ per render.
export const blockOpacity = (row: number, col: number) => 0.2 + ((row * 3 + col * 7 + ((row * col) % 3)) % 5) * 0.15;
