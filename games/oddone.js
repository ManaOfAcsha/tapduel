import { makeGame, hitNearest, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, handOf, box, burst, circle, drawCrisp, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxDisc, pxIcon, pxOval, HELD_POSES, burstLabel, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeOut } from './art.js';

// 병아리 다섯 마리가 풀밭 위를 빙글빙글 돈다(원을 그리며 행진). 한 마리만 다르다.
// 실기기 테스트 "뭐가 다른지 전혀 모르겠다"(예전: 반대쪽 보기·리본 자리·엇박 콩콩 — 1~2초 안에 못 찾는다) →
//   속도 1~1.15: 혼자 하늘색 병아리 + (빨간 모자 | 선글라스 | 리본 없음) — 색과 소품이 둘 다 다르다(한눈에)
//   속도 1.3~1.45: 색은 같고 리본 대신 빨간 모자 | 선글라스
//   속도 1.6~: 혼자 반대쪽을 봄 | 리본만 파랑
// 한 바퀴 남짓 행진하고 멈춰 서면(제자리 콩콩은 계속 — 엇박 병아리도 그대로 보인다) 다른 병아리를 직접 누른다.
// 누른 병아리는 바구니로 쏙. 한 번에 결정(똑같은 병아리·빈 곳 = 실패). 행진하는 동안 탭 = 반칙(연타·꾹 막기).
// 점수 = 멈춘 뒤 고르기까지 걸린 시간(빠를수록).
const N = 5;
const CX = 180;
const CY = 344;
const RX = 122;
const RY = 58;
const FRONT = Math.PI / 2; // 맨 앞(아래) 각도
const BASKET = { x: CX, y: 496, w: 120 };
const FLOOR = 590;
const ME_X = 302;
const ME_S = 1.3;
const KINDS = [['hat', 'shades', 'plain'], ['hat', 'shades'], ['flip', 'bluebow']]; // 속도 단계별 "다른 점"

