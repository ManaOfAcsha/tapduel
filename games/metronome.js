import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, handOf, holdItem, charK, drawTool, toolPoint, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, poly, pxDisc, pxFoot, pxFrame, pxIcon, pxMap, star, HELD_POSES, HELD_MS, doneClock, heldFace, gripPaw, swingTool, burstLabel, tapAng, joyHop, wobble, span, dustPuff, sparkles } from './art.js';

// 나무 메트로놈이 똑·딱 4번 흔들린 뒤 천이 덮인다. 같은 박자로 4번 더 친다(지휘봉 탭).
// 판정(상대 박자): 정확히 4번. 탭 → 탭 간격이 원래 주기 ±TOL 안(하나는 ±SLOP까지 봐줌).
//   마지막 똑 → 1번째 탭은 폰 지연(소리 출력·터치, 보통 50~150ms) 때문에 늦게 찍히므로 LAG_MAX까지 늦은 건 손해 없음.
//   TOL은 주기의 15%(빠를수록 √속도로만 줄고 70ms 아래로는 안 줄어든다).
// 보여 주는 동안(천이 덮이기 전) 탭하면 반칙. 간격이 너무 길어져도 그 자리에서 실패.
const FLOOR = 520; // 방 바닥선
const ME_X = 96;
const ME_S = 1.4;
const MX = 238; // 메트로놈 가운데
const M_W = 150;
const M_H = 236;
const PIVOT = { x: MX, y: FLOOR - 52 }; // 바늘 축
const ARM = 150;
const SWING = 0.42; // 바늘 최대 각도(rad)
const N = 4;
// 지휘봉: 캐릭터 그림과 같은 칸으로 찍은 흰 봉(art/src/metronome-baton.py, 15° 마다 한 장). L = 쥔 점 → 빨간 구슬(칸)
const BATON = { key: 'metronome/baton', L: 29 };
const D15 = Math.PI / 12;

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

// 들은 박(똑) 표시: 밋밋한 보라 원 대신 도트 음표
const NOTE_PAL = { k: INK, p: PAL.purple, h: '#c9bdf0', s: '#5a4d8f' };
const NOTE = [
  '....kkk...',
  '....kpkk..',
  '....kppkk.',
  '....kpkpk.',
  '....kpkkpk',
  '....kpk.kk',
  '....kpk...',
  '.kkkkpk...',
  'kphhppk...',
  'kpppppk...',
  'kppppsk...',
  '.kkkkk....',
];

