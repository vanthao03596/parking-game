import { PAINTS, css } from '../view/palette.ts';

const wrap = (body: string, box = '0 0 48 48'): string => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS: Record<string, string> = {
  help: wrap(`<path ${line} stroke-width="6.5" d="M15.5 17c.5-5.5 4-8.5 8.7-8.5 5 0 8.8 3.2 8.8 7.8 0 6.2-8.5 6.7-8.5 13.2"/><circle cx="24.3" cy="39" r="4" fill="currentColor"/>`),
  ticket: wrap(`<path d="M6 15a4 4 0 0 1 4-4h28a4 4 0 0 1 4 4v4.5a4.6 4.6 0 0 0 0 9V33a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4v-4.5a4.6 4.6 0 0 0 0-9z" fill="currentColor"/><path d="M31 14v3M31 21v3M31 28v3" stroke="var(--face)" stroke-width="2.8" stroke-linecap="round"/><path d="m19 16.5 2.3 4.7 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" fill="var(--face)"/>`),
  vibration: wrap(`<rect x="15.5" y="7" width="17" height="34" rx="4.5" fill="currentColor"/><rect x="19" y="12.5" width="10" height="19" rx="1.5" fill="var(--face)"/><path ${line} stroke-width="4" d="M9 17v14M39 17v14M3.5 21v6M44.5 21v6"/>`),
  sound: wrap(`<path d="M6 19.5a2.5 2.5 0 0 1 2.5-2.5H15l8.3-7a2 2 0 0 1 3.2 1.6v24.8a2 2 0 0 1-3.2 1.6L15 31H8.5A2.5 2.5 0 0 1 6 28.5z" fill="currentColor"/><path ${line} stroke-width="4.2" d="M32.5 18.5c2.6 3 2.6 8 0 11M38 13c5.3 6 5.3 16 0 22"/>`),
  retry: wrap(`<path ${line} stroke-width="6" d="M37.5 17.5A15.5 15.5 0 1 0 39.5 26"/><path d="M41 7.5v13a1.5 1.5 0 0 1-1.5 1.5h-12a1 1 0 0 1-.7-1.7L39.3 6.8a1 1 0 0 1 1.7.7z" fill="currentColor"/>`),
  helmet: wrap(`<path d="M7 29C7 17 14.5 9 25 9c10 0 16.5 7 16.5 16.5V29z" fill="#e5402f"/><path d="M11 24c.5-6 4-10 9-11.5" ${line} stroke="#fff" stroke-width="3" opacity=".65"/><path d="M5 28.5h33c4 0 6.5 1.5 6.5 3.5s-2 2.5-5 2.5H8c-2.5 0-4-1.3-4-3s0-3 1-3z" fill="#b92c1f"/><path ${line} stroke="#4a2a1c" stroke-width="3" d="M12 35.5c1.5 3 5 5 9 5"/>`),
  topple: wrap(`<g stroke-linecap="round" stroke-width="9"><path d="M12 36 13 12" stroke="#e5402f"/><path d="m23 36 8-22" stroke="#ffc933"/><path d="m34 36 9-9" stroke="#5fb4ff"/></g><path ${line} stroke="#4a2a1c" stroke-width="4" d="M5 43h38"/>`),
  hand: wrap(`<path d="M20 5.5c2.7 0 4.6 2 4.6 4.6v11l9.2 1.9c3.8.8 6 3.5 5.7 7.2l-.7 7.3c-.4 4.3-3.5 7-7.8 7H23c-3.3 0-5.8-1.2-7.7-3.7L7.5 31c-1.5-2-1.2-4.4.7-5.8 1.7-1.3 3.9-1 5.5.6l1.7 1.7V10.1c0-2.6 1.9-4.6 4.6-4.6z" fill="#ffd9b0" stroke="#4a2a1c" stroke-width="2.8" stroke-linejoin="round"/><path d="M18.5 12c0-1.5.6-2.4 1.6-2.7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`),
  close: wrap(`<path ${line} stroke-width="7" d="m13 13 22 22M35 13 13 35"/>`),
  star: wrap('<path d="m24 4.5 5.8 12 13.2 1.8-9.6 9.2 2.4 13.1L24 34.2l-11.8 6.4 2.4-13.1L5 18.3l13.2-1.8z" fill="currentColor" stroke="var(--rim)" stroke-width="3" stroke-linejoin="round"/>'),
  lock: wrap(`<path ${line} stroke-width="5" d="M16 22v-5.5a8 8 0 0 1 16 0V22"/><rect x="10" y="21" width="28" height="20" rx="5" fill="currentColor"/>`),
};

/** One bike colour as a round badge with its symbol. */
export function badge(color: number): string {
  const p = PAINTS[color % PAINTS.length]!;
  const ink = '#4a2a1c';
  const shape = {
    star: `<path d="m24 12 3.7 7.6 8.3 1.2-6 5.8 1.5 8.3-7.5-4-7.5 4 1.5-8.3-6-5.8 8.3-1.2z" fill="${ink}"/>`,
    dot: `<circle cx="24" cy="24" r="7.5" fill="none" stroke="${ink}" stroke-width="5.5"/>`,
    square: `<rect x="15.5" y="15.5" width="17" height="17" rx="1.5" fill="${ink}"/>`,
    clover: `<g fill="${ink}"><circle cx="19.7" cy="19.7" r="5.5"/><circle cx="28.3" cy="19.7" r="5.5"/><circle cx="19.7" cy="28.3" r="5.5"/><circle cx="28.3" cy="28.3" r="5.5"/></g>`,
  }[p.symbol];
  return wrap(`<circle cx="24" cy="24" r="22" fill="${css(p.hex)}"/><circle cx="24" cy="24" r="15.5" fill="#fff8e8"/>${shape}`);
}

export function mountIcons(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => { el.innerHTML = ICONS[el.dataset.icon!] ?? ''; });
}
