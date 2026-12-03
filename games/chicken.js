import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, poly, sky, star, pixelLayer, pxBubble, pxFrame, pxGauge, pxIcon, pxMap, burstLabel, frameFor , wobble, hop, span, easeIn, easeOut, dustPuff, chips, sparkles, joyHop, popScale } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 얼음판 버티기: 꾹 누르면 얼음판 위로 올라가 서 있는다. 얼음은 정해진 때(3~6초, seed — 두 사람 같음)에 깨진다.
// 깨지기 전에 떼면 둑으로 뛰어내려 성공, 버틴 시간이 점수. 최소 1.5초는 버텨야 한다.
// 단서: 얼음이 3단계로 금 간다(작은 금 → 번지는 금 → 끼익 소리+흔들림). 단계와 깨지는 때 사이 간격은 seed로 흔들려서
// 확실하지 않다 — 끼익 뒤 0.25~1.15초 만에 깨진다(빠르면 반응이 늦을 수 있다). 그래도 경고 없이 깨지는 일은 없다.
// 상대가 아직 서 있는지도 실시간으로 보인다(sendLive). 판정은 각자 폰에서, seed와 내 입력만으로.

const FEET = 486; // 얼음판 윗면
const SHORE_FEET = 476; // 둑 윗면
const S = 1.2;
const ME_ON = 134;
const OPP_ON = 228;
const ME_SHORE = 50;
const OPP_SHORE = 310;
const MIN_HOLD = 1500;

// 깨진 얼음 조각(44칸 폭, 두께 12칸): 기울기별로 미리 만든 도트 지도. 윗면 눈(W)·얼음(a)·모서리(b)·옆면(c)·깨진 쪽 톱니
const SLAB_PAL = { k: INK, W: '#ffffff', a: '#dff4ff', b: '#a9d8f0', c: '#7fc0e6', d: '#5a9fd0' };
function slabRows(slope) {
  const W = 44;
  const rise = Math.round(slope * (W - 1));
  const T = 12;
  const H = T + rise;
  const grid = Array.from({ length: H }, () => Array(W).fill('.'));
  for (let i = 0; i < W; i++) {
    const jag = i >= W - 4 ? [0, 1, 0, 2][W - 1 - i] : 0; // 안쪽(깨진 쪽) 끝은 톱니
    const top = rise - Math.round(slope * i) + jag;
    const col = ['k', 'W', 'a', 'a', 'a', 'b', 'c', 'c', 'c', 'd', 'd', 'k'];
    for (let j = 0; j < T - jag; j++) grid[top + j][i] = j === T - 1 - jag ? 'k' : col[j];
    if (i === 0 || i === W - 1) for (let j = 0; j < T - jag; j++) grid[top + j][i] = 'k';
    else if ((i * 7) % 11 === 3) grid[top + 2][i] = 'W'; // 눈 알갱이
    else if ((i * 5) % 13 === 4) grid[top + 7][i] = 'b'; // 옆면 결
  }
  return grid.map((r) => r.join(''));
}
const SLABS = [0, 0.14, 0.27, 0.4].map((sl) => { const L = slabRows(sl); return { L, R: L.map((r) => [...r].reverse().join('')) }; });
// 빠진 자리 물구멍(46×8칸): 얼음 테 + 흰 물거품 + 물
const HOLE_PAL = { k: INK, w: '#ffffff', b: '#6fb8e6' };
const HOLE = [
  '..............kkkkkkkkkkkkkkkkkk..............',
  '.......kkkkkkkwwwwwwwwwwwwwwwwwwkkkkkkk.......',
  '...kkkkwwwwwwwbbbbbbbbbbbbbbbbbbwwwwwwwkkkk...',
  '.kkwwwwbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbwwwwkk.',
  'kwwwbbbbbbbbbwwwwwwbbbbbbbbbwwwwwwbbbbbbbbwwwk',
  '.kkwwwwbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbwwwwkk.',
  '...kkkkwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwkkkk...',
  '.......kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.......',
];