export default {
  id: 'metronome',
  name: '박자 이어가기',
  verb: '이어가라!',
  hint: '천이 덮이면 같은 박자로 4번',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 7000,
  assets: ['bg', 'metronome', 'cloth', 'baton'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `간격 오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const P = (430 + rng() * 380) / speed; // 한 박 430~810ms — 범위가 넓어야 "아무 박자로 4번"이 안 통한다
    const T0 = 600 / speed; // 첫 똑
    const ticks = [0, 1, 2, 3].map((k) => T0 + k * P);
    const T3 = ticks[3];
    const COVER = T3 + 0.5 * P; // 이때부터 천이 덮여 있다 (= 탭 받기 시작)
    const TOL = Math.max(70, (0.15 * P * speed) / Math.sqrt(speed)); // 간격 하나 허용 (ms)
    const SLOP = 1.4 * TOL; // 한 번은 여기까지 봐준다
    const LAG_MAX = 200; // 첫 탭: 이만큼 늦은 건 폰 지연으로 친다

    const taps = []; // { t, err(부호 있음, 지연 뺀 값), bad(허용 밖) }
    let foulAt = null;
    let failAt = null;
    let endAt = null;
    let tickSeen = 0;
    let oppTaps = 0;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    const fail = (t, note) => {
      failAt = t;
      endAt = t;
      fx.shake(5, 200);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < COVER) {
        foulAt = t;
        return fail(t, '아직 보는 중!');
      }
      if (taps.length >= N) return fail(t, '너무 많이 쳤다!');
      const prev = taps.length ? taps[taps.length - 1].t : T3;
      const raw = t - prev - P;
      const err = taps.length ? raw : raw - Math.max(0, Math.min(LAG_MAX, raw)); // 첫 탭은 늦은 쪽 지연을 빼 준다
      const bad = Math.abs(err) > TOL;
      taps.push({ t, err, bad });
      sendLive?.({ c: taps.length });
      fx.sfx('tap');
      const h = handOf(ME_X, FLOOR, ME_S);
      fx.burst(h.x + 30, h.y - 30, PAL.yellow, 6, 0.5);
      if (err < -SLOP) return fail(t, '너무 빨라졌다!');
      if (taps.filter((x) => x.bad).length > 1) return fail(t, err < 0 ? '점점 빨라졌다!' : '점점 늘어졌다!');
      if (taps.length === N) {
        const sum = taps.reduce((a, b) => a + Math.abs(b.err), 0);
        endAt = t;
        fx.sfx('star');
        game.finish(true, -sum, sum < 0.12 * P ? '메트로놈 같은 손!' : '박자를 이어갔다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (tickSeen < N && t >= ticks[tickSeen]) {
        tickSeen++;
        fx.sfx('tick');
      }
      const prev = taps.length ? taps[taps.length - 1].t : T3;
      const lateBy = taps.length ? SLOP : LAG_MAX + SLOP;
      if (t > prev + P + lateBy) fail(t, taps.length ? '박자가 늘어졌다!' : '안 쳤다!');
    };

    game.bot = ({ gauss }) => {
      // 사람처럼: 들은 박자를 조금 틀리게 기억하고(주기 착각), 칠 때마다 손이 흔들린다.
      // 마지막 똑은 폰 지연만큼 늦게 들리고, 탭도 그만큼 늦게 찍힌다.
      const lag = phoneLag(gauss);
      const myP = P * (1 + gauss(-0.01, 0.03));
      const at = [];
      let prev = T3;
      for (let i = 0; i < N; i++) {
        prev += myP;
        at.push(prev + lag + gauss(0, 40));
      }
      for (let i = 1; i < N; i++) at[i] = Math.max(at[i], at[i - 1] + 60);
      return (t) => at.some((a) => t >= a && t < a + 50);
    };

    game.onLive = (data) => { oppTaps = data.c ?? oppTaps; };

    // ---------- 그리기 ----------
    function background(g) {
      if (drawPic(g, 'metronome/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      box(g, -10, -10, 380, FLOOR + 10, 0, '#f6e6c8', 0);
      for (let x = 0; x < 360; x += 36) line(g, x, 0, x, FLOOR, 2, 'rgba(185,119,63,0.15)');
      box(g, 40, 120, 90, 110, 8, PAL.skyLight);
      line(g, 85, 120, 85, 230, 4);
      box(g, -10, FLOOR, 380, 140, 0, PAL.wood);
      for (let x = 0; x < 360; x += 60) line(g, x, FLOOR + 6, x, 640, 2, PAL.woodDark);
      box(g, -10, FLOOR, 380, 10, 0, PAL.woodDark, 0);
    }

    function body(g) {
      if (fit(g, 'metronome/metronome', MX, FLOOR + 4, M_W, { anchor: 'bottom' })) return;
      poly(g, [[MX - M_W / 2, FLOOR], [MX + M_W / 2, FLOOR], [MX + 24, FLOOR - M_H], [MX - 24, FLOOR - M_H]], PAL.wood);
      poly(g, [[MX - 40, FLOOR - 30], [MX + 40, FLOOR - 30], [MX + 14, FLOOR - M_H + 30], [MX - 14, FLOOR - M_H + 30]], PAL.cream, 3);
      box(g, MX - M_W / 2 - 6, FLOOR - 14, M_W + 12, 16, 4, PAL.woodDark);
    }

    // 흔들리는 바늘·추: 각도가 판정 박자와 정확히 맞아야 해서 도형 그대로 도트 층으로 굽는다
    function arm(g0, a) {
      let out;
      pixelLayer(g0, (g) => { out = armVec(g, a); }, { box: { x: PIVOT.x - ARM - 20, y: PIVOT.y - ARM - 20, w: ARM * 2 + 40, h: ARM + 40 } });
      return out ?? { x: PIVOT.x + Math.sin(a) * ARM, y: PIVOT.y - Math.cos(a) * ARM };
    }
    function armVec(g, a) {
      const tx = PIVOT.x + Math.sin(a) * ARM;
      const ty = PIVOT.y - Math.cos(a) * ARM;
      line(g, PIVOT.x, PIVOT.y, tx, ty, 7, INK);
      line(g, PIVOT.x, PIVOT.y, tx, ty, 3, PAL.stone);
      const wx = PIVOT.x + Math.sin(a) * ARM * 0.62;
      const wy = PIVOT.y - Math.cos(a) * ARM * 0.62;
      g.save();
      g.translate(wx, wy);
      g.rotate(a);
      box(g, -13, -9, 26, 18, 4, PAL.yellow, 3);
      g.restore();
      circle(g, PIVOT.x, PIVOT.y, 7, PAL.yellow, 3);
      return { x: tx, y: ty };
    }

    function cloth(g, k) {
      // k: 0(위에 떠 있음) → 1(덮음)
      const dy = (1 - k) * -260;
      g.save();
      g.globalAlpha = Math.min(1, k * 3);
      if (!fit(g, 'metronome/cloth', MX, FLOOR + 8 + dy, M_W + 40, { anchor: 'bottom' })) {
        const top = FLOOR - M_H - 24 + dy;
        poly(g, [[MX, top], [MX + M_W / 2 + 18, FLOOR + 4 + dy], [MX - M_W / 2 - 18, FLOOR + 4 + dy]], PAL.red);
        line(g, MX, top + 20, MX - 30, FLOOR + dy, 3, 'rgba(43,35,64,0.35)');
        line(g, MX, top + 20, MX + 34, FLOOR + dy, 3, 'rgba(43,35,64,0.35)');
        for (let x = MX - M_W / 2 - 10; x <= MX + M_W / 2 + 10; x += 22) circle(g, x, FLOOR + 2 + dy, 6, PAL.yellow, 2);
      }
      g.restore();
    }

    game.draw = (g, t) => {
      background(g);
      const tt = failAt ?? t;
      const covered = tt >= COVER;
      const coverK = Math.min(1, Math.max(0, (tt - COVER + 160 / speed) / (160 / speed)));

      // 메트로놈 — 첫 똑 전엔 오른쪽 끝에서 대기, 그다음 박마다 끝에 닿으며 똑
      body(g);
      const ph = t < T0 ? 0 : (t - T0) / P; // 끝난 뒤에도 계속 흔들려 진짜 박자를 보여 준다
      const a = SWING * Math.cos(Math.PI * ph);
      const tip = arm(g, a);
      const lastTick = ticks.filter((x) => x <= tt).pop();
      if (lastTick !== undefined && tt - lastTick < 140 && !covered) {
        label(g, tickSeenText(ticks.indexOf(lastTick)), tip.x + (a > 0 ? 34 : -34), tip.y - 8, 24, PAL.white);
      }
      if (tt >= COVER - 160 / speed && !game.done) cloth(g, coverK);
      else if (game.done && endAt >= COVER) cloth(g, Math.max(0, 1 - (t - endAt) / (250 / speed)));

      // 나: 지휘봉을 들고 메트로놈을 바라본다
      const lastTap = taps.length ? taps[taps.length - 1].t : null;
      // 지휘봉 연출(그리기 전용): 팔은 늘 짧은 grab 그림 그대로(치켜든 팔 그림 strike 는 팔이 grab 의 1.4~2.1배라 안 쓴다) — 봉이 쥔 점을 축으로 돈다.
      //   누른 순간 봉이 수평까지 내려와 있고(박자 게임 — 늦게 닿으면 안 된다) 잔상 한 장, 그 뒤 통 튕겨 올라온다. 몸은 살짝 숙였다 출렁.
      //   메트로놈이 보이는 동안엔 똑·딱에 맞춰 몸이 들썩인다(천이 덮인 뒤엔 안 한다 — 박자를 알려 주면 안 된다).
      const sd = lastTap === null ? 1e9 : t - lastTap; // 마지막으로 친 뒤 흐른 시간
      const hit = sd < 260;
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      const since = !game.done ? -1 : endAt != null ? Math.max(0, t - endAt) : react(t);
      const ok = game.done && game.result.success;
      const holding = !game.done || ok || since < HELD_MS; // 성공하면 봉을 쥔 채 폴짝폴짝(만세 대신), 실패하면 잠시 뒤 봉을 내려놓고 시무룩
      const joy = joyHop(ok && since >= 420 ? since - 420 : -1, 12);
      const sinceTick = lastTick !== undefined && !covered && !game.done ? tt - lastTick : 1e9;
      const pose = holding ? (game.done ? heldFace(ok) : 'grab') : undefined;
      const meOpts = { color: PAL.me, mood, look: 1, squash: (hit ? wobble(sd, 260, 0.09) : wobble(sinceTick, 220, 0.05)) + joy.squash, lean: hit ? 0.12 * (1 - span(sd, 40, 220)) : 0, pose, cover: 26 };
      const my = FLOOR - joy.up;
      if (joy.land >= 0) dustPuff(g, ME_X, FLOOR, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, ME_X, my, ME_S, meOpts);
      if (holding) {
        // 몸 → 지휘봉(손잡이가 쥔 점에) → 쥔 앞발. 든 각 −60°, 치는 순간 수평.
        const K = charK(ME_S);
        const h = handOf(ME_X, my, ME_S, meOpts);
        const up = -4 * D15 + (sinceTick < 110 ? D15 : 0);
        const ang = joy.beat >= 0 ? -4 * D15 - (joy.land >= 0 ? D15 : 0) : tapAng(sd, up, 0);
        const tip = toolPoint(ang, h.x, h.y, K, BATON.L, 0);
        if (hit && sd < 180) burstLabel(g, '', tip.x, tip.y, { r: 22, pop: sd, fill: PAL.yellow, spikes: 8 });
        if (!swingTool(g, BATON.key, h, K, ang, { from: sd < 50 ? up : null, L: BATON.L, thick: 8 })) {
          pixelLayer(g, (p) => { line(p, h.x, h.y, tip.x, tip.y, 7, INK); line(p, h.x, h.y, tip.x, tip.y, 3, PAL.white); }, { box: { x: h.x - 100, y: h.y - 100, w: 200, h: 200 } });
        }
        gripPaw(g, ME_X, my, ME_S, meOpts);
        if (joy.beat >= 0) sparkles(g, tip.x, tip.y, since - 420, { n: 3, r: 26 });
      }

      // 위: 박 칸 — 똑 4개(보라 등) + 내 탭 4개(내 캐릭터 발자국, 찍을 때 "콩" · 왼발·오른발 번갈아)
      pxFrame(g, 30, 96, 300, 56, { color: 'cream' });
      for (let i = 0; i < 8; i++) {
        const x = 54 + i * 36;
        const isTick = i < N;
        const on = isTick ? i < tickSeenAt(tt) : i - N < taps.length;
        if (!isTick && on) pxFoot(g, PAL.me, x, 124, 24, { flip: (i - N) % 2 === 1, age: tt - taps[i - N].t });
        else if (on) pxMap(g, NOTE, NOTE_PAL, x - 8, 124 - 12);
        else pxDisc(g, x, 124, 10, PAL.gray);
      }
      g.fillStyle = 'rgba(58,29,38,0.4)';
      g.fillRect(54 + 3.5 * 36 - 1, 106, 2, 36);

      if (!game.done) {
        const head = tt < T0 ? '잘 봐!' : !covered ? '똑… 딱…' : `이어서! ${taps.length}/${N}`;
        label(g, head, 180, 262, 30, covered ? PAL.orange : PAL.purple);
      } else if (foulAt !== null) {
        label(g, '반칙!', 180, 196, 40, PAL.red);
      }

      // 끝나면: 원래 박자(보라 눈금) vs 내 탭(점) 줄
      if (game.done && foulAt === null) {
        pxFrame(g, 24, 230, 312, 70, { color: 'cream' });
        const span = 5.2 * P;
        const xs = (time) => 40 + ((time - T3 + 0.2 * P) / span) * 280;
        for (let k = 0; k <= N; k++) {
          g.fillStyle = k ? 'rgba(119,104,174,0.6)' : PAL.purple;
          g.fillRect(Math.round(xs(T3 + k * P) / 2) * 2 - 2, 244, 4, 42);
        }
        for (const tp of taps) {
          if (tp.bad) pxDisc(g, Math.min(326, xs(tp.t)), 265, 8, PAL.red);
          else pxFoot(g, PAL.me, Math.min(326, xs(tp.t)), 265, 24, { flip: taps.indexOf(tp) % 2 === 1 });
        }
        if (failAt !== null && !game.result.success && taps.length < N) {
          pxDisc(g, Math.min(324, xs(failAt)), 265, 11, PAL.red);
          label(g, '?', Math.min(324, xs(failAt)), 265, 12, PAL.white);
        }
      }
      if (game.done && game.result.success) pxIcon(g, 'star', MX, FLOOR - M_H - 30, 4);

      if (oppTaps && !game.done) {
        label(g, '상대', 268, 170, 12, PAL.opp);
        for (let i = 0; i < oppTaps; i++) pxDisc(g, 294 + i * 12, 170, 5, PAL.opp);
      }
    };

    function tickSeenAt(tt) {
      return ticks.filter((x) => x <= tt).length;
    }
    function tickSeenText(i) {
      return i % 2 ? '딱!' : '똑!';
    }
    return game;
  },
};
