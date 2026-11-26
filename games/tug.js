import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, drawPic, box, burst, circle, clouds, ellipse, ground, label, line, poly, sky, star, pixelLayer, pxDisc, pxGauge, pxIcon, burstLabel } from './art.js';

// 줄다리기: 마구 연타해서 줄을 당긴다. 제한 시간 안에 목표 횟수를 채우면 성공, 많이 당길수록 ⭐.
// 탭할 때마다 sendLive({ taps }) → 상대 화면에서 줄(가운데 리본)이 실시간으로 움직인다.
// 상대 신호가 없으면(봇·검사기·오프라인) 상대 콩은 적당한 속도로 당기는 것처럼 그린다.

// 사람 같은 연타 봇: 초당 6~9회 안팎, 박자마다 흔들림 + 서서히 지침.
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

const FLAG_W = 32, FLAG_H = 42; // 리본 그림 크기

export default {
  id: 'tug',
  name: '줄다리기',
  verb: '당겨라!',
  hint: '마구 연타해서 줄 당기기',
  input: 'mash', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4500,
  mash: true,
  assets: ['bg', 'mud', 'flag'],
  format: (score) => `${Math.round(score)}번 당김`,
  create({ rng, speed, fx, sendLive }) {
    const end = 4500 / speed;
    // 사람 연타 초당 7회 안팎 기준. 빠르면 시간이 짧은 만큼 목표도 줄어든다.
    const target = Math.round((6.4 + rng() * 0.6) * (end - 400) / 1000);
    let taps = 0;
    let lastTap = -9999;
    let reachedAt = null;
    let oppLive = null; // 상대가 보내 준 탭 수 (없으면 null)
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      taps++;
      lastTap = t;
      sendLive?.({ taps });
      fx.sfx('tap');
      if (taps === target) {
        reachedAt = t;
        fx.sfx('ding');
        fx.burst(180, 150, PAL.yellow, 18, 1.2);
      }
    };
    game.update = (t) => {
      if (game.done) return;
      if (t >= end - 40) {
        if (taps >= target) {
          fx.confetti(90, 380, 24);
          game.finish(true, taps, `${taps}번 당김!`);
        } else {
          fx.shake(8, 200);
          fx.burst(180, 500, PAL.brown, 18, 1.2);
          game.finish(false, 0, `힘 부족! (${taps}/${target})`);
        }
      }
    };
    game.onLive = (data) => {
      if (typeof data?.taps === 'number') oppLive = data.taps;
    };
    game.bot = ({ gauss }) => mashBot(gauss);

    // 상대 탭 수: 실시간 신호가 있으면 그것, 없으면 목표의 90% 페이스로 당기는 흉내.
    function oppTaps(t) {
      if (oppLive !== null) return oppLive;
      const u = Math.max(0, Math.min(1, (t - 350 / speed) / (end - 350 / speed)));
      return Math.floor(target * 0.9 * u);
    }

    game.draw = (g, t) => {
      // 끝난 뒤 그림: 실패했거나, 둘 다 목표를 채웠는데 상대가 더 많이 당겼으면 내가 진흙탕으로.
      const beaten = !game.result?.success || oppTaps(t) > taps;
      const won = game.done && !beaten;
      const lost = game.done && beaten;
      if (!drawPic(g, 'tug/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#7cc8ff', '#e9f8ff');
        circle(g, 306, 100, 28, '#ffe066', 0);
        clouds(g, t, 250, 0.8);
        ellipse(g, 60, 445, 150, 70, '#9edc7c', 0);
        ellipse(g, 310, 445, 170, 85, '#8ed36c', 0);
        ground(g, 440, PAL.grass, PAL.grassDark);
        for (let i = 0; i < 9; i++) line(g, 18 + i * 42, 560 + (i % 2) * 24, 28 + i * 42, 550 + (i % 2) * 24, 3, PAL.grassDark);
      }

      const opp = oppTaps(t);
      // 줄 위치: 내가 더 많이 당기면 왼쪽(내 쪽)으로. 끝나면 진 쪽이 진흙탕에 빠진다.
      const off = game.done ? 0 : Math.max(-45, Math.min(45, (taps - opp) * 3));
      const cx = game.done ? (won ? 140 : 220) : 180 - off;

      // 진흙탕 + 중앙선
      if (!drawPic(g, 'tug/mud', 180, 488, 150, 49)) {
        ellipse(g, 180, 488, 60, 20, '#8a5a35', 4);
        ellipse(g, 170, 484, 34, 8, '#a5703f', 0);
      }
      line(g, 180, 514, 180, 600, 5, PAL.white);

      const pulse = !game.done && t - lastTap < 70 ? 1 : 0;
      const S = 1.35;
      const myX = lost ? 126 : 86 - off;
      const opX = won ? 234 : 274 - off;
      // 몸 기울기 (발 기준 회전) — 손 위치도 같이 돌려서 줄이 실제 손에 걸리게 한다
      const myLean = won ? -0.12 : lost ? 0.3 : -0.3 - pulse * 0.08;
      const opLean = won ? -0.3 : lost ? 0.12 : 0.26 + Math.sin(t / 90) * 0.04;
      // 줄을 쥔 동안은 서로 마주 본 옆모습 grab — 뻗은 앞발이 줄을 쥔다. 진흙에 빠진 쪽만 앞모습 어질.
      const myOpts = { color: PAL.me, mood: won ? 'happy' : lost ? 'ouch' : 'focus', look: 1, squash: pulse ? 0.08 : 0, pose: lost ? undefined : 'grab' };
      const opOpts = { color: PAL.opp, mood: won ? 'ouch' : lost ? 'happy' : 'focus', flip: true, look: 1, pose: won ? undefined : 'grab' };
      const handAt = (x, lean, inMud, opts) => {
        // 쥔 점 handOf(캐릭터 그림마다 잰 앞발)를 발을 중심으로 lean 만큼 회전
        const fy = inMud ? 498 : 488;
        // 진흙에 빠진 쪽(앞모습 어질)은 줄을 놓쳤다 — 줄 끝은 그 앞 진흙 위에 떨어져 있다(옛 어림 손 위치에 매달리지 않게)
        if (inMud) return [x + (opts.flip ? -30 : 30), fy - 4];
        const { x: hx, y: hy } = handOf(0, 0, S, opts);
        return [x + hx * Math.cos(lean) - hy * Math.sin(lean), fy + hx * Math.sin(lean) + hy * Math.cos(lean)];
      };
      const [mhx, mhy] = handAt(myX, myLean, lost, myOpts);
      const [ohx, ohy] = handAt(opX, opLean, won, opOpts);
      // 손 뒤로 남는 줄 꼬리 (몸 뒤로 지나간다)
      const ux = (ohx - mhx) / Math.hypot(ohx - mhx, ohy - mhy);
      const uy = (ohy - mhy) / Math.hypot(ohx - mhx, ohy - mhy);
      const rope = (p, x0, y0, x1, y1) => {
        line(p, x0, y0, x1, y1, 13, INK);
        line(p, x0, y0, x1, y1, 7, '#e8c07a');
      };
      const ropeLen = Math.hypot(ohx - mhx, ohy - mhy);
      // 밧줄: 손 위치를 정확히 따라가야 해서 그리는 코드는 그대로, 도트 층으로
      pixelLayer(g, (p) => {
        rope(p, mhx - ux * 50, mhy - uy * 50, ohx + ux * 50, ohy + uy * 50);
        for (let d = 6; d < ropeLen - 4; d += 14) line(p, mhx + ux * d, mhy + uy * d - 3, mhx + ux * (d + 6), mhy + uy * (d + 6) + 3, 2, '#b8894a');
      }, { box: { x: 0, y: Math.min(mhy, ohy) - 40, w: 360, h: Math.abs(mhy - ohy) + 80 } });
      // 리본 (줄 위의 cx 지점)
      const k = Math.max(0, Math.min(1, (cx - mhx) / Math.max(1, ohx - mhx)));
      const ropeY = mhy + (ohy - mhy) * k - 6;
      if (!drawPic(g, 'tug/flag', cx, ropeY + 28, FLAG_W, FLAG_H)) {
        poly(g, [[cx, ropeY + 6], [cx - 14, ropeY + 46], [cx + 14, ropeY + 46]], PAL.red, 3);
        circle(g, cx, ropeY + 6, 8, PAL.red, 3);
      }

      const drawBean = (x, lean, opts, inMud) => {
        g.save();
        g.translate(x, inMud ? 498 : 488);
        g.rotate(lean);
        bean(g, 0, 0, S, opts);
        gripPaw(g, 0, 0, S, opts); // 줄(몸보다 먼저 그림) 위에 앞발을 한 번 더 — 줄이 주먹 속으로 들어간다
        g.restore();
        if (inMud) {
          if (!drawPic(g, 'tug/mud', x, 500, 112, 37)) ellipse(g, x, 500, 44, 11, '#8a5a35', 3);
          for (let i = 0; i < 5; i++) pxDisc(g, x - 40 + i * 20, 470 - ((i * 37) % 30) - Math.abs(Math.sin(t / 120 + i)) * 10, 6, '#8a5a35');
        }
      };
      drawBean(myX, myLean, myOpts, lost); // 나
      drawBean(opX, opLean, opOpts, won); // 상대

      label(g, '나', myX, 536, 22, PAL.me);
      label(g, `상대 ${opp}`, opX, 536, 20, PAL.opp);

      // 위: 목표 게이지
      const p = Math.min(1, taps / target);
      pxGauge(g, 30, 88, 300, 48, p, { color: p >= 1 ? 'mint' : 'peach' });
      label(g, `${taps} / ${target}`, 180, 112, 24, PAL.white);

      const bob = Math.sin(t / 80) * 4;
      if (won) {
        burstLabel(g, '이겼다!', 180, 230 + Math.round(bob), { size: 36, minSize: 24, spikes: 14, minR: 80, maxR: 104 });
        pxIcon(g, 'star', 80, 200, 3);
        pxIcon(g, 'star', 284, 260, 3);
      } else if (lost) {
        label(g, '첨벙!', 180, 230, 50, '#c98d5a');
        label(g, `${target - taps}번 모자라`, 180, 290, 24, PAL.white);
      } else {
        label(g, String(taps), 180, 228 - pulse * 6, 84 + pulse * 10, reachedAt !== null ? PAL.green : PAL.yellow);
        label(g, reachedAt !== null ? '성공! 더 당겨!' : '연타!', 180, 300, 28, PAL.white);
      }
    };
    return game;
  },
};
