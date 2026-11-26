import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, poly, pixelLayer, pxGauge } from './art.js';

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
    const xs = Array.from({ length: N }, (_, i) => CAKE.x + (i - (N - 1) / 2) * Math.min(26, 150 / N));
    const hs = Array.from({ length: N }, () => 34 + rng() * 14);
    const tilt = Array.from({ length: N }, () => (rng() - 0.5) * 0.12);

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
      fx.burst(xs[i], TABLE_Y - CAKE.h - hs[i] - 8, PAL.gray, 5, 0.4);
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

    function candle(g, i, lit, smokeK) {
      const x = xs[i];
      const base = TABLE_Y - CAKE.h + 22;
      const h = hs[i];
      g.save();
      g.translate(x, base);
      g.rotate(tilt[i]);
      box(g, -6, -h, 12, h, 4, [PAL.blue, PAL.pink, PAL.mint, PAL.yellow][i % 4], 3);
      for (let y = -h + 8; y < -2; y += 10) line(g, -5, y + 4, 5, y, 2, 'rgba(255,255,255,0.8)');
      line(g, 0, -h, 0, -h - 6, 2);
      if (lit) {
        const f = 1 + 0.08 * Math.sin((lit + i) / 60);
        ellipse(g, 0, -h - 15, 7 * f, 12 * f, PAL.orange, 2);
        ellipse(g, 0, -h - 12, 3.5, 6, PAL.yellow, 0);
      }
      g.restore();
    }
    // 꺼진 초의 연기(반투명) — 도트 층 alpha 로
    function smoke(g, i, smokeK) {
      const x = xs[i];
      const base = TABLE_Y - CAKE.h + 22;
      const h = hs[i];
      pixelLayer(g, (g) => {
        g.translate(x, base);
        g.rotate(tilt[i]);
        for (let k = 0; k < 3; k++) circle(g, Math.sin(k * 2 + smokeK * 3) * 5, -h - 14 - k * 10 - (1 - smokeK) * 16, 5 + k * 1.5, PAL.gray, 0);
      }, { box: { x: x - 20, y: base - h - 60, w: 40, h: 50 }, alpha: smokeK });
    }

    game.draw = (g, t) => {
      background(g);
      const tt = doneAt ?? t;

      // 나: 케이크 왼쪽 앞에서 케이크를 바라보고 볼을 부풀린다
      const lastBlow = blows.length ? blows[blows.length - 1] : null;
      const blowing = lastBlow !== null && t - lastBlow < 120;
      let mood = 'focus';
      let pose = 'side';
      if (game.done) {
        mood = game.result.success ? 'happy' : creamAt !== null ? 'ouch' : 'sad';
        pose = game.result.success ? 'cheer' : undefined;
      } else if (blowing) pose = 'grab';
      bean(g, ME_X, FLOOR, ME_S, { color: PAL.me, mood, squash: blowing ? -0.06 : 0, pose });
      // 식탁 앞쪽(천)을 내 다리 위에 다시 그린다 → 식탁 뒤에 선 것처럼
      g.save();
      g.beginPath();
      g.rect(0, LIP, 180, 640 - LIP);
      g.clip();
      if (!drawPic(g, 'candles/bg', 0, 0, 360, 640, { anchor: 'topleft' })) box(g, -10, LIP, 200, 200, 0, PAL.white, 0);
      g.restore();

      cake(g);
      // 초·심지·불꽃 = 한 도트 층(2px 격자)
      const smokes = [];
      pixelLayer(g, (g) => {
        for (let i = 0; i < N; i++) {
          const litAt = LIGHT0 + i * LSTEP;
          const outAt = blows[i];
          const isLit = tt >= litAt && (outAt === undefined || tt < outAt);
          const smokeK = outAt !== undefined && tt >= outAt ? Math.max(0, 1 - (t - outAt) / 700) : 0;
          if (smokeK > 0) smokes.push([i, smokeK]);
          candle(g, i, isLit ? t + 1 : 0, smokeK);
        }
      }, { box: { x: CAKE.x - 110, y: TABLE_Y - CAKE.h - 50, w: 220, h: 80 } });
      for (const [i, k] of smokes) smoke(g, i, k);

      // 바람 줄기
      if (blowing && !game.done) {
        const bx = ME_X + 54;
        const by = FLOOR - 84 * ME_S;
        const u = (t - lastBlow) / 120;
        pixelLayer(g, (g) => {
          for (let k = 0; k < 3; k++) line(g, bx + u * 40, by - 10 + k * 10, bx + 40 + u * 60, by - 16 + k * 12, 3, 'rgb(160,220,255)');
        }, { box: { x: bx - 4, y: by - 24, w: 112, h: 48 }, alpha: 0.9 });
      }

      // 크림 퍽
      if (creamAt !== null) {
        const fy = FLOOR - 66 * ME_S;
        if (!fit(g, 'candles/cream', ME_X + 6, fy, 96, {})) {
          for (let k = 0; k < 7; k++) circle(g, ME_X + Math.cos(k) * 30, fy + Math.sin(k * 1.7) * 22, 16, PAL.white, 3);
          circle(g, ME_X, fy - 20, 10, PAL.red, 3);
        }
        pixelLayer(g, (p) => burst(p, ME_X, fy, 50, 'rgb(255,253,247)'), { box: { x: ME_X - 60, y: fy - 60, w: 120, h: 120 }, alpha: 0.6 });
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
