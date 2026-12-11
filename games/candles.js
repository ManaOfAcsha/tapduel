import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxGauge, pxMap, scene, toneColor, dustPuff, speedLines, sparkles, joyHop, wobble, popScale, shakeAt, span, easeOut, easeBack } from './art.js';

// 케이크에 초 N개(3~7)가 하나씩 켜진다. "불어!" 신호 뒤 정확히 N번 탭해서 다 끈다.
// 한 번 더 불면 크림이 얼굴에 퍽. 불 붙이는 동안 탭 = 반칙. 제한 2.5초. 점수 = 다 끄기까지 걸린 시간(짧을수록).
// 마지막 초를 끈 뒤에도 잠깐(0.45초) 손을 멈춰야 성공 — "그만큼만"에서 멈추는 손이 재미.
const TABLE_Y = 452; // 식탁 윗면(케이크 바닥)
const LIP = 486; // 식탁 앞 가장자리 — 이 아래로 내 몸이 식탁에 가려진다
const FLOOR = 500; // 내가 선 자리 (식탁 뒤 — 다리는 식탁에 가려진다)
const CAKE = { x: 236, w: 172, h: 140 };
const ME_X = 76;
const ME_S = 1.55;

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'candles',
  name: '촛불 끄기',
  verb: '정확히!',
  hint: '초 개수만큼만 탭 — 더 불면 크림 퍽',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'cake', 'cream'],
  format: (score) => `${(-score / 1000).toFixed(2)}초`,
  create({ rng, speed, fx, sendLive }) {
    const N = 3 + Math.floor(rng() * 5); // 3~7
    const LIGHT0 = 350 / speed;
    const LSTEP = 150 / speed;
    const GO = LIGHT0 + N * LSTEP + 300 / speed;
    const LIMIT = GO + 2500 / speed;
    const SETTLE = 450 / speed;
    // 초는 케이크 윗면(딸기 뒷줄과 앞줄 사이 크림 띠, 화면 x 192~280 · y 350~362)에 지그재그 두 줄로 꽂는다.
    const xs = Array.from({ length: N }, (_, i) => Math.round((CAKE.x + (i - (N - 1) / 2) * Math.min(20, 84 / (N - 1))) / 2) * 2);
    const hs = Array.from({ length: N }, () => Math.round((34 + rng() * 14) * 0.35) * 2); // 초 키 24~34px (2px 격자)
    for (let i = 0; i < N; i++) rng(); // 예전 기울기 난수 — 뽑는 순서를 그대로 둔다(도트 초는 기울이지 않는다)
    const front = (i) => i % 2 === 1; // 홀수 번째는 앞줄
    const baseY = (i) => (pic('candles/cake') ? (front(i) ? 362 : 352) : TABLE_Y - CAKE.h + (front(i) ? 28 : 22));
    const tipY = (i) => baseY(i) - hs[i]; // 초 윗면(심지 밑)

    const blows = []; // 탭 시각
    let foulAt = null;
    let failAt = null;
    let creamAt = null;
    let doneAt = null;
    let oppOut = 0;
    const game = makeGame();

    const fail = (t, note) => {
      failAt = t;
      doneAt = t;
      fx.shake(6, 240);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < GO) {
        foulAt = t;
        return fail(t, '아직 불 붙이는 중!');
      }
      blows.push(t);
      fx.sfx('whoosh');
      sendLive?.({ out: Math.min(N, blows.length) });
      if (blows.length > N) {
        creamAt = t;
        fx.sfx('splash');
        return fail(t, '크림 퍽! 너무 불었다');
      }
      const i = blows.length - 1;
      fx.burst(xs[i], tipY(i) - 10, PAL.gray, 5, 0.4);
    };

    game.update = (t) => {
      if (game.done) return;
      if (blows.length === N && t >= blows[N - 1] + SETTLE) {
        doneAt = t;
        fx.confetti(CAKE.x, TABLE_Y - CAKE.h - 40, 24);
        const took = blows[N - 1] - GO;
        return game.finish(true, -took, `${N}개 딱 맞게!`);
      }
      if (blows.length < N && t >= LIMIT) fail(t, blows.length ? `${N - blows.length}개 남았다!` : '안 불었다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 신호에 반응해 손가락 최고 속도 가까이 두드리고, 마지막 초가 꺼지면 멈춘다 —
      // 가끔 손이 한 번 더 나간다(관성). 초가 많을수록, 빠를수록 더 자주.
      const at = [];
      let x = GO + 240 + gauss(0, 50);
      const iv = 150 + gauss(0, 15);
      for (let i = 0; i < N; i++) {
        at.push(x);
        x += Math.max(95, iv + gauss(0, 22));
      }
      if (random() < (0.04 + 0.012 * (N - 3)) * speed) at.push(x);
      return (t) => at.some((a) => t >= a && t < a + 50);
    };

    game.onLive = (data) => { oppOut = data.out ?? oppOut; };

    // ---------- 그리기 ----------
    function background(g) {
      if (drawPic(g, 'candles/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      box(g, -10, -10, 380, 660, 0, '#ffd9e4', 0);
      for (let x = 20; x < 360; x += 60) {
        line(g, x, 60, x + 8, 150, 2);
        ellipse(g, x + 8, 150, 20, 26, [PAL.red, PAL.yellow, PAL.mint, PAL.blue, PAL.purple, PAL.pink][(x / 60) | 0]);
      }
      box(g, -10, TABLE_Y - 6, 380, 200, 0, PAL.white, 0);
      box(g, -10, TABLE_Y - 10, 380, 14, 0, PAL.wood, 0);
    }

    function cake(g) {
      if (fit(g, 'candles/cake', CAKE.x, TABLE_Y + 6, CAKE.w, { anchor: 'bottom' })) return;
      const top = TABLE_Y - CAKE.h;
      ellipse(g, CAKE.x, TABLE_Y, CAKE.w / 2 + 12, 14, PAL.stone);
      box(g, CAKE.x - CAKE.w / 2, top + 20, CAKE.w, CAKE.h - 20, 12, PAL.cream);
      box(g, CAKE.x - CAKE.w / 2 + 2, top + 64, CAKE.w - 4, 14, 6, PAL.pink, 0);
      ellipse(g, CAKE.x, top + 20, CAKE.w / 2, 18, PAL.white);
      for (let i = 0; i < 5; i++) circle(g, CAKE.x - 80 + i * 40, top + 16, 9, PAL.red, 3);
    }

    // 도트 초(한 칸 2px, 너비 5칸): 잉크 외곽선 + 밝은 줄/면/그늘 + 사탕 줄무늬. 밑동은 크림에 한 칸 묻히고,
    // 그 위에 크림 턱(밝은 줄 + 그늘 줄)을 덧그려 케이크에 "꽂힌" 것처럼 보이게 한다. 불꽃은 작은 도트 불꽃 두 컷.
    const CANDLE = [
      ['#8ccaf2', '#c8e6fa', '#5ea2d6'],
      ['#ff9db0', '#ffd0d8', '#e8708a'],
      ['#8ed9a6', '#c9f2d5', '#5fb882'],
      ['#ffd95a', '#fff0a8', '#e8ac38'],
    ];
    const FLAME = [
      ['...k...', '..kok..', '..kok..', '.kooyk.', '.koyyk.', 'kooyyok', 'kooyyok', '.kkkkk.'],
      ['..k....', '..kok..', '..kook.', '.kooyk.', '.koyyk.', 'kooyyok', 'kooyyok', '.kkkkk.'],
    ];
    // 바람에 눕는 불꽃 · 꺼지기 직전 작은 불꽃 · 막 붙은 작은 불꽃(그리기 전용)
    const FLAME_BENT = ['.....k.', '....kok', '...kook', '..kooyk', '.koyyk.', 'kooyyok', 'kooyyok', '.kkkkk.'];
    const FLAME_TINY = ['.......', '.......', '.......', '....k..', '...kok.', '..kooyk', '.koyyok', '.kkkkk.'];
    const FLAME_NEW = ['.......', '.......', '.......', '...k...', '..kok..', '.kooyk.', '.koyyk.', '.kkkkk.'];
    const FLAME_PAL = { k: INK, o: '#ff9a3c', y: '#fff0a8' };
    function candle(g, i, lit, map = null, dx = 0) {
      const x = xs[i] - 6 + dx; // 초 왼쪽 끝(외곽선 포함 너비 10px = 5칸)
      const y = baseY(i);
      const h = hs[i];
      const [face, light, shade] = CANDLE[i % 4].map(toneColor);
      const white = toneColor('#ffffff');
      const top = y - h;
      g.fillStyle = INK;
      g.fillRect(x, top, 10, h + 2);
      g.fillRect(x + 2, top - 2, 6, 2);
      for (let j = 0; j < h; j += 2) {
        const col = [light, face, shade];
        for (let c = 0; c < 3; c++) {
          g.fillStyle = (j / 2 + c) % 4 === 0 ? white : col[c];
          g.fillRect(x + 2 + c * 2, top + j, 2, 2);
        }
      }
      // 크림 턱: 초 밑동을 덮는다(케이크 그림의 크림색 · 그늘색)
      g.fillStyle = toneColor('#fbf8ec');
      g.fillRect(x - 4, y, 18, 2);
      g.fillRect(x - 2, y - 2, 14, 2);
      g.fillStyle = toneColor('#e4cfc6');
      g.fillRect(x - 2, y + 2, 14, 2);
      // 심지 + 불꽃
      g.fillStyle = INK;
      g.fillRect(x + 4, top - 6, 2, 4);
      if (lit || map) pxMap(g, map ?? FLAME[Math.floor((lit + i * 90) / 140) % 2], FLAME_PAL, x - 2, top - 20);
    }
    // 꺼진 초의 연기(반투명) — 도트 층 alpha 로
    function smoke(g, i, smokeK) {
      const x = xs[i];
      const top = tipY(i);
      pixelLayer(g, (g) => {
        for (let k = 0; k < 3; k++) circle(g, x + Math.sin(k * 2 + smokeK * 3) * 4, top - 12 - k * 8 - (1 - smokeK) * 14, 3 + k, PAL.gray, 0);
      }, { box: { x: x - 16, y: top - 52, w: 32, h: 48 }, alpha: smokeK });
    }

    game.draw = (g, t) => {
      background(g);
      const tt = doneAt ?? t;

      // 나: 케이크 왼쪽 앞에서 케이크를 바라보고 볼을 부풀린다
      const lastBlow = blows.length ? blows[blows.length - 1] : null;
      const bd = lastBlow !== null ? t - lastBlow : -1; // 마지막으로 분 뒤 흐른 시간
      const blowing = bd >= 0 && bd < 120;
      const since = doneAt !== null ? t - doneAt : -1;
      let mood = 'focus';
      let pose = 'side';
      if (game.done) {
        mood = game.result.success ? 'happy' : creamAt !== null ? 'ouch' : 'sad';
        pose = game.result.success ? 'cheer' : undefined;
      }
      // 부는 순간에도 옆모습 그대로(팔을 케이크로 뻗지 않는다 — 입으로 부는 동작) → 몸 전체가 케이크 쪽으로 훅 숙였다가(60ms) 살짝 넘치며 돌아온다(260ms)
      const lean = bd >= 0 && bd < 260 && !game.done ? (bd < 60 ? easeOut(bd / 60) : 1 - easeBack(span(bd, 60, 260))) : 0;
      const joy = joyHop(game.done && game.result.success ? since - 80 : -1, 14);
      const idle = !game.done && bd < 0 ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0; // 숨 쉬듯 들썩
      const flinch = game.done && !game.result.success ? wobble(since, 320, 0.16) : 0; // 실패: 움찔
      // 그리는 높이만 장면 자료(scene.json 의 ground)만큼 옮긴다 — 식탁 뒤에 서서 윗몸이 식탁 너머로 보이게
      const sdy = scene.dy('ground');
      g.save();
      g.translate(0, sdy);
      bean(g, ME_X + lean * 7, FLOOR - joy.up, ME_S, { color: PAL.me, mood, squash: lean * 0.08 + idle + flinch + joy.squash, lean: lean * 0.2, pose });
      g.restore();
      // 식탁(그림의 식탁 뒤쪽 가장자리 아래 전부)을 내 몸 위에 다시 그린다 → 식탁 뒤에 선 것처럼. 자료가 없으면 앞 가장자리(LIP)부터
      g.save();
      g.beginPath();
      for (let x = 0; x < 180; x += 2) {
        const ey = Math.round(scene.surface('tableback', LIP, x));
        g.rect(x, ey, 2, 640 - ey);
      }
      g.clip();
      if (!drawPic(g, 'candles/bg', 0, 0, 360, 640, { anchor: 'topleft' })) box(g, -10, LIP, 200, 200, 0, PAL.white, 0);
      g.restore();

      cake(g);
      // 초·심지·불꽃: 뒷줄 먼저, 앞줄을 그 위에 (2px 격자에 바로 찍는다)
      const smokes = [];
      for (const row of [false, true]) {
        for (let i = 0; i < N; i++) {
          if (front(i) !== row) continue;
          const litAt = LIGHT0 + i * LSTEP;
          const outAt = blows[i];
          const isLit = tt >= litAt && (outAt === undefined || tt < outAt);
          const smokeK = outAt !== undefined && tt >= outAt ? Math.max(0, 1 - (t - outAt) / 700) : 0;
          if (smokeK > 0) smokes.push([i, smokeK]);
          // 불이 붙는 순간은 작은 불꽃부터 · 바람이 지나가면 남은 불꽃이 눕는다 · 꺼지는 초는 누웠다(50ms) 작아지며(100ms) 꺼지고 초가 바르르
          const od = outAt !== undefined && !failAt ? t - outAt : outAt !== undefined ? tt - outAt : -1;
          const map = od >= 0 && od < 50 ? FLAME_BENT : od >= 50 && od < 100 ? FLAME_TINY : isLit && tt - litAt < 90 ? FLAME_NEW : isLit && blowing && !game.done ? FLAME_BENT : null;
          candle(g, i, isLit ? t + 1 : 0, map, od >= 0 ? shakeAt(od, 80, 2).x : 0);
        }
      }
      for (const [i, k] of smokes) smoke(g, i, k);

      // 바람 줄기
      if (bd >= 0 && bd < 160 && creamAt === null) {
        const bx = ME_X + 54;
        const by = FLOOR - 84 * ME_S + sdy;
        const i = Math.min(N, blows.length) - 1;
        const u = easeOut(bd / 140);
        speedLines(g, bx + 26 + u * Math.max(20, xs[i] - bx - 60), by - 4, bd, { dir: 'right', dur: 160, n: 3, len: 22, w: 24, color: '#e6f6ff', edge: '#8fb8d6' });
        dustPuff(g, bx + 10, by + 8, bd, { n: 2, dur: 160, spread: 26, rise: 6, size: 2, dir: 1, color: '#e6f6ff', edge: '#8fb8d6' }); // 입김
      }
      if (joy.beat >= 0) sparkles(g, CAKE.x, TABLE_Y - CAKE.h - 6, since - 80, { n: 4, r: 70 });

      // 크림 퍽
      if (creamAt !== null) {
        const fy = FLOOR - 52 * ME_S + sdy; // 코·입 언저리(눈은 보이게)
        if (!fit(g, 'candles/cream', ME_X + 6, fy, 62 * popScale(t - creamAt, 160), {})) {
          for (let k = 0; k < 7; k++) circle(g, ME_X + Math.cos(k) * 20, fy + Math.sin(k * 1.7) * 14, 11, PAL.white, 3);
          circle(g, ME_X, fy - 20, 10, PAL.red, 3);
        }
        if (t - creamAt < 260) pixelLayer(g, (p) => burst(p, ME_X, fy, 40, 'rgb(255,253,247)'), { box: { x: ME_X - 60, y: fy - 60, w: 120, h: 120 }, alpha: 0.6 }); // 퍽 하는 순간만 — 계속 두면 얼굴이 통째로 가린다
      }

      // 위: 남은 초 / 신호
      if (!game.done) {
        if (tt < GO) label(g, tt < LIGHT0 + N * LSTEP ? '불 붙이는 중…' : '준비…', 180, 200, 30, PAL.purple);
        else label(g, '불어!', 180, 200, 44, PAL.orange);
        if (tt >= GO) {
          const left = Math.max(0, (LIMIT - tt) / (LIMIT - GO));
          pxGauge(g, 70, 234, 220, 20, left, { color: left > 0.3 ? 'mint' : 'rose' });
        }
      } else if (foulAt !== null) {
        label(g, '반칙!', 180, 200, 40, PAL.red);
      } else if (game.result.success) {
        label(g, `후~ ${N}개!`, 180, 200, 40, PAL.yellow);
      } else if (creamAt === null) {
        label(g, `${Math.max(0, N - blows.length)}개 남음`, 180, 200, 32, PAL.red);
      }
      if (oppOut && !game.done) label(g, `상대 ${oppOut}/${N}`, 296, 92, 15, PAL.opp);
    };
    return game;
  },
};
