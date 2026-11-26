import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, box, burst, circle, clouds, drawPic, ellipse, ground, handOf, label, line, poly, sky, star, pixelLayer, pxGauge, pxIcon, burstLabel } from './art.js';

// 그네 밀기: 아기 병아리가 탄 그네를 뒤에서 민다.
// 그네가 내 쪽 끝에서 멈칫했다가 막 떠나갈 때 밀면 높아지고, 나한테 오는 중에 밀면 그네를 막아서 낮아진다.
// 손이 닿지 않는 먼 쪽에서 누르면 헛손질(효과 없음). 제한 시간 안에 깃발 높이까지 올리면 성공.
// 공명 — 작은 힘을 맞는 박자에 모아야 커진다. 마구 누르면 오는 그네를 막는 손이 섞여 서로 상쇄된다.
// 점수 = 깃발에 닿기까지 걸린 시간(빠를수록 좋음). 밀 때마다 sendLive({ a }) → 상대 화면에 내 그네 높이.

const PIV = { x: 200, y: 222 }; // 그네 걸이(가로대) 위치
const ROPE = 236; // 줄 길이
const TMAX = 0.62; // 높이 1(깃발)일 때 줄 각도(rad, 약 35도)
const FEET = 566; // 잔디 위 발 높이
const S = 1.25;
const GOAL = 1;
const A0 = 0.3;
const K = 0.27; // 딱 맞게 한 번 밀 때 늘어나는 높이
const REACH = 1.3; // 손이 닿는 위상 범위 (내 쪽 끝 = 0)
// 가장 잘 밀리는 위상: 끝(0)을 살짝 지난 때. 폰 화면·터치 지연(보통 50~150ms ≈ 0.3~0.9rad)만큼 늦게 눌려도 손해 덜 보게 늦은 쪽으로 넓게.
const PEAK = 0.3;
const SPREAD = 0.95;

const TAU = Math.PI * 2;
const wrap = (a) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};

// 위상 ψ(내 쪽 끝 = 0, 음수 = 나한테 오는 중, 양수 = 떠나가는 중)에서 한 번 밀었을 때의 효과(K 배수)
function pushEffect(psi) {
  if (Math.abs(psi) > REACH) return { kind: 'miss', gain: 0 };
  if (psi < -0.45) return { kind: 'block', gain: -1.0 };
  const gain = Math.max(0, 1 - ((psi - PEAK) / SPREAD) ** 2);
  return { kind: gain > 0.5 ? 'good' : 'weak', gain };
}

