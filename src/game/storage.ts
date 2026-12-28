/** localStorage that never throws: private windows and locked-down webviews fall back to memory. */
const memory = new Map<string, string>();

export const store = {
  get(key: string): string | null {
    // A value that did not fit in localStorage is newer than whatever is still stored there.
    if (memory.has(key)) return memory.get(key)!;
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(key, value); memory.delete(key); } catch { memory.set(key, value); }
  },
  remove(key: string): void {
    memory.delete(key);
    try { localStorage.removeItem(key); } catch { /* nothing to clean up */ }
  },
};

export const PREFIX = 'docadan';

/** Tester ID from the address, e.g. ?player=7. Works for file:// addresses too. */
export function testerId(search: string): string {
  const id = new URLSearchParams(search).get('player')?.trim().slice(0, 40);
  return id ? id : 'khach';
}

export interface Save {
  current: number;
  stars: Record<number, number>;
  attempts: Record<number, number>;
  sound: boolean;
  vibration: boolean;
}

export class SaveFile {
  readonly data: Save;
  private readonly key: string;

  constructor(player: string) {
    this.key = `${PREFIX}:save:${player}`;
    this.data = { current: 1, stars: {}, attempts: {}, sound: true, vibration: true };
    try {
      const old = JSON.parse(store.get(this.key) ?? '{}') as Partial<Save>;
      const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
      if (num(old.current)) this.data.current = old.current;
      for (const [id, s] of Object.entries(old.stars ?? {})) if (num(s) && s >= 1 && s <= 3) this.data.stars[Number(id)] = s;
      for (const [id, n] of Object.entries(old.attempts ?? {})) if (num(n)) this.data.attempts[Number(id)] = n;
      if (typeof old.sound === 'boolean') this.data.sound = old.sound;
      if (typeof old.vibration === 'boolean') this.data.vibration = old.vibration;
    } catch { /* A damaged save starts over. */ }
  }

  write(): void { store.set(this.key, JSON.stringify(this.data)); }
}

/** Cleared levels are always open, and so are the first three that are not cleared yet. */
export function openLevels(ids: readonly number[], stars: Readonly<Record<number, number>>, spare = 3): Set<number> {
  const open = new Set<number>();
  let left = spare;
  for (const id of ids) {
    if (stars[id]) open.add(id);
    else if (left > 0) { open.add(id); left--; }
  }
  return open;
}