export default {
  id: 'chicken',
  name: '얼음판 버티기',
  verb: '버텨라!',
  hint: '꾹 눌러 서 있다가, 깨지기 전에 떼기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'ice', 'shore'],
  format: (score) => `${(score / 1000).toFixed(2)}초 버팀`,
  create({ rng, speed, fx, sendLive }) {
    const breakAt = (3000 + rng() * 3000) / speed;
    // 단계별 경고 시각. 간격은 사람 반응 시간과 겨루는 값이라 속도에 덜 줄어든다(√speed).
    const rs = Math.sqrt(speed);
    const lead3 = (250 + rng() * 900) / rs;
    const lead2 = lead3 + (500 + rng() * 600) / rs;
    const lead1 = lead2 + (500 + rng() * 700) / rs;
    const stageAt = [breakAt - lead1, breakAt - lead2, breakAt - lead3].map((x) => Math.max(0, x));
    const stage = (t) => (t >= stageAt[2] ? 3 : t >= stageAt[1] ? 2 : t >= stageAt[0] ? 1 : 0);
    let seen = 0; // 효과음을 낸 단계
    const minHold = MIN_HOLD / speed;
    let stepAt = null; // 얼음에 올라선 시각
    let offAt = null; // 뛰어내린 시각
    let fell = false;
    let cracked = false;
    let opp = { on: false, off: null, fell: false }; // 상대 (실시간 표시만)
    const game = makeGame();

    game.press = (t) => {
      if (game.done || stepAt !== null) return;
      game.update(t);
      if (game.done) return;
      stepAt = t;
      fx.sfx('jump');
      sendLive?.({ on: true });
    };
    game.release = (t) => {
      if (game.done || stepAt === null || offAt !== null) return;
      game.update(t);
      if (game.done) return;
      offAt = t;
      const held = Math.round(t - stepAt);
      sendLive?.({ off: held });
      if (t - stepAt < minHold) {
        fx.sfx('fail');
        return game.finish(false, 0, `너무 빨라! (${(held / 1000).toFixed(1)}초)`);
      }
      fx.sfx('jump');
      fx.confetti(ME_SHORE + 20, SHORE_FEET - 80, 16);
      game.finish(true, held, `${(held / 1000).toFixed(2)}초 버팀!`);
    };
    game.update = (t) => {
      const st = stage(t);
      if (st > seen && !game.done && t < breakAt) {
        seen = st;
        fx.sfx(st === 3 ? 'hit' : 'tick');
        if (st === 3) fx.shake(3, 200);
      }
      if (t >= breakAt && !cracked) {
        cracked = true;
        if (!game.done) {
          fx.sfx('splash');
          fx.shake(10, 300);
          fx.burst(180, FEET + 10, PAL.water, 26, 1.6);
          if (stepAt !== null) {
            fell = true;
            sendLive?.({ fell: true });
            game.finish(false, 0, '풍덩! 얼음이 깨졌다');
          } else {
            game.finish(false, 0, '얼음에 안 올라갔다');
          }
        }
      }
    };
    game.onLive = (data) => {
      if (!data) return;
      if (data.on) opp.on = true;
      if (typeof data.off === 'number') opp.off = data.off;
      if (data.fell) opp.fell = true;
    };
    // 봇: 깨지는 때는 모른다. 눈에 보이는 금 단계만 보고, 사람 반응 지연(약 0.33초) 뒤에 뗀다.
    // 대부분 "끼익"(3단계)을 기다리고, 조심스러운 성격은 번지는 금(2단계)에서, 욕심쟁이는 끼익 뒤에도 조금 더 버틴다.
    game.bot = ({ gauss, random }) => {
      const on = Math.max(180, gauss(320, 70)) / speed;
      const r = random();
      const cue = r < 0.25 ? 2 : 3;
      const extra = r > 0.85 ? Math.max(0, gauss(250, 150)) : 0;
      const react = Math.max(180, gauss(330, 90)) + extra;
      let offAt = null;
      return (t) => {
        if (t < on) return false;
        if (offAt === null && stage(t) >= cue) offAt = t + react;
        // 금을 보고 뗐는데 최소 시간이 안 됐으면 그때까지는 버틴다(사람도 1.5초 막대를 본다)
        return offAt === null || t < Math.max(offAt, on + minHold + 60);
      };
    };

    function ice(g, broken, t, onIce = -1) {
      if (!broken) {
        const st = stage(t);
        const jx = st === 3 ? Math.sin(t / 23) * 3 : 0;
        // 금이 한 단계 번질 때마다 얼음판이 쿵 내려앉았다 출렁 돌아온다(그리기 전용) + 올라선 순간에도 살짝
        const sd = st > 0 ? t - stageAt[st - 1] : Infinity;
        const dip = Math.round((wobble(sd, 260, 0.14) * 30 + (onIce >= 0 ? wobble(onIce - 150, 240, 0.12) * 30 : 0)) / 2) * 2;
        if (dip) { g.save(); g.translate(0, dip); ice0(g, t, st, jx); g.restore(); return; }
        ice0(g, t, st, jx);
        return;
      }
      iceBroken(g, t);
    }
    function ice0(g, t, st, jx) {
      {
        if (!drawPic(g, 'chicken/ice', 181 + jx, FEET + 18, 190, 61)) {
          ellipse(g, 181 + jx, FEET + 12, 98, 18, '#bfe6f7', 4);
          ellipse(g, 181 + jx, FEET + 2, 96, 14, '#eefaff', 4);
        }
        warnCracks(g, t, st, jx);
      }
    }
    function iceBroken(g, t) {
      // 깨진 조각 두 개가 기울며 가라앉는다
      const k = easeOut(span(t - breakAt, 0, 500));
      // 기울며 가라앉는 얼음 조각 — 기울기 4단계 도트 지도(회전 대신 그림을 바꾼다)
      const sl = SLABS[Math.min(3, Math.round(k * 3))];
      for (const [dx, rows] of [[-52, sl.L], [52, sl.R]]) {
        pxMap(g, rows, SLAB_PAL, 181 + dx * (1 + k * 0.3) - 44, FEET + 10 + k * 16 - rows.length);
      }
    }
    // 경고 금: 1 = 가운데 작은 금, 2 = 양쪽 가장자리까지 번짐, 3 = 더 굵어지고 흔들림 + 끼익
    function warnCracks(g, t, st, jx) {
      if (st < 1) return;
      const cx = 181 + jx, y = FEET + 4;
      const grow = (i) => Math.min(1, (t - stageAt[i]) / 220);
      const w = st === 3 ? 6 : st === 2 ? 5 : 4;
      // 금 아래 하얀 빛 (밝은 얼음 위에서도 잘 보이게)
      g.globalAlpha = 0.85;
      // 하얗게 일어난 얼음 결 — 타원 대신 들쭉날쭉한 계단 조각
      const frx = st === 1 ? 26 : st === 2 ? 70 : 96;
      const fry = st === 1 ? 8 : 10;
      g.fillStyle = '#ffffff';
      for (let dy = -fry; dy < fry; dy += 2) {
        const half = frx * Math.sqrt(1 - ((dy + 1) / fry) ** 2);
        const jl = ((dy / 2) & 1 ? 6 : 0) + (((dy / 2) % 3 + 3) % 3) * 2;
        const jr = ((dy / 2) & 1 ? 0 : 8) + (((dy / 2) % 3 + 3) % 3) * 2;
        const xa = Math.round((cx - half + jl) / 2) * 2;
        const xb = Math.round((cx + half - jr) / 2) * 2;
        if (xb > xa) g.fillRect(xa, Math.round((y + 4 + dy) / 2) * 2, xb - xa, 2);
      }
      g.globalAlpha = 1;
      // 금(선) = 도트 층
      pixelLayer(g, (g) => {
      const k1 = grow(0);
      line(g, cx - 4, y, cx - 4 - 16 * k1, y + 5 * k1, w, INK);
      line(g, cx - 4, y, cx + 14 * k1, y - 3 * k1, w, INK);
      if (st >= 2) {
        const k2 = grow(1);
        line(g, cx - 20, y + 5, cx - 20 - 52 * k2, y + 2 + 6 * k2, w, INK);
        line(g, cx + 14, y - 3, cx + 14 + 56 * k2, y + 4 * k2, w, INK);
        line(g, cx - 40, y + 7, cx - 46, y + 15 * k2, w - 1, INK);
        line(g, cx + 44, y, cx + 52, y + 12 * k2, w - 1, INK);
      }
      if (st >= 3) {
        const k3 = grow(2);
        line(g, cx - 72, y + 8, cx - 90 * (0.8 + 0.2 * k3), y + 10, w, INK);
        line(g, cx + 70, y + 4, cx + 92 * (0.8 + 0.2 * k3), y + 8, w, INK);
      }
      }, { box: { x: cx - 110, y: y - 16, w: 220, h: 40 } });
    }
    function cracks(g, t) {
      // 깨지는 순간의 금 (깨진 뒤에만 — 예고는 없다)
      const k = Math.min(1, (t - breakAt) / 160);
      pixelLayer(g, (g) => {
        line(g, 181, FEET - 4, 181 + 10 * k, FEET + 6 * k, 3, INK);
        line(g, 181, FEET - 4, 181 - 24 * k, FEET + 2, 3, INK);
        line(g, 181, FEET - 4, 181 + 30 * k, FEET - 2, 3, INK);
      }, { box: { x: 140, y: FEET - 14, w: 90, h: 28 } });
    }
    // 한 사람(나 또는 상대) 그리기
    function person(g, t, { color, onX, shoreX, flip, stepT, offT, fellNow, mood }) {
      // 상태: 둑 위 대기 → 얼음 위 → (뛰어내림 → 둑) 또는 (풍덩 → 물속)
      // 흐름(그리기 전용): 올라서기 = 폴짝(몸 늘임·앞으로 숙임) → 얼음에 착지 출렁 + 얼음 가루 / 금이 번질 때마다 움찔 /
      //   내려서기 = 폴짝 → 둑에 착지 출렁 + 눈 먼지 → (성공) 기쁨 폴짝 / 풍덩 = 놀라 멈칫(60ms) → 쑥 빠짐 → 물보라가 통 튀고 얼음 조각·물방울이 튄다
      if (fellNow) {
        const d = t - breakAt;
        const k = easeIn(span(d, 60, 300));
        const y = FEET + 6 + k * 62 - (d < 60 ? 4 : 0);
        g.save();
        g.beginPath();
        g.rect(0, 0, 360, FEET + 16);
        g.clip();
        bean(g, onX, y, S, { color, mood: 'ouch', flip, squash: d < 60 ? 0.08 : -0.05 - 0.06 * k });
        g.restore();
        // 물결
        pxMap(g, HOLE, HOLE_PAL, onX - 46, FEET + 20);
        if (d >= 200 && d < 900) pxBurst(g, onX, FEET + 24, 30 * popScale(d - 200), '#bfe8ff', 9);
        chips(g, onX, FEET + 14, d - 200, { n: 6, power: 64, fall: 80, color: '#dff4ff', w: 8, h: 6 });
        return;
      }
      let x, y, sq = 0;
      let lean = 0;
      let moving = false; // 둑↔얼음으로 폴짝 옮겨 가는 중 → 옆모습 걷기(가는 쪽을 봄)
      let toShore = false;
      if (stepT === null || t < stepT) { x = shoreX; y = SHORE_FEET; }
      else if (offT === null || t < offT) {
        const d = t - stepT;
        const k = Math.min(1, d / 160);
        moving = k < 1;
        x = shoreX + (onX - shoreX) * easeOut(k);
        y = SHORE_FEET + (FEET - SHORE_FEET) * k - Math.sin(k * Math.PI) * 30;
        // 미끄러운 얼음 위에서 균형 잡느라 흔들흔들 + 착지 출렁 + 금이 번질 때마다 움찔
        const st = t < breakAt ? stage(t) : 0;
        const sd = st > 0 ? t - Math.max(stageAt[st - 1], stepT + 160) : Infinity;
        sq = moving ? -0.1 * Math.sin(k * Math.PI) : Math.sin(t / 110) * 0.04 + wobble(d - 160, 280, 0.16) + wobble(sd, 240, 0.1);
        lean = moving ? 0.14 * Math.sin(k * Math.PI) : 0;
        if (!moving) y -= hop(sd, 160, 4);
        dustPuff(g, onX, FEET + 2, d - 160, { n: 4, size: 3, spread: 26, rise: 8, color: '#ffffff', edge: '#a9d8f0' });
      } else {
        const d = t - offT;
        const k = Math.min(1, d / 200);
        moving = k < 1;
        toShore = true;
        x = onX + (shoreX - onX) * easeOut(k);
        y = FEET + (SHORE_FEET - FEET) * k - Math.sin(k * Math.PI) * 34;
        sq = moving ? -0.1 * Math.sin(k * Math.PI) : wobble(d - 200, 280, 0.16);
        lean = moving ? 0.14 * Math.sin(k * Math.PI) : 0;
        dustPuff(g, shoreX, SHORE_FEET + 2, d - 200, { n: 4, size: 3, spread: 26, rise: 10, color: '#ffffff', edge: '#a9d8f0' });
      }
      const shaky = stage(t) === 3 && t < breakAt;
      const wob = stepT !== null && offT === null && t >= stepT ? Math.sin(t / (shaky ? 45 : 130)) * (shaky ? 0.1 : 0.06) : 0;
      g.save();
      g.translate(x, y);
      g.rotate(wob);
      // 옮겨 가는 동안만 옆모습 walk(되돌아갈 땐 반대쪽을 봄), 서 있을 땐 앞모습 표정(얼음 위 조마조마가 보이게)
      const face = toShore ? !flip : flip;
      bean(g, 0, 0, S, { color, mood, flip: moving ? face : flip, look: flip ? -1 : 1, squash: sq, lean, pose: moving ? 'walk' : undefined });
      g.restore();
    }

    game.draw = (g, t) => {
      const broken = t >= breakAt;
      if (!drawPic(g, 'chicken/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#cfe9ff', '#f4fbff');
        poly(g, [[0, 380], [70, 300], [140, 380]], '#e8f2fb', 3);
        poly(g, [[110, 380], [210, 270], [310, 380]], '#f4f9ff', 3);
        box(g, -10, 470, 380, 190, 0, '#7cc4ea', 0);
        line(g, 0, 470, 360, 470, 4, '#5aa8d6');
      }
      // 둑 (양쪽)
      for (const [x, fl] of [[ME_SHORE, false], [OPP_SHORE, true]]) {
        if (!drawPic(g, 'chicken/shore', x, SHORE_FEET + 40, 120, 52, { anchor: 'bottom', flip: fl })) {
          box(g, x - 60, SHORE_FEET, 120, 40, 10, PAL.brown, 4);
          box(g, x - 60, SHORE_FEET - 6, 120, 16, 8, PAL.white, 4);
        }
      }
      ice(g, broken, t, stepAt !== null && offAt === null ? t - stepAt : -1);
      if (broken) cracks(g, t);

      // 상대 (표시만): 실시간 신호대로. 신호가 없으면(봇·오프라인) 둑에 서 있는 모습으로 둔다 — 모르는 걸 지어내지 않는다.
      const oppOff = opp.off !== null;
      const oppStepT = opp.on || opp.off !== null || opp.fell ? 0 : null;
      const oppFell = opp.fell || (broken && !oppOff && oppStepT !== null);
      const oppMood = oppFell ? 'ouch' : oppOff ? 'happy' : 'focus';
      person(g, t, {
        color: PAL.opp, onX: OPP_ON, shoreX: OPP_SHORE, flip: true,
        stepT: oppStepT, offT: oppOff ? -1 : null, fellNow: oppFell && broken, mood: oppMood,
      });
      if (oppOff) {
        pxBubble(g, OPP_SHORE - 46, SHORE_FEET - 176, 74, 36, '휴~', { tail: 'down', at: OPP_SHORE - 4, size: 18, color: PAL.opp });
        label(g, `${(opp.off / 1000).toFixed(1)}초`, OPP_SHORE, SHORE_FEET + 56, 18, PAL.opp);
      }

      // 나
      const won = game.done && game.result.success;
      const myMood = fell ? 'ouch' : won ? 'happy' : game.done ? 'sad' : stepAt !== null ? 'focus' : 'surprised';
      person(g, t, {
        color: PAL.me, onX: ME_ON, shoreX: ME_SHORE, flip: false,
        stepT: stepAt, offT: offAt, fellNow: fell && broken, mood: myMood,
      });

      // 위: 버틴 시간
      const held = stepAt === null ? 0 : (offAt ?? (fell ? breakAt : t)) - stepAt;
      const sec = (Math.max(0, held) * speed) / 1000;
      const tf = pxFrame(g, ...frameFor(100, 86, 160, 52, '00.0초', 30, { depth: 2 }), { color: 'cream', depth: 2 });
      label(g, `${sec.toFixed(1)}초`, 180, tf.cy, 30, held >= minHold ? PAL.blue : PAL.gray);
      // 최소 1.5초 표시
      const p = Math.min(1, Math.max(0, held) / minHold);
      pxGauge(g, 110, 144, 140, 14, p, { color: p >= 1 ? 'mint' : 'peach' });

      if (fell) {
        if (t - breakAt >= 200) label(g, '풍덩!', 180, 236 - hop(t - breakAt - 200, 220, 10), 54, PAL.water);
      } else if (won) {
        burstLabel(g, '살았다!', 180, 230, { size: 36, minSize: 24, spikes: 12, minR: 60, maxR: 100, pop: t - offAt - 200 });
        pxIcon(g, 'star', ME_SHORE + 30, SHORE_FEET - 150, 3);
        sparkles(g, ME_SHORE + 6, SHORE_FEET - 120, t - offAt - 200, { n: 3, r: 40 });
      } else if (game.done) {
        label(g, offAt !== null ? '너무 빨라!' : '안 올라갔다', 180, 236, 30, PAL.white);
      } else if (stepAt === null) {
        label(g, '꾹 눌러 올라가!', 180, 236, 26, PAL.white);
      }
      // 금 단계 한마디 (끝난 뒤에도 얼음이 아직 안 깨졌으면 보여 준다)
      if (!fell && t < breakAt && !(won || (game.done && offAt !== null && !won))) {
        const st = stage(t);
        const up = hop(t - stageAt[st - 1], 180, 8); // 글씨도 통 튀어나온다
        if (st === 3) label(g, '끼익!!', 180 + Math.sin(t / 30) * 4, 290 - up, 34, PAL.red);
        else if (st === 2) label(g, '쩌억…', 180, 290 - up, 28, '#3d6f99');
        else if (st === 1) label(g, '빠직', 180, 290 - up, 24, '#5b86ad');
      }
    };
    return game;
  },
};
