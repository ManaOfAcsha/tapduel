import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, clouds, drawPic, ellipse, ground, label, line, pixelLayer, poly, pxDisc, pxFrame, pxIcon, pxLine, shadow, sky, star, burstLabel } from './art.js';

// 구멍 세 개에서 하나씩 튀어나온다. 그냥 두더지 → 탭해서 때리기(성공).
// 폭탄 헬멧(⚠) 두더지가 먼저 나올 수 있다 — 그때 때리면 펑. 아무것도 없을 때 휘두르면 헛방.
const HX = [92, 268, 180];
const HY = [392, 392, 500];
const RISE = 110;
// 나: 평소엔 오른쪽 아래에서 망치를 어깨에 메고 대기 → 휘두를 땐 그 구멍 옆으로 뛰어가 내리친다.
const ME_S = 1.3;
const IDLE = { x: 300, y: 592, flip: true };
const HAMMER_K = 0.72; // 망치 그림 배율 (머리까지 약 72px)
const LEN = 100 * HAMMER_K; // 손 ~ 망치 머리
// 구멍별 서는 자리: 오른쪽 뒤 구멍은 왼쪽에서(화면 밖으로 안 나가게), 나머지는 오른쪽에서.
// 뒷줄 구멍은 구멍 줄보다 앞(아래)에 서서 망치를 살짝 위로 뻗어 내리친다 → ang = 내리친 순간 각도.
const SPOT = HX.map((x, h) => {
  const left = h === 1;
  const drop = h === 2 ? 0 : 26; // 손이 과녁보다 얼마나 아래인가
  const ang = Math.asin(drop / LEN);
  const handX = x + (left ? -1 : 1) * LEN * Math.cos(ang);
  const handY = HY[h] - 10 + drop;
  return { x: handX + (left ? -1 : 1) * 36 * ME_S, y: handY + 44 * ME_S, flip: !left, ang };
});

