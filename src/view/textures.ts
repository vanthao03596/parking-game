import * as THREE from 'three';
import { PAINTS, type BikePaint } from './palette.ts';

type Ctx = CanvasRenderingContext2D;

export function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function asTexture(c: HTMLCanvasElement, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Trace one of the four symbols, centred on 0,0 with radius r. */
export function symbolPath(ctx: Ctx | Path2D, symbol: BikePaint['symbol'], r: number): void {
  if (symbol === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const d = i % 2 === 0 ? r : r * 0.5;
      if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d); else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
  } else if (symbol === 'dot') {
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.closePath();
    ctx.moveTo(r * 0.36, 0);
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2, true);
    ctx.closePath();
  } else if (symbol === 'square') {
    const s = r * 0.72;
    ctx.moveTo(-s, -s); ctx.lineTo(s, -s); ctx.lineTo(s, s); ctx.lineTo(-s, s);
    ctx.closePath();
  } else {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const x = Math.cos(a) * r * 0.5, y = Math.sin(a) * r * 0.5;
      ctx.moveTo(x + r * 0.47, y);
      ctx.arc(x, y, r * 0.47, 0, Math.PI * 2);
    }
  }
}

/** Badge sheet: alpha is the white disc, red is the symbol on it. */
export function marksTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S * 4, S);
  PAINTS.forEach((p, i) => {
    ctx.save();
    ctx.translate(S * (i + 0.5), S / 2);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.485, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f00';
    ctx.strokeStyle = '#f00';
    ctx.lineJoin = 'round';
    ctx.lineWidth = S * 0.05;
    ctx.beginPath();
    symbolPath(ctx, p.symbol, S * 0.34);
    ctx.fill('nonzero');
    ctx.stroke();
    ctx.restore();
  });
  return asTexture(c, false);
}

