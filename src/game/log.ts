import { PREFIX, store } from './storage.ts';

export const LOG_LIMIT = 4000;

export type LogEvent =
  | { type: 'level_start'; level: number; attempt: number }
  | { type: 'tap'; level: number; row: number; col: number; result: 'exit' | 'topple' | 'shake' }
  | { type: 'preview'; level: number; row: number; col: number; predicted: 'exit' | 'topple' | 'shake' }
  | { type: 'topple'; level: number; bikes: number; topplesLeft: number; winnable: boolean | null }
  | { type: 'lose'; level: number; reason: 'slots' | 'gridlock'; bikesLeft: number; brokenBy: { move: number; row: number; col: number; kind: string } | null }
  | { type: 'win'; level: number; seconds: number; topples: number; stars: number }
  | { type: 'retry'; level: number; when: 'mid_level' | 'after_loss' }
  | { type: 'undo'; level: number; move: number }
  | { type: 'help'; level: number; when: 'playing' | 'after_loss' | 'after_win' }
  | { type: 'level_select'; level: number };

export type LogRow = LogEvent & { seq: number; time: string; session: string; player: string };

/**
 * Playtest log kept on the device. Each event has its own key in a ring of 4,000, so writing one
 * costs the same whether the log is empty or full, and the oldest is overwritten by itself.
 */
export class PlayLog {
  readonly session: string;
  private readonly player: string;
  private seq: number;

  constructor(player: string) {
    this.player = player;
    this.session = `${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;
    this.seq = Number(store.get(`${PREFIX}:log:seq`)) || 0;
  }

  private slot(seq: number): string { return `${PREFIX}:log:${seq % LOG_LIMIT}`; }

  add(event: LogEvent): number {
    // Another tab may have written since.
    const seq = (this.seq = Math.max(this.seq, Number(store.get(`${PREFIX}:log:seq`)) || 0) + 1);
    const row: LogRow = { seq, time: new Date().toISOString(), session: this.session, player: this.player, ...event };
    store.set(this.slot(seq), JSON.stringify(row));
    store.set(`${PREFIX}:log:seq`, String(seq));
    return seq;
  }

  /** Fill in something that was still being worked out when the event was logged. */
  amend(seq: number, extra: Record<string, unknown>): void {
    const text = store.get(this.slot(seq));
    if (!text) return;
    const row = JSON.parse(text) as LogRow;
    if (row.seq === seq) store.set(this.slot(seq), JSON.stringify({ ...row, ...extra }));
  }

  rows(): LogRow[] {
    const last = Math.max(this.seq, Number(store.get(`${PREFIX}:log:seq`)) || 0);
    const out: LogRow[] = [];
    for (let seq = Math.max(1, last - LOG_LIMIT + 1); seq <= last; seq++) {
      try {
        const row = JSON.parse(store.get(this.slot(seq)) ?? 'null') as LogRow | null;
        if (row?.seq === seq) out.push(row);
      } catch { /* skip a damaged row */ }
    }
    return out;
  }

  exportText(): string {
    return JSON.stringify({ game: 'do-ca-dan', exported: new Date().toISOString(), events: this.rows() }, null, 1);
  }
}
