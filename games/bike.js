import { makeGame } from './util.js';
import { PAL, INK, bean, drawPic, pic, box, burst, circle, clouds, ellipse, label, line, pixelLayer, poly, pxGauge, pxIcon, pxLine, pxMap, sky, burstLabel } from './art.js';

// 자전거 언덕: 연타로 페달을 밟아 언덕 꼭대기 깃발까지. 멈추면 속도가 줄고 뒤로 밀린다.
// 물리는 실제 시간 기준(사람 연타 속도는 게임 속도와 무관) — 빠를수록 언덕이 짧아진다.
const STEP = 5; // 고정 물리 간격(ms) — 프레임 속도가 달라도 같은 입력이면 같은 결과
const A = 1.8e-4; // 한 번 밟을 때 늘어나는 속도 (진행률/ms)
const C = 1 / 350; // 관성 감쇠 (1/ms)
const G = 2.7 * A / 1000; // 언덕 경사 = 초당 2.7번 밟아야 겨우 버틴다

function mashBot(gauss) {
  const rate = Math.min(10, Math.max(4.5, gauss(7.6, 1.0)));
  const start = Math.max(160, gauss(290, 50));
  let next = start;
  let upAt = -1;
  return (t) => {
    if (t >= next) {
      const sec = (t - start) / 1000;
      const period = 1000 / (rate * (1 - 0.03 * sec));
      upAt = t + Math.max(30, period * 0.45);
      next = t + Math.max(60, period * (1 + gauss(0, 0.12)));
    }
    return t < upAt;
  };
}

// 언덕 경로 (진행률 p → 화면 좌표)
const X0 = 108, Y0 = 512, X1 = 276, Y1 = 336;
const SLOPE = (Y1 - Y0) / (X1 - X0);
const ANG = Math.atan2(Y1 - Y0, X1 - X0);
const posAt = (p) => [X0 + (X1 - X0) * p, Y0 + (Y1 - Y0) * p];

// 그림 배경(파스텔 노을)에 맞춘 언덕 색
const HILL = '#a9cf86', HILL_TOP = '#8cb86c', OUT = '#5a3a3a';
const FLAG_W = 87, FLAG_H = 136; // 깃발 그림 크기 (164×256 비율, 깃대는 그림 가운데보다 8px 왼쪽)

// 언덕 도트 소품: 풀포기 · 들꽃 · 돌 · 능선 풀잎, 그리고 땀방울(5×7칸)
const TURF_PAL = { d: '#7fb061', l: '#c9e8a8', w: '#ffffff', y: '#ffd95a', p: '#ff8fab', k: '#6b8f52', s: '#b9b6a8', L: '#dcd9cc' };
const TUFT = ['d.d.d', '.ddd.'];
const TUFT_L = ['l..l.', '.l.ll'];
const FLOWER_W = ['.w.', 'wyw', '.w.', '.d.'];
const FLOWER_P = ['.p.', 'pyp', '.p.', '.d.'];
const STONE = ['.kkkk.', 'kLLssk', 'kssssk', 'kkkkkk'];
const BLADES = ['l..l..', 'll.ll.'];
const SWEAT = ['..k..', '.kak.', '.kak.', 'kaHak', 'kaaak', 'kaaak', '.kkk.'];

