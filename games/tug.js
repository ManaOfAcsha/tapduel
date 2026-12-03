import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, drawPic, box, burst, circle, clouds, ellipse, ground, label, line, poly, sky, star, pixelLayer, pxDisc, pxGauge, pxIcon, burstLabel, HELD_POSES, dustPuff, chips, joyHop, wobble, span, easeOut } from './art.js';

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
const PULSE = 170; // 한 번 당김이 몸에 남는 시간(ms, 그리기 전용)
const YANK = 200; // 끝난 순간: 진 쪽이 확 끌려가 진흙에 빠지기까지(ms, 그리기 전용)

export default {
  id: 'tug',
  name: '줄다리기',
  verb: '당겨라!',
  hint: '마구 연타해서 줄 당기기',
  input: 'mash', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4500,
  mash: true,
  assets: ['bg', 'mud', 'flag'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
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
    let oppSeen = null; // 실시간 상대 탭이 바뀐 시각(그리기 전용 — 상대 몸의 당김 박자)
    let oppAt = -9999;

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
      // 한 흐름으로(그리기 전용): 탭마다 뒤로 확 젖히며 발을 박고(먼지) 되돌아온다 → 밀리는 쪽은 덜 젖혀진 채 발끝에서 먼지를 끌며 딸려간다
      // → 끝나면 진 쪽이 YANK 동안 앞으로 고꾸라지며 끌려가 첨벙, 이긴 쪽은 뒤로 벌렁 젖혔다가 줄을 쥔 채 폴짝.
      const rd = game.done ? Math.max(0, t - (end - 40)) : -1; // 결과 뒤 흐른 시간(결과는 늘 end − 40 에 난다)
      const E = game.done ? easeOut(span(rd, 0, YANK)) : 0;
      const splash = rd >= YANK ? rd - YANK : -1; // 진흙에 빠진 뒤 흐른 시간
      // 줄 위치: 내가 더 많이 당기면 왼쪽(내 쪽)으로. 끝나면 진 쪽이 진흙탕에 빠진다.
      const live = Math.max(-45, Math.min(45, (taps - opp) * 3));
      const cx = (180 - live) * (1 - E) + (won ? 140 : lost ? 220 : 180) * E;

      // 진흙탕 + 중앙선
      if (!drawPic(g, 'tug/mud', 180, 488, 150, 49)) {
        ellipse(g, 180, 488, 60, 20, '#8a5a35', 4);
        ellipse(g, 170, 484, 34, 8, '#a5703f', 0);
      }
      line(g, 180, 514, 180, 600, 5, PAL.white);

      const td = t - lastTap;
      const pulse = !game.done && td >= 0 && td < PULSE ? 1 - easeOut(td / PULSE) : 0;
      // 상대의 당김 박자: 실시간 신호가 있으면 탭 수가 바뀐 순간부터, 없으면 흉내 내는 페이스의 한 번 한 번
      let od = 9999;
      if (oppLive !== null) {
        if (oppSeen !== null && oppLive !== oppSeen) oppAt = t;
        oppSeen = oppLive;
        od = t - oppAt;
      } else {
        const u = Math.max(0, Math.min(1, (t - 350 / speed) / (end - 350 / speed)));
        if (u > 0 && u < 1) od = (((target * 0.9 * u) % 1) * (end - 350 / speed)) / (target * 0.9);
      }
      const oPulse = !game.done && od >= 0 && od < PULSE ? 1 - easeOut(od / PULSE) : 0;
      const S = 1.35;
      const myInMud = lost && splash >= 0;
      const opInMud = won && splash >= 0;
      const myJoy = joyHop(won ? rd - YANK - 260 : -1, 12);
      const opJoy = joyHop(lost ? rd - YANK - 260 : -1, 12);
      const myX = (86 - live) * (1 - E) + (lost ? 126 : 86) * E - Math.round(pulse * 3);
      const opX = (274 - live) * (1 - E) + (won ? 234 : 274) * E + Math.round(oPulse * 3);
      // 몸 기울기 (발 기준 회전) — 손 위치도 같이 돌려서 줄이 실제 손에 걸리게 한다
      // 당기기 그림(pull, 선택 자세)은 이미 다리를 벌리고 버틴 자세라 조금만 기울인다(많이 기울이면 앞발이 땅에서 뜬다). 없는 캐릭터는 예전 그대로 grab + 기울임.
      const myK = 1; // 늘 짧은 팔 grab 그대로(길게 뻗은 당기기 그림은 안 쓴다) — 몸 기울임과 박자로 당김을 판다
      const opK = 1;
      const back = 0.25 * Math.sin(Math.PI * span(rd, 0, YANK + 220)); // 이긴 쪽: 줄이 확 풀리며 뒤로 벌렁 → 돌아옴
      const myLive = (-0.3 - pulse * 0.1 + 0.12 * Math.max(0, -live / 45)) * myK;
      const opLive = (0.26 + oPulse * 0.1 - 0.12 * Math.max(0, live / 45)) * opK;
      const myLean = !game.done ? myLive : won ? myLive * (1 - E) + -0.12 * E - back : myLive * (1 - E) + 0.3 * E;
      const opLean = !game.done ? opLive : lost ? opLive * (1 - E) + 0.12 * E + back : opLive * (1 - E) - 0.3 * E;
      // 줄을 쥔 동안은 서로 마주 본 옆모습 grab — 뻗은 앞발이 줄을 쥔다. 끌려가는 동안은 쥔 채 울상, 진흙에 빠지면 앞모습 어질.
      const myOpts = { color: PAL.me, mood: won ? 'happy' : lost ? 'ouch' : 'focus', look: 1, squash: pulse * 0.08 + myJoy.squash + (myInMud ? wobble(splash, 300, 0.18) : 0), pose: myInMud ? undefined : lost ? 'grabSad' : won ? 'grabHappy' : 'grab' };
      const opOpts = { color: PAL.opp, mood: won ? 'ouch' : lost ? 'happy' : 'focus', flip: true, look: 1, squash: oPulse * 0.08 + opJoy.squash + (opInMud ? wobble(splash, 300, 0.18) : 0), pose: opInMud ? undefined : won ? 'grabSad' : lost ? 'grabHappy' : 'grab' };
      const handAt = (x, lean, inMud, opts, up) => {
        // 쥔 점 handOf(캐릭터 그림마다 잰 앞발)를 발을 중심으로 lean 만큼 회전
        const fy = (inMud ? 498 : 488) - up;
        // 진흙에 빠진 쪽(앞모습 어질)은 줄을 놓쳤다 — 줄 끝은 그 앞 진흙 위에 떨어져 있다(옛 어림 손 위치에 매달리지 않게)
        if (inMud) return [x + (opts.flip ? -30 : 30), fy - 4];
        const { x: hx, y: hy } = handOf(0, 0, S, opts);
        return [x + hx * Math.cos(lean) - hy * Math.sin(lean), fy + hx * Math.sin(lean) + hy * Math.cos(lean)];
      };
      const [mhx, mhy] = handAt(myX, myLean, myInMud, myOpts, myJoy.up);
      const [ohx, ohy] = handAt(opX, opLean, opInMud, opOpts, opJoy.up);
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

      const drawBean = (x, lean, opts, inMud, up) => {
        g.save();
        g.translate(x, (inMud ? 498 : 488) - up);
        g.rotate(lean);
        bean(g, 0, 0, S, opts);
        gripPaw(g, 0, 0, S, opts); // 줄(몸보다 먼저 그림) 위에 앞발을 한 번 더 — 줄이 주먹 속으로 들어간다
        g.restore();
        if (inMud) {
          if (!drawPic(g, 'tug/mud', x, 500, 112, 37)) ellipse(g, x, 500, 44, 11, '#8a5a35', 3);
          chips(g, x, 494, splash, { n: 7, power: 64, fall: 56, color: '#8a5a35', w: 8, h: 6 }); // 첨벙 — 튀는 진흙
          for (let i = 0; i < 5; i++) pxDisc(g, x - 40 + i * 20, 470 - ((i * 37) % 30) - Math.abs(Math.sin(t / 120 + i)) * 10, 6, '#8a5a35');
        }
      };
      drawBean(myX, myLean, myOpts, myInMud, myJoy.up); // 나
      drawBean(opX, opLean, opOpts, opInMud, opJoy.up); // 상대
      // 발밑 먼지: 당길 때마다 버틴 앞발에서 · 밀리는 쪽은 끌려가며 계속 · 끝나는 순간 진 쪽 발끝에서 길게 · 기쁨 폴짝 착지
      if (!game.done) {
        dustPuff(g, myX + 24, 488, td, { n: 2, dur: 220, spread: 14, rise: 8, size: 3, dir: 1 });
        dustPuff(g, opX - 24, 488, od, { n: 2, dur: 220, spread: 14, rise: 8, size: 3, dir: -1 });
        if (live < -6) dustPuff(g, myX + 26, 488, t % 300, { n: 3, dur: 300, spread: 20, rise: 10, size: 3, dir: -1 });
        if (live > 6) dustPuff(g, opX - 26, 488, t % 300, { n: 3, dur: 300, spread: 20, rise: 10, size: 3, dir: 1 });
      } else if (rd < YANK + 200) dustPuff(g, lost ? myX + 10 : opX - 10, 488, rd, { n: 5, dur: YANK + 200, spread: 40, dir: lost ? -1 : 1 });
      if (myJoy.land >= 0) dustPuff(g, myX, 488, myJoy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      if (opJoy.land >= 0) dustPuff(g, opX, 488, opJoy.land, { n: 2, spread: 16, size: 2, dur: 160 });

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
        label(g, String(taps), 180, 228 - (td >= 0 && td < 70 ? 6 : 0), 84 + (td >= 0 && td < 70 ? 10 : 0), reachedAt !== null ? PAL.green : PAL.yellow);
        label(g, reachedAt !== null ? '성공! 더 당겨!' : '연타!', 180, 300, 28, PAL.white);
      }
    };
    return game;
  },
};