export default {
  id: 'mole',
  name: '두더지 잡기',
  verb: '때려라!',
  hint: '폭탄 두더지는 참고, 진짜만 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5500,
  assets: ['bg', 'hole', 'mole', 'bombmole', 'hammer'],
  format: (score) => `반응 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const rise = RISE / speed;
    const decoyStay = 600 / speed;
    const realStay = 900 / speed;
    const pops = [];
    let at = (600 + rng() * 700) / speed;
    let hole = Math.floor(rng() * 3);
    const decoys = Math.floor(rng() * 3); // 0~2마리
    for (let i = 0; i <= decoys; i++) {
      const real = i === decoys;
      pops.push({ hole, at, real, dur: rise * 2 + (real ? realStay : decoyStay) });
      at += rise * 2 + decoyStay + (150 + rng() * 350) / speed;
      hole = (hole + 1 + Math.floor(rng() * 2)) % 3;
    }
    const realPop = pops[pops.length - 1];
    const hitEnd = realPop.at + rise + realStay; // 내려가기 시작하면 끝

    let swing = null; // { t, hole }
    let doneAt = null;
    let outcome = null; // 'hit' | 'bomb' | 'whiff' | 'miss'
    let outHole = 0;
    const game = makeGame();

    const visible = (t) => pops.find((p) => t >= p.at && t < p.at + p.dur) ?? null;
    const end = (t, ok, kind, h, score, note) => {
      doneAt = t;
      outcome = kind;
      outHole = h;
      game.finish(ok, score, note);
    };

    game.press = (t) => {
      if (game.done) return;
      const p = visible(t);
      const h = p ? p.hole : 1;
      swing = { t, hole: h };
      if (!p) {
        fx.sfx('hit');
        fx.burst(HX[h], HY[h], PAL.dirt, 10);
        return end(t, false, 'whiff', h, 0, '헛방!');
      }
      if (!p.real) {
        fx.sfx('pop');
        fx.shake(12, 300);
        fx.burst(HX[h], HY[h] - 60, PAL.orange, 26, 1.6);
        return end(t, false, 'bomb', h, 0, '폭탄이었다!');
      }
      if (t >= hitEnd) {
        fx.sfx('hit');
        return end(t, false, 'whiff', h, 0, '늦었다!');
      }
      const ms = Math.round(t - realPop.at);
      fx.sfx('chop');
      fx.shake(6, 150);
      fx.burst(HX[h], HY[h] - 50, PAL.yellow, 18);
      end(t, true, 'hit', h, -ms, ms < 300 ? '번개 망치!' : '쾅!');
    };
    game.update = (t) => {
      if (game.done) return;
      if (t >= hitEnd) end(t, false, 'miss', realPop.hole, 0, '놓쳤다!');
    };
    // 사람처럼: 두더지가 보이면 반응해서 친다. 폭탄 두더지에 가끔(8%) 손이 먼저 나간다.
    game.bot = ({ gauss, random }) => {
      let pressAt = realPop.at + Math.max(180, gauss(310, 70));
      for (const p of pops) {
        if (!p.real && random() < 0.08) {
          pressAt = Math.min(pressAt, p.at + Math.max(170, gauss(280, 60)));
        }
      }
      return (t) => t >= pressAt && t < pressAt + 60;
    };

    // 0..1 — 구멍 밖으로 나온 정도
    function riseOf(p, t) {
      const u = t - p.at;
      if (u < 0 || u >= p.dur) return 0;
      if (u < rise) return u / rise;
      if (u > p.dur - rise) return (p.dur - u) / rise;
      return 1;
    }

    function drawMole(g, x, by, r, real, mood, squash = 0) {
      // 도트 그림: 아래(구멍 속)부터 솟아오른다. 맞으면 납작.
      const pw = 104 * (1 + squash * 0.5);
      const ph = (real ? 86 : 126) * (1 - squash);
      const ptop = by - (real ? 92 : 130) * r + (real ? 86 : 126) * squash;
      if (drawPic(g, real ? 'mole/mole' : 'mole/bombmole', x - pw / 2, ptop, pw, ph, { anchor: 'topleft' })) {
        if (mood === 'ouch') {
          const ey = ptop + ph * 0.42;
          pxFrame(g, x - 26, ey - 8, 52, 16, { color: '#8a6650', ink: null, light: false });
          pxLine(g, -19 + x, ey - 6, -9 + x, ey + 4, INK, 2); pxLine(g, -19 + x, ey + 4, -9 + x, ey - 6, INK, 2);
          pxLine(g, 9 + x, ey - 6, 19 + x, ey + 4, INK, 2); pxLine(g, 9 + x, ey + 4, 19 + x, ey - 6, INK, 2);
        }
        return;
      }
      const top = by - 115 * r;
      g.save();
      g.translate(x, top + 60);
      g.scale(1.15 * (1 + squash * 0.5), 1.15 * (1 - squash));
      const fur = real ? '#a0704c' : '#7a6a80';
      ellipse(g, 0, 0, 38, 54, fur, 4);
      ellipse(g, 0, 14, 24, 30, real ? '#e8c39c' : '#b8aac0', 0);
      // 앞발
      ellipse(g, -22, 30, 10, 8, '#f3b0a0', 3);
      ellipse(g, 22, 30, 10, 8, '#f3b0a0', 3);
      // 얼굴
      if (mood === 'ouch') {
        line(g, -18, -26, -8, -16, 4); line(g, -18, -16, -8, -26, 4);
        line(g, 8, -26, 18, -16, 4); line(g, 8, -16, 18, -26, 4);
      } else {
        circle(g, -13, -21, 5, INK, 0);
        circle(g, 13, -21, 5, INK, 0);
        circle(g, -11.5, -23, 1.8, PAL.white, 0);
        circle(g, 14.5, -23, 1.8, PAL.white, 0);
        if (!real) {
          line(g, -22, -34, -7, -28, 4);
          line(g, 22, -34, 7, -28, 4);
        }
      }
      ellipse(g, 0, -8, 9, 7, PAL.pink, 3);
      box(g, -6, -1, 12, 9, 2, PAL.white, 2.5);
      line(g, 0, -1, 0, 8, 2);
      line(g, -14, -8, -32, -12, 2); line(g, -14, -4, -32, -2, 2);
      line(g, 14, -8, 32, -12, 2); line(g, 14, -4, 32, -2, 2);
      if (!real) {
        // 헬멧 + 폭탄
        g.beginPath();
        g.ellipse(0, -36, 40, 26, 0, Math.PI, Math.PI * 2);
        g.closePath();
        g.fillStyle = '#9097a6';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
        box(g, -44, -40, 88, 9, 4, '#6f7686', 3);
        poly(g, [[0, -60], [12, -42], [-12, -42]], PAL.yellow, 3);
        label(g, '!', 0, -47, 14, INK);
        circle(g, 0, -76, 16, '#2b2b38', 4);
        ellipse(g, -5, -81, 4, 6, 'rgba(255,255,255,0.4)', 0, -0.5);
        line(g, 6, -90, 14, -100, 3);
      }
      g.restore();
    }

    // 세모 경고판(도트): 잉크 테두리 + 밝은 왼쪽 빗변 + 그늘 밑변, 가운데 느낌표. hot = 빨갛게 깜빡인 순간.
    // (cx, cy) = 예전 원(반지름 20)의 중심 — 같은 자리·같은 크기로 놓인다.
    function warnSign(g, cx, cy, hot) {
      const u = 2;
      const H = 19; // 세로 칸 수
      const x0 = Math.round(cx / u) * u;
      const top = Math.round(cy / u) * u - 22;
      const hw = (j) => 1 + Math.floor(j * 0.6); // j번째 줄의 반폭(칸)
      const row = (j, w, c) => { g.fillStyle = c; g.fillRect(x0 - w * u, top + j * u, w * 2 * u, u); };
      for (let j = -1; j <= H; j++) row(j, hw(Math.min(H - 1, Math.max(0, j))) + 1, INK);
      const [fill, lite, shade] = hot ? ['#ff6b7d', '#ffc2cb', '#c9415a'] : [PAL.yellow, '#fff3b0', '#e8a630'];
      for (let j = 0; j < H; j++) {
        row(j, hw(j), j >= H - 2 ? shade : fill);
        if (j < H - 2) { g.fillStyle = lite; g.fillRect(x0 - hw(j) * u, top + j * u, u, u); }
      }
      // 느낌표: 막대(2칸×7) + 점(2칸×2)
      g.fillStyle = hot ? '#ffffff' : INK;
      g.fillRect(x0 - u, top + 6 * u, 2 * u, 7 * u);
      g.fillRect(x0 - u, top + 14 * u, 2 * u, 2 * u);
    }

    function drawHole(g, h, cur, t, since) {
      const x = HX[h];
      const y = HY[h];
      const holePic = drawPic(g, 'mole/hole', x, y + 4, 150, 75);
      if (!holePic) {
        ellipse(g, x, y + 10, 64, 30, PAL.dirt, 4);
        ellipse(g, x - 20, y + 16, 10, 4, '#b07a4a', 0);
        ellipse(g, x, y, 46, 15, '#3a2418', 3);
      }
      const p = pops.find((q) => q.hole === h && cur >= q.at && cur < q.at + q.dur);
      let r = p ? riseOf(p, cur) : 0;
      let mood = 'normal';
      let squash = 0;
      let real = p?.real ?? true;
      if (outcome && outHole === h) {
        if (outcome === 'hit') { r = Math.max(0.6, r * 0.85); mood = 'ouch'; squash = Math.max(0.12, 0.32 - since / 1000); real = true; }
        if (outcome === 'bomb') r = 0;
        if (outcome === 'miss') { r = Math.max(0, 0.7 - since / 300); real = true; }
      }
      if (r > 0) {
        g.save();
        g.beginPath();
        g.rect(x - 80, 0, 160, y);
        g.clip();
        drawMole(g, x, y + 8, r, real, mood, squash);
        g.restore();
        if (!real && r > 0.6 && !game.done) {
          const fl = 7 + Math.sin(t / 40) * 3;
          const blink = Math.floor(t / 90) % 2;
          if (!holePic) star(g, x + 16, y - 162 + 115 * (1 - r), fl, blink ? PAL.yellow : PAL.orange, 2);
          if (holePic) warnSign(g, x + 52, y - 92, !!blink);
          else {
            circle(g, x + 52, y - 92, 20, blink ? PAL.red : PAL.yellow, 4);
            label(g, '!', x + 52, y - 92, 26, blink ? PAL.white : PAL.red);
          }
        }
      }
      if (holePic) {
        // 앞쪽 테두리만 다시 덮어 두더지가 구멍 속에 있는 것처럼
        g.save();
        g.beginPath();
        g.rect(x - 90, y + 2, 180, 60);
        g.clip();
        drawPic(g, 'mole/hole', x, y + 4, 150, 75);
        g.restore();
        return;
      }
      g.beginPath();
      g.ellipse(x, y, 46, 15, 0, 0, Math.PI);
      g.lineWidth = 6;
      g.strokeStyle = '#b07a4a';
      g.stroke();
    }

    // 내 자리 (휘두르는 순간 50ms 동안 그 구멍 옆으로 달려간다)
    function mePos(t) {
      if (!swing) return IDLE;
      const to = SPOT[swing.hole];
      const k = Math.min(1, (t - swing.t) / 50);
      return { x: IDLE.x + (to.x - IDLE.x) * k, y: IDLE.y + (to.y - IDLE.y) * k, flip: to.flip };
    }
    function hammerAng(t) {
      if (!swing) return 1.35 + Math.sin(t / 220) * 0.04; // 치켜든 채 대기
      const u = t - swing.t;
      // 내리치고(0~70ms) 잠깐 머문 뒤(~220ms) 다시 들어 올린다
      // (+ = 머리가 위로)
      return u < 70 ? 1.35 * (1 - u / 70) : u < 220 ? 0 : 1.0 * Math.min(1, (u - 220) / 120);
    }
    // 망치: 손잡이 끝이 손(handOf — bean 과 같은 옵션)에, 머리는 바라보는 쪽. ang 0 = 땅과 수평으로 내리침.
    // 그린 뒤 gripPaw 로 앞발을 손잡이 위에 덮는다(쥔 것처럼).
    function drawHammer(g, t, me, opts) {
      const hand = handOf(me.x, me.y, ME_S, opts);
      const ang = hammerAng(t);
      g.save();
      g.translate(hand.x, hand.y);
      if (!me.flip) g.scale(-1, 1);
      g.rotate(ang);
      g.translate(9, 0); // 손잡이 꽁지가 쥔 주먹 아래로 조금 삐져나오게
      g.scale(HAMMER_K, HAMMER_K);
      if (drawPic(g, 'mole/hammer', -66, -12, 128, 89, { rot: -0.42 })) {
        g.restore();
        return;
      }
      box(g, -96, -8, 96, 14, 6, PAL.wood, 4);
      box(g, -128, -46, 46, 76, 14, PAL.red, 4);
      box(g, -128, -46, 46, 16, 8, PAL.white, 3);
      box(g, -128, 14, 46, 16, 8, PAL.white, 3);
      g.restore();
    }

    function drawOutcome(g, t, since) {
      const x = HX[outHole];
      const y = HY[outHole];
      if (outcome === 'hit') {
        if (since < 260) {
          burstLabel(g, '쾅!', x, y - 70, { size: 30, minSize: 24, color: PAL.red, spikes: 10, minR: 50, maxR: 66 });
        }
        for (let i = 0; i < 3; i++) {
          const a = t / 180 + (i * Math.PI * 2) / 3;
          pxIcon(g, 'star', x + Math.cos(a) * 34, y - 82 + Math.sin(a) * 9, 2);
        }
        if (since > 260) label(g, '잡았다!', x, y - 120, 28, PAL.yellow);
      } else if (outcome === 'bomb') {
        const k = Math.min(1, since / 150);
        g.globalAlpha = 0.7;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1;
          pxDisc(g, x + Math.cos(a) * 50 * k, y - 60 - since * 0.04 + Math.sin(a) * 34 * k, 20 + i * 3, '#464050', { ink: null });
        }
        g.globalAlpha = 1;
        // 커지는 폭발: 글씨는 노란 골짜기가 글씨를 담을 만큼 커진 뒤에 나온다
        burstLabel(g, '펑!', x, y - 50, { r: 24 + 50 * k, size: 36, minSize: 24, spikes: 9, back: (p) => burst(p, x, y - 50, 30 + 70 * k, PAL.orange, 12) });
      } else if (outcome === 'whiff') {
        pixelLayer(g, (p) => burst(p, x, y + 4, 28, PAL.sand, 8), { box: { x: x - 36, y: y - 32, w: 72, h: 72 } });
        label(g, '헛방!', x, y - 100, 30, PAL.white);
      } else if (outcome === 'miss') {
        label(g, '메롱~', x, y - 90, 28, PAL.white);
      }
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'mole/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
      sky(g, '#8fd3ff', '#d9f3ff');
      clouds(g, t, 110);
      for (let x = 6; x < 360; x += 34) box(g, x, 236, 16, 52, 6, PAL.cream, 3);
      line(g, 0, 254, 360, 254, 4);
      ground(g, 280, PAL.grass, PAL.grassDark);
      for (let i = 0; i < 10; i++) {
        const x = (i * 53 + 24) % 360;
        const y = 310 + ((i * 83) % 270);
        line(g, x, y, x - 4, y - 10, 3, PAL.grassDark);
        line(g, x, y, x + 4, y - 10, 3, PAL.grassDark);
      }
      }

      const cur = doneAt !== null ? doneAt : t;
      const since = doneAt !== null ? t - doneAt : 0;
      // 뒤 구멍 → (뒤 결과) → 앞 구멍 순으로 겹쳐 그린다
      for (const h of [0, 1, 2]) {
        drawHole(g, h, cur, t, since);
      }

      // 나 + 망치 (구멍 줄보다 앞에 선다)
      const me = mePos(t);
      const mood = game.done ? (game.result.success ? 'happy' : 'ouch') : 'focus';
      const hitting = swing && t - swing.t < 220;
      // 망치를 쥔 동안은 옆모습: 구멍으로 달려가는 순간은 walk, 나머지는 grab(두 손이 손잡이에). 폭탄 맞으면 앞모습 어질
      const running = swing && t - swing.t < 50;
      const pose = mood === 'ouch' ? undefined : running ? 'walk' : 'grab';
      const opts = { color: PAL.me, mood, flip: me.flip, look: me.flip ? -1 : 1, squash: hitting ? 0.07 : 0, pose };
      bean(g, me.x, me.y, ME_S, opts);
      drawHammer(g, t, me, opts);
      gripPaw(g, me.x, me.y, ME_S, opts);
      if (outcome === 'bomb') {
        g.globalAlpha = 0.6;
        pxDisc(g, me.x - 10, me.y - 120, 7, '#3c323c', { ink: null });
        pxDisc(g, me.x + 14, me.y - 132, 6, '#3c323c', { ink: null });
        g.globalAlpha = 1;
      }
      if (outcome) drawOutcome(g, t, since);
    };
    return game;
  },
};