/** Expression sheet, 4 × 2: calm, happy, impatient, shocked / laughing, crying, dizzy, smug. */
export function facesTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S * 4, S * 2);
  const INK = '#3a2430';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const eye = (x: number, y: number, rx: number, ry: number, look = 0): void => {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x - rx * 0.3 + look, y - ry * 0.38, rx * 0.36, 0, 7); ctx.fill();
  };
  const arc = (x: number, y: number, r: number, a: number, b: number, w = 9): void => {
    ctx.strokeStyle = INK; ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(x, y, r, a, b); ctx.stroke();
  };
  const line = (x0: number, y0: number, x1: number, y1: number, w = 9): void => {
    ctx.strokeStyle = INK; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  };
  const blush = (strength = 0.55): void => {
    ctx.fillStyle = `rgba(240,96,84,${strength})`;
    for (const x of [44, 212]) { ctx.beginPath(); ctx.ellipse(x, 150, 21, 14, 0, 0, 7); ctx.fill(); }
  };
  const openMouth = (y: number, w: number, h: number): void => {
    ctx.fillStyle = '#7a1f2b';
    ctx.beginPath(); ctx.moveTo(128 - w, y); ctx.quadraticCurveTo(128, y - h * 0.12, 128 + w, y);
    ctx.quadraticCurveTo(128 + w * 0.8, y + h, 128, y + h); ctx.quadraticCurveTo(128 - w * 0.8, y + h, 128 - w, y); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#ff7f86';
    ctx.beginPath(); ctx.ellipse(128, y + h * 0.95, w * 0.6, h * 0.42, 0, 0, 7); ctx.fill();
    ctx.restore();
  };

  // Every face sits in a 256 × 256 cell; the nose of the head is at about (128, 142).
  const faces: (() => void)[] = [
    () => { blush(); eye(76, 108, 17, 24); eye(180, 108, 17, 24); arc(128, 168, 20, 0.25, Math.PI - 0.25); },
    () => { blush(0.7); arc(76, 118, 19, Math.PI + 0.25, -0.25, 11); arc(180, 118, 19, Math.PI + 0.25, -0.25, 11); openMouth(172, 34, 36); },
    () => { blush(0.4); eye(76, 112, 16, 19, 7); eye(180, 112, 16, 19, 7); line(50, 76, 98, 88, 11); line(206, 76, 158, 88, 11); arc(128, 206, 22, Math.PI + 0.5, -0.5); },
    () => {
      for (const x of [74, 182]) {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.ellipse(x, 104, 28, 33, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, 106, 9, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#7a1f2b'; ctx.beginPath(); ctx.ellipse(128, 198, 22, 32, 0, 0, 7); ctx.fill();
    },
    () => {
      blush(0.8);
      line(56, 96, 92, 112, 11); line(56, 128, 92, 112, 11); line(200, 96, 164, 112, 11); line(200, 128, 164, 112, 11);
      openMouth(164, 44, 62);
    },
    () => {
      ctx.fillStyle = '#58b7ee';
      for (const x of [58, 176]) { ctx.beginPath(); ctx.roundRect(x, 116, 24, 104, 12); ctx.fill(); }
      line(54, 100, 96, 116, 11); line(202, 100, 160, 116, 11); openMouth(190, 28, 30);
    },
    () => {
      for (const x of [76, 180]) {
        ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.beginPath();
        for (let a = 0; a < 15; a += 0.3) { const r = 2 + a * 1.75; const px = x + Math.cos(a) * r, py = 108 + Math.sin(a) * r; if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.stroke();
      }
      ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(92, 194);
      for (let i = 1; i <= 4; i++) ctx.quadraticCurveTo(92 + i * 18 - 9, 194 + (i % 2 ? -18 : 18), 92 + i * 18, 194);
      ctx.stroke();
    },
    () => { blush(); eye(76, 114, 16, 20, 5); eye(180, 114, 16, 20, 5); line(52, 84, 98, 90, 13); line(204, 78, 158, 88, 13); arc(140, 166, 22, 0.1, 1.9); },
  ];
  faces.forEach((draw, i) => {
    ctx.save();
    ctx.translate((i % 4) * S, Math.floor(i / 4) * S);
    ctx.beginPath(); ctx.rect(2, 2, S - 4, S - 4); ctx.clip();
    draw();
    ctx.restore();
  });
  return asTexture(c);
}

/** Ground decal sheet, 4 × 2 cells. */
export const DECAL = { blob: 0, beam: 1, fill: 2, frame: 3, dashes: 4, chevron: 5, cross: 6, ring: 7 } as const;

export function decalTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S * 4, S * 2);
  const cell = (i: number, draw: () => void): void => {
    ctx.save();
    ctx.translate((i % 4) * S, Math.floor(i / 4) * S);
    ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.clip();
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    draw();
    ctx.restore();
  };
  cell(DECAL.blob, () => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
    for (const [at, a] of [[0, 1], [0.4, 0.72], [0.7, 0.26], [1, 0]] as const) g.addColorStop(at, `rgba(255,255,255,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  });
  cell(DECAL.beam, () => {
    // Light spreading upward from the bottom centre of the cell.
    const image = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const along = (S - 1 - y) / S;
      const half = 0.13 + along * 0.33;
      const across = Math.abs(x / S - 0.5) / half;
      const a = Math.max(0, 1 - Math.pow(across, 2.6)) * Math.pow(1 - along, 1.15) * Math.min(1, along * 14 + 0.1);
      image.data.set([255, 255, 255, Math.round(255 * a)], (y * S + x) * 4);
    }
    ctx.putImageData(image, (DECAL.beam % 4) * S, Math.floor(DECAL.beam / 4) * S);
  });
  cell(DECAL.fill, () => { ctx.beginPath(); ctx.roundRect(8, 8, 112, 112, 26); ctx.fill(); });
  cell(DECAL.frame, () => { ctx.lineWidth = 11; ctx.beginPath(); ctx.roundRect(12, 12, 104, 104, 24); ctx.stroke(); });
  cell(DECAL.dashes, () => { ctx.lineWidth = 9; ctx.lineCap = 'butt'; ctx.setLineDash([21.6, 14.4]); ctx.beginPath(); ctx.roundRect(11, 11, 106, 106, 22); ctx.stroke(); });
  cell(DECAL.chevron, () => { ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(34, 80); ctx.lineTo(64, 48); ctx.lineTo(94, 80); ctx.stroke(); });
  cell(DECAL.cross, () => { ctx.lineWidth = 22; ctx.beginPath(); ctx.moveTo(38, 38); ctx.lineTo(90, 90); ctx.moveTo(90, 38); ctx.lineTo(38, 90); ctx.stroke(); });
  cell(DECAL.ring, () => { ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(64, 64, 52, 0, 7); ctx.stroke(); });
  return asTexture(c, false);
}

/** Repeatable noise for wear and tear, so that every level always looks the same. */
export function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function speckle(ctx: Ctx, w: number, h: number, n: number, colors: string[], random: () => number, size = 1.6): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(random() * colors.length)]!;
    ctx.globalAlpha = 0.12 + random() * 0.2;
    ctx.beginPath();
    ctx.arc(random() * w, random() * h, size * (0.4 + random()), 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** The parking lot: worn concrete pavers, painted bays and a few stains. */
export function lotTexture(rows: number, cols: number): THREE.CanvasTexture {
  const S = 112;
  const w = cols * S, h = rows * S;
  const [c, ctx] = canvas(w, h);
  const random = noise(rows * 31 + cols * 7);
  const pavers = ['#b3a89d', '#ab9f95', '#b8ada2', '#a69a90', '#b0a499'];
  ctx.fillStyle = '#8f8379';
  ctx.fillRect(0, 0, w, h);
  const P = S / 2;
  for (let y = 0; y < rows * 2; y++) for (let x = -1; x < cols * 2; x++) {
    ctx.fillStyle = pavers[Math.floor(random() * pavers.length)]!;
    const off = y % 2 ? P / 2 : 0;
    ctx.beginPath(); ctx.roundRect(x * P + off + 1.5, y * P + 1.5, P - 3, P - 3, 7); ctx.fill();
  }
  speckle(ctx, w, h, rows * cols * 26, ['#7d7068', '#d3c8bb', '#8f8177'], random);
  // Old oil, tyre scuffs and a crack or two.
  for (let i = 0; i < 6; i++) {
    const x = random() * w, y = random() * h, r = 14 + random() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(92,76,66,.26)'); g.addColorStop(0.7, 'rgba(92,76,66,.14)'); g.addColorStop(1, 'rgba(92,76,66,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r, random() * 3, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(104,88,74,.35)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    let x = random() * w, y = random() * h;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (random() - 0.4) * 26; y += (random() - 0.5) * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // Painted corner marks for every bay, slightly rubbed off.
  ctx.lineWidth = 6; ctx.lineCap = 'butt';
  for (let r = 0; r <= rows; r++) for (let k = 0; k <= cols; k++) {
    const x = k * S, y = r * S, a = 19;
    ctx.strokeStyle = `rgba(255,248,232,${0.72 + random() * 0.24})`;
    ctx.beginPath(); ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.moveTo(x, y - a); ctx.lineTo(x, y + a); ctx.stroke();
  }
  return asTexture(c);
}

/** Tileable asphalt. */
export function roadTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const random = noise(11);
  ctx.fillStyle = '#7f797c'; ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 900, ['#625c62', '#a19a99', '#544e55', '#938c8a'], random, 1.7);
  const t = asTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Tileable pavement: the red and cream tiles found on every Vietnamese street. */
export function pavementTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const random = noise(23);
  ctx.fillStyle = '#b08c70'; ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const warm = (x + y) % 2 === 0;
    const l = random() * 8 - 4;
    ctx.fillStyle = warm ? `rgb(${219 + l},${140 + l},${106 + l})` : `rgb(${240 + l},${212 + l},${170 + l})`;
    ctx.beginPath(); ctx.roundRect(x * 64 + 2, y * 64 + 2, 60, 60, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x * 64 + 32, y * 64 + 32, 15, 0, 7); ctx.stroke();
  }
  speckle(ctx, 256, 256, 260, ['#8f6d57', '#ffeccb'], random);
  const t = asTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Shop signs, two columns of four. Hand-painted boards, no real shops. */
export const SIGNS = ['TRÀ ĐÁ', 'PHỞ BÒ', 'TẠP HÓA', 'CÀ PHÊ', 'SỬA XE', 'BÁNH MÌ', 'CHÈ BƯỞI', 'HỚT TÓC'] as const;

export function signsTexture(): THREE.CanvasTexture {
  const W = 256, H = 80;
  const [c, ctx] = canvas(W * 2, H * 4);
  const styles: [string, string, string][] = [
    ['#1f5fae', '#ffffff', '#ffffff'], ['#d8402c', '#ffe9a8', '#ffd24a'], ['#ffd24a', '#b3261e', '#b3261e'], ['#6b4128', '#ffe7bf', '#e7b06c'],
    ['#f6efe0', '#1f5fae', '#d8402c'], ['#ff9d2e', '#5b2413', '#fff2d2'], ['#1f8a5b', '#fff7d6', '#ffd24a'], ['#f6efe0', '#c23a6a', '#3f8fd0'],
  ];
  SIGNS.forEach((text, i) => {
    const [bg, ink, rim] = styles[i]!;
    ctx.save();
    ctx.translate((i % 2) * W, Math.floor(i / 2) * H);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rim; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(8, 8, W - 16, H - 16, 12); ctx.stroke();
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 46px "Baloo 2 Variable", sans-serif';
    ctx.fillText(text, W / 2, H / 2 + 5, W - 40);
    ctx.restore();
  });
  return asTexture(c);
}
