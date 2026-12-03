import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, poly, pxDisc, pxFrame, pxIcon, HELD_POSES, HELD_MS, doneClock, heldFace , wobble, hop, popScale, sparkles, joyHop } from './art.js';

// 등대가 "짧게·길게·짧게" 같은 3칸 신호를 보낸다(위 판에도 표시). 같은 신호로 손전등을 켠다.
// 누른 길이가 정보다: 짧게 < 0.25초, 길게 > 0.45초. 그 사이는 애매해서 실패. 3칸 다 맞으면 성공.
// 신호엔 짧게·길게가 꼭 하나 이상씩 → 연타(전부 짧게)·꾹(1칸)·전부 길게로는 못 뚫는다.
const PIER = 520; // 부두 윗면 (배경 그림의 바닥선)
const SEA = 372; // 수평선 바로 아래 바다 (등대·배 바닥, 난간 위로 보이게)
const ME = { x: 84, y: PIER, s: 1.45 };
const LH = { x: 292, y: SEA + 40, w: 80 }; // 등대 (바닥 기준)
const LAMP = { x: LH.x, y: LH.y - 150 }; // 등대 불 (신호판 아래로 보이게)
const PATTERNS = ['SLS', 'LSL', 'SSL', 'LSS', 'SLL', 'LLS'];

