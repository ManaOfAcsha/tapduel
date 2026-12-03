import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, pic, box, charIdOf, circle, clouds, drawPic, ellipse, ground, label, line, poly, sky, pixelLayer, pxFrame, pxGauge, pxIcon, burstLabel, handOf, dustPuff, speedLines, joyHop, wobble, span, easeOut, easeInOut } from './art.js';

// 그네 밀기: 아기 병아리가 탄 그네를 뒤에서 민다.
// 그네가 내 쪽 끝에서 멈칫했다가 막 떠나갈 때 밀면 높아지고, 나한테 오는 중에 밀면 그네를 막아서 낮아진다.
// 손이 닿지 않는 먼 쪽에서 누르면 헛손질(효과 없음). 제한 시간 안에 깃발 높이까지 올리면 성공.
// 공명 — 작은 힘을 맞는 박자에 모아야 커진다. 마구 누르면 오는 그네를 막는 손이 섞여 서로 상쇄된다.
// 점수 = 깃발에 닿기까지 걸린 시간(빠를수록 좋음). 밀 때마다 sendLive({ a }) → 상대 화면에 내 그네 높이.

// 그림 배치(판정과 무관): 옆에서 본 그네. 줄을 길게 내려 그네 판이 미는 사람 앞발 높이로 지나가게 한다.
const PIV = { x: 210, y: 178 }; // 그네 걸이(가로대) 위치
const ROPE = 354; // 줄 길이
const TMAX = 0.33; // 높이 1(깃발)일 때 줄 각도(rad, 약 19도)
const FEET = 566; // 잔디 위 발 높이
const S = 1.15;
const PUSH = 280; // 한 번 미는 동작 길이(ms, 그리기 전용): 70 동안 몸째 달려들어 닿고 → 천천히 제자리
const GOAL = 1;
const A0 = 0.3;
const K = 0.27; // 딱 맞게 한 번 밀 때 늘어나는 높이
const REACH = 1.3; // 손이 닿는 위상 범위 (내 쪽 끝 = 0)
// 가장 잘 밀리는 위상: 끝(0)을 살짝 지난 때. 폰 화면·터치 지연(보통 50~150ms ≈ 0.3~0.9rad)만큼 늦게 눌려도 손해 덜 보게 늦은 쪽으로 넓게.
const PEAK = 0.3;
const SPREAD = 0.95;

