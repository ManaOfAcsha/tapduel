import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, holdItem, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxDisc, pxFoot, pxFrame, pxIcon } from './art.js';

// 곰이 큰북을 일정하게 "쿵" 친다. 처음 세 번은 듣기만 하고, 그다음부터 쿵과 쿵 "사이"에 작은북을 3번 친다.
// 판정: 각 탭이 두 쿵 사이 정중앙 ±win 안(박의 28%, 빠를수록 √속도로만 좁아짐 — 최대 36%). 이어진 사이 3칸을 하나씩.
//   폰은 쿵 소리를 50~150ms 늦게 내고 터치도 늦게 들어온다 → 판정 기준(쿵·사이 모두)을 SHIFT만큼 늦춰 잡는다.
// 정박 근처(쿵 ±12%) 탭 = "정박을 쳤다". 듣는 동안 탭 = 반칙. 첫 사이 2칸 안에 시작해야 한다.
const FLOOR = 512; // 공터 땅
const BEAR_X = 100;
const ME_X = 282;
const ME_S = 1.35;
const SNARE = { x: 200, w: 92 }; // 작은북(나 앞, 왼쪽)
const NEED = 3;
const LEAD = 3; // 듣기만 하는 쿵 수
const DOWN = 0.12; // 정박 ± 이 안이면 "정박을 쳤다"

