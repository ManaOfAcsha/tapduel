import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxDisc, pxFoot, pxFrame, pxIcon, pxMap, shadow, burstLabel, doneClock, dustPuff, sparkles, joyHop, wobble, span, easeOut } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 원숭이가 한 마디(4박) 동안 박수 패턴을 친다 → 바로 다음 마디에 같은 패턴을 따라 친다.
// 박자 등(위의 동그라미 4개)은 두 마디 내내 박마다 켜져서 템포만 알려 준다. 패턴(어느 반박에 치는지)은 기억해야 한다.
// 판정(상대 박자): 폰마다 소리·터치가 50~150ms 늦으므로 "내 박수들이 전체로 늦은 만큼"(중앙값, LAG_MIN~LAG_MAX)을 빼고
//   패턴 모양만 본다. 탭 수가 정확히 같고, 각 박수 오차 ≤ TIGHT (하나는 SLOPPY까지 봐줌), 평균 ≤ AVG.
//   창은 반박(E)에 비례하되 사람 손 떨림 바닥(ms)보다 좁아지지 않는다. 한 칸 틀린 박수(=E 어긋남)는 SLOPPY 밖이라 실패.
const FLOOR = 505; // 무대 바닥선 (배경 그림의 무대 판자 위)
const MK_X = 98; // 원숭이
const ME_X = 262;
const ME_S = 1.4;
const LAMP_Y = 128;
const LAMP_X = [96, 152, 208, 264];

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

/** 반박(8칸 중 0~5) 패턴: 첫 박은 항상, 엇박 하나 이상, 세 칸 연속 금지. 마지막 박(6·7칸)은 쉼. */
function makePattern(rng) {
  for (;;) {
    const n = rng() < 0.5 ? 3 : 4;
    const pool = [1, 2, 3, 4, 5];
    const pick = [0];
    while (pick.length < n) pick.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    pick.sort((a, b) => a - b);
    const offbeat = pick.some((s) => s % 2 === 1);
    const triple = pick.some((s, i) => i >= 2 && pick[i - 2] === s - 2);
    if (offbeat && !triple) return pick;
  }
}

// 박자 등(14×14칸): 쇠테 + 유리알(밝은 점·그늘). 켜지면 색이 들어오고 빛살 네 가닥
const LAMP_MAP = [
  '....kkkkkk....',
  '..kkrrrrrrkk..',
  '.krraaaaaarrk.',
  '.kraHHaaaaark.',
  'kraHHaaaaaaark',
  'kraHaaaaaaaark',
  'kraaaaaaaaaark',
  'kraaaaaaaaaark',
  'kraaaaaaaaSark',
  'kraaaaaaaSSark',
  '.kraaaaaSSark.',
  '.krraaaaaarrk.',
  '..kkrrrrrrkk..',
  '....kkkkkk....',
];
const LAMP_OFF = { k: INK, r: '#8a8fa3', a: '#c9cdd6', H: '#eceef3', S: '#a9aebb' };
const LAMP_RAYS = [[12, -6, 4, 4], [12, 30, 4, 4], [-6, 12, 4, 4], [30, 12, 4, 4], [-2, -2, 2, 2], [28, -2, 2, 2], [-2, 28, 2, 2], [28, 28, 2, 2]];

