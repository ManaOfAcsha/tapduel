import { makeGame, hitNearest, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxDisc, pxIcon, pxOval } from './art.js';

// 병아리 다섯 마리가 풀밭 위를 빙글빙글 돈다(원을 그리며 행진). 한 마리만 다르다 —
// 판마다 ①혼자 반대쪽을 봄 ②리본이 머리 대신 꼬리에 ③혼자 엇박으로 콩콩 뛴다 중 하나.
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
const KINDS = ['flip', 'tail', 'hop'];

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
  assets: ['bg', 'chick', 'basket'],
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  create({ rng, speed, fx, sendLive }) {
    const kind = KINDS[Math.floor(rng() * KINDS.length)];
    const odd = Math.floor(rng() * N);
    const P = 2800 / speed; // 한 바퀴
    const DIR = rng() < 0.5 ? 1 : -1; // 도는 방향
    const W = (DIR * Math.PI * 2) / P; // 각속도 (rad/ms)
    // 행진: MARCH까지 제 속도, 그다음 DEC 동안 천천히 멈춘다. 멈춘 자리는 한 마리가 맨 앞(바구니 앞)에 오는 고른 간격
    // → 이웃 병아리 사이가 늘 78px 이상(손가락으로 헷갈리지 않게). 다른 애가 몇 번째 자리에 서는지는 seed.
    const MARCH = 1500 / speed;
    const DEC = 500 / speed;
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
      const seen = random() < 0.9 - 0.3 * (speed - 1);
      const target = seen ? odd : (odd + 1 + Math.floor(random() * (N - 1))) % N;
      const at = A0 + reactMs(gauss, seen ? 560 : 1100, 140);
      const p = aimAt(bodyAt(target, A0 + 1), gauss, 10);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    function chick(g, i, t, s) {
      const a = angle(i, t);
      const x = CX + RX * Math.cos(a);
      const isOdd = i === odd;
      const hopPh = isOdd && kind === 'hop' ? Math.PI / 2 : 0;
      const hop = Math.abs(Math.sin(t / (150 / speed) + hopPh)) * 9 * s;
      const y = CY + RY * Math.sin(a) - hop;
      // 진행 방향을 본다 (앞쪽에선 왼쪽, 뒤쪽에선 오른쪽). 다른 애는 반대.
      let left = Math.sin(a) * DIR > 0;
      if (isOdd && kind === 'flip') left = !left;
      const w = 70 * s;
      const yFeet = CY + RY * Math.sin(a);
      pxOval(g, x, yFeet + 2, 20 * s, Math.max(4, 5 * s), 'rgba(20,10,40,0.18)', { ink: null });
      if (!fit(g, 'oddone/chick', x, y, w, { anchor: 'bottom', flip: left })) {
        const d = left ? -1 : 1;
        ellipse(g, x, y - 22 * s, 24 * s, 22 * s, PAL.yellow, 3);
        circle(g, x + d * 12 * s, y - 40 * s, 14 * s, PAL.yellow, 3);
        poly(g, [[x + d * 24 * s, y - 42 * s], [x + d * 34 * s, y - 38 * s], [x + d * 24 * s, y - 34 * s]], PAL.orange, 2);
        circle(g, x + d * 16 * s, y - 44 * s, 2.5 * s, INK, 0);
      }
      // 리본: 머리 위 (다른 애는 꼬리)
      const d = left ? -1 : 1;
      const onTail = isOdd && kind === 'tail';
      const bx = onTail ? x - d * 28 * s : x + d * 4 * s;
      const by = onTail ? y - 34 * s : y - 66 * s;
      pxBow(g, bx, by, 10 * s, 7 * s);
      return { x, y };
    }

    // 도트 리본(나비): 가운데서 양쪽으로 벌어지는 계단 삼각형 두 개 + 매듭. 잉크 1칸 외곽선.
    function pxBow(g, bx, by, len, half) {
      const X = Math.round(bx / 2) * 2;
      const Y = Math.round(by / 2) * 2;
      const n = Math.max(3, Math.round(len / 2));
      for (const [col, grow] of [[INK, 2], [PAL.pink, 0]]) {
        g.fillStyle = col;
        for (let i = 1; i <= n + grow / 2; i++) {
          const hh = Math.max(1, Math.round(((half / 2) * Math.min(i, n)) / n)) * 2 + grow - 2;
          g.fillRect(X - 2 * i, Y - hh / 2 - 1, 2, hh + 2);
          g.fillRect(X + 2 * i - 2, Y - hh / 2 - 1, 2, hh + 2);
        }
      }
      pxDisc(g, X, Y, 4, PAL.red);
    }

    function basket(g, front) {
      if (fit(g, 'oddone/basket', BASKET.x, BASKET.y, BASKET.w, { anchor: 'bottom' })) return;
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
      pxOval(g, CX, CY + 4, RX + 26, RY + 16, 'rgba(255,253,247,0.35)', { ink: null });
      pixelLayer(g, (p) => ellipse(p, CX, CY + 4, RX + 28, RY + 18, null, 3), { box: { x: CX - RX - 34, y: CY - RY - 20, w: RX * 2 + 68, h: RY * 2 + 48 }, cache: 'oddone-path' });

      // 병아리: 뒤(위)쪽부터
      const order = [...Array(N).keys()].sort((a, b) => Math.sin(angle(a, tt)) - Math.sin(angle(b, tt)));
      for (const i of order) {
        if (game.done && i === pickChick) continue;
        const depth = (Math.sin(angle(i, tt)) + 1) / 2; // 0 뒤 .. 1 앞
        chick(g, i, tt, 0.78 + depth * 0.32);
      }
      basket(g, true);
      // 고른 병아리는 바구니로 폴짝
      if (game.done && pickChick >= 0) {
        const u = Math.min(1, (t - pickAt) / 300);
        const sx = CX + RX * Math.cos(angle(pickChick, pickAt));
        const sy = CY + RY * Math.sin(angle(pickChick, pickAt));
        const x = sx + (BASKET.x - sx) * u;
        const y = sy - Math.sin(u * Math.PI) * 50 + u * (BASKET.y - 40 - sy);
        g.save();
        g.beginPath();
        g.rect(0, 0, 360, BASKET.y - 34);
        g.clip();
        const a = angle(pickChick, pickAt);
        const left = Math.sin(a) * DIR > 0 !== (pickChick === odd && kind === 'flip');
        if (!fit(g, 'oddone/chick', x, y, 68, { anchor: 'bottom', flip: left })) {
          ellipse(g, x, y - 22, 24, 22, PAL.yellow, 3);
          circle(g, x, y - 40, 14, PAL.yellow, 3);
        }
        g.restore();
        if (game.result.success) {
          pixelLayer(g, (p) => burst(p, BASKET.x + 54, BASKET.y - 104, 16, PAL.yellow), { box: { x: BASKET.x + 34, y: BASKET.y - 124, w: 40, h: 40 } });
          pxIcon(g, 'star', BASKET.x - 56, BASKET.y - 80, 2);
        }
      }

      // 나: 바구니 오른쪽, 두 손을 바구니 쪽으로
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      bean(g, ME_X, FLOOR, ME_S, { color: PAL.me, mood, flip: true, look: -1, pose: game.done && game.result.success ? undefined : 'grab' });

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
        label(g, '얘였어!', ox, oy - 92, 20, PAL.red);
      }

      if (!game.done) {
        label(g, tt < A0 ? '혼자 다른 병아리는?' : '다른 애를 눌러!', 180, 160, 24, tt < A0 ? PAL.white : PAL.yellow);
      } else if (foul) {
        label(g, '반칙!', 180, 160, 40, PAL.red);
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
