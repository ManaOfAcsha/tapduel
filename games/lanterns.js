import { makeGame, hitRect, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic , wobble, hop, popScale, easeOut, dustPuff, sparkles, burstLabel } from './art.js';

// 등불 넷 중 둘(속도 1.15부터 셋, 1.45부터 넷 전부)이 하나씩 천천히 켜졌다 꺼진다(순서는 판마다 다름).
// 켜진 등불 위에는 몇 번째인지 큰 숫자(1·2·3)가 같이 뜬다 — "1"이 뜬 자리를 기억하면 된다.
// 다 꺼지면 "가장 먼저" 켜졌던 등불을 직접 누른다 — 한 번에 결정(다른 등불·빈 곳 = 실패). 누른 등불로 반딧불이 날아간다.
// 켜지는 동안(보여 주기) 탭 = 반칙. 정답 위치는 네 칸에 고르게 퍼진다. 점수 = 고르기까지 걸린 시간.
const FLOOR = 566; // 돌길
const BEAM_Y = 186; // 등불을 매단 나무 막대
const LX = [60, 140, 220, 300];
const LY = [292, 316, 300, 322]; // 등불 가운데 (줄 길이가 조금씩 다르다)
const L_W = 76;
const ME_X = 180;
const ME_S = 1.4;
// 누르는 칸: 등불 하나 = 가로 80(이웃과 붙음) × 세로 약 220 (막대 바로 아래 ~ 등불 밑 한참 아래) — 줄·등불 아래 빈 곳을 눌러도 그 등불
const HIT = LX.map((x, i) => ({ x0: x - 40, x1: x + 40, y0: BEAM_Y, y1: LY[i] + 100 }));

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'lanterns',
  name: '첫 번째 등불',
  verb: '처음꺼!',
  hint: '맨 처음 켜진 등불을 기억했다 눌러!',
  input: 'point', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6400,
  pointer: true,
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  assets: ['bg', 'lantern', 'lit'],
  create({ rng, speed, fx, sendLive }) {
    const n = speed >= 1.45 ? 4 : speed >= 1.15 ? 3 : 2;
    const pool = [0, 1, 2, 3];
    const order = [];
    while (order.length < n) order.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const answer = order[0];

    const L0 = 600 / speed;
    const ON = 640 / speed; // 켜져 있는 시간 (예전 430 — 너무 휙 지나갔다)
    const STEP = 820 / speed;
    const SC0 = L0 + n * STEP + 300 / speed; // 고르기 시작
    const END = SC0 + 2800 / speed;
    const litAt = (t) => {
      if (t < L0) return -1;
      const i = Math.floor((t - L0) / STEP);
      if (i >= n || t - L0 - i * STEP >= ON) return -1;
      return order[i];
    };

    let pickAt = null;
    let pickSlot = -1;
    let foul = false;
    let oppPicked = false;
    let lightSeen = 0;
    let goSeen = false;
    const game = makeGame();

    game.press = (t, pos) => {
      if (game.done) return;
      pickAt = t;
      if (t < SC0) {
        foul = true;
        fx.shake(5, 200);
        return game.finish(false, 0, '켜지는 동안엔 기다려!');
      }
      pickSlot = hitRect(tapPos(pos), HIT);
      sendLive?.({ picked: 1 });
      if (pickSlot === answer) {
        fx.sfx('ding');
        fx.burst(LX[answer], LY[answer], PAL.yellow, 18);
        const ms = Math.round(t - SC0);
        game.finish(true, -ms, ms < 700 / speed ? '첫 등불, 바로!' : '첫 등불 찾았다!');
      } else if (pickSlot < 0) {
        fx.shake(4, 200);
        game.finish(false, 0, '등불을 눌러야지!');
      } else {
        fx.shake(4, 200);
        game.finish(false, 0, order.indexOf(pickSlot) > 0 ? `그건 ${order.indexOf(pickSlot) + 1}번째!` : '안 켜진 등불이다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (lightSeen < n && t >= L0 + lightSeen * STEP) {
        lightSeen++;
        fx.sfx('blip');
      }
      if (t >= SC0 && !goSeen) { goSeen = true; fx.sfx('tick'); }
      if (t >= END) game.finish(false, 0, '못 골랐다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 가끔 첫 번째를 두 번째와 헷갈리거나(빠르고 많을수록), 잊어서 짐작으로 고른다.
      let target = answer;
      const r = random();
      const mix = (n === 2 ? 0.07 : 0.06) * speed * speed;
      if (r < mix) target = order[1];
      else if (r < mix * 1.4) target = Math.floor(random() * 4);
      const at = SC0 + reactMs(gauss, 520, 120);
      const p = aimAt({ x: LX[target], y: LY[target] }, gauss, 10);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    // ---------- 그리기 ----------
    function background(g) {
      if (drawPic(g, 'lanterns/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      const gr = g.createLinearGradient(0, 0, 0, FLOOR);
      gr.addColorStop(0, '#1d1b45');
      gr.addColorStop(1, '#3d4a7a');
      g.fillStyle = gr;
      g.fillRect(0, 0, 360, 640);
      for (let i = 0; i < 30; i++) circle(g, (i * 97) % 360, 70 + ((i * 53) % 120), 1.5, PAL.white, 0);
      box(g, -10, FLOOR - 10, 380, 100, 0, '#3f6b48', 0);
      box(g, -10, FLOOR, 380, 100, 0, PAL.stoneDark, 0);
    }

    function lantern(g, i, glow, pk = 1) {
      const x = LX[i];
      const y = LY[i];
      if (pk !== 1) { // 켜지는·고른 순간 통 부풀었다 돌아온다(그리기 전용, 줄 끝을 축으로)
        g.save();
        g.translate(x, y - L_W * 0.55);
        g.scale(pk, pk);
        g.translate(-x, -(y - L_W * 0.55));
        lantern(g, i, glow);
        g.restore();
        return;
      }
      line(g, x, BEAM_Y, x, y - L_W * 0.55, 3, INK);
      if (glow > 0) {
        g.save();
        g.globalAlpha = 0.35 * glow;
        circle(g, x, y, 56, PAL.yellow, 0);
        g.restore();
      }
      if (fit(g, glow > 0.5 ? 'lanterns/lit' : 'lanterns/lantern', x, y, L_W, {})) return;
      ellipse(g, x, y, L_W / 2, L_W * 0.42, glow > 0.5 ? '#ffcf5a' : '#e8e2d4');
      for (const dx of [-14, 0, 14]) line(g, x + dx, y - L_W * 0.38, x + dx * 1.1, y + L_W * 0.38, 2, 'rgba(43,35,64,0.35)');
      box(g, x - 12, y - L_W * 0.5, 24, 8, 3, PAL.woodDark, 3);
      box(g, x - 12, y + L_W * 0.42 - 2, 24, 8, 3, PAL.woodDark, 3);
    }

    function firefly(g, x, y, t) {
      g.save();
      g.globalAlpha = 0.5;
      circle(g, x, y, 14 + Math.sin(t / 80) * 3, PAL.yellow, 0);
      g.restore();
      circle(g, x, y, 6, '#fff9b0', 2);
      ellipse(g, x - 7, y - 5, 5, 3, 'rgba(255,255,255,0.8)', 1);
      ellipse(g, x + 7, y - 5, 5, 3, 'rgba(255,255,255,0.8)', 1);
    }

    game.draw = (g, t) => {
      background(g);
      const tt = pickAt ?? t;
      // 나무 막대
      if (!pic('lanterns/bg')) {
        box(g, -10, BEAM_Y - 8, 380, 16, 6, PAL.woodDark);
      }

      const on = litAt(tt);
      for (let i = 0; i < 4; i++) {
        let glow = 0;
        if (i === on) {
          const k = order.indexOf(i);
          const u = (tt - L0 - k * STEP) / ON;
          glow = Math.min(1, u * 6, (1 - u) * 6);
        }
        if (game.done && game.result.success && i === answer) glow = 1;
        // 켜지는 순간(보여 주는 등불만 — 원래 보이는 정보) · 고른 순간(고른 등불만) 통 부푼다. 고르는 동안엔 네 등불 모두 똑같이 가만히(답을 흘리지 않게).
        const ld = i === on ? tt - L0 - order.indexOf(i) * STEP : game.done && i === pickSlot ? t - pickAt - 200 : -1;
        const pk = ld >= 0 && ld < 200 ? 1 + 0.12 * Math.sin((ld / 200) * Math.PI) : 1;
        lantern(g, i, glow, pk);
        // 켜진 등불 위에 몇 번째인지 큰 숫자 (1번째는 노랑으로 더 크게 — 이걸 기억해야 한다)
        if (i === on && !game.done) {
          const k = order.indexOf(i);
          label(g, `${k + 1}`, LX[i], LY[i] - 72 - hop(ld, 180, 8), k === 0 ? 40 : 30, k === 0 ? PAL.yellow : PAL.white);
        }
      }

      // 고를 때: 네 등불 모두 누를 수 있다는 옅은 고리. 고른 뒤: 반딧불이 내 손에서 고른 등불로 날아간다.
      const scanning = tt >= SC0;
      let fx0 = null;
      if (scanning && !game.done) {
        const k = Math.min(1, (t - SC0) / 160);
        g.save();
        g.globalAlpha = 0.45 * k;
        g.lineWidth = 3;
        g.strokeStyle = PAL.white;
        g.setLineDash?.([7, 6]);
        for (let i = 0; i < 4; i++) {
          g.beginPath();
          g.arc(LX[i], LY[i], L_W * 0.62, 0, Math.PI * 2);
          g.stroke();
        }
        g.restore();
        firefly(g, ME_X + 64 + Math.sin(t / 300) * 10, FLOOR - 176 + Math.sin(t / 170) * 6, t);
      } else if (game.done && pickSlot >= 0) {
        const u = easeOut(Math.min(1, (t - pickAt) / 260)); // 반딧불: 휙 날아가 스르륵 닿는다
        const x = ME_X + 64 + (LX[pickSlot] - ME_X - 64) * u;
        const y = FLOOR - 176 + (LY[pickSlot] + 46 - (FLOOR - 176)) * u - Math.sin(u * Math.PI) * 30 + Math.sin(t / 110) * 3;
        fx0 = { x, y };
        g.save();
        g.globalAlpha = 0.7;
        g.lineWidth = 4;
        g.strokeStyle = game.result.success ? PAL.yellow : PAL.red;
        g.beginPath();
        g.arc(LX[pickSlot], LY[pickSlot], L_W * 0.62 * popScale(t - pickAt - 200, 160), 0, Math.PI * 2);
        g.stroke();
        g.restore();
        firefly(g, x, y, t);
      }

      // 나: 돌길 위에서 등불을 올려다본다
      let mood = 'focus';
      let pose;
      if (game.done) {
        mood = game.result.success ? 'happy' : 'sad';
        if (game.result.success) pose = 'cheer';
      } else if (on >= 0) mood = 'surprised';
      else if (scanning) pose = 'reach';
      const look = fx0 ? (fx0.x - ME_X) / 140 : on >= 0 ? (LX[on] - ME_X) / 140 : 0;
      // 틀린 등불을 고른 순간엔 두 팔로 가리키고(0.6초), 그 뒤엔 팔을 내려 울상이 보이게
      if (game.done && pickSlot >= 0 && !game.result.success && t - pickAt < 220) pose = 'reach'; // 폴짝 뛰는 동안만 — 착지하면 바로 울상(늦게 바뀌면 틀린 줄 모른다)
      // 흐름(그리기 전용): 고르는 순간 폴짝(몸 늘임) → 착지 출렁·먼지. "눌러!" 신호엔 살짝 들썩.
      const pd = pickAt !== null ? t - pickAt : -1;
      const up = hop(pd, 220, 12) + (pickAt === null ? hop(tt - SC0, 180, 6) : 0);
      const sq = pd < 0 ? 0 : pd < 220 ? -0.08 * Math.sin((pd / 220) * Math.PI) : wobble(pd - 220, 220, 0.12);
      dustPuff(g, ME_X, FLOOR + 2, pd - 220, { n: 3, size: 3, spread: 24, dur: 300 });
      bean(g, ME_X, FLOOR - up, ME_S, { color: PAL.me, mood, look, pose, squash: sq, flip: look < -0.2 });

      // 글씨
      if (!game.done) {
        const head = tt < L0 ? '1번 등불을 기억해!' : tt < SC0 ? `${Math.min(n, Math.floor((tt - L0) / STEP) + 1)}번째…` : '1번 등불을 눌러!';
        label(g, head, 180, 120, 26, scanning ? PAL.orange : PAL.yellow);
      } else if (foul) {
        label(g, '반칙!', 180, 120, 40, PAL.red);
      } else {
        // 답 공개: 켜진 순서 번호
        // 순서 번호가 하나씩 통통 뜬다(0.09초 간격)
        const rd = t - (pickAt ?? END);
        order.forEach((i, k) => { if (rd >= k * 90) label(g, `${k + 1}`, LX[i], LY[i] + 64 - hop(rd - k * 90, 180, 8), 22, k === 0 ? PAL.yellow : PAL.white); });
        if (!game.result.success) {
          if (pickSlot >= 0 && rd >= 200) label(g, '✗', LX[pickSlot], LY[pickSlot] - hop(rd - 200, 180, 6), 40, PAL.red);
          burst(g, LX[answer], LY[answer] - 46, 10, PAL.yellow, 8, 2);
        } else {
          burstLabel(g, '', LX[answer], LY[answer] - 50, { r: 18, pop: rd - 200, fill: PAL.yellow, spikes: 10, layer: false });
          sparkles(g, LX[answer], LY[answer], rd - 200, { n: 2, r: 40 });
        }
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
