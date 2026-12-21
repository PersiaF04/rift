import { xpFor } from '@rift/rules';
import type { Effort } from '@rift/rules';

export const ROOMS = ['kitchen', 'bathroom', 'bedroom', 'living_room', 'desk', 'laundry', 'hallway', 'outdoor'] as const;
export type Room = (typeof ROOMS)[number];
export const CADENCES = ['daily', 'weekly', 'monthly'] as const;
export type Cadence = (typeof CADENCES)[number];

export interface Chore {
  id: string;
  room: Room;
  name: string;
  effort: Effort;
  minutes: number;
  cadence: Cadence;
}

export interface RotaChore {
  id: string;
  room: Room;
  name: string;
  effort: Effort;
}

export interface CatalogueFs { readFile(path: string): Promise<string> }

export class CatalogueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogueError';
  }
}

const fail = (m: string): never => { throw new CatalogueError(m); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, what: string): string => (typeof v === 'string' && v.trim().length > 0 ? v : fail(`${what} must be a non-empty string`));

export function parseChore(raw: unknown): Chore {
  if (!isObj(raw)) return fail('chore must be an object');
  const id = str(raw.id, 'id');
  const at = (m: string) => `${id}: ${m}`;
  if (!ROOMS.includes(raw.room as Room)) fail(at('unknown room'));
  const name = str(raw.name, at('name'));
  if (raw.effort !== 1 && raw.effort !== 2 && raw.effort !== 3) fail(at('effort must be 1, 2 or 3'));
  if (typeof raw.minutes !== 'number' || !Number.isInteger(raw.minutes) || raw.minutes <= 0) fail(at('minutes must be a positive integer'));
  if (!CADENCES.includes(raw.cadence as Cadence)) fail(at('unknown cadence'));
  return { id, room: raw.room as Room, name, effort: raw.effort as Effort, minutes: raw.minutes as number, cadence: raw.cadence as Cadence };
}

export async function loadCatalogue(path: string, fs: CatalogueFs): Promise<Chore[]> {
  const text = await fs.readFile(path);
  const seen = new Set<string>();
  return text.split('\n').filter((l) => l.trim()).map((line, i) => {
    let json: unknown;
    try { json = JSON.parse(line); } catch { return fail(`line ${i + 1}: not valid JSON`); }
    const chore = parseChore(json);
    if (seen.has(chore.id)) fail(`duplicate chore id ${chore.id}`);
    seen.add(chore.id);
    return chore;
  });
}

export const choresByRoom = (catalogue: readonly Chore[], room: Room): Chore[] => catalogue.filter((c) => c.room === room);
export const choreById = (catalogue: readonly Chore[], id: string): Chore | undefined => catalogue.find((c) => c.id === id);
export const choreXp = (chore: Pick<Chore, 'effort'>): number => xpFor('chore', chore.effort);
export const toRotaItems = (catalogue: readonly Chore[]): RotaChore[] => catalogue.map(({ id, room, name, effort }) => ({ id, room, name, effort }));