export default {
  id: 'bike',
  name: '자전거 언덕',
  verb: '밟아라!',
  hint: '연타로 페달 밟아 꼭대기까지',
  input: 'mash', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  mash: true,
  assets: ['bg', 'bicycle', 'flag'],
  format: (score) => `${(score / 1000).toFixed(2)}초 남김`,
  create({ rng, speed, fx }) {
    const end = 4800 / speed;
    const steep = 0.94 + rng() * 0.12; // 오늘 언덕의 경사 (두 사람 같음)
    const kick = A * speed;
    const grav = G * speed * steep;
    let p = 0; // 진행률 0..1
    let v = 0;
    let sim = 0;
    let lastTap = -9999;
    let topAt = null;
    const game = makeGame();

    function advance(t) {
      while (sim + STEP <= t) {
        sim += STEP;
        v -= (grav + C * v) * STEP;
        p += v * STEP;
        if (p <= 0) { p = 0; if (v < 0) v = 0; }
        if (p >= 1) { p = 1; break; }
      }
    }
    function check(t) {
      if (game.done) return;
      if (p >= 1) {
        topAt = t;
        fx.sfx('ding');
        fx.confetti(X1, Y1 - 80, 26);
        fx.burst(X1 + 64, Y1 - 104, PAL.yellow, 14);
        const left = Math.max(0, end - t);
        return game.finish(true, left, `${(left / 1000).toFixed(2)}초 남기고 도착!`);
      }
      if (t >= end - 20) {
        fx.shake(6, 200);
        game.finish(false, 0, p > 0.85 ? '조금만 더!' : '힘이 빠졌다…');
      }
    }

    game.press = (t) => {
      if (game.done) return;
      advance(t);
      v += kick;
      lastTap = t;
      fx.sfx('tap');
      check(t);
    };
    game.update = (t) => {
      if (game.done) return;
      advance(t);
      check(t);
    };
    game.bot = ({ gauss }) => mashBot(gauss);

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      // 그림 테두리(진갈색 액자)는 화면 밖으로 살짝 밀어낸다
      if (!drawPic(g, 'bike/bg', -7, -8, 374, 656, { anchor: 'topleft' })) {
        sky(g, '#ffb07c', '#ffe9c4');
        circle(g, 80, 150, 40, '#fff1a8', 0);
        clouds(g, t, 120, 0.85);
        // 먼 산
        poly(g, [[-20, 520], [90, 330], [200, 520]], '#c7a0d8', 0);
        poly(g, [[140, 560], [260, 380], [380, 560]], '#b08cc8', 0);
      }
      // 언덕 (경사면 + 꼭대기 평지)
      // 비탈은 판정 좌표(posAt)와 정확히 맞아야 해서 도형 그대로 도트 층(2px 계단)으로 굽는다. 움직이지 않으니 캐시.
      const yL = Y0 + (-20 - X0) * SLOPE;
      pixelLayer(g, (p) => {
        poly(p, [[-20, yL], [X1, Y1], [380, Y1], [380, 660], [-20, 660]], HILL, 0);
        poly(p, [[-20, yL], [X1, Y1], [380, Y1], [380, Y1 + 14], [X1 + 6, Y1 + 14], [-20, yL + 14]], HILL_TOP, 0);
        line(p, -20, yL, X1, Y1, 5, OUT);
        line(p, X1, Y1, 380, Y1, 5, OUT);
        // 길 표시 (눈금)
        for (let i = 1; i < 10; i++) {
          const [x, y] = posAt(i / 10);
          line(p, x + 6, y + 18, x + 16, y + 30, 4, HILL_TOP);
        }
        // 밋밋한 초록 면 대신: 아래로 갈수록 짙어지는 계단 그늘 + 풀포기·들꽃·돌 (판정과 무관한 무늬, 한 번만 그려 캐시)
        const surf = (x) => (x <= X1 ? Y0 + (x - X0) * SLOPE : Y1);
        for (const [y0, c] of [[Y1 + 110, '#9dc67b'], [Y1 + 210, '#90ba6f']]) {
          p.fillStyle = c;
          for (let y = y0; y < 640; y += 2) {
            const xs = Math.max(0, Math.ceil((X0 + (y - 22 - Y0) / SLOPE) / 2) * 2);
            const edge = y - y0 < 12; // 경계 6줄은 한 칸 건너 한 칸(도트 번짐)
            if (!edge) p.fillRect(xs, y, 360 - xs, 2);
            else for (let x = xs + (((y - y0) / 2) % 2) * 4; x < 360; x += 8) p.fillRect(x, y, 4, 2);
          }
        }
        for (let i = 0; i < 46; i++) {
          const x = (i * 73 + 11) % 352;
          const y = surf(x) + 34 + ((i * 47) % 250);
          if (y > 628) continue;
          pxMap(p, [TUFT, TUFT_L, TUFT, FLOWER_W, TUFT, STONE, TUFT_L, FLOWER_P][i % 8], TURF_PAL, x, y);
        }
        for (let x = 4; x < 360; x += 22) pxMap(p, BLADES, TURF_PAL, x, surf(x + 6) - 7);
      }, { cache: 'bike-hill', box: { x: 0, y: Math.min(yL, Y1) - 6, w: 360, h: 640 - Math.min(yL, Y1) + 6 } });
      // 깃발
      const wave = Math.sin(t / 120) * 6;
      if (!drawPic(g, 'bike/flag', X1 + 58, Y1 + 4, FLAG_W, FLAG_H, { anchor: 'bottom', rot: won ? Math.sin(t / 90) * 0.08 : 0 })) {
        line(g, X1 + 50, Y1, X1 + 50, Y1 - 120, 5);
        poly(g, [[X1 + 50, Y1 - 120], [X1 + 84, Y1 - 104 + wave], [X1 + 50, Y1 - 88]], won ? PAL.yellow : PAL.red, 4);
      }
      if (won) pxIcon(g, 'star', X1 + 64, Y1 - 104, 2);

      // 자전거 + 콩
      const [bx, by] = posAt(p);
      // 도착하면 앞바퀴는 꼭대기 평지, 뒷바퀴는 경사면에 걸친 자세로 멈춘다 (화면 안에 다 들어오게)
      const BS = 1.4; // 자전거+콩 묶음 크기 (콩 실제 크기 ≈ 0.78 × 1.4 ≈ 1.1)
      const angle = won ? ANG / 2 : ANG;
      let gx = bx;
      let gy = by;
      if (won) {
        const fdx = 30 * BS * Math.cos(angle);
        const fdy = 30 * BS * Math.sin(angle);
        gy = Y1 - fdy; // 앞바퀴 접점 = 평지
        gx = X1 - (gy - fdy - Y1) / -SLOPE + fdx; // 뒷바퀴 접점 = 경사면
      }
      const pedal = p * 60; // 바퀴·페달 회전 = 이동 거리
      const pulse = !game.done && t - lastTap < 70;
      g.save();
      g.translate(gx, gy);
      g.rotate(angle);
      g.scale(BS, BS);
      const R = 22;
      const wheel = (wx) => {
        circle(g, wx, -R, R, 'rgba(255,255,255,0.35)', 5);
        for (let k = 0; k < 3; k++) {
          const a = pedal + (k * Math.PI) / 3;
          line(g, wx - Math.cos(a) * (R - 3), -R - Math.sin(a) * (R - 3), wx + Math.cos(a) * (R - 3), -R + Math.sin(a) * (R - 3), 2);
        }
        circle(g, wx, -R, 4, INK, 0);
      };
      const bikePic = pic('bike/bicycle');
      if (bikePic) {
        // 그림 자전거 + 돌아가는 바퀴살(가는 선)
        drawPic(g, 'bike/bicycle', 0, 1, 100, 69, { anchor: 'bottom' });
        pixelLayer(g, (q) => {
          for (const wx of [-30, 30]) {
            for (let k = 0; k < 2; k++) {
              const a = pedal + (k * Math.PI) / 2;
              line(q, wx - Math.cos(a) * 13, -R - Math.sin(a) * 13, wx + Math.cos(a) * 13, -R + Math.sin(a) * 13, 2, '#5a3c46');
            }
          }
        }, { box: { x: gx - 100, y: gy - 120, w: 200, h: 140 }, alpha: 0.7 });
      } else {
        wheel(-30);
        wheel(30);
        // 프레임
        line(g, -30, -R, -4, -R, 6, PAL.red);
        line(g, -4, -R, -14, -52, 6, PAL.red);
        line(g, -14, -52, 22, -52, 6, PAL.red);
        line(g, 22, -52, 30, -R, 6, PAL.red);
        line(g, 22, -52, -4, -R, 6, PAL.red);
        line(g, 22, -52, 24, -64, 5);
        line(g, 18, -66, 32, -66, 5);
      }
      // 콩 (안장 위)
      // 안장 위에서 몸은 비탈을 따라 눕지 않고 똑바로(오르막이면 살짝 앞으로 숙여) 앉는다
      g.save();
      g.translate(bikePic ? -8 : -12, bikePic ? -47 : -40); // 엉덩이가 안장에 살짝 묻히게
      g.rotate(-angle + (won ? 0 : 0.12 + (pulse ? 0.05 : 0)));
      bean(g, 0, 0, 0.78, { color: PAL.me, mood: won ? 'happy' : lost ? 'sad' : 'focus', look: 1, squash: pulse ? 0.1 : 0, pose: won || lost ? undefined : 'grab' });
      g.restore();
      // 페달
      const pa = pedal * 1.6;
      const px = -4 + Math.cos(pa) * 10;
      const py = -R + Math.sin(pa) * 10;
      pixelLayer(g, (q) => {
        line(q, -4, -R, px, py, 4);
        box(q, px - 7, py - 3, 14, 6, 3, PAL.dark, 2);
        ellipse(q, px, py - 8, 7, 5, PAL.me, 3); // 발
      }, { box: { x: gx - 100, y: gy - 120, w: 200, h: 140 } });
      g.restore();

      // 땀 / 속도선
      if (!game.done && v > 0) {
        const n = Math.min(4, Math.floor(v * 5000));
        for (let i = 0; i < n; i++) pxLine(g, bx - 60 - i * 6, by - 40 + i * 12 + 10, bx - 84 - i * 6, by - 30 + i * 12 + 18, PAL.white, 1);
      }
      if (lost || (!game.done && v < 0)) {
        const sweat = { k: INK, a: PAL.water, H: '#ffffff' };
        pxMap(g, SWEAT, sweat, bx + 15, by - 99);
        pxMap(g, SWEAT, sweat, bx - 9, by - 105);
      }

      // 위: 진행 게이지 (몇 m 남았나)
      pxGauge(g, 30, 83, 300, 48, p, { color: won ? 'mint' : 'peach' });
      label(g, won ? '도착!' : `${Math.ceil((1 - p) * 100)}m`, 180, 107, 24, PAL.white);

      if (won) {
        burstLabel(g, '꼭대기!', 124, 196 + Math.round(Math.sin(t / 80) * 4), { size: 36, minSize: 24, spikes: 12, minR: 64, maxR: 100 });
      } else if (lost) {
        label(g, '헉헉…', 120, 220, 42, PAL.white);
      } else if (v < 0) {
        label(g, '밀린다!', 120, 220, 36, PAL.red);
      } else {
        label(g, '연타!', 120, 220 + (pulse ? -4 : 0), 36, PAL.yellow);
      }
    };
    return game;
  },
};
