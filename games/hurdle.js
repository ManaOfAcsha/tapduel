import { makeGame } from './util.js';
import { PAL, INK, bean, drawPic, pic, box, burst, circle, clouds, ellipse, label, line, pixelLayer, pxDisc, pxFrame, pxOval, pxSign, sky, star, burstLabel } from './art.js';

// 장애물 넘기: 콩이 저절로 달린다. 허들 앞에서 탭하면 점프(높이·길이 고정).
// 공중에서는 다시 못 뛴다. 너무 일찍 뛰면 내려오다 허들에 걸리고, 늦으면 몸으로 부딪친다.
// 허들 3개를 모두 넘으면 성공. 점수 = -(이상적인 점프 시각과의 평균 오차).
const RUN_X = 96; // 화면에서 콩이 서 있는 x
const JUMP_H = 120; // 점프 높이(px)
const HURDLE_H = 52; // 허들 높이(px)
const BODY = 16; // 콩 발치 반폭(px)
const BAR = 7; // 허들 반폭(px)

// 그림 소품 크기 (그림 비율 그대로)
const HPIC_W = 64, HPIC_H = 60; // 허들 (256×240)
const GOAL_W = 100, GOAL_H = 86; // 결승 아치 (현수막 가운데가 비어 있어 흰 판을 뒤에 깐다)

// 생성 배경을 가로로 이어 붙여 흘린다. 이음매가 안 보이게 한 장 건너 좌우 반전.
// y0..y1 띠만 offset 만큼 흘린다 (관중석은 느리게, 트랙은 콩 속도로).
function bgBand(g, img, offset, y0, y1) {
  // 그림 네 귀퉁이의 진갈색 테두리 조각은 잘라 낸다
  const sx = Math.round(img.naturalWidth * 0.04), sw = img.naturalWidth - 2 * sx;
  const sy = Math.round(img.naturalHeight * 0.03), sh = img.naturalHeight - 2 * sy;
  const tile = 360;
  const first = Math.floor(offset / tile);
  for (let i = first; i <= first + 1; i++) {
    const x = Math.round(i * tile - offset); // 정수 좌표 — 이음매에 실선이 안 생기게
    g.save();
    g.beginPath();
    g.rect(x, y0, tile, y1 - y0);
    g.clip();
    g.imageSmoothingEnabled = false;
    if (((i % 2) + 2) % 2) {
      g.translate(x + tile, 0);
      g.scale(-1, 1);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, tile, 640);
    } else g.drawImage(img, sx, sy, sw, sh, x, 0, tile, 640);
    g.restore();
  }
}