// 도트 지도: rows(문자열 배열)의 글자마다 pal 색으로 한 칸(u px)씩 칠한다. '.'은 투명. 같은 색이 이어지면 한 번에.
// (게임 파일 안의 작은 도우미 — 여러 게임이 쓰게 되면 art.js 로 옮길 것)
function pxMap(g, rows, pal, x, y, u = 2) {
  const x0 = Math.round(x / u) * u;
  const y0 = Math.round(y / u) * u;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      let n = 1;
      while (i + n < row.length && row[i + n] === c) n++;
      if (pal[c]) {
        g.fillStyle = pal[c];
        g.fillRect(x0 + i * u, y0 + j * u, n * u, u);
      }
      i += n;
    }
  });
}
// 박자 줄의 "쿵" 표시: 작은 북(흰 북면 + 색 몸통 + 밝은 줄 둘). 듣기 = 보라 북, 치는 구간 = 갈색 북
const DRUM = [
  '...kkkkkkk...',
  '.kkLLLLLLLkk.',
  'kLLwwwLLLLLLk',
  'kLLLLLLLLLLsk',
  'kkLLLLLLLsskk',
  'krkkkkkkkkkrk',
  'krrRrrrRrrrrk',
  'krrRrrrRrrrrk',
  'krrRrrrRrrrdk',
  'kdrRrrrRrrddk',
  '.kkdddddddkk.',
  '...kkkkkkk...',
];
const DRUM_LISTEN = { k: INK, L: '#fff6e3', w: '#ffffff', s: '#e6cfa8', r: '#a78fe0', R: '#ddd1f8', d: '#7a62bd' };
const DRUM_PLAY = { k: INK, L: '#fff6e3', w: '#ffffff', s: '#e6cfa8', r: '#b9825a', R: '#e6bd96', d: '#8a5a3a' };

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'offbeat',
  name: '엇박 북치기',
  verb: '사이에!',
  hint: '쿵과 쿵 사이에 3번',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5600,
  assets: ['bg', 'bear', 'bear2', 'snare'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const B = (480 + rng() * 200) / speed; // 쿵 간격 480~680ms
    const K0 = 450 / speed;
    const KS = K0 + (LEAD - 1) * B; // 마지막 듣기 쿵 = 이 뒤의 사이부터 친다
    const kung = (i) => K0 + i * B;
    const NK = LEAD + NEED + 2; // 그릴 쿵 수
    const START_BY = 2; // 사이 0 또는 1에서 시작
    const SHIFT = Math.min(70, 0.18 * B); // 폰 지연 몫: 판정 기준을 이만큼 늦춘다
    const WIN = Math.min(0.36, 0.28 * Math.sqrt(speed)); // 정중앙 ± 허용(박 대비) = 0.28·원래 박/√속도 ms

    const hits = []; // { t, gap, err(ms, 부호 있음) }
    let foulAt = null;
    let badTap = null; // 실패한 탭 { t, why }
    let failAt = null;
    let kungSeen = 0;
    let oppHits = 0;
    const game = makeGame();

    const fail = (t, note) => {
      failAt = t;
      fx.shake(5, 200);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < KS + SHIFT - DOWN * B) {
        foulAt = t;
        return fail(t, '처음 세 번은 들어!');
      }
      const ph = (t - KS - SHIFT) / B;
      const gap = Math.floor(ph);
      const frac = ph - gap;
      const err = (frac - 0.5) * B;
      const prev = hits[hits.length - 1];
      if (frac < DOWN || frac > 1 - DOWN) {
        badTap = { t, why: 'down' };
        return fail(t, '정박을 쳤다!');
      }
      if (Math.abs(frac - 0.5) > WIN) {
        badTap = { t, why: 'off' };
        return fail(t, frac < 0.5 ? '조금 빨랐다!' : '조금 늦었다!');
      }
      if (prev && gap === prev.gap) {
        badTap = { t, why: 'off' };
        return fail(t, '한 사이에 두 번!');
      }
      hits.push({ t, gap, err });
      sendLive?.({ c: hits.length });
      fx.sfx('pop');
      fx.burst(SNARE.x, FLOOR - 70, PAL.yellow, 8, 0.6);
      if (hits.length === NEED) {
        const mean = hits.reduce((a, b) => a + Math.abs(b.err), 0) / NEED;
        fx.sfx('star');
        game.finish(true, -mean, mean < 0.08 * B ? '엇박 장인!' : '사이를 맞췄다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (kungSeen < NK && t >= kung(kungSeen)) {
        kungSeen++;
        fx.sfx('hit');
      }
      // 다음 사이를 놓쳤는지: 시작 전이면 START_BY 칸, 시작 뒤면 바로 다음 칸
      const lastGap = hits.length ? hits[hits.length - 1].gap + 1 : START_BY - 1;
      if (t > KS + SHIFT + (lastGap + 0.5 + WIN) * B) fail(t, hits.length ? '한 사이를 쉬었다!' : '안 쳤다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 사이 정중앙을 노리되 손이 흔들리고, 가끔 정박으로 끌려간다.
      // 쿵 소리는 폰 지연만큼 늦게 들린다 → 탭이 게임 시계로는 그만큼 늦게 찍힌다.
      const lag = phoneLag(gauss);
      const g0 = random() < 0.7 ? 0 : 1;
      const at = [];
      for (let i = 0; i < NEED; i++) {
        let frac = 0.5;
        if (random() < 0.03 * speed) frac = random() < 0.5 ? 0.08 : 0.92;
        at.push(KS + (g0 + i + frac) * B + lag + gauss(-10, 45));
      }
      return (t) => at.some((a) => t >= a && t < a + 50);
    };

    game.onLive = (data) => { oppHits = data.c ?? oppHits; };

    // ---------- 그리기 ----------
    function background(g) {
      if (drawPic(g, 'offbeat/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      const gr = g.createLinearGradient(0, 0, 0, FLOOR);
      gr.addColorStop(0, PAL.sky);
      gr.addColorStop(1, PAL.skyLight);
      g.fillStyle = gr;
      g.fillRect(0, 0, 360, 640);
      for (let x = -20; x < 380; x += 60) circle(g, x, FLOOR - 30, 50, '#8fcf7a', 0);
      line(g, 0, 80, 360, 110, 3);
      for (let x = 10; x < 360; x += 40) circle(g, x, 92 + x / 12 + 8, 9, [PAL.red, PAL.yellow, PAL.blue, PAL.green][(x / 40) % 4 | 0], 2);
      box(g, -10, FLOOR, 380, 140, 0, PAL.dirt, 0);
      box(g, -10, FLOOR, 380, 10, 0, PAL.grassDark, 0);
    }

    function bear(g, hitting) {
      if (fit(g, hitting ? 'offbeat/bear2' : 'offbeat/bear', BEAR_X, FLOOR + 4, 150, { anchor: 'bottom' })) return;
      const y = FLOOR;
      ellipse(g, BEAR_X, y - 4, 44, 9, 'rgba(20,10,40,0.18)', 0);
      ellipse(g, BEAR_X, y - 60, 42, 56, PAL.brown);
      circle(g, BEAR_X, y - 128, 34, PAL.brown);
      circle(g, BEAR_X - 26, y - 156, 11, PAL.brown);
      circle(g, BEAR_X + 26, y - 156, 11, PAL.brown);
      ellipse(g, BEAR_X, y - 120, 15, 11, '#e8c49a', 3);
      circle(g, BEAR_X - 11, y - 134, 3, INK, 0);
      circle(g, BEAR_X + 11, y - 134, 3, INK, 0);
      ellipse(g, BEAR_X, y - 52, 40, 34, PAL.red);
      ellipse(g, BEAR_X, y - 52, 30, 25, PAL.white, 3);
      const mx = BEAR_X + 34;
      const my = hitting ? y - 64 : y - 120;
      line(g, BEAR_X + 30, y - 90, mx, my, 6, PAL.woodDark);
      circle(g, mx, my, 10, PAL.cream, 3);
    }

    function snare(g) {
      if (fit(g, 'offbeat/snare', SNARE.x, FLOOR + 2, SNARE.w, { anchor: 'bottom' })) return;
      line(g, SNARE.x - 26, FLOOR, SNARE.x, FLOOR - 50, 4);
      line(g, SNARE.x + 26, FLOOR, SNARE.x, FLOOR - 50, 4);
      box(g, SNARE.x - 40, FLOOR - 86, 80, 36, 8, PAL.blue);
      ellipse(g, SNARE.x, FLOOR - 86, 40, 10, PAL.white, 3);
    }

    game.draw = (g, t) => {
      background(g);
      const tt = failAt ?? t;
      const lastK = (() => {
        let k = -1;
        for (let i = 0; i < NK; i++) if (kung(i) <= tt) k = i;
        return k;
      })();
      const sinceK = lastK >= 0 ? tt - kung(lastK) : Infinity;
      const boom = sinceK < 130 && !game.done;

      bear(g, boom);
      if (boom) {
        pixelLayer(g, (p) => burst(p, BEAR_X, FLOOR - 56, 30 + sinceK / 5, PAL.yellow), { box: { x: BEAR_X - 64, y: FLOOR - 120, w: 128, h: 128 } });
        label(g, '쿵!', BEAR_X, FLOOR - 190, 34 + (1 - sinceK / 130) * 8, PAL.white);
      }

      // 나: 작은북 뒤에서 채를 든다 (곰 쪽을 본다)
      snare(g);
      const lastHit = hits.length ? hits[hits.length - 1].t : null;
      const lastAny = Math.max(lastHit ?? -1e9, badTap?.t ?? -1e9);
      const striking = t - lastAny < 140;
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      else if (striking) mood = 'surprised';
      const pose = game.done ? (game.result.success ? 'cheer' : undefined) : 'grab';
      const meOpts = { color: PAL.me, mood, flip: true, squash: striking ? 0.08 : 0, pose };
      bean(g, ME_X, FLOOR, ME_S, meOpts);
      // 북채를 쥔 동안(grab): 몸 → 북채(쥔 점 조금 뒤에서 시작) → 쥔 앞발. 끝나면 채를 내려놓는다.
      if (!game.done) holdItem(g, ME_X, FLOOR, ME_S, meOpts, (g, h) => {
        const down = striking ? Math.max(0, 1 - (t - lastAny) / 140) : 0;
        const tipX = SNARE.x + 6;
        const tipY = FLOOR - 86 - (1 - down) * 46;
        const len = Math.hypot(tipX - h.x, tipY - h.y) || 1;
        const sx = h.x - ((tipX - h.x) / len) * 10;
        const sy = h.y - ((tipY - h.y) / len) * 10;
        // 북채: 손→채 끝 각도가 박자마다 바뀌어 도트 층으로
        pixelLayer(g, (p) => {
          line(p, sx, sy, tipX, tipY, 7, INK);
          line(p, sx, sy, tipX, tipY, 3, PAL.wood);
          if (striking && lastHit !== null && lastAny === lastHit) burst(p, SNARE.x, FLOOR - 90, 16 + (t - lastAny) / 8, PAL.mint);
        }, { box: { x: Math.min(sx, tipX, SNARE.x - 40) - 12, y: Math.min(sy, tipY, FLOOR - 140) - 12, w: Math.abs(sx - tipX) + 100, h: Math.abs(sy - tipY) + 120 } });
        pxDisc(g, tipX, tipY, 6, PAL.cream, { light: '#ffffff' });
      });

      // 위: 박자 줄 — 쿵(보라 큰 점)과 사이(작은 칸). 지나간 쿵만 보인다.
      pxFrame(g, 20, 96, 320, 64, { color: 'cream', depth: 2 });
      const xs = (k) => 40 + k * 46; // 쿵 k의 x
      // 박자 줄(가는 레일) 위에: 지나간 쿵 = 작은 북 그림, 아직 안 온 쿵 = 작은 회색 점
      g.fillStyle = '#d9b98f';
      g.fillRect(30, 114, 300, 2);
      for (let k = 0; k < NK - 1; k++) {
        const on = k <= lastK;
        if (on) pxMap(g, DRUM, k < LEAD ? DRUM_LISTEN : DRUM_PLAY, xs(k) - 13, 114 - 12);
        else pxDisc(g, xs(k), 114, 8, PAL.gray, { light: null });
      }
      // 내 탭 = 내 캐릭터 발자국(쿵 줄 바로 아래 줄 — 찍을 때 "콩", 왼발·오른발 번갈아). 쿵(박자 등)은 그대로 점.
      hits.forEach((hp, i) => pxFoot(g, PAL.me, xs(LEAD - 1 + hp.gap + 0.5 + hp.err / B), 142, 24, { flip: i % 2 === 1, age: tt - hp.t }));
      if (badTap && badTap.t >= KS) {
        // 틀린 탭 = 빨간 ✕ 도트 아이콘 (그림 없는 검사기에서는 예전 빨간 점)
        const bx = Math.min(330, xs(LEAD - 1 + (badTap.t - KS) / B));
        if (pic('offbeat/snare')) pxIcon(g, 'cross', bx, 142, 2);
        else pxDisc(g, bx, 142, 8, PAL.red);
      }

      if (!game.done) {
        const head = lastK < LEAD - 1 ? `듣기 ${lastK + 1}/${LEAD}` : `사이에! ${hits.length}/${NEED}`;
        label(g, head, 180, 204, 30, lastK < LEAD - 1 ? PAL.purple : PAL.orange);
      } else if (foulAt !== null) {
        label(g, '반칙!', 180, 204, 40, PAL.red);
      } else if (!game.result.success && badTap?.why === 'down') {
        label(g, '쿵이랑 겹쳤다!', 180, 204, 28, PAL.red);
      }
      if (oppHits && !game.done) {
        label(g, '상대', 268, 180, 13, PAL.opp);
        for (let i = 0; i < oppHits; i++) pxDisc(g, 292 + i * 12, 180, 6, PAL.opp);
      }
    };
    return game;
  },
};
