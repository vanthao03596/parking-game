import type { LoseReason, RuleConfig } from '../core/types.ts';
import { paint, css } from '../view/palette.ts';
import { badge, mountIcons } from './icons.ts';
import licenses from 'virtual:licenses';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export interface TicketRow { id: number; stars: number; open: boolean; current: boolean }

export interface UiHandlers {
  help(): void;
  levels(): void;
  retry(): void;
  sound(): void;
  vibration(): void;
  press(): void;
}

/** Everything drawn with HTML: plates, buttons, speech and panels. Knows nothing about the rules. */
export class Ui {
  private readonly panels = $('panels');
  private readonly float = $('float');
  private guests = -1;
  private onClose: (() => void) | null = null;

  constructor(handlers: UiHandlers) {
    mountIcons(document);
    const bind = (id: string, run: () => void): void => $(id).addEventListener('click', () => { handlers.press(); run(); });
    bind('b-help', handlers.help);
    bind('b-levels', handlers.levels);
    bind('b-retry', handlers.retry);
    bind('b-sound', handlers.sound);
    bind('b-vibration', handlers.vibration);
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.dismiss(); });
  }

  /** Publish the screen strips so that the HTML lines up with the 3D set. */
  layout(values: Record<string, number>): void {
    for (const [name, px] of Object.entries(values)) $('app').style.setProperty(`--${name}`, `${px}px`);
  }

  setLevel(id: number): void { $('level-no').textContent = String(id); }

  setGuests(n: number, animate = false): void {
    if (n === this.guests) return;
    this.guests = n;
    $('guests').textContent = String(n);
    $('guests-plate').setAttribute('aria-label', `Còn ${n} khách`);
    if (animate) this.replay($('guests-plate'), 'bump');
  }

  setTopples(left: number, max: number): void {
    const pips = $('pips');
    if (max > 6) pips.textContent = `${left}`;
    else {
      while (pips.children.length < max) pips.append(document.createElement('i'));
      while (pips.children.length > max) pips.lastChild!.remove();
      [...pips.children].forEach((p, i) => p.classList.toggle('used', i >= left));
    }
    $('topples-plate').setAttribute('aria-label', `Còn ${left} lượt húc`);
  }

  flashTopples(): void { this.replay($('topples-plate'), 'alert'); }

  setToggle(which: 'sound' | 'vibration', on: boolean): void { $(`b-${which}`).setAttribute('aria-pressed', String(on)); }

  private replay(el: HTMLElement, name: string): void {
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
  }

  /* ---------- Guide ---------- */

  setGuide(text: string): void {
    const p = $('guide-text');
    if (p.textContent === text) return;
    p.textContent = text;
    if (text) this.replay(p, 'pop');
  }

  /** Show the pointing hand with its fingertip at a screen position, or hide it. */
  setHand(at: { x: number; y: number } | null, hold = false): void {
    const hand = $('hand');
    hand.classList.toggle('on', at !== null);
    hand.classList.toggle('hold', hold);
    if (at) hand.style.transform = `translate(${Math.round(at.x - 19)}px, ${Math.round(at.y - 4)}px)`;
  }

  /* ---------- Floating text ---------- */

  shout(text: string, x: number, y: number): void {
    const el = document.createElement('div');
    el.className = 'shout';
    el.textContent = text;
    this.float.append(el);
    const w = this.float.clientWidth, half = el.offsetWidth / 2 + 6;
    el.style.left = `${Math.min(w - half, Math.max(half, x))}px`;
    el.style.top = `${y}px`;
    setTimeout(() => el.remove(), 1700);
  }

  convoy(color: number): void {
    const el = document.createElement('div');
    el.className = 'banner';
    el.style.background = css(paint(color).hex);
    if (paint(color).symbol === 'square') { el.style.color = '#4a2a1c'; el.style.textShadow = 'none'; }
    el.textContent = 'Đoàn xe bóp còi!';
    this.float.append(el);
    setTimeout(() => el.remove(), 1900);
  }

  clearFloat(): void { this.float.replaceChildren(); }

  /* ---------- Panels ---------- */

  get open(): boolean { return this.panels.childElementCount > 0; }

  closePanel(): void { this.panels.replaceChildren(); this.onClose = null; }

  /** Close a panel that may be closed, i.e. help or level select. */
  private dismiss(): void {
    const run = this.onClose;
    if (!run) return;
    this.closePanel();
    run();
  }

  private panel(html: string, place: '' | 'low' | 'high', label: string, onClose: (() => void) | null = null): HTMLElement {
    const veil = document.createElement('div');
    veil.className = `veil ${place}`;
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    veil.setAttribute('aria-label', label);
    veil.innerHTML = html;
    mountIcons(veil);
    this.panels.replaceChildren(veil);
    this.onClose = onClose;
    if (onClose) {
      veil.addEventListener('click', (e) => { if (e.target === veil) this.dismiss(); });
      veil.querySelector('.close')?.addEventListener('click', () => this.dismiss());
    }
    return veil;
  }

  private on(root: HTMLElement, name: string, run: () => void): void {
    root.querySelector(`[data-do="${name}"]`)?.addEventListener('click', run);
  }

  win(info: { stars: number; topples: number; par: number; hasNext: boolean; allDone: boolean }, act: { next(): void; again(): void; star(i: number): void }): void {
    const stars = [0, 1, 2].map((i) => `<i class="icon ${i < info.stars ? 'lit' : ''}" data-icon="star" style="animation-delay:${0.18 + i * 0.2}s"></i>`).join('');
    const count = info.topples === 0 ? 'Không cần húc cú nào' : `Húc đổ ${info.topples} lượt`;
    const goal = info.stars === 3 ? 'Gọn hết sức!' : `Muốn 3 sao, chỉ húc ${info.par} lượt thôi.`;
    const v = this.panel(`
      <section class="card">
        <div class="stars">${stars}</div>
        <h2>${info.allDone ? 'Sạch bách cả bãi!' : ['Qua được rồi!', 'Khéo ghê!', 'Đỉnh của chóp!'][info.stars - 1]}</h2>
        <p>${count}. ${goal}</p>
        <div class="row"><button type="button" class="chunky" data-do="again">Chơi lại</button><button type="button" class="chunky go main" data-do="next">${info.hasNext ? 'Màn sau' : 'Chọn màn'}</button></div>
      </section>`, 'low', 'Thắng');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const box = document.createElement('div');
      box.className = 'confetti';
      for (let i = 0; i < 30; i++) {
        const c = document.createElement('i');
        c.style.cssText = `left:${Math.random() * 100}%;background:${css(paint(i % 4).hex)};animation-delay:${Math.random() * 0.7}s;--dx:${Math.random() * 120 - 60}px;--spin:${Math.random() * 1400 - 700}deg`;
        box.append(c);
      }
      v.prepend(box);
    }
    for (let i = 0; i < info.stars; i++) setTimeout(() => { if (v.isConnected) act.star(i); }, 240 + i * 200);
    this.on(v, 'next', act.next);
    this.on(v, 'again', act.again);
  }

  lose(info: { reason: LoseReason; toppled: boolean; slots: number; pickable: number; canUndo: boolean; place: 'low' | 'high' }, act: { retry(): void; undo(): void }): void {
    const why = info.reason === 'slots'
      ? `${info.slots} ô chờ đã đầy mà không xe nào hợp màu ${info.pickable} khách đầu hàng.`
      : info.toppled ? 'Không xe nào ra được nữa, mà lượt húc cũng hết sạch.' : 'Không xe nào ra được nữa, mà cũng chẳng có chỗ để húc.';
    const v = this.panel(`
      <section class="card">
        <h2>${info.reason === 'slots' ? 'Hết chỗ chờ!' : 'Kẹt cứng!'}</h2>
        <p id="lose-reason">${why}</p>
        <div class="row">
          ${info.canUndo ? '<button type="button" class="chunky" data-do="undo">Lùi về lúc còn gỡ được</button>' : ''}
          <button type="button" class="chunky go main" data-do="retry" style="flex:1">Chơi lại</button>
        </div>
      </section>`, info.place, 'Thua');
    this.on(v, 'retry', act.retry);
    this.on(v, 'undo', act.undo);
  }

  help(rules: RuleConfig, colors: number, act: { close(): void; save(): void; copy(): Promise<boolean> }): void {
    const v = this.panel(`
      <section class="card help">
        <button type="button" class="chunky close" aria-label="Đóng"><i class="icon" data-icon="close"></i></button>
        <h2>Cách chơi</h2>
        <div class="scroll">
          <ol>
            <li><b>Chạm</b> vào xe để nó chạy thẳng ra khỏi bãi.</li>
            <li>Nón màu nào lên xe màu nấy, nhìn thêm hình trên nón cho chắc. Chỉ đón được <b>${rules.pickable} khách đầu hàng</b>.
              <div class="legend">${Array.from({ length: colors }, (_, i) => `<i class="icon">${badge(i)}</i>`).join('')}</div></li>
            <li>Chưa ai hợp màu thì xe vào ô chờ. <b>Đầy ${rules.slots} ô</b> mà không đón được ai là thua.</li>
            <li>Vướng xe <b>nằm ngang</b>? Xe bạn sẽ húc, cả dãy ngang đổ sang <b>một ô</b> rồi đứng dậy. Cuối dãy phải còn một ô trống.</li>
            <li><b>Nhấn giữ</b> một xe để xem trước. Thả tay ra thì xe vẫn đứng yên.</li>
            <li>Mỗi màn có <b>${rules.maxTopples} lượt húc</b>. Húc càng ít, sao càng nhiều!</li>
          </ol>
          <div class="tools">
            <div class="row"><button type="button" class="chunky" data-do="save">Tải nhật ký chơi thử</button><button type="button" class="chunky" data-do="copy">Chép nhật ký</button></div>
            <p>Nhật ký chỉ nằm trong máy này, không gửi đi đâu cả.</p>
            <details><summary>Giấy phép phần mềm</summary><pre></pre></details>
          </div>
        </div>
      </section>`, '', 'Cách chơi', act.close);
    v.querySelector('pre')!.textContent = licenses;
    this.on(v, 'save', act.save);
    this.on(v, 'copy', () => {
      void act.copy().then((ok) => { v.querySelector('[data-do="copy"]')!.textContent = ok ? 'Đã chép!' : 'Không chép được'; });
    });
  }

  ticket(rows: readonly TicketRow[], serial: string, act: { close(): void; choose(id: number): void }): void {
    const total = rows.reduce((n, r) => n + r.stars, 0);
    const v = this.panel(`
      <section class="ticket">
        <button type="button" class="chunky close" aria-label="Đóng"><i class="icon" data-icon="close"></i></button>
        <header><h2>VÉ GIỮ XE</h2><span class="no"></span><p>Đã gom ${total}/${rows.length * 3} sao. Giữ vé kỹ, mất vé khỏi lấy xe!</p></header>
        <div class="grid scroll">${rows.map((r) => r.open
          ? `<button type="button" class="stub ${r.current ? 'now' : ''}" data-level="${r.id}" aria-label="Màn ${r.id}, ${r.stars} sao">${r.id}<em>${[1, 2, 3].map((i) => `<i class="icon ${i <= r.stars ? 'lit' : ''}" data-icon="star"></i>`).join('')}</em></button>`
          : `<button type="button" class="stub shut" disabled aria-label="Màn ${r.id}, chưa mở">${r.id}<em><i class="icon" data-icon="lock"></i></em></button>`).join('')}</div>
      </section>`, '', 'Chọn màn', act.close);
    v.querySelector('.no')!.textContent = `Số ${serial}`;
    v.querySelectorAll<HTMLElement>('[data-level]').forEach((b) => b.addEventListener('click', () => act.choose(Number(b.dataset.level))));
    v.querySelector('.now')?.scrollIntoView({ block: 'center' });
  }

  hideSplash(): void {
    const s = $('splash');
    s.classList.add('gone');
    setTimeout(() => s.remove(), 500);
  }

  fail(message: string): void {
    const s = $('splash');
    s.classList.remove('gone');
    s.querySelector('p')!.textContent = message;
  }
}

