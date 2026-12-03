import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, ground, gripPaw, handOf, label, line, pic, poly, star, pixelLayer, pxDisc, pxFrame, pxIcon, pxLine, burstLabel, dustPuff, speedLines, sparkles, joyHop, hop as hopArc, wobble, span, easeOut, easeBack } from './art.js';

// 꾹 누르면 연료 게이지가 오르내린다. 떼는 순간의 힘만큼 로켓이 솟는다.
// 꼭대기가 목표 구름 띠 안이면 펑! 불꽃놀이 성공. 모자라면 떨어지고, 넘치면 우주로 날아간다.
// 게이지 눈금 높이 = 로켓이 올라갈 높이 (화면에서 바로 맞춰 볼 수 있다).
const PAD = 450; // 발사대에 선 로켓의 코 y (힘 0)
const TOPY = 108; // 힘 1.0일 때 꼭대기 y
const GX = 322; // 게이지 x
const OVERHEAT = 3; // 게이지 왕복 횟수가 넘으면 과열

export default {
  id: 'rocket',
  name: '로켓 발사',
  verb: '쏘아라!',
  hint: '게이지가 구름 높이일 때 떼기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'rocket', 'cloud', 'pad'],
  format: (score) => `오차 ${Math.round(-score * 400)}m`,
  create({ rng, speed, fx }) {
    const center = 0.42 + rng() * 0.42;
    const half = 0.075;
    const period = 1600 / speed; // 0→1→0 한 번 왕복
    const flight = 1100 / speed;
    let pressAt = null;
    let releaseAt = null;
    let power = 0;
    let endAt = null;
    let outcome = null; // 'hit' | 'short' | 'space' | 'heat'
    const game = makeGame();

    const tri = (u) => {
      const p = ((u % 1) + 1) % 1;
      return p < 0.5 ? p * 2 : 2 - p * 2;
    };
    const gaugeAt = (t) => (pressAt === null ? 0 : tri((t - pressAt) / period));
    const yOfPower = (p) => PAD - p * (PAD - TOPY);

    game.press = (t) => {
      if (game.done || pressAt !== null) return;
      pressAt = t;
      fx.sfx('tick');
    };
    game.release = (t) => {
      if (game.done || pressAt === null || releaseAt !== null) return;
      releaseAt = t;
      power = gaugeAt(t);
      fx.sfx('whoosh');
      fx.shake(5, 200);
      fx.burst(170, PAD + 100, PAL.orange, 14, 1.2);
    };
    game.update = (t) => {
      if (game.done || pressAt === null) return;
      if (releaseAt === null) {
        if (t - pressAt >= period * OVERHEAT) {
          endAt = t;
          outcome = 'heat';
          fx.sfx('hit');
          fx.shake(10, 300);
          fx.burst(170, PAD + 60, '#9097a6', 20, 1.4);
          game.finish(false, 0, '과열!');
        }
        return;
      }
      if (t - releaseAt < flight) return;
      endAt = t;
      const off = Math.abs(power - center);
      if (off <= half) {
        outcome = 'hit';
        fx.sfx('pop');
        fx.confetti(170, yOfPower(power), 30);
        fx.burst(170, yOfPower(power), PAL.yellow, 20, 1.5);
        return game.finish(true, -off, off < 0.015 ? '정중앙!' : '명중!');
      }
      outcome = power < center ? 'short' : 'space';
      if (outcome === 'short') fx.sfx('fail');
      return game.finish(false, 0, outcome === 'short' ? '모자라!' : '우주로 갔다!');
    };

    // 봇: 첫 왕복은 지켜보고, 그다음 바늘이 구름 눈금에 닿을 때를 노려 뗀다 (사람 손 오차 포함).
    game.bot = ({ gauss, random }) => {
      const pressT = Math.max(60, gauss(300, 90));
      // 위로 올라갈 때 or 내려올 때 중 하나를 노린다
      const up = random() < 0.6;
      const cyc = up ? center / 2 : 1 - center / 2;
      const aim = pressT + (1 + cyc) * period + gauss(0, 52);
      return (t) => t >= pressT && t < aim;
    };

    // 로켓 코의 y (발사 후 시각 u ms)
    function rocketY(t) {
      if (releaseAt === null || t < releaseAt) return PAD;
      const u = Math.min(1, (t - releaseAt) / flight);
      const apex = yOfPower(power);
      const ease = 1 - (1 - u) * (1 - u);
      if (outcome === 'space' || (outcome === null && power > center + half)) {
        // 꼭대기를 지나 계속 위로
        const u2 = (t - releaseAt) / flight;
        return PAD - (PAD - apex) * ease - Math.max(0, u2 - 0.6) * 900;
      }
      if (outcome === 'short' && endAt !== null && t > endAt) {
        const d = (t - endAt) / 1000;
        return Math.min(546, apex + 0.5 * 1500 * d * d);
      }
      return PAD - (PAD - apex) * ease;
    }

    function drawCloud(g, cx, cy, s, fill) {
      if (drawPic(g, 'rocket/cloud', cx, cy + 4 * s, 150 * s, 92 * s)) return;
      circle(g, cx - 46 * s, cy + 6 * s, 24 * s, fill, 4);
      circle(g, cx - 14 * s, cy - 10 * s, 32 * s, fill, 4);
      circle(g, cx + 24 * s, cy - 2 * s, 28 * s, fill, 4);
      circle(g, cx + 50 * s, cy + 10 * s, 20 * s, fill, 4);
      box(g, cx - 66 * s, cy + 4 * s, 132 * s, 28 * s, 14 * s, fill, 0);
      line(g, cx - 60 * s, cy + 32 * s, cx + 64 * s, cy + 32 * s, 4);
    }

    function drawRocket(g, x, y, flame, tilt = 0) {
      g.save();
      g.translate(x, y);
      g.rotate(tilt);
      if (flame > 0) {
        const f = flame * (0.8 + 0.2 * Math.sin(y * 0.7 + x));
        // 불꽃: 도트 층(계단 가장자리)
        pixelLayer(g, (p) => {
          poly(p, [[-16, 96], [0, 96 + 70 * f], [16, 96]], PAL.orange, 3);
          poly(p, [[-8, 96], [0, 96 + 40 * f], [8, 96]], PAL.yellow, 0);
        }, { box: tilt ? null : { x: x - 24, y: y + 88, w: 48, h: 90 } });
      }
      // 생성 로켓 그림 (코 = y 0, 날개 끝 = y 98) + 창문 속 나
      if (drawPic(g, 'rocket/rocket', -36, -2, 72, 100, { anchor: 'topleft' })) {
        pxDisc(g, 0, 39, 8, PAL.me);
        g.fillStyle = INK;
        g.fillRect(-4, 36, 2, 2);
        g.fillRect(2, 36, 2, 2);
        g.restore();
        return;
      }
      // 날개
      poly(g, [[-22, 50], [-42, 96], [-18, 90]], PAL.red, 4);
      poly(g, [[22, 50], [42, 96], [18, 90]], PAL.red, 4);
      // 몸통
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(30, 26, 24, 96);
      g.lineTo(-24, 96);
      g.quadraticCurveTo(-30, 26, 0, 0);
      g.closePath();
      g.fillStyle = PAL.white;
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = INK;
      g.stroke();
      // 코
      g.save();
      g.clip();
      g.fillStyle = PAL.red;
      g.fillRect(-40, 0, 80, 26);
      g.restore();
      line(g, -22, 26, 22, 26, 4);
      // 창문 + 탑승한 나
      circle(g, 0, 52, 14, '#bfe8ff', 4);
      circle(g, 0, 56, 9, PAL.me, 0);
      circle(g, -3, 53, 1.8, INK, 0);
      circle(g, 3, 53, 1.8, INK, 0);
      box(g, -24, 92, 48, 8, 4, PAL.stoneDark, 3);
      g.restore();
    }

    game.draw = (g, t) => {
      const flying = releaseAt !== null;
      const ry = rocketY(t);
      // 하늘 → 위쪽은 우주색
      // 생성 배경: 땅 윗선이 y 560에 오도록 올려 그리고, 아래 남는 띠는 잔디색으로 채운다.
      const hasBg = !!pic('rocket/bg');
      if (hasBg) {
        g.fillStyle = '#c8d287';
        g.fillRect(0, 590, 360, 50);
        // 아래 남는 띠(603~640)는 같은 그림의 땅 아랫부분으로 채운다 — 배경 2·3(노을·눈)에서 잔디색 띠가 따로 놀지 않게.
        drawPic(g, 'rocket/bg', 0, 0, 360, 640, { anchor: 'topleft' });
        drawPic(g, 'rocket/bg', 0, -37, 360, 640, { anchor: 'topleft' });
      } else {
      const grad = g.createLinearGradient(0, 0, 0, 640);
      grad.addColorStop(0, '#2d2a55');
      grad.addColorStop(0.22, '#5b7fd6');
      grad.addColorStop(0.55, '#8fd3ff');
      grad.addColorStop(1, '#e3f6ff');
      g.fillStyle = grad;
      g.fillRect(0, 0, 360, 640);
      for (let i = 0; i < 9; i++) star(g, (i * 71 + 23) % 330 + 10, 76 + ((i * 37) % 60), 3 + (i % 3), PAL.white, 0);
      // 먼 산
      poly(g, [[0, 540], [60, 470], [120, 520], [190, 450], [280, 530], [360, 480], [360, 540]], '#9cc7a4', 0);
      }

      // 목표 구름 띠
      const yHi = yOfPower(center + half);
      const yLo = yOfPower(center - half);
      const yC = yOfPower(center);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(0, yHi, 360, yLo - yHi);
      g.setLineDash?.([10, 8]);
      line(g, 0, yHi, 300, yHi, 3, 'rgba(43,35,64,0.5)');
      line(g, 0, yLo, 300, yLo, 3, 'rgba(43,35,64,0.5)');
      g.setLineDash?.([]);
      drawCloud(g, 92, yC - 6, 0.7, PAL.white);
      drawCloud(g, 244, yC + 2, 0.62, PAL.white);

      // 땅 + 발사대
      if (!hasBg) ground(g, 560, PAL.grass, PAL.grassDark);
      // 발사대 그림: 윗판(로켓이 서는 곳)이 y 546, 오른쪽 칸 가운데가 로켓 x(170)
      if (!drawPic(g, 'rocket/pad', 70, 438, 150, 161, { anchor: 'topleft' })) {
        box(g, 120, 548, 100, 16, 6, PAL.stoneDark);
        line(g, 126, 380, 126, 548, 7, '#7a8a99');
        line(g, 126, 420, 148, 420, 5, '#7a8a99');
        line(g, 126, 480, 146, 480, 5, '#7a8a99');
      }

      // 로켓
      const crash = outcome === 'short' && endAt !== null ? t - endAt - 1000 * Math.sqrt(Math.max(0, 546 - yOfPower(power)) / 750) : -1; // 떨어진 로켓이 땅에 닿은 뒤 흐른 시간
      let tilt = 0;
      let rx = 170;
      if (outcome === 'short' && endAt !== null && t > endAt) {
        tilt = Math.min(Math.PI, ((t - endAt) / 500) * Math.PI);
        rx = 170 + Math.min(30, (t - endAt) / 20);
      }
      const charging = pressAt !== null && !flying && !game.done;
      const shakeX = charging ? Math.sin(t / 25) * (1 + gaugeAt(t) * 3) : 0;
      const flame = flying && !(game.done && t > endAt) ? 1 : charging ? 0.25 + gaugeAt(t) * 0.25 : 0;
      if (outcome === 'hit' && endAt !== null && t > endAt) {
        // 불꽃놀이
        const k = Math.min(1, (t - endAt) / 300);
        const y = yOfPower(power);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const r = 30 + 60 * k;
          pxLine(g, 170 + Math.cos(a) * r * 0.4, y + 40 + Math.sin(a) * r * 0.4, 170 + Math.cos(a) * r, y + 40 + Math.sin(a) * r, [PAL.yellow, PAL.pink, PAL.mint][i % 3], 2);
        }
        burstLabel(g, '펑!', 170, y + 40, { size: 36, minSize: 24, spikes: 12, minR: 44, maxR: 66, pop: t - endAt });
        sparkles(g, 170, y + 40, t - endAt - 200, { n: 5, r: 96 });
      } else if (outcome === 'heat') {
        drawRocket(g, 170 + Math.sin(t / 15) * 3, PAD, 0);
        for (let i = 0; i < 3; i++) pxDisc(g, 150 + i * 22, PAD - 20 - ((t / 6 + i * 30) % 80), 14 + i * 3, '#9a98ac', { light: '#c9c8d6' });
        pixelLayer(g, (p) => burst(p, 170, PAD + 90, 34, PAL.red, 9), { box: { x: 130, y: PAD + 50, w: 80, h: 80 } });
        label(g, '과열!', 170, 330, 34, PAL.red);
      } else if (ry > -120) {
        drawRocket(g, rx + shakeX, ry, flame, tilt);
        if (releaseAt !== null) { // 발사 순간: 발사대 양옆으로 연기가 퍼지고 로켓 밑에 속도선
          dustPuff(g, 170, 556, t - releaseAt, { n: 6, spread: 70, rise: 16, size: 4, dur: 520 });
          if (flying) speedLines(g, 170, ry + 150, t - releaseAt, { dir: 'up', dur: 320, w: 56, len: 26 });
        }
        if (flying && !(game.done && t > endAt)) {
          // 연기 꼬리(도트 구름 덩이)
          for (let i = 1; i < 5; i++) pxDisc(g, 170 + Math.sin(i * 2 + t / 90) * 6, Math.min(560, ry + 120 + i * 34), 10 + i * 3, 'rgba(255,255,255,0.8)', { ink: null });
        }
      }
      if (outcome === 'space' && endAt !== null) {
        label(g, '우주로~', 170, 150, 32, PAL.white);
        pxIcon(g, 'star', 170, 100 - Math.min(40, (t - endAt) / 20), 2);
      }
      if (outcome === 'short' && endAt !== null && t > endAt) {
        if (rocketY(t) >= 546) {
          burstLabel(g, '', rx, 548, { r: 30, pop: crash, fill: '#c9cdd6', spikes: 9 });
          dustPuff(g, rx, 560, crash, { n: 5, spread: 48, size: 4 });
          label(g, '쿵!', rx - 70, 512, 26, PAL.white); // 오른쪽엔 발사 담당 캐릭터가 있다
        }
        label(g, '모자라!', 180, yC + 60, 32, PAL.white);
      }

      // 발사 담당 나: 발사대 오른쪽에서 기폭 스위치(플런저)를 누른다.
      // 충전 중엔 손잡이를 꾹 눌러 덜덜, 떼면 손잡이가 튀어 오르고 로켓을 올려다본다.
      const mood = game.done ? (game.result.success ? 'happy' : outcome === 'heat' ? 'ouch' : 'sad') : flying ? 'surprised' : charging ? 'focus' : 'focus';
      const ME_X = 296;
      const ME_S = 1.2;
      const FEET = 598;
      const BX = 246; // 스위치 상자 x
      // 발사 전엔 옆모습 grab(뻗은 앞발이 플런저 손잡이를 쥔다), 떼고 나면 앞모습으로 올려다보고 성공하면 만세
      const pose = !flying && !game.done ? 'grab' : game.done && game.result.success ? 'cheer' : undefined;
      // 몸짓: 누르면 꾹 눌리고(100ms) 덜덜, 떼면 발사 바람에 깜짝 폴짝 → 출렁, 명중하면 만세 폴짝폴짝, 실패하면 움찔
      const rel = releaseAt !== null ? t - releaseAt : -1;
      const won = game.done && game.result.success;
      const joy = joyHop(won ? t - endAt - 80 : -1, 8); // 낮게 — 머리 위에 게이지 관이 있다
      const up = joy.up + hopArc(rel, 240, 8);
      const sq = (charging ? 0.08 * easeOut((t - pressAt) / 100) + (Math.floor(t / 60) % 2 ? 0.012 : 0) : pressAt === null ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0)
        + (rel >= 0 && rel < 240 ? -0.08 : wobble(rel - 240, 260, 0.14)) + joy.squash
        + (game.done && !won ? wobble(outcome === 'short' ? crash : t - endAt, 320, 0.16) : 0);
      const me = { color: PAL.me, mood, flip: true, look: flying ? 0 : -1, squash: sq, pose };
      const holding = pose === 'grab';
      // 쥔 동안 손잡이 = 앞발 높이(누르면 몸이 찌그러지며 같이 내려간다). 놓으면 손잡이가 튀어 올라 그 자리.
      const hand = handOf(ME_X, FEET, ME_S, me);
      const handY = FEET - 44 * ME_S;
      const plungeY = holding ? hand.y + (charging ? 2 + Math.sin(t / 25) * 1.5 : 0) : rel >= 0 ? handY + 2 + 14 * (1 - easeBack(span(rel, 0, 220))) : handY + 2; // 놓으면 손잡이가 통 튀어 오른다
      // 전선 (발사대 → 상자)
      pixelLayer(g, (p) => {
        p.beginPath();
        p.moveTo(206, FEET - 4);
        p.quadraticCurveTo(226, FEET + 10, BX - 16, FEET - 8);
        p.lineWidth = 4;
        p.strokeStyle = INK;
        p.stroke();
      }, { box: { x: 200, y: FEET - 14, w: 36, h: 22 }, cache: 'rocket-wire' });
      // 상자 + 막대 (도트 창틀). 손잡이(가로대)는 몸 다음에 그리고 앞발로 덮는다: 몸 → 손잡이 → 쥔 앞발
      g.fillStyle = INK;
      g.fillRect(BX - 3, Math.min(plungeY, FEET - 30), 6, Math.abs(FEET - 30 - plungeY));
      pxFrame(g, BX - 20, FEET - 34, 40, 34, { color: { face: PAL.red, light: '#ff9a9d', shade: '#d8434a', deep: '#a8323a' }, depth: 2 });
      pxFrame(g, BX - 12, FEET - 26, 24, 12, { color: 'butter' });
      const bar = () => pxFrame(g, BX - 22, plungeY - 6, 44, 12, { color: { face: PAL.dark, light: '#5d5a6e', shade: '#2c2a38' } });
      if (!holding) bar(); // 놓은 손잡이는 몸 뒤
      if (joy.land >= 0) dustPuff(g, ME_X, FEET, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      if (rel >= 240) dustPuff(g, ME_X, FEET, rel - 240, { n: 3, spread: 22, size: 3, dur: 260 });
      bean(g, ME_X, FEET - up, ME_S, me);
      if (holding) bar();
      if (holding) gripPaw(g, ME_X, FEET, ME_S, me);

      // 게이지 (눈금 높이 = 도달 높이)
      // 도트 관(창틀) + 목표 띠 + 연료 막대 + 바늘(계단 삼각형)
      pxFrame(g, GX - 15, TOPY - 14, 30, PAD - TOPY + 28, { color: 'cream' });
      g.fillStyle = 'rgba(80,220,120,0.55)';
      g.fillRect(GX - 11, yHi, 22, yLo - yHi);
      const gp = flying || game.done ? power : gaugeAt(t);
      const gy = yOfPower(gp);
      const hot = gp > 0.85;
      const barY = Math.round(gy / 2) * 2;
      g.fillStyle = hot ? PAL.red : PAL.orange;
      g.fillRect(GX - 9, barY, 18, PAD + 10 - barY);
      g.fillStyle = hot ? '#ff9a9d' : '#ffc66b';
      g.fillRect(GX - 9, barY, 18, 2);
      g.fillStyle = INK;
      for (let j = 0; j < 9; j++) g.fillRect(GX - 32, barY - 10 + j * 2, Math.min(j, 8 - j) * 2 + 4, 2);
      g.fillStyle = PAL.yellow;
      for (let j = 2; j < 7; j++) g.fillRect(GX - 30, barY - 10 + j * 2, Math.min(j, 8 - j) * 2 - 2, 2);
      line(g, GX - 15, yHi, GX + 15, yHi, 3);
      line(g, GX - 15, yLo, GX + 15, yLo, 3);
      // 과열 경고
      if (pressAt !== null && !flying && !game.done && t - pressAt > period * (OVERHEAT - 1)) {
        if (Math.floor(t / 120) % 2 === 0) label(g, '과열 주의!', 170, 404, 24, PAL.red);
      }
    };
    return game;
  },
};