// 하늘색 병아리: 병아리 그림의 빨강·파랑 채널을 맞바꾼 사본(노랑 → 하늘색, 명암·외곽선은 그대로). 그림마다 한 번만 만든다.
let BLUE = null;
let BLUE_SRC = null;
function blueChick() {
  const img = pic('oddone/chick');
  if (!img) return null;
  if (BLUE_SRC === img) return BLUE;
  BLUE_SRC = img;
  BLUE = null;
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h)
      : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null;
    if (!c) return null;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      const r = d.data[i];
      d.data[i] = d.data[i + 2];
      d.data[i + 2] = r;
    }
    x.putImageData(d, 0, 0);
    BLUE = c;
  } catch {
    BLUE = null;
  }
  return BLUE;
}

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'oddone',
  name: '하나만 달라',
  verb: '골라라!',
  hint: '멈추면 혼자 다른 병아리를 눌러!',
  input: 'point', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5200,
  pointer: true,
  assets: ['bg', 'chick', 'basket', 'pen'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  create({ rng, speed, fx, sendLive }) {
    const tier = speed >= 1.6 ? 2 : speed >= 1.3 ? 1 : 0;
    const kinds = KINDS[tier];
    const kind = kinds[Math.floor(rng() * kinds.length)];
    const blue = tier === 0; // 다른 애는 하늘색
    const odd = Math.floor(rng() * N);
    const P = 2800 / speed; // 한 바퀴
    const DIR = rng() < 0.5 ? 1 : -1; // 도는 방향
    const W = (DIR * Math.PI * 2) / P; // 각속도 (rad/ms)
    // 행진: MARCH까지 제 속도, 그다음 DEC 동안 천천히 멈춘다. 멈춘 자리는 한 마리가 맨 앞(바구니 앞)에 오는 고른 간격
    // → 이웃 병아리 사이가 늘 78px 이상(손가락으로 헷갈리지 않게). 다른 애가 몇 번째 자리에 서는지는 seed.
    const MARCH = 1200 / speed;
    const DEC = 450 / speed;
    const A0 = MARCH + DEC; // 고르기 시작
    const END = A0 + 2700 / speed;
    const walked = (t) => {
      if (t <= MARCH) return t;
      const u = Math.min(1, (t - MARCH) / DEC);
      return MARCH + DEC * (u - (u * u) / 2);
    };
    const step = (Math.PI * 2) / N;
    const oddSpot = Math.floor(rng() * N); // 멈췄을 때 다른 애가 서는 자리 (0 = 바구니 앞)
    const phi0 = FRONT + (oddSpot - odd) * step - W * walked(A0);
    const angle = (i, t) => phi0 + i * step + W * walked(t);
    // 병아리 몸 가운데 (누르는 자리) — 멈춘 뒤 기준
    const bodyAt = (i, t) => {
      const a = angle(i, t);
      const depth = (Math.sin(a) + 1) / 2;
      return { x: CX + RX * Math.cos(a), y: CY + RY * Math.sin(a) - 30 * (0.78 + depth * 0.32) };
    };

    let pickAt = null;
    let pickChick = -1;
    let oppPicked = false;
    let foul = false;
    let goSeen = false;
    const game = makeGame();

    game.press = (t, pos) => {
      if (game.done) return;
      pickAt = t;
      if (t < A0) {
        foul = true;
        fx.shake(4, 200);
        return game.finish(false, 0, '멈추면 골라!');
      }
      const bodies = [...Array(N).keys()].map((i) => bodyAt(i, t));
      const hit = hitNearest(tapPos(pos), bodies, 50); // 손가락 반지름 50 — 이웃과 겹치면 가까운 쪽
      sendLive?.({ picked: 1 });
      if (hit < 0) {
        fx.shake(4, 200);
        return game.finish(false, 0, '병아리를 눌러야지!');
      }
      pickChick = hit;
      if (hit === odd) {
        fx.sfx('pop');
        fx.burst(BASKET.x, BASKET.y - 60, PAL.yellow, 18);
        const ms = Math.round(t - A0);
        game.finish(true, -ms, ms < 800 / speed ? '한눈에 찾았다!' : '혼자 다른 애 찾았다!');
      } else {
        fx.shake(4, 200);
        game.finish(false, 0, '그 병아리는 똑같아!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      if (t >= A0 && !goSeen) { goSeen = true; fx.sfx('blip'); }
      if (t >= END) game.finish(false, 0, '못 골랐다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 다른 점을 못 알아챌 수 있고(빠를수록), 그러면 망설이다 아무 병아리나 고른다.
      const seen = random() < (tier === 0 ? 0.95 : tier === 1 ? 0.86 : 0.74);
      const target = seen ? odd : (odd + 1 + Math.floor(random() * (N - 1))) % N;
      const at = A0 + reactMs(gauss, seen ? (tier === 0 ? 480 : 600) : 1100, 140);
      const p = aimAt(bodyAt(target, A0 + 1), gauss, 10);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    function chick(g, i, t, s) {
      const a = angle(i, t);
      const x = CX + RX * Math.cos(a);
      const isOdd = i === odd;
      const hop = Math.abs(Math.sin(t / (150 / speed))) * 9 * s;
      const y = CY + RY * Math.sin(a) - hop;
      // 진행 방향을 본다 (앞쪽에선 왼쪽, 뒤쪽에선 오른쪽). 다른 애는 반대.
      let left = Math.sin(a) * DIR > 0;
      if (isOdd && kind === 'flip') left = !left;
      const w = 70 * s;
      const yFeet = CY + RY * Math.sin(a);
      pxOval(g, x, yFeet + 2, 20 * s, Math.max(4, 5 * s), 'rgba(20,10,40,0.18)', { ink: null });
      body(g, i, x, y, w, left);
      return { x, y };
    }

    // 병아리 한 마리(몸 + 머리 소품). (x, y) = 발밑, w = 그림 너비, left = 왼쪽을 본다
    function body(g, i, x, y, w, left) {
      const isOdd = i === odd;
      const s = w / 70;
      const d = left ? -1 : 1;
      const img = pic('oddone/chick');
      const tinted = isOdd && blue ? blueChick() : null;
      if (tinted && img) {
        const h = (w * img.naturalHeight) / img.naturalWidth;
        g.save();
        g.translate(x, y - h / 2);
        if (left) g.scale(-1, 1);
        drawCrisp(g, tinted, -w / 2, -h / 2, w, h);
        g.restore();
      } else if (!fit(g, 'oddone/chick', x, y, w, { anchor: 'bottom', flip: left })) {
        const col = isOdd && blue ? PAL.blue : PAL.yellow;
        ellipse(g, x, y - 22 * s, 24 * s, 22 * s, col, 3);
        circle(g, x + d * 12 * s, y - 40 * s, 14 * s, col, 3);
        poly(g, [[x + d * 24 * s, y - 42 * s], [x + d * 34 * s, y - 38 * s], [x + d * 24 * s, y - 34 * s]], PAL.orange, 2);
        circle(g, x + d * 16 * s, y - 44 * s, 2.5 * s, INK, 0);
      }
      // 머리 소품: 보통은 분홍 리본. 다른 애는 빨간 모자 / 선글라스 / 없음 / 파란 리본
      const k = isOdd ? kind : 'bow';
      if (k === 'hat') pxHat(g, x + d * 4 * s, y - 73 * s, s);
      else if (k === 'shades') pxShades(g, x + d * 13 * s, y - 47 * s, s, d);
      else if (k === 'plain') { /* 리본 없음 */ } else pxBow(g, x + d * 4 * s, y - 66 * s, 10 * s, 7 * s, k === 'bluebow' ? PAL.blue : PAL.pink);
    }

    // 도트 모자(빨간 중절모): 챙 + 봉긋한 윗부분 + 흰 띠. (hx, hy) = 머리 꼭대기 가운데
    function pxHat(g, hx, hy, s) {
      const sn = (v) => Math.round(v / 2) * 2;
      const X = sn(hx);
      const Y = sn(hy);
      const bw = sn(18 * s); // 챙 반너비
      const cw = sn(11 * s); // 윗부분 반너비
      const ch = sn(16 * s);
      const bh = sn(6 * s);
      g.fillStyle = INK;
      g.fillRect(X - bw - 2, Y - 2, bw * 2 + 4, bh + 4);
      g.fillRect(X - cw - 2, Y - ch - 2, cw * 2 + 4, ch + 4);
      g.fillStyle = PAL.red;
      g.fillRect(X - bw, Y, bw * 2, bh);
      g.fillRect(X - cw, Y - ch, cw * 2, ch);
      g.fillStyle = PAL.white;
      g.fillRect(X - cw, Y - sn(7 * s), cw * 2, sn(5 * s));
    }

    // 도트 선글라스: 눈을 덮는 까만 알 + 뒤로 가는 다리. (ex, ey) = 눈 자리, d = 보는 쪽(±1)
    function pxShades(g, ex, ey, s, d) {
      const sn = (v) => Math.round(v / 2) * 2;
      const X = sn(ex);
      const Y = sn(ey);
      const hw = sn(11 * s);
      const hh = sn(7 * s);
      g.fillStyle = INK;
      g.fillRect(X - hw, Y - hh, hw * 2, hh * 2);
      g.fillRect(d > 0 ? X - hw - sn(16 * s) : X + hw, Y - hh, sn(16 * s), 4);
      g.fillStyle = '#5b6470';
      g.fillRect(X - hw + 4, Y - hh + 2, sn(6 * s), 2);
    }

    // 도트 리본(나비): 가운데서 양쪽으로 벌어지는 계단 삼각형 두 개 + 매듭. 잉크 1칸 외곽선.
    function pxBow(g, bx, by, len, half, color = PAL.pink) {
      const X = Math.round(bx / 2) * 2;
      const Y = Math.round(by / 2) * 2;
      const n = Math.max(3, Math.round(len / 2));
      for (const [col, grow] of [[INK, 2], [color, 0]]) {
        g.fillStyle = col;
        for (let i = 1; i <= n + grow / 2; i++) {
          const hh = Math.max(1, Math.round(((half / 2) * Math.min(i, n)) / n)) * 2 + grow - 2;
          g.fillRect(X - 2 * i, Y - hh / 2 - 1, 2, hh + 2);
          g.fillRect(X + 2 * i - 2, Y - hh / 2 - 1, 2, hh + 2);
        }
      }
      pxDisc(g, X, Y, 4, color === PAL.pink ? PAL.red : PAL.white);
    }

    function basket(g, front, sqAt = -1) { // sqAt = 병아리를 받은 뒤 흐른 시간(120ms 만 살짝 출렁 — 그림은 따로 늘이지 않는다)
      if (fit(g, 'oddone/basket', BASKET.x, BASKET.y, BASKET.w, { anchor: 'bottom', stretch: -wobble(sqAt, 120, 0.06), peak: sqAt })) return;
      if (!front) return;
      poly(g, [[BASKET.x - 60, BASKET.y - 56], [BASKET.x + 60, BASKET.y - 56], [BASKET.x + 46, BASKET.y], [BASKET.x - 46, BASKET.y]], '#d39a55');
      for (let k = 1; k < 4; k++) line(g, BASKET.x - 56 + k * 4, BASKET.y - 56 + k * 14, BASKET.x + 56 - k * 4, BASKET.y - 56 + k * 14, 2, PAL.woodDark);
    }

    game.draw = (g, t) => {
      const tt = pickAt ?? t;
      if (!drawPic(g, 'oddone/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = PAL.sky;
        g.fillRect(0, 0, 360, 640);
        ellipse(g, 180, 380, 260, 150, '#a8dd7c', 0);
        g.fillStyle = PAL.sand;
        g.fillRect(0, 540, 360, 100);
      }
      // 행진 길 (원)
      // 생성 그림: 조약돌을 두른 짚 깔개(병아리 마당). 행진 원(RX×RY)이 짚 안쪽에 들어오는 크기
      if (!drawPic(g, 'oddone/pen', CX, CY + 4, 340, 145)) {
      pxOval(g, CX, CY + 4, RX + 26, RY + 16, 'rgba(255,253,247,0.35)', { ink: null });
      pixelLayer(g, (p) => ellipse(p, CX, CY + 4, RX + 28, RY + 18, null, 3), { box: { x: CX - RX - 34, y: CY - RY - 20, w: RX * 2 + 68, h: RY * 2 + 48 }, cache: 'oddone-path' });
      }

      // 병아리: 뒤(위)쪽부터
      const order = [...Array(N).keys()].sort((a, b) => Math.sin(angle(a, tt)) - Math.sin(angle(b, tt)));
      for (const i of order) {
        if (game.done && i === pickChick) continue;
        const depth = (Math.sin(angle(i, tt)) + 1) / 2; // 0 뒤 .. 1 앞
        chick(g, i, tt, 0.78 + depth * 0.32);
      }
      // 고른 뒤 흐른 시간(그리기 전용). 한 흐름으로: 고른 자리에 몽글 팡 + 발밑 먼지 → 병아리가 포물선으로 폴짝 → 바구니가 받으며 출렁 + 먼지
      const pd = game.done && pickChick >= 0 ? t - pickAt : -1;
      const bsq = pd >= 300 ? wobble(pd - 300, 280, 0.1) : 0;
      g.save();
      g.translate(BASKET.x, BASKET.y);
      if (!pic('oddone/basket')) g.scale(1 + bsq, 1 - bsq);
      g.translate(-BASKET.x, -BASKET.y);
      basket(g, true, pd - 300);
      g.restore();
      // 고른 병아리는 바구니로 폴짝
      if (game.done && pickChick >= 0) {
        const u = Math.min(1, (t - pickAt) / 300);
        const sx = CX + RX * Math.cos(angle(pickChick, pickAt));
        const sy = CY + RY * Math.sin(angle(pickChick, pickAt));
        const x = sx + (BASKET.x - sx) * u;
        const y = sy - Math.sin(u * Math.PI) * 50 + u * (BASKET.y - 40 - sy);
        if (pd < 260) burstLabel(g, '', sx, sy - 30, { r: 22, pop: pd, fill: '#fff3b0', spikes: 8 });
        dustPuff(g, sx, sy, pd, { n: 3, spread: 20, size: 3 });
        g.save();
        g.beginPath();
        g.rect(0, 0, 360, BASKET.y - 34);
        g.clip();
        const a = angle(pickChick, pickAt);
        const left = Math.sin(a) * DIR > 0 !== (pickChick === odd && kind === 'flip');
        body(g, pickChick, x, y + (pd >= 300 ? Math.round(6 * bsq * 10) : 0), 68, left);
        g.restore();
        dustPuff(g, BASKET.x, BASKET.y - 40, pd - 300, { n: 4, spread: 44, size: 3, color: '#fff3b0' });
        if (game.result.success) {
          pixelLayer(g, (p) => burst(p, BASKET.x + 54, BASKET.y - 104, 16, PAL.yellow), { box: { x: BASKET.x + 34, y: BASKET.y - 124, w: 40, h: 40 } });
          pxIcon(g, 'star', BASKET.x - 56, BASKET.y - 80, 2);
          sparkles(g, BASKET.x, BASKET.y - 70, pd - 300, { n: 4, r: 50 });
        }
      }

      // 나: 바구니 오른쪽, 두 손을 바구니 쪽으로
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      // 팔은 늘 짧은 grab 그대로(길게 뻗은 가리키기 그림은 안 쓴다): 고르는 동안은 행진을 따라 몸이 살짝 흔들 → 고른 순간 그쪽으로 숙이며 폴짝(가리킴)
      // → 병아리가 바구니에 들어가면(300ms) 앞모습으로 폴짝폴짝 / 틀리면 쥔 채 울상으로 축.
      const pointing = pd >= 0 && pd < 300;
      const joy = joyHop(game.done && game.result.success ? pd - 300 : -1, 14);
      const up = (pd >= 0 ? hopArc(pd, 180, 5) : 0) + joy.up;
      const sway = game.done ? 0 : Math.sin(tt / 260);
      const lean = pointing ? 0.2 * easeOut(span(pd, 0, 90)) : game.done ? 0 : 0.06 + 0.04 * sway;
      const squash = (pd >= 0 ? -0.06 * (1 - span(pd, 0, 180)) + wobble(pd - 180, 220, 0.1) : 0.015 * (1 + sway)) + joy.squash + (game.done && !game.result.success ? 0.05 * span(pd, 200, 500) : 0);
      if (pd >= 180) dustPuff(g, ME_X, FLOOR, pd - 180, { n: 2, spread: 16, size: 2, dur: 160 });
      if (joy.land >= 0) dustPuff(g, ME_X, FLOOR, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, ME_X, FLOOR - up, ME_S, { color: PAL.me, mood, flip: true, look: -1, squash, lean, pose: !game.done || pointing ? 'grab' : game.result.success ? undefined : 'grabSad' });

      // 다른 병아리가 맞으면 끝에 표시
      if (game.done && !game.result.success && !foul) {
        const a = angle(odd, tt);
        const ox = CX + RX * Math.cos(a);
        const oy = CY + RY * Math.sin(a);
        // 정답 병아리 둘레 점선 동그라미(도트 층)
        pixelLayer(g, (p) => {
          p.lineWidth = 5;
          p.strokeStyle = PAL.red;
          p.setLineDash?.([8, 6]);
          p.beginPath();
          p.arc(ox, oy - 36, 42, 0, Math.PI * 2);
          p.stroke();
        }, { box: { x: ox - 48, y: oy - 84, w: 96, h: 96 } });
        label(g, '얘였어!', ox, oy - 92 - Math.round(hopArc((t - (pickAt ?? t)) % 460, 460, 6)), 20, PAL.red);
      }

      if (!game.done) {
        label(g, tt < A0 ? '혼자 다른 병아리는?' : '다른 병아리를 눌러!', 180, 160, 24, tt < A0 ? PAL.white : PAL.yellow);
      } else if (foul) {
        label(g, '반칙!', 180, 160, 40, PAL.red);
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
