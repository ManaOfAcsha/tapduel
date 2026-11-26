// 파티클·화면 흔들림. 미니게임은 create()의 fx로 받아서 쓴다: fx.burst / fx.confetti / fx.shake / fx.sfx
const CONFETTI = ['#ff5a5f', '#ffd23f', '#3bb273', '#4d9de0', '#ff8fab', '#ff9f1c'];

export function createFx(sfx = () => {}) {
  const parts = [];
  let shakeEnd = 0;
  let shakePow = 0;

  function add(x, y, color, n, power, up) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1.5 + Math.random() * 3.5) * power;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: 1, color: color ?? CONFETTI[i % CONFETTI.length], r: 3 + Math.random() * 4 });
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
        g.globalAlpha = Math.min(1, p.life * 1.5);
        g.fillStyle = p.color;
        // 도트 조각: 2px 격자에 맞춘 네모(둥근 벡터 점 대신 — docs/UI_STYLE.md)
        const sz = Math.round(p.r) * 2;
        g.fillRect(Math.round(p.x / 2) * 2 - sz / 2, Math.round(p.y / 2) * 2 - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
    },
    clear: () => (parts.length = 0),
  };
}