// "영차!"(gain > 0.5)가 나오는 위상 구간 = PEAK ± SPREAD·√0.5 (앞쪽은 "막았다" 경계 -0.45 에서 잘림). 그림 안내용 — 판정은 pushEffect 그대로.
const GOOD = [Math.max(-0.45, PEAK - SPREAD * Math.SQRT1_2), PEAK + SPREAD * Math.SQRT1_2];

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
  assets: ['bg', 'chick', 'flag'],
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
      // 옆에서 본 그네 틀(A자 다리 + 가로대 끝) — 움직이지 않으니 도트 층에 한 번 굽는다
      pixelLayer(g, frameVec, { box: { x: PIV.x - 116, y: PIV.y - 24, w: 232, h: FEET - PIV.y + 26 }, cache: 'swing-frame-side' });
    }
    function frameVec(g) {
      const legs = [[PIV.x - 18, PIV.y - 4, PIV.x - 104, FEET - 4], [PIV.x + 18, PIV.y - 4, PIV.x + 104, FEET - 4]];
      for (const [x1, y1, x2, y2] of legs) {
        line(g, x1, y1, x2, y2, 14, INK);
        line(g, x1, y1, x2, y2, 8, PAL.woodDark);
      }
      box(g, PIV.x - 30, PIV.y - 18, 60, 22, 8, PAL.wood, 4);
      circle(g, PIV.x, PIV.y, 6, PAL.stone, 3);
    }
    // 그네가 지나는 길(점선)과 "지금 밀면 되는 곳"(민트 띠). 띠 = 내 쪽 끝 ~ 떠나가기 시작한 구간(판정 gain > 0.5 와 같은 위상).
    function track(g, live) {
      const R2 = ROPE + 18;
      const dot = (th, w, c) => {
        g.fillStyle = c;
        g.fillRect(Math.round((PIV.x + R2 * Math.sin(th) - w / 2) / 2) * 2, Math.round((PIV.y + R2 * Math.cos(th) - w / 2) / 2) * 2, w, w);
      };
      for (let k = -12; k <= 12; k++) dot((k / 12) * GOAL * TMAX, 2, 'rgba(255,255,255,0.75)');
      // 밀 자리: 그네가 내 쪽 끝에서 떠나가기 시작하는 구간 아래 바닥에 발판처럼 깐다(지금 밀면 되는 순간엔 노랗게 켜진다)
      const a = Math.min(amp, 1.2) * TMAX;
      let x0 = PIV.x + ROPE * Math.sin(-a) - 22; // 내 쪽 끝(그네 판 뒤 모서리)
      let x1 = PIV.x + ROPE * Math.sin(-a * Math.cos(GOOD[1])) + 22; // "영차!"가 끝나는 곳(그네 판 앞 모서리)
      x0 = Math.max(4, x0);
      const pad = pxFrame(g, x0, FEET + 6, Math.max(44, x1 - x0), 18, { color: live ? 'butter' : 'mint', depth: 2 });
      // 미는 방향(오른쪽) 화살표 세 개
      g.fillStyle = INK;
      for (let k = -1; k <= 1; k++) {
        const cx = Math.round((pad.cx + k * 12) / 2) * 2;
        const cy = Math.round(pad.cy / 2) * 2;
        g.fillRect(cx - 2, cy - 4, 2, 2);
        g.fillRect(cx, cy - 2, 2, 2);
        g.fillRect(cx + 2, cy, 2, 2);
        g.fillRect(cx, cy + 2, 2, 2);
        g.fillRect(cx - 2, cy + 4, 2, 2);
      }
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
      const psi = wrap(phi(t));
      const won = game.done && game.result.success;
      const live = !game.done && psi >= GOOD[0] && psi <= GOOD[1] && t - lastPush >= cool; // 지금 밀면 "영차!"

      // 깃발: 앞쪽(오른쪽) 끝 — 높이 1일 때 그네가 닿는 자리. 깃이 그네 쪽(왼쪽)을 향한다
      const goalSeat = seatAt(GOAL * TMAX);
      if (!drawPic(g, 'swing/flag', 316, FEET, 60, 78, { anchor: 'bottom', flip: true })) {
        line(g, 352, FEET - 2, 352, goalSeat.y - 60, 5, INK);
        poly(g, [[352, goalSeat.y - 60], [318, goalSeat.y - 48], [352, goalSeat.y - 36]], PAL.red, 3);
      }

      frame(g);
      track(g, live);

      // 미는 사람(나): 그네 뒤쪽 끝 바로 뒤에 옆모습으로 선다. 그네가 높아질수록 한 발씩 물러선다.
      const backX = seatAt(-amp * TMAX).x;
      const me = Math.max(44, Math.min(104, backX - 66));
      // 한 흐름으로(그리기 전용, 팔은 늘 짧은 grab): 그네가 다가오면 살짝 웅크려 뒤로 젖힘(준비) → 탭하면 몸째 달려들어 판에 붙고(숙임 18°·옆으로 늘어남)
      // 판이 순간 눌렸다 튕겨 나감 + 닿은 자리에 몽글 팡 → 발 뒤 먼지를 남기고 제자리. 막으면 뒤로 퉁 밀려 출렁, 헛손질은 앞으로 휘청.
      const since = t - pushAt;
      const hitK = pushKind === 'good' || pushKind === 'weak';
      const pushing = since >= 0 && since < PUSH && hitK;
      const blocked = pushKind === 'block' && since >= 0 && since < 400;
      const missed = pushKind === 'miss' && since >= 0 && since < 260;
      const near = Math.abs(psi) <= REACH; // 손이 닿는 구간 — 두 앞발을 내밀고 기다린다
      const mood = game.done ? (won ? 'happy' : 'sad') : blocked ? 'ouch' : 'focus';
      const ant = !game.done && near && psi < 0 && !pushing && !blocked ? 1 + psi / REACH : 0; // 다가올수록 0 → 1
      const pk = pushing ? (since < 70 ? easeOut(since / 70) : 1 - easeInOut(span(since, 70, PUSH))) : 0;
      const hit0 = seatAt(angle(pushAt)); // 닿은 순간의 그네 판 자리
      const reach = Math.max(6, Math.min(30, hit0.x - 24 - handOf(me, FEET, S, { color: PAL.me, look: 1, pose: 'grab' }).x)); // 앞발이 판 뒤 모서리에 닿을 만큼
      const mk = missed ? Math.sin(Math.PI * (since / 260)) : 0;
      const bk = blocked ? easeOut(span(since, 0, 90)) * (1 - span(since, 90, 400)) : 0;
      const lunge = Math.round(pk * reach + mk * 10 - bk * 10);
      const lean = 0.3 * pk + 0.22 * mk - 0.16 * bk - 0.08 * ant;
      const joy = joyHop(won ? t - reachedAt - 200 : -1, 12);
      const squash = (pushing ? (since < 70 ? 0.12 - 0.18 * (since / 70) : -0.06 * (1 - span(since, 70, PUSH))) : 0) + 0.07 * ant + (blocked ? wobble(since, 300, 0.16) : 0) + joy.squash;
      // 뱀은 옆모습 서기가 길게 기는 그림이고 잡기 자세는 앞모습이라, 둘을 오가면 몸이 통째로 바뀌어 보인다 → 멀 때도 앉은 앞모습
      const far = charIdOf(PAL.me) === 'snake' ? undefined : 'side';
      const pose = game.done ? (won ? 'cheer' : undefined) : blocked ? undefined : pushing || missed || near ? 'grab' : far;
      if (pushing) dustPuff(g, me - 18, FEET, since, { n: 3, dur: PUSH, spread: 22, rise: 10, size: 3, dir: -1 });
      if (joy.land >= 0) dustPuff(g, me, FEET, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, me + lunge, FEET - joy.up, S, { color: PAL.me, mood, look: 1, squash, lean, pose });

      // 줄(옆에서 보면 한 줄) + 그네 판 + 병아리 — 줄 각도 그대로 한 덩어리로 기운다
      pixelLayer(g, (p) => {
        line(p, PIV.x, PIV.y, seat.x, seat.y, 6, INK);
        line(p, PIV.x, PIV.y, seat.x, seat.y, 2, '#e8c07a');
      }, { box: { x: 0, y: PIV.y - 8, w: 360, h: ROPE + 30 } });
      g.save();
      g.translate(seat.x, seat.y);
      g.rotate(-th);
      const dent = (pushing || blocked) && since < 110 ? 0.14 * (1 - since / 110) : 0; // 닿는 순간 판·병아리가 미는 쪽으로 눌린다
      if (dent && pic('swing/chick')) g.translate(-22 * dent * (blocked ? -1 : 1), 0); // 그림 병아리는 밀리기만(찌그러뜨리지 않는다) + 한순간 stretch
      else if (dent) g.transform(1 - dent, 0, 0, 1 + dent * 0.6, -22 * dent * (blocked ? -1 : 1), 0);
      if (!drawPic(g, 'swing/chick', 2, 2, 62, 62, { anchor: 'bottom', stretch: dent * 0.4, peak: dent ? since : -1 })) {
        ellipse(g, 0, -20, 20, 19, PAL.yellow, 3);
        poly(g, [[17, -24], [28, -20], [17, -16]], PAL.orange, 2);
        circle(g, 8, -26, 2.6, INK, 0);
      }
      pixelLayer(g, (p) => {
        box(p, -22, -2, 44, 10, 2, PAL.wood, 3);
        line(p, -16, 1, 16, 1, 2, '#f1c98a');
      }, { box: { x: seat.x - 40, y: seat.y - 30, w: 80, h: 60 } });
      g.restore();
      // 닿은 순간: 닿은 자리에 몽글 팡(영차 = 크게, 살짝 = 작게, 막음 = 빨강) + 그네가 튕겨 나가는 줄
      if ((hitK || pushKind === 'block') && since >= 0 && since < 220) {
        burstLabel(g, '', hit0.x - 22, hit0.y + 4, { r: pushKind === 'good' ? 13 : 10, pop: since, fill: pushKind === 'block' ? PAL.red : pushKind === 'good' ? PAL.yellow : PAL.white, spikes: 8 });
        if (pushKind === 'good' && since >= 60) speedLines(g, seat.x - 26, seat.y - 2, since, { dir: 'right', dur: 220, w: 22, len: 16, n: 2 }); // 판 높이에서, 판이 떨어져 나간 뒤에만(예전엔 얼굴 위로 줄이 그어졌다)
      }
      if (live) {
        // 지금! — 그네 판 뒤(내 쪽)에 반짝 표시
        const bx = Math.round((seat.x - 34) / 2) * 2;
        const by = Math.round((seat.y - 24) / 2) * 2;
        g.fillStyle = '#fff0a8';
        g.fillRect(bx - 6, by, 4, 2);
        g.fillRect(bx - 4, by - 8, 2, 4);
        g.fillRect(bx - 4, by + 6, 2, 4);
      }

      // 누른 결과 한마디
      if (since < 420 && !game.done) {
        const txt = { good: '영차!', weak: '살짝', block: '막았다!', miss: '헛손질' }[pushKind];
        const col = { good: PAL.yellow, weak: PAL.white, block: PAL.red, miss: PAL.gray }[pushKind];
        if (txt) label(g, txt, Math.max(52, me + 6), FEET - 146 - since * 0.05, 24, col);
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
        burstLabel(g, '깃발\n닿았다!', 130, 300, { size: 30, minSize: 24, spikes: 12, minR: 70, maxR: 112, cache: 'swing-burst' });
        pxIcon(g, 'star', seat.x - 30, seat.y - 84, 3);
      } else if (game.done) {
        label(g, '조금 모자라…', 180, 300, 30, PAL.white);
      }
    };
    return game;
  },
};