export default {
  id: 'hurdle',
  name: '장애물 넘기',
  verb: '뛰어라!',
  hint: '허들 앞에서 탭해서 점프',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  assets: ['bg', 'hurdle', 'goal'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const v = 0.3 * speed; // 달리기 속도 px/ms
    const J = 560 / speed; // 점프 체공 시간
    // 허들이 콩 위치를 지나는 시각
    const pass = [];
    let at = (1100 + rng() * 350) / speed;
    for (let i = 0; i < 3; i++) {
      pass.push(at);
      at += (800 + rng() * 350) / speed;
    }
    const hx = pass.map((p) => p * v); // 허들의 세계 좌표 (콩의 세계 x = v·t)
    const ideal = pass.map((p) => p - J / 2); // 허들 위에서 꼭짓점이 오는 점프 시각
    const goal = pass[2] + 320 / speed;
    let jumpAt = null; // 지금 하고 있는 점프의 시작 시각
    const errs = [];
    let cleared = 0;
    let tripAt = null;
    let tripIdx = -1;
    const game = makeGame();

    const height = (t) => {
      if (jumpAt === null) return 0;
      const u = (t - jumpAt) / J;
      return u > 0 && u < 1 ? 4 * u * (1 - u) * JUMP_H : 0;
    };
    const airborne = (t) => jumpAt !== null && t - jumpAt < J;

    function collide(t) {
      const x = v * t;
      for (let i = cleared; i < 3; i++) {
        const d = hx[i] - x;
        if (d > BODY + BAR) break;
        if (d < -(BODY + BAR)) {
          cleared = i + 1;
          fx.sfx('blip');
          continue;
        }
        if (height(t) < HURDLE_H) {
          tripAt = t;
          tripIdx = i;
          fx.sfx('hit');
          fx.shake(10, 220);
          fx.burst(RUN_X + 20, 470, PAL.white, 14, 1.2);
          return game.finish(false, 0, d > 0 ? '쿵! 걸렸다' : '착지 실패!');
        }
      }
    }

    game.press = (t) => {
      if (game.done) return;
      collide(t);
      if (game.done || airborne(t)) return; // 공중에서는 못 뛴다
      jumpAt = t;
      fx.sfx('jump');
      // 이 점프로 넘을 허들 = 아직 안 넘은 첫 허들
      if (cleared < 3) errs[cleared] = t - ideal[cleared];
    };
    game.update = (t) => {
      if (game.done) return;
      collide(t);
      if (game.done) return;
      if (cleared >= 3 && t >= goal) {
        const avg = errs.reduce((s, e) => s + Math.abs(e), 0) / 3;
        fx.sfx('ding');
        fx.confetti(RUN_X, 380, 22);
        game.finish(true, -avg, avg < 40 / speed ? '완벽한 점프!' : '골인!');
      }
    };
    // 봇: 다가오는 허들을 보고 타이밍을 맞춘다. 사람 손 오차 ±70ms 안팎, 살짝 늦는 경향.
    game.bot = ({ gauss }) => {
      const plan = ideal.map((p) => p + gauss(15, 68));
      return (t) => plan.some((p) => t >= p && t < p + 60);
    };

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      const now = lost ? tripAt : won ? Math.min(t, goal + 200 / speed) : t;
      const cam = v * now; // 콩의 세계 x
      const bgImg = pic('hurdle/bg');
      if (bgImg) {
        bgBand(g, bgImg, cam * 0.25, 0, 468); // 하늘·관중석·잔디 (느리게)
        bgBand(g, bgImg, cam, 468, 640); // 트랙 (콩 속도)
        // 흐르는 트랙 줄 (속도감)
        for (let i = 0; i < 8; i++) {
          const x = ((i * 60 - cam) % 480 + 480) % 480 - 60;
          line(g, x, 505, x + 26, 505, 4, 'rgba(255,255,255,0.6)');
        }
        line(g, 0, 540, 360, 540, 3, 'rgba(255,255,255,0.75)');
      } else {
      sky(g, '#8fd3ff', '#e9f8ff');
      // 먼 배경(느리게 흐름)
      clouds(g, now, 110, 0.85);
      // 관중석 (느리게 흐름)
      box(g, -10, 270, 380, 180, 0, '#8a80bf', 4);
      g.globalAlpha = 0.45;
      const crowd = ['#ff9f1c', '#4d9de0', '#ff5a5f', '#ffd23f', '#3bb273', '#ff8fab', '#fffdf7'];
      const par = cam * 0.25;
      for (let row = 0; row < 5; row++) {
        if (row === 4) continue;
        const y = 296 + row * 30;
        box(g, -10, y + 10, 380, 8, 0, '#5a4f8f', 0);
        for (let i = 0; i < 12; i++) {
          const x = ((i * 34 + row * 17 - par) % 408 + 408) % 408 - 24;
          const c = crowd[(i * 3 + row * 5) % crowd.length];
          const hop = won || (i + row) % 3 === 0 ? Math.abs(Math.sin(now / 110 + i + row)) * 5 : 0;
          circle(g, x, y - hop, 10, c, 0);
          if (won && (i + row) % 2 === 0) line(g, x + 8, y - 8 - hop, x + 14, y - 22 - hop, 3);
        }
      }
      g.globalAlpha = 1;
      box(g, -10, 438, 380, 34, 0, '#8ed36c', 0);
      line(g, -10, 438, 370, 438, 4);
      for (let i = 0; i < 6; i++) {
        const x = ((i * 70 - cam * 0.6) % 420 + 420) % 420 - 40;
        box(g, x, 446, 46, 18, 4, i % 2 ? PAL.white : PAL.yellow, 3);
      }
      // 트랙
      g.fillStyle = '#e07a4f';
      g.fillRect(0, 470, 360, 170);
      g.fillStyle = '#c9653d';
      g.fillRect(0, 470, 360, 10);
      line(g, 0, 470, 360, 470, 4);
      line(g, 0, 540, 360, 540, 4, PAL.white);
      for (let i = 0; i < 8; i++) {
        const x = ((i * 60 - cam) % 480 + 480) % 480 - 60;
        line(g, x, 505, x + 26, 505, 4, 'rgba(255,255,255,0.6)');
      }
      }
      // 결승선
      const gx = RUN_X + (goal * v - cam) + 40;
      if (gx < 400) {
        const gxs = Math.round(gx / 2) * 2;
        for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? PAL.white : INK; g.fillRect(gxs - 6, 470 + k * 28, 12, 28); }
        if (pic('hurdle/goal')) {
          g.fillStyle = PAL.white;
          g.fillRect(gxs - 32, 394, 64, 30);
          drawPic(g, 'hurdle/goal', gx, 474, GOAL_W, GOAL_H, { anchor: 'bottom' });
          label(g, 'GOAL', gx, 409, 16, PAL.red);
        } else {
          line(g, gx - 30, 380, gx - 30, 470, 5);
          line(g, gx + 30, 380, gx + 30, 470, 5);
          box(g, gx - 38, 372, 76, 22, 6, PAL.white, 4);
          label(g, 'GOAL', gx, 383, 16, PAL.red);
        }
      }
      // 허들
      for (let i = 0; i < 3; i++) {
        const x = RUN_X + (hx[i] - cam);
        if (x < -40 || x > 420) continue;
        const knocked = lost && i === tripIdx;
        g.save();
        g.translate(x, 470);
        if (knocked) g.rotate(0.9);
        if (drawPic(g, 'hurdle/hurdle', 0, 3, HPIC_W, HPIC_H, { anchor: 'bottom' })) {
          g.restore();
          if (i < cleared && !knocked) pixelLayer(g, (p) => star(p, x, 470 - HPIC_H - 10, 8, PAL.green, 2), { box: { x: x - 12, y: 470 - HPIC_H - 22, w: 24, h: 24 } }); // 넘은 허들 표시
          continue;
        }
        line(g, -BAR, 0, -BAR, -HURDLE_H, 6, INK);
        line(g, BAR, 0, BAR, -HURDLE_H, 6, INK);
        box(g, -26, -HURDLE_H - 8, 52, 14, 5, i < cleared ? PAL.green : PAL.white, 4);
        box(g, -14, -HURDLE_H - 6, 10, 10, 0, PAL.red, 0);
        box(g, 8, -HURDLE_H - 6, 10, 10, 0, PAL.red, 0);
        line(g, -18, 0, 18, 0, 6, INK);
        g.restore();
      }
      // 콩
      const h = height(now);
      const air = h > 0;
      const runBob = !air && !game.done ? Math.abs(Math.sin(now / 70)) * 5 : 0;
      if (lost) {
        g.save();
        g.translate(RUN_X + 62, 472);
        g.rotate(1.35);
        bean(g, 0, 0, 1.15, { color: PAL.me, mood: 'ouch' });
        g.restore();
        pixelLayer(g, (p) => {
          burst(p, RUN_X + 6, 430, 26, PAL.yellow, 8);
          for (let i = 0; i < 3; i++) star(p, RUN_X + 66 + Math.cos(t / 150 + i * 2.1) * 30, 400 + Math.sin(t / 150 + i * 2.1) * 8, 7);
        }, { box: { x: RUN_X - 24, y: 384, w: 132, h: 80 } });
      } else {
        // 그림자는 땅에
        pxOval(g, RUN_X, 472, 30 - h * 0.12, 7, 'rgba(20,10,40,0.18)', { ink: null });
        bean(g, RUN_X, 472 - h - runBob, 1.15, {
          color: PAL.me,
          mood: won ? 'happy' : air ? 'surprised' : 'focus',
          look: 1,
          squash: air ? -0.1 : 0,
          pose: game.done ? undefined : air ? 'side' : 'walk', // 달리는 중엔 옆모습
        });
        if (!air && !game.done) {
          // 달리는 먼지
          const k = Math.floor(now / 120) % 3;
          pxDisc(g, RUN_X - 36 - k * 6, 466, 6 - k, 'rgba(255,255,255,0.7)', { ink: null });
        }
      }
      // 진행 표시 (넘은 허들 수)
      for (let i = 0; i < 3; i++) {
        const cell = pxFrame(g, 112 + i * 48, 92, 40, 32, { color: i < cleared ? 'mint' : 'cream', depth: 2 });
        if (i < cleared) label(g, '✓', cell.cx, cell.cy, 20, PAL.white);
      }
      if (won) {
        burstLabel(g, '골인!', 180, 230 + Math.round(Math.sin(t / 80) * 4), { size: 42, minSize: 24, spikes: 12, minR: 72, maxR: 100 });
      } else if (lost) {
        label(g, '꽈당!', 180, 230, 48, PAL.white);
      }
    };
    return game;
  },
};
