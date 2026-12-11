// 파티클·화면 흔들림. 미니게임은 create()의 fx로 받아서 쓴다: fx.burst / fx.confetti / fx.shake / fx.sfx
// 색종이 색 = 도트 UI 팔레트(docs/UI_STYLE.md)의 면 색. 조각마다 밝은 줄·그늘이 붙는다.
const CONFETTI = ['#ff8f96', '#ffd95a', '#8ed9a6', '#8ccaf2', '#b8a2ea', '#ffb06a'];
const INK = '#3a1d26';
const U = 2; // 도트 한 칸 = 논리 2px
// 도트 조각 모양(칸 단위, '#' = 면). 불꽃 조각 = 반짝이 십자·마름모, 색종이 = 네모·띠.
const SHAPES = {
  sq: ['##', '##'],
  plus: ['.#.', '###', '.#.'],
  diamond: ['..#..', '.###.', '#####', '.###.', '..#..'],
  sq3: ['###', '###', '###'],
  wide: ['####', '####'],
  tall: ['##', '##', '##', '##'],
  flat: ['####'],
  thin: ['#', '#', '#', '#'],
};
const BURST_SHAPES = ['sq', 'plus', 'plus', 'diamond'];
const CONFETTI_SHAPES = ['sq3', 'wide', 'tall', 'wide', 'tall'];
// 색을 밝게(+)·어둡게(-) — 조각의 밝은 줄·그늘용. '#rrggbb' 만 다루고 그 밖의 색은 그대로 둔다.
const toneCache = new Map();
function tone(color, k) {
  const key = color + k;
  let v = toneCache.get(key);
  if (v) return v;
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) v = color;
  else {
    const n = parseInt(m[1], 16);
    const ch = (c) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
    v = `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }
  toneCache.set(key, v);
  return v;
}
/** 도트 조각 하나: 면 + 왼쪽 위 밝은 칸 + 오른쪽 아래 그늘 칸 (2px 격자에 맞춤) */
function drawPart(g, p) {
  let rows = SHAPES[p.shape];
  // 색종이는 떨어지며 팔랑인다: 넓은 면 ↔ 옆으로 선 얇은 띠 (계단식 2단)
  if (p.flutter && Math.floor(p.age / 110 + p.seed) % 2) rows = p.shape === 'tall' ? SHAPES.thin : SHAPES.flat;
  const h = rows.length;
  const w = rows[0].length;
  const x0 = Math.round(p.x / U) * U - Math.floor(w / 2) * U;
  const y0 = Math.round(p.y / U) * U - Math.floor(h / 2) * U;
  const big = w * h >= 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (rows[y][x] !== '#') continue;
    const top = y === 0 || rows[y - 1][x] !== '#';
    const bottom = y === h - 1 || rows[y + 1][x] !== '#';
    g.fillStyle = !big ? p.color : top && (x === 0 || rows[y][x - 1] !== '#') ? p.light : bottom ? p.shade : p.color;
    g.fillRect(x0 + x * U, y0 + y * U, U, U);
  }
}

export function createFx(sfx = () => {}) {
  const parts = [];
  let shakeEnd = 0;
  let shakePow = 0;

  function add(x, y, color, n, power, up) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1.5 + Math.random() * 3.5) * power;
      const c = color ?? CONFETTI[i % CONFETTI.length];
      const set = color ? BURST_SHAPES : CONFETTI_SHAPES;
      parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: 1, age: 0, seed: i,
        color: c, light: tone(c, 0.45), shade: tone(c, -0.22),
        shape: set[Math.floor(Math.random() * set.length)], flutter: !color,
      });
    }
  }

  return {
    burst: (x, y, color = '#ffd23f', n = 14, power = 1) => add(x, y, color, n, power, 1.5),
    confetti: (x, y, n = 36) => add(x, y, null, n, 1.4, 4),
    shake: (power = 8, ms = 260) => {
      shakePow = power;
      shakeEnd = performance.now() + ms;
    },
    sfx,
    /** 그리기 전에 불러서 화면을 흔든다 */
    applyShake(g) {
      const left = shakeEnd - performance.now();
      if (left <= 0) return;
      const k = shakePow * Math.min(1, left / 200);
      g.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
    },
    draw(g, dt) {
      const k = dt / 16;
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.vy += 0.25 * k;
        p.life -= dt / 1000;
        if (p.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        p.age += dt;
        // 사라짐도 계단식(또렷 → 반투명 → 깜빡) — 부드러운 흐려짐 대신 도트답게
        g.globalAlpha = p.life > 0.35 ? 1 : p.life > 0.15 ? 0.6 : Math.floor(p.age / 60) % 2 ? 0.6 : 0;
        if (g.globalAlpha > 0) drawPart(g, p);
      }
      g.globalAlpha = 1;
    },
    clear: () => (parts.length = 0),
  };
}