export default {
  id: 'morse',
  name: '신호 보내기',
  verb: '신호!',
  hint: '등대 신호를 짧게·길게 따라 하기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5200,
  assets: ['bg', 'lighthouse', 'flashlight', 'boat'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `또렷함 ${Math.round(score)}%`,
  create({ rng, speed, fx }) {
    const slow = Math.sqrt(speed); // 누름 길이 기준은 속도만큼 줄이지 않는다
    const SHORT = 250 / slow;
    const LONG = 450 / slow;
    const TOO_LONG = 1600 / slow;
    const pat = PATTERNS[Math.floor(rng() * PATTERNS.length)].split('');
    // 등대가 처음에 한 번 신호를 보여 준다 (장식 + 리듬 힌트). 판은 처음부터 보인다.
    const demo = [];
    let at = 250 / speed;
    for (const s of pat) {
      const len = (s === 'S' ? 170 : 560) / slow;
      demo.push([at, at + len]);
      at += len + 230 / slow;
    }
    const sent = []; // { s: 'S'|'L'|'?', ok, d }
    let pressAt = null;
    let failAt = 0;
    let downAt = null; // 그리기 전용: 마지막으로 누른·뗀 시각 — 판정과 무관
    let upAt = null;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    const kind = (d) => (d < SHORT ? 'S' : d > LONG ? 'L' : '?');
    function fail(t, note) {
      failAt = t;
      fx.shake(5, 160);
      game.finish(false, 0, note);
    }

    game.press = (t) => {
      if (game.done) return;
      pressAt = t;
      downAt = t;
      fx.sfx('tap');
    };
    game.release = (t) => {
      if (game.done || pressAt === null) return;
      const d = t - pressAt;
      pressAt = null;
      upAt = t;
      const s = kind(d);
      const want = pat[sent.length];
      sent.push({ s, ok: s === want, d, at: t });
      if (s === '?') return fail(t, '애매해!');
      if (s !== want) return fail(t, s === 'S' ? '길게였어!' : '짧게였어!');
      fx.sfx(s === 'S' ? 'blip' : 'ding');
      if (sent.length === pat.length) {
        // 또렷함: 짧게는 짧을수록, 길게는 기준보다 넉넉히 길수록 (60% 넘게 길면 만점)
        const clar = sent.map((x) => (x.s === 'S' ? 1 - x.d / SHORT : Math.min(1, (x.d - LONG) / (LONG * 0.6))));
        const score = Math.round((clar.reduce((a, b) => a + b, 0) / clar.length) * 100);
        fx.confetti(LAMP.x, LAMP.y, 20);
        game.finish(true, score, '신호 성공!');
      }
    };
    game.update = (t) => {
      if (game.done || pressAt === null) return;
      if (t - pressAt > TOO_LONG) {
        sent.push({ s: '?', ok: false, d: t - pressAt, at: t });
        pressAt = null;
        upAt = t;
        fail(t, '너무 길어!');
      }
    };

    // 사람처럼: 판을 읽고 나서, 짧게/길게를 감으로 누른다(길이에 오차). 가끔 한 칸을 잘못 읽는다.
    game.bot = ({ gauss, random }) => {
      const spans = [];
      let t0 = Math.max(200, gauss(520, 120)) / speed;
      for (const s0 of pat) {
        const s = random() < 0.03 ? (s0 === 'S' ? 'L' : 'S') : s0;
        const len = (s === 'S' ? Math.max(40, gauss(150, 45)) : gauss(650, 110)) / slow;
        spans.push([t0, t0 + len]);
        t0 += len + Math.max(90, gauss(240, 60)) / slow;
      }
      return (t) => spans.some(([a, b]) => t >= a && t < b);
    };

    // ---------- 그리기 ----------
    function drawSym(g, s, x, y, fill, lw = 4) {
      if (s === 'S') pxDisc(g, x, y, 12, fill, { ink: lw ? INK : null });
      else pxFrame(g, x - 28, y - 10, 56, 20, { color: fill, ink: lw ? INK : null, light: false });
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'morse/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = PAL.night;
        g.fillRect(0, 0, 360, 640);
        for (let i = 0; i < 26; i++) {
          const x = (i * 97) % 360;
          const y = 70 + ((i * 53) % 300);
          circle(g, x, y, 1.5 + (i % 3), `rgba(255,255,220,${0.4 + 0.4 * Math.sin(t / 500 + i)})`, 0);
        }
        g.fillStyle = '#244a7a';
        g.fillRect(0, SEA - 20, 360, 640);
        for (let i = 0; i < 8; i++) line(g, ((i * 61 + t * 0.01) % 400) - 20, SEA + 10 + i * 14, ((i * 61 + t * 0.01) % 400) + 10, SEA + 10 + i * 14, 2, 'rgba(255,255,255,0.25)');
        box(g, -10, PIER, 380, 200, 0, PAL.wood);
        for (let x = 0; x < 360; x += 40) line(g, x, PIER, x, 640, 3, PAL.woodDark);
        box(g, -10, PIER, 380, 14, 0, PAL.woodDark);
      }

      // 배 (멀리 떠 있다가 성공하면 다가온다)
      const won = game.done && game.result.success;
      const boatX = 150 + Math.sin(t / 700) * 6;
      const bob = Math.sin(t / 400) * 3;
      if (!drawPic(g, 'morse/boat', boatX, SEA + 26 + bob, 72, 76, { anchor: 'bottom' })) {
        poly(g, [[boatX - 34, SEA + 8 + bob], [boatX + 34, SEA + 8 + bob], [boatX + 24, SEA + 24 + bob], [boatX - 24, SEA + 24 + bob]], PAL.wood, 3);
        poly(g, [[boatX, SEA - 44 + bob], [boatX, SEA + 4 + bob], [boatX + 28, SEA + 4 + bob]], PAL.white, 3);
      }

      // 등대
      const lhImg = pic('morse/lighthouse');
      if (lhImg) {
        const h = (LH.w * lhImg.naturalHeight) / lhImg.naturalWidth;
        drawPic(g, 'morse/lighthouse', LH.x, LH.y, LH.w, h, { anchor: 'bottom' });
      } else {
        ellipse(g, LH.x, LH.y - 6, 54, 14, PAL.stoneDark, 4);
        poly(g, [[LH.x - 30, LH.y - 10], [LH.x + 30, LH.y - 10], [LH.x + 20, LAMP.y + 24], [LH.x - 20, LAMP.y + 24]], PAL.white, 4);
        for (const k of [0.25, 0.6]) {
          const y = LH.y - 10 - (LH.y - 10 - LAMP.y - 24) * k;
          box(g, LH.x - 27 + k * 8, y - 14, 54 - k * 16, 28, 0, PAL.red, 3);
        }
        box(g, LH.x - 22, LAMP.y - 18, 44, 42, 6, '#fff7c2', 4);
        poly(g, [[LH.x - 28, LAMP.y - 18], [LH.x + 28, LAMP.y - 18], [LH.x, LAMP.y - 44]], PAL.red, 4);
      }
      // 등대 불빛: 처음 한 번 신호, 성공하면 반짝반짝
      const lit = demo.some(([a, b]) => t >= a && t < b) || (won && Math.floor(t / 150) % 2 === 0);
      if (lit) {
        pixelLayer(g, (p) => poly(p, [[LAMP.x, LAMP.y], [LAMP.x - 300, LAMP.y - 70], [LAMP.x - 300, LAMP.y + 50]], '#fff6a8', 0),
          { cache: 'morse-beam', alpha: 0.5, box: { x: LAMP.x - 300, y: LAMP.y - 72, w: 302, h: 124 } });
        pxDisc(g, LAMP.x, LAMP.y, 22, '#fff6a8', { ink: null });
        pixelLayer(g, (p) => burst(p, LAMP.x, LAMP.y, 30, '#fffbe0', 10, 0), { cache: 'morse-flare', box: { x: LAMP.x - 34, y: LAMP.y - 34, w: 68, h: 68 } });
      }

      // 신호판: 위 = 등대 신호, 아래 = 내가 보낸 신호
      pxFrame(g, 30, 80, 300, 116, { color: 'cream' });
      label(g, '등대 신호', 180, 100, 16, PAL.orange);
      pat.forEach((s, i) => {
        const x = 90 + i * 90;
        drawSym(g, s, x, 124, PAL.yellow);
        const me = sent[i];
        if (me) {
          const sy = 168 - Math.round(hop(t - me.at, 160, 6) / 2) * 2; // 찍힌 신호가 통 튀어 자리 잡는다
          if (me.s !== '?') drawSym(g, me.s, x, sy, me.ok ? PAL.green : PAL.red);
          else pxFrame(g, x - 18, sy - 8, 36, 16, { color: 'gray', light: false });
          if (!me.ok) label(g, '✕', x + 32, 150, 22, PAL.red);
        } else if (i === sent.length && !game.done) {
          pxFrame(g, x - 30, 156, 60, 24, { color: '#f1dcb9', ink: '#d9b98f', light: false });
        }
      });
      // 지금 누르는 길이 막대: 짧게 | 애매 | 길게
      const mx = 40;
      const mw = 280;
      const my = 208;
      const span = LONG * 1.7;
      pxFrame(g, mx, my, mw, 16, { color: 'cream', light: false });
      g.fillStyle = 'rgba(140,140,150,0.7)';
      g.fillRect(Math.round((mx + (mw * SHORT) / span) / 2) * 2, my + 2, Math.round((mw * (LONG - SHORT)) / span / 2) * 2, 12);
      const holdD = pressAt !== null && !game.done ? t - pressAt : 0;
      if (holdD > 0) {
        const k = Math.min(1, holdD / span);
        const fill = holdD < SHORT ? PAL.yellow : holdD > LONG ? PAL.orange : PAL.stoneDark;
        pxFrame(g, mx, my, Math.max(16, mw * k), 16, { color: fill, light: false });
      }
      label(g, '짧게', mx + 26, my + 30, 14, PAL.white);
      label(g, '길게', mx + mw - 30, my + 30, 14, PAL.white);

      // 나: 부두에서 손전등을 등대 쪽으로
      const on = pressAt !== null && !game.done;
      const mood = game.done ? (won ? 'happy' : 'sad') : on ? 'focus' : 'happy';
      // 손전등을 등대 쪽으로 겨누는 동안 옆모습 grab — 앞발이 손전등 몸통(손잡이)을 쥔다: 몸 → 손전등 → 쥔 앞발.
      // 결과가 나오면 처음엔 손전등을 쥔 채 웃음·울상, 그 뒤 손전등을 발치에 내려놓고 앞모습 표정(성공은 만세).
      const down = game.done && react(t) >= HELD_MS;
      // 흐름(그리기 전용): 누르면 몸이 앞으로 꾹(눌림·숙임)·손전등이 탁 튕기고 → 떼면 뒤로 살짝 튕겨 돌아온다 → 성공은 쥔 채 기쁨 폴짝, 실패는 뒤로 움찔
      const pd = downAt !== null ? t - downAt : -1;
      const ud = upAt !== null && !on ? t - upAt : -1;
      const rt = game.done && upAt !== null ? t - upAt : -1; // 결과가 난 뒤(뗀 순간 = 결과)
      const joy = joyHop(won && !down ? rt - 200 : -1, 12);
      const sq = on ? 0.05 + wobble(pd, 220, 0.1) : (ud >= 0 ? -wobble(ud, 220, 0.08) : 0) + joy.squash;
      const lean = on ? 0.08 * Math.min(1, pd / 80) : !game.done && ud >= 0 ? 0.08 * Math.max(0, 1 - ud / 120) : game.done && !won && !down ? -0.1 * Math.sin(Math.min(1, rt / 300) * Math.PI) : 0;
      // 실패 흐름(그리기 전용, 손전등을 쥔 0.9초): 뒤로 움찔 → 손전등이 지직지직 깜빡 → 꺼지며 축 늘어지고 어깨도 축
      const bad = game.done && !won && !down && rt >= 0;
      const k01 = (a, b) => Math.max(0, Math.min(1, (rt - a) / (b - a)));
      const droopK = bad ? 1 - (1 - k01(460, 760)) ** 2 : 0;
      const flick = bad && rt >= 80 && rt < 460 && Math.floor(rt / 55) % 2 === 0;
      const me = { color: PAL.me, mood, look: 1, squash: sq + 0.07 * droopK, lean, pose: !down ? (game.done ? heldFace(won) : 'grab') : won ? 'cheer' : undefined };
      const MY = ME.y - joy.up;
      const HAND = handOf(ME.x, MY, ME.s, me);
      const tilt = down ? 0 : -0.32 - (on ? wobble(pd, 200, 0.16) : 0) + 0.85 * droopK + (bad && rt < 460 ? (Math.floor(rt / 70) % 2 ? 0.07 : -0.05) : 0);
      const ax = Math.cos(tilt);
      const ay = Math.sin(tilt);
      // 그림(256×122): 몸통 가운데 x≈60 → 그림 가운데에서 19px 뒤 = 쥔 점, 렌즈 x≈215 → 앞 25px (72×34로 그림)
      const fl = down ? { x: ME.x + 56, y: ME.y - 10 } : { x: HAND.x + ax * 19, y: HAND.y + ay * 19 };
      const lens = { x: fl.x + ax * 27, y: fl.y + ay * 27 };
      if (on) {
        pixelLayer(g, (p) => poly(p, [[lens.x, lens.y], [LH.x - 20, LAMP.y - 30], [LH.x - 20, LAMP.y + 60]], '#fff3a0', 0),
          { cache: `morse-torch-${Math.round(lens.x)}-${Math.round(lens.y)}`, alpha: 0.45 });
      }
      bean(g, ME.x, MY, ME.s, me);
      if (!drawPic(g, 'morse/flashlight', fl.x, fl.y, 72, 34, { rot: tilt })) {
        g.save();
        g.translate(fl.x - 6, fl.y);
        g.rotate(tilt);
        box(g, -12, -8, 40, 16, 6, PAL.yellow, 3);
        box(g, 26, -12, 14, 24, 4, PAL.stone, 3);
        g.restore();
      }
      if (on) {
        pxDisc(g, lens.x, lens.y, Math.round(9 * popScale(pd, 120)), '#fffbe0', { ink: null });
      }
      if (flick) {
        // 지직: 약한 불빛이 깜빡 + 작은 불똥 둘
        pxDisc(g, lens.x, lens.y, rt < 260 ? 7 : 5, '#fff3a0', { ink: null });
        g.fillStyle = '#fffbe0';
        g.fillRect(Math.round((lens.x + 12) / 2) * 2, Math.round((lens.y - 12 - (rt % 110) / 12) / 2) * 2, 4, 4);
        g.fillRect(Math.round((lens.x + 16) / 2) * 2, Math.round((lens.y + 6 + (rt % 90) / 12) / 2) * 2, 2, 2);
      }
      if (!down) gripPaw(g, ME.x, MY, ME.s, me);
      if (won && !down) sparkles(g, lens.x, lens.y - 6, rt - 200, { n: 3, r: 26 });

      if (game.done) {
        const note = game.note;
        if (won) {
          pxIcon(g, 'star', LAMP.x - 40, LAMP.y - 50, 3);
          pxIcon(g, 'star', LAMP.x + 36, LAMP.y - 30, 2);
          label(g, note, 150, 300 - hop(rt, 220, 8), 36, PAL.yellow);
        } else {
          label(g, note, 150, 300, 36, PAL.red);
        }
      }
    };
    return game;
  },
};