export default {
  id: 'swing',
  name: '그네 밀기',
  verb: '밀어라!',
  hint: '그네가 내 앞에서 멈칫할 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'seat', 'chick', 'flag'],
  format: (score) => `${(-score / 1000).toFixed(1)}초 만에`,
  create({ rng, speed, fx, sendLive }) {
    const period = (1000 + rng() * 240) / speed;
    const omega = TAU / period;
    const phase0 = rng() * TAU;
    const cool = 200 / speed; // 한 번 밀면 손이 그네에서 떨어질 때까지 다시 못 민다
    const decay = 1 / (40000 / speed); // 공기 저항으로 서서히 줄어듦
    let amp = A0;
    let last = 0;
    let lastPush = -9999;
    let pushKind = null; // 마지막 누름 결과 (그림용)
    let pushAt = -9999;
    let reachedAt = null;
    let oppA = null;
    const game = makeGame();

    const phi = (t) => phase0 + omega * t;
    // 줄 각도 (음수 = 내 쪽(왼쪽))
    const angle = (t, a = amp) => -a * TMAX * Math.cos(phi(t));
    const seatAt = (th) => ({ x: PIV.x + ROPE * Math.sin(th), y: PIV.y + ROPE * Math.cos(th) });

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      if (game.done) return;
      pushAt = t;
      if (t - lastPush < cool) { pushKind = 'miss'; return; }
      const eff = pushEffect(wrap(phi(t)));
      pushKind = eff.kind;
      if (eff.kind === 'miss') { fx.sfx('whoosh'); return; }
      lastPush = t;
      amp = Math.max(0.05, Math.min(1.35, amp + K * eff.gain));
      sendLive?.({ a: Math.round(amp * 100) / 100 });
      if (eff.kind === 'block') {
        fx.sfx('hit');
        fx.shake(5, 120);
      } else {
        fx.sfx(eff.kind === 'good' ? 'jump' : 'tap');
        const s = seatAt(angle(t));
        fx.burst(s.x, s.y, PAL.yellow, eff.kind === 'good' ? 10 : 4, 0.8);
      }
    };
    game.update = (t) => {
      const dt = t - last;
      last = t;
      if (game.done || dt <= 0) return;
      amp *= Math.exp(-decay * dt);
      // 앞쪽 끝(깃발 쪽)에 닿는 순간 높이가 목표 이상이면 성공
      const prev = wrap(phi(t - dt));
      const now = wrap(phi(t));
      const passedFront = prev > 0 && now < 0; // π를 지나 -π로 넘어감 = 앞쪽 끝
      if (passedFront && amp >= GOAL) {
        reachedAt = t;
        fx.sfx('ding');
        const s = seatAt(angle(t));
        fx.confetti(s.x, s.y, 22);
        sendLive?.({ a: Math.round(amp * 100) / 100, done: true });
        game.finish(true, -Math.round(t), `${(t / 1000).toFixed(1)}초 만에 깃발!`);
        return;
      }
      if (t >= 6500 / speed - 30) game.finish(false, 0, `조금 더! (${Math.round((amp / GOAL) * 100)}%)`);
    };
    game.onLive = (data) => {
      if (typeof data?.a === 'number') oppA = data.a;
    };
    // 봇: 그네가 한 번 오가는 걸 보고(첫 반응) 박자를 잡은 뒤, 내 쪽 끝 무렵에 민다. 사람처럼 ±60ms 흔들림.
    game.bot = ({ gauss, random }) => {
      const first = Math.max(250, gauss(450, 120)) / speed;
      const bias = phoneLag(gauss); // 화면·터치 지연만큼 늦게 민다
      const ends = [];
      // 내 쪽 끝(ψ = 0) 시각들
      let k = Math.ceil((first * omega + phase0) / TAU - 1e-9);
      for (let i = 0; i < 12; i++, k++) {
        const at = (k * TAU - phase0) / omega;
        if (at < first) continue;
        if (random() < 0.06) continue; // 가끔 한 박자 놓침
        ends.push(at + (bias + gauss(0, 62)) / Math.sqrt(speed));
      }
      return (t) => ends.some((at) => t >= at && t < at + 60);
    };

    function frame(g) {
      // 옆에서 본 A자 그네 틀 (다리는 그네 뒤) — 움직이지 않으니 도트 층에 한 번 굽는다
      pixelLayer(g, frameVec, { box: { x: PIV.x - 110, y: PIV.y - 24, w: 220, h: FEET - PIV.y + 26 }, cache: 'swing-frame' });
    }
    function frameVec(g) {
      const legs = [[PIV.x - 26, PIV.y - 6, PIV.x - 96, FEET - 4], [PIV.x + 26, PIV.y - 6, PIV.x + 96, FEET - 4]];
      for (const [x1, y1, x2, y2] of legs) {
        line(g, x1, y1, x2, y2, 16, INK);
        line(g, x1, y1, x2, y2, 9, PAL.wood);
      }
      box(g, PIV.x - 40, PIV.y - 18, 80, 22, 8, PAL.woodDark, 4);
      circle(g, PIV.x, PIV.y, 6, PAL.stone, 3);
    }
    function chick(g, x, y, th, mood) {
      // 그네 판 위에 앉은 병아리 (줄 각도만큼 같이 기운다)
      if (drawPic(g, 'swing/chick', x, y - 2, 44, 44, { anchor: 'bottom', rot: th * 0.6 })) return;
      g.save();
      g.translate(x, y - 2);
      g.rotate(th * 0.6);
      ellipse(g, 0, -18, 18, 17, PAL.yellow, 3);
      poly(g, [[15, -22], [25, -18], [15, -14]], PAL.orange, 2);
      circle(g, 7, -24, 2.6, INK, 0);
      if (mood === 'wee') line(g, -12, -30, -20, -38, 3);
      g.restore();
    }
    game.draw = (g, t) => {
      if (!drawPic(g, 'swing/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#9fdcff', '#eefaff');
        clouds(g, t, 120, 0.85);
        ellipse(g, 40, 548, 120, 46, '#9edc7c', 0);
        ellipse(g, 330, 548, 130, 52, '#8ed36c', 0);
        ground(g, 548, PAL.grass, PAL.grassDark);
      }
      const th = angle(t);
      const seat = seatAt(th);

      // 깃발: 앞쪽(오른쪽) 끝이 높이 1일 때 그네 판 높이
      const goalSeat = seatAt(GOAL * TMAX);
      const fx0 = 338;
      line(g, fx0, FEET - 2, fx0, goalSeat.y - 40, 7, INK);
      line(g, fx0, FEET - 2, fx0, goalSeat.y - 40, 3, PAL.white);
      if (!drawPic(g, 'swing/flag', fx0 - 12, goalSeat.y - 24, 46, 46)) {
        poly(g, [[fx0, goalSeat.y - 40], [fx0 - 34, goalSeat.y - 28], [fx0, goalSeat.y - 16]], PAL.red, 3);
      }
      // 목표 높이 점선
      g.save();
      g.setLineDash?.([6, 8]);
      line(g, 238, goalSeat.y, fx0 - 6, goalSeat.y, 3, 'rgba(255,90,95,0.85)');
      g.restore();

      frame(g);

      // 미는 사람(나): 그네 뒤쪽 끝 바로 뒤에 선다. 그네가 높아질수록 한 발씩 물러선다.
      const backX = seatAt(-amp * TMAX).x;
      const me = Math.max(52, Math.min(120, backX - 50));
      const pushing = t - pushAt < 170 && (pushKind === 'good' || pushKind === 'weak' || pushKind === 'block');
      const won = game.done && game.result.success;
      const mood = game.done ? (won ? 'happy' : 'sad') : pushKind === 'block' && t - pushAt < 400 ? 'ouch' : pushing ? 'surprised' : 'focus';
      // 밀 때는 두 팔을 번쩍(reach) — 그네 판이 머리 높이로 지나가서 두 손이 판 뒤에 닿는다. 깃발에 닿으면 만세
      bean(g, me, FEET, S, { color: PAL.me, mood, look: 1, squash: pushing ? 0.1 : 0, pose: pushing ? 'reach' : won ? 'cheer' : undefined });

      // 줄 + 그네 판 + 병아리
      const perp = { x: Math.cos(th), y: -Math.sin(th) };
      const ends = [-1, 1].map((d) => ({ x: seat.x + perp.x * d * 26, y: seat.y + perp.y * d * 26 }));
      // 줄: 정확한 각도가 중요하니 그리는 코드는 그대로 두고 도트 층으로
      pixelLayer(g, (p) => {
        for (const e of ends) {
          line(p, PIV.x, PIV.y, e.x, e.y, 6, INK);
          line(p, PIV.x, PIV.y, e.x, e.y, 3, '#e8c07a');
        }
      }, { box: { x: 0, y: PIV.y - 8, w: 360, h: ROPE + 50 } });
      chick(g, seat.x, seat.y - 4, th, amp > 0.7 ? 'wee' : '');
      if (!drawPic(g, 'swing/seat', seat.x, seat.y + 4, 66, 22, { rot: -th })) {
        g.save();
        g.translate(seat.x, seat.y);
        g.rotate(-th);
        box(g, -32, -4, 64, 12, 4, PAL.wood, 3);
        g.restore();
      }

      // 누른 결과 한마디
      if (t - pushAt < 420 && !game.done) {
        const txt = { good: '영차!', weak: '살짝', block: '막았다!', miss: '헛손질' }[pushKind];
        const col = { good: PAL.yellow, weak: PAL.white, block: PAL.red, miss: PAL.gray }[pushKind];
        if (txt) label(g, txt, me + 6, FEET - 128 - (t - pushAt) * 0.05, 24, col);
      }

      // 위: 높이 게이지 (깃발 = 끝)
      const p = Math.min(1, amp / GOAL);
      pxGauge(g, 30, 86, 300, 34, p, { color: p >= 1 ? 'mint' : 'peach' });
      label(g, '높이', 64, 103, 18, PAL.white);
      // 상대 그네 높이 (실시간)
      if (oppA !== null) {
        const q = Math.min(1, oppA / GOAL);
        pxGauge(g, 30, 126, 300, 14, q, { color: 'sky' });
        label(g, '상대', 300, 150, 15, PAL.opp);
      }

      if (won) {
        burstLabel(g, '깃발\n닿았다!', 180, 200, { size: 30, minSize: 24, spikes: 12, minR: 70, maxR: 112, cache: 'swing-burst' });
        pxIcon(g, 'star', seat.x - 30, seat.y - 60, 3);
      } else if (game.done) {
        label(g, '조금 모자라…', 180, 200, 30, PAL.white);
      }
    };
    return game;
  },
};