export default {
  id: 'clap',
  name: '박수 따라치기',
  verb: '따라쳐라!',
  hint: '원숭이 박수를 다음 마디에 똑같이',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'monkey', 'monkey2'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const B = 440 / speed; // 한 박
    const E = B / 2; // 반박
    const A0 = 2 * B; // 원숭이 마디 시작 (앞의 2박은 똑딱 예비 박)
    const C0 = A0 + 4 * B; // 따라 치는 마디 시작
    const slots = makePattern(rng);
    const n = slots.length;
    const monkeyAt = slots.map((s) => A0 + s * E);
    const expect = slots.map((s) => C0 + s * E);
    const TIGHT = Math.max(95, 0.6 * E); // 박수 하나 허용 (지연 뺀 뒤)
    const SLOPPY = Math.max(120, 0.8 * E); // 한 번은 여기까지 봐준다 (E 미만 — 다른 칸과 안 헷갈리게)
    const AVG = Math.max(70, 0.45 * E); // 평균 오차 허용
    const EARLY = 0.85; // 사람은 박보다 살짝 일찍 치는 버릇이 있다 → 이른 쪽 오차는 덜 친다
    const LAG_MIN = -60; // 전체로 이르게 친 만큼은 이 정도까지만 빼 준다
    const LAG_MAX = 200; // 폰 지연(소리 출력 + 터치 + 화면)으로 전체가 늦은 건 이만큼까지 손해 없음
    const deadline = expect[n - 1] + LAG_MAX + SLOPPY + 40 / speed;
    let shift = 0; // 판정 때 뺀 내 지연 (악보 그림도 이만큼 당겨 그린다)

    const taps = []; // { t, raw(박 대비 ms), foul? }
    let beatSeen = -1;
    let monkeySeen = 0;
    let failAt = null;
    let oppTaps = 0;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용)

    const fail = (t, note) => {
      failAt = t;
      fx.shake(5, 200);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < C0 + LAG_MIN - SLOPPY) {
        taps.push({ t, raw: 0, foul: true });
        return fail(t, '아직 원숭이 차례!');
      }
      const k = taps.length;
      if (k >= n) {
        taps.push({ t, raw: 0, foul: true });
        return fail(t, '너무 많이 쳤다!');
      }
      const raw = t - expect[k];
      taps.push({ t, raw });
      sendLive?.({ c: taps.length });
      fx.sfx('tap');
      const h = handOf(ME_X, FLOOR, ME_S, { flip: true });
      fx.burst(h.x, h.y, PAL.yellow, 8, 0.6);
      // 지연을 아무리 봐줘도 안 되는 탭만 그 자리에서 실패 (나머지는 다 친 뒤 모양으로 판정)
      if (raw < LAG_MIN - SLOPPY) fail(t, '너무 빨랐다!');
      else if (raw > LAG_MAX + SLOPPY) fail(t, '박자를 놓쳤다!');
    };

    /** 다 친 뒤: 내 지연(중앙값)을 빼고 박수마다 오차 → { ok, mean, note } */
    function judge() {
      const raws = taps.map((tp) => tp.raw).sort((a, b) => a - b);
      const mid = raws.length % 2 ? raws[(raws.length - 1) / 2] : (raws[raws.length / 2 - 1] + raws[raws.length / 2]) / 2;
      shift = Math.max(LAG_MIN, Math.min(LAG_MAX, mid));
      const errs = taps.map((tp) => {
        const r = tp.raw - shift;
        return { r, e: r < 0 ? -r * EARLY : r };
      });
      const worst = errs.reduce((a, b) => (b.e > a.e ? b : a));
      const mean = errs.reduce((a, b) => a + b.e, 0) / n;
      if (worst.e > SLOPPY) return { ok: false, note: worst.r < 0 ? '너무 빨랐다!' : '박자를 놓쳤다!' };
      if (errs.filter((x) => x.e > TIGHT).length > 1) return { ok: false, note: '박자가 어긋났다!' };
      if (mean > AVG) return { ok: false, note: '박자가 어긋났다!' };
      return { ok: true, mean };
    }

    game.update = (t) => {
      if (game.done) return;
      const beat = Math.floor(t / B);
      if (beat !== beatSeen && beat < 10) {
        beatSeen = beat;
        if (beat < 2 || beat === 5 || beat === 9) fx.sfx('tick'); // 예비 박·쉬는 박만 똑딱 (박수와 안 겹치게)
      }
      while (monkeySeen < n && t >= monkeyAt[monkeySeen]) {
        monkeySeen++;
        fx.sfx('pop');
      }
      if (t >= deadline) {
        if (taps.length < n) return fail(t, taps.length ? '박수가 모자라!' : '안 쳤다!');
        const v = judge();
        if (!v.ok) return fail(t, v.note);
        const mean = v.mean;
        fx.sfx('star');
        game.finish(true, -mean, mean < 35 ? '완벽한 박수!' : '똑같이 쳤다!');
      }
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 가끔 패턴 한 칸을 잘못 기억하고, 칠 때마다 손이 조금씩 어긋난다.
      let mine = slots.slice();
      if (random() < 0.12 * speed) {
        const i = 1 + Math.floor(random() * (n - 1));
        mine[i] += random() < 0.5 ? -1 : 1;
        mine = [...new Set(mine)].sort((a, b) => a - b);
      }
      const lag = phoneLag(gauss); // 이 폰의 소리·터치 지연 (판 내내 일정)
      const at = mine.map((s) => C0 + s * E + lag + gauss(-15, 45));
      for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 50); // 손 떼는 시간
      return (t) => at.some((a) => t >= a && t < a + 40);
    };

    game.onLive = (data) => { oppTaps = data.c ?? oppTaps; };

    // ---------- 그리기 ----------
    function background() {
      if (drawPic(g0, 'clap/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      const gr = g0.createLinearGradient(0, 0, 0, FLOOR);
      gr.addColorStop(0, '#ffc6a8');
      gr.addColorStop(1, '#ffe9c9');
      g0.fillStyle = gr;
      g0.fillRect(0, 0, 360, 640);
      // 커튼
      box(g0, -10, 60, 380, 34, 0, PAL.red);
      for (let x = 0; x < 360; x += 40) ellipse(g0, x + 20, 96, 20, 12, PAL.red, 3);
      // 수풀
      for (let x = -20; x < 380; x += 70) circle(g0, x, FLOOR - 10, 44, '#8fcf7a', 0);
      // 무대
      box(g0, -10, FLOOR, 380, 140, 0, PAL.wood);
      for (let x = 0; x < 360; x += 60) line(g0, x, FLOOR + 6, x, 640, 2, PAL.woodDark);
      box(g0, -10, FLOOR, 380, 12, 0, PAL.woodDark);
    }
    let g0 = null;

    // sq = 눌림(발바닥 기준) — 박자에 들썩, 칠 때마다 통 하고 출렁(그리기 전용)
    function monkey(t, crash, sq = 0) {
      const bounce = crash ? 6 : 0;
      shadow(g0, MK_X, FLOOR, 34); // 무대 바닥 그림자(나와 같은 방식 — 그리기 전용)
      if (sq && !pic('clap/monkey')) { // (그림 원숭이는 가로·세로를 따로 늘이지 않는다 — 아래에서 살짝 들썩이기만)
        g0.save();
        g0.translate(MK_X, FLOOR);
        g0.scale(1 + sq * 0.6, 1 - sq);
        g0.translate(-MK_X, -FLOOR);
        monkey(t, crash);
        g0.restore();
        return;
      }
      if (fit(g0, crash ? 'clap/monkey2' : 'clap/monkey', MK_X, FLOOR + bounce * 0 + Math.round(sq * 60), 132, { anchor: 'bottom' })) return; // 눌림 대신 2~4px 폭 내려앉는다
      // 도형 원숭이
      const y = FLOOR;
      ellipse(g0, MK_X, y - 4, 40, 9, 'rgba(20,10,40,0.18)', 0);
      ellipse(g0, MK_X, y - 48, 34, 42, PAL.brown);
      circle(g0, MK_X, y - 104, 30, PAL.brown);
      ellipse(g0, MK_X, y - 98, 20, 16, '#f2c9a0', 3);
      circle(g0, MK_X - 30, y - 110, 10, '#f2c9a0');
      circle(g0, MK_X + 30, y - 110, 10, '#f2c9a0');
      circle(g0, MK_X - 8, y - 104, 3, INK, 0);
      circle(g0, MK_X + 8, y - 104, 3, INK, 0);
      const gap = crash ? 4 : 30;
      ellipse(g0, MK_X - gap, y - 62, 6, 22, PAL.yellow, 3);
      ellipse(g0, MK_X + gap, y - 62, 6, 22, PAL.yellow, 3);
    }

    game.draw = (g, t) => {
      g0 = g;
      background();
      const tt = failAt ?? t;
      const beat = Math.floor(tt / B);
      const inA = tt >= A0 && tt < C0;
      const inC = tt >= C0;

      // 박자 등 4개 — 지금 마디의 몇 번째 박인지
      const bar = tt < A0 ? -1 : tt < C0 ? 0 : 1;
      pxFrame(g, 62, LAMP_Y - 34, 236, 68, { color: 'cream', depth: 2 });
      for (let i = 0; i < 4; i++) {
        const lit = bar >= 0 && !game.done && beat - (bar === 0 ? 2 : 6) === i;
        const col = bar === 1 ? PAL.me : PAL.purple;
        const lx = Math.round((LAMP_X[i] - 14) / 2) * 2;
        const ly = Math.round((LAMP_Y - 16) / 2) * 2;
        pxMap(g, LAMP_MAP, lit ? { k: INK, r: '#ffe9a0', a: col, H: '#ffffff', S: bar === 1 ? '#ec8b4c' : '#8f78cc' } : LAMP_OFF, lx, ly);
        if (lit) {
          g.fillStyle = col;
          for (const [dx, dy, w, h] of LAMP_RAYS) g.fillRect(lx + dx, ly + dy, w, h);
        }
      }
      const head = game.done ? '' : tt < A0 ? `준비 ${2 - Math.floor(tt / B)}…` : inA ? '잘 들어!' : '따라 쳐!';
      if (head) label(g, head, 180, 196, 30, inC ? PAL.orange : PAL.white);

      // 원숭이 (왼쪽, 오른쪽을 봄)
      const lastM = monkeyAt.filter((a) => a <= tt).pop();
      const crash = lastM !== undefined && tt - lastM < 130 && tt < C0;
      // 박자에 맞춰 둘 다 살짝 들썩(박마다 톡 눌렸다 펴진다) — 듣는 동안에도 가만히 서 있지 않게
      const bob = game.done ? 0 : 0.035 * (1 - easeOut(span(tt % B, 0, B * 0.45)));
      monkey(t, crash, bob + (lastM !== undefined && tt < C0 + 300 ? wobble(tt - lastM, 240, 0.12) : 0));
      if (crash) {
        burstLabel(g, '', MK_X, FLOOR - 120, { r: 24, pop: tt - lastM, fill: PAL.yellow, spikes: 8 });
        pxIcon(g, 'star', MK_X + 40, FLOOR - 150, 2);
      }

      // 나 (오른쪽, 원숭이를 봄)
      const lastTap = taps.length ? taps[taps.length - 1].t : null;
      const clapping = lastTap !== null && t - lastTap < 140;
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      else if (clapping) mood = 'surprised';
      // 칠 때는 옆모습 grab(앞으로 뻗은 두 손이 맞닿음 = 짝!), 듣는 동안은 앞모습, 성공하면 만세
      const pose = clapping ? 'grab' : game.done && game.result.success ? 'cheer' : undefined;
      // 몸짓: 짝! 하는 순간 꾹 눌리며 앞으로 숙였다가 출렁이며 돌아온다(두 손이 맞닿는 grab 은 140ms). 성공하면 만세 폴짝.
      const cd = lastTap !== null ? t - lastTap : -1;
      const rd = react(t);
      const won = game.done && game.result.success;
      const joy = joyHop(won ? rd - 100 : -1, 14);
      const sq = bob + wobble(cd, 260, 0.15) + joy.squash + (game.done && !won ? wobble(rd, 320, 0.16) : 0);
      const meOpts = { color: PAL.me, mood, flip: true, look: -1, squash: sq, lean: clapping ? 0.12 * (1 - cd / 140) : 0, pose };
      if (joy.land >= 0) dustPuff(g, ME_X, FLOOR, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, ME_X, FLOOR - joy.up, ME_S, meOpts);
      const h = handOf(ME_X, FLOOR, ME_S, meOpts); // 이 캐릭터 그림에서 잰 앞발(맞닿은 두 손) 자리
      if (clapping) burstLabel(g, '', h.x, h.y - 6, { r: 22, pop: cd, fill: PAL.yellow, spikes: 8 });
      if (won) sparkles(g, ME_X, FLOOR - 150, rd - 200, { n: 4, r: 60 });

      // 상대 박수 수 (작게)
      if (oppTaps && !game.done) {
        for (let i = 0; i < oppTaps; i++) pxDisc(g, 320 - i * 14, 92, 6, PAL.opp);
      }

      // 끝나면 악보 비교: 원숭이(보라 별) vs 나(내 캐릭터 발자국 — 반칙 탭은 빨간 점)
      if (game.done) {
        const x0 = 46;
        const w = 268;
        const sheet = pxFrame(g, 30, 236, 300, 96, { color: 'cream', depth: 2 });
        const xs = (s) => x0 + (s / 8) * w;
        g.fillStyle = 'rgba(58,29,38,0.25)';
        for (let b = 0; b <= 4; b++) g.fillRect(Math.round(xs(b * 2)) - 1, 254, 2, 60);
        // 악보 별(보라)·내 박수 점 = 정확한 박 위치 → 도트 층
        pixelLayer(g, (g) => {
          slots.forEach((s) => star(g, xs(s), 266, 9, PAL.purple, 3));
          for (const tp of taps) {
            const s = (tp.t - shift - C0) / E;
            if (tp.foul && s >= 0 && s <= 8.5) circle(g, xs(s), 300, 8, PAL.red, 3);
          }
        }, { box: { x: 20, y: 250, w: 320, h: 64 } });
        let step = 0;
        for (const tp of taps) {
          const s = (tp.t - shift - C0) / E; // 내 폰 지연만큼 당겨서 = 내가 느낀 박자
          if (tp.foul || s > 8.5) continue; // 원숭이 차례에 친 반칙은 아래 글씨로
          pxFoot(g, PAL.me, xs(Math.max(-0.4, s)), 300, 24, { flip: step++ % 2 === 1 });
        }
        if (taps.some((tp) => tp.foul && tp.t < C0)) label(g, '반칙!', 180, sheet.cy, 30, PAL.red);
      }
    };
    return game;
  },
};
