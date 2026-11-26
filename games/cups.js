import { makeGame, hitRect, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxIcon } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 다람쥐 딜러가 컵 하나에 도토리를 넣고 컵 세 개를 3~5번 맞바꾼다.
// 섞기가 끝나면 도토리가 든 컵을 직접 누른다 — 한 번에 결정(빈 컵·컵 밖 = 실패). 점수 = 고르기까지 걸린 시간.
// 보여 주기·섞는 동안 탭하면 "손 대기 반칙".
const TABLE_Y = 436; // 컵이 놓이는 탁자 윗면 (배경 그림의 판매대 윗면)
const COUNTER_BACK = 420; // 판매대 윗면 뒤쪽 끝 — 다람쥐는 이 선 아래가 가려진다
const SLOT_X = [74, 158, 242];
const CUP_W = 72;
const CUP_H = 78;
const ME_X = 306;
const FLOOR = 600; // 판매대 앞 낙엽 바닥
const ME_S = 1.25;
const SQ_X = 158;
// 누르는 칸: 컵 한 개 = 가로 84(이웃 컵과 붙음) × 세로 150 (컵 위 들 손잡이 자리 ~ 탁자 앞까지)
const HIT = SLOT_X.map((x) => ({ x0: x - 42, x1: x + 42, y0: TABLE_Y - CUP_H - 46, y1: TABLE_Y + 28 }));

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

// 다람쥐 앞발 도트 그림 (k 외곽선 · o 털 · l 밝은 줄 · d 그늘)
const PAW = [
  '..kkkkkkkk..',
  '.kllooooook.',
  'kllooooooodk',
  'kooooooooodk',
  'kooooooooodk',
  'kookoookoodk',
  'kookoookoodk',
  'kddkdddkdddk',
  '.kk.kkk.kkk.',
];
const PAW_COLORS = { k: INK, o: '#f0a050', l: '#ffd9a8', d: '#d9823a' };

export default {
  id: 'cups',
  name: '컵 속 도토리',
  verb: '여기다!',
  hint: '눈으로 쫓다가 도토리 컵을 눌러!',
  input: 'point', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 7000,
  pointer: true,
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  assets: ['bg', 'cup', 'acorn', 'squirrel', 'wand'],
  create({ rng, speed, fx, sendLive }) {
    const acornCup = Math.floor(rng() * 3); // 도토리가 든 컵 번호 (컵 번호 = 처음 자리)
    const nSwap = 3 + Math.floor(rng() * 3); // 3~5번
    const swaps = [];
    let prev = -1;
    for (let i = 0; i < nSwap; i++) {
      let pair;
      do pair = Math.floor(rng() * 3); while (pair === prev && rng() < 0.7);
      prev = pair;
      swaps.push([[0, 1], [1, 2], [0, 2]][pair]); // 자리 a ↔ 자리 b
    }

    const LIFT0 = 200 / speed;
    const LIFT1 = 950 / speed; // 도토리 보여 주고 내려놓기 시작
    const DOWN = 200 / speed;
    const SH0 = 1250 / speed;
    const SW = 430 / speed; // 한 번 맞바꾸는 시간
    const SC0 = SH0 + nSwap * SW + 250 / speed; // 고르기 시작
    const END = SC0 + 2800 / speed;

    // 맞바꿀 때마다 각 컵이 어느 자리에 있는지
    const posAfter = [[0, 1, 2]];
    for (const [a, b] of swaps) {
      const p = posAfter[posAfter.length - 1].slice();
      const ca = p.indexOf(a);
      const cb = p.indexOf(b);
      p[ca] = b;
      p[cb] = a;
      posAfter.push(p);
    }
    const finalPos = posAfter[nSwap];
    const answer = finalPos[acornCup];

    let pickAt = null;
    let pickSlot = -1;
    let foul = false;
    let oppPicked = false;
    let swapSeen = 0;
    let goSeen = false;
    const game = makeGame();

    game.press = (t, pos) => {
      if (game.done) return;
      pickAt = t;
      if (t < SC0) {
        foul = true;
        fx.shake(5, 220);
        return game.finish(false, 0, t < SH0 ? '보는 중엔 손대지 마!' : '섞는 중엔 손대지 마!');
      }
      pickSlot = hitRect(tapPos(pos), HIT);
      sendLive?.({ picked: 1 });
      if (pickSlot === answer) {
        fx.sfx('ding');
        fx.burst(SLOT_X[answer], TABLE_Y - 40, PAL.yellow, 18);
        const ms = Math.round(t - SC0);
        game.finish(true, -ms, ms < 700 / speed ? '한눈에 찾았다!' : '찾았다!');
      } else if (pickSlot < 0) {
        fx.shake(4, 200);
        game.finish(false, 0, '컵을 눌러야지!');
      } else {
        fx.shake(4, 200);
        game.finish(false, 0, '빈 컵이다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (swapSeen < nSwap && t >= SH0 + swapSeen * SW) {
        swapSeen++;
        fx.sfx('whoosh');
      }
      if (t >= SC0 && !goSeen) { goSeen = true; fx.sfx('blip'); }
      if (t >= END) game.finish(false, 0, '못 골랐다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 맞바꿀 때마다 조금씩 놓칠 수 있고(빠를수록 더), 놓치면 짐작으로 고른다.
      let lost = false;
      for (let i = 0; i < nSwap; i++) if (random() < 0.035 * speed * speed) lost = true;
      // 쫓아왔으면 바로 누르고, 놓쳤으면 잠깐 망설이다 짐작. 손가락은 컵 가운데에서 조금 빗나간다.
      const target = lost ? Math.floor(random() * 3) : answer;
      const at = SC0 + reactMs(gauss, lost ? 900 : 480, 120);
      const p = aimAt({ x: SLOT_X[target], y: TABLE_Y - CUP_H / 2 }, gauss, 10);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    // 컵 c의 시각 t에서 위치: x, 들림 높이, 앞/뒤(맞바꿀 때 하나는 뒤로 돌아간다)
    function cupState(c, t) {
      if (t < SH0) return { x: SLOT_X[c], lift: 0, depth: 0 };
      const i = Math.min(nSwap, Math.floor((t - SH0) / SW));
      if (i >= nSwap) return { x: SLOT_X[finalPos[c]], lift: 0, depth: 0 };
      const from = posAfter[i][c];
      const to = posAfter[i + 1][c];
      if (from === to) return { x: SLOT_X[from], lift: 0, depth: 0 };
      const u = (t - SH0 - i * SW) / SW;
      const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
      const dir = to > from ? 1 : -1; // 오른쪽으로 가는 컵은 뒤로, 왼쪽으로 가는 컵은 앞으로 돈다
      return { x: SLOT_X[from] + (SLOT_X[to] - SLOT_X[from]) * e, lift: 0, depth: dir * Math.sin(u * Math.PI) };
    }

    // 컵을 옮기는 다람쥐 앞발: 컵 윗면을 뒤에서 덮어 쥔 손(발가락 셋). 도트 한 칸 = 2px.
    function drawPaw(g, cx, cy) {
      const x0 = Math.round(cx) - PAW[0].length;
      const y0 = Math.round(cy) - PAW.length;
      PAW.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const c = PAW_COLORS[row[i]];
          if (!c) continue;
          g.fillStyle = c;
          g.fillRect(x0 + i * 2, y0 + j * 2, 2, 2);
        }
      });
    }
    function drawCup(g, x, yBottom, s) {
      if (fit(g, 'cups/cup', x, yBottom, CUP_W * s, { anchor: 'bottom' })) return;
      const w = CUP_W * s;
      const h = CUP_H * s;
      poly(g, [[x - w / 2, yBottom], [x + w / 2, yBottom], [x + w * 0.34, yBottom - h], [x - w * 0.34, yBottom - h]], PAL.red);
      box(g, x - w * 0.42, yBottom - h * 0.55, w * 0.84, h * 0.16, 4, PAL.white, 0);
      ellipse(g, x - w * 0.18, yBottom - h * 0.75, 4 * s, 10 * s, 'rgba(255,255,255,0.5)', 0);
    }
    function drawAcorn(g, x, y) {
      if (fit(g, 'cups/acorn', x, y, 34, { anchor: 'bottom' })) return;
      ellipse(g, x, y - 14, 13, 15, '#c47a3c');
      ellipse(g, x, y - 26, 15, 8, PAL.brown);
      line(g, x, y - 34, x + 3, y - 40, 3);
    }

    game.draw = (g, t) => {
      const bgPic = drawPic(g, 'cups/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (!bgPic) {
        g.fillStyle = '#ffe2b0';
        g.fillRect(0, 0, 360, 640);
        for (let x = 0; x < 360; x += 60) circle(g, x + 20, 230, 50, x % 120 ? '#f59f45' : '#f2c14e', 0);
        for (let x = 0; x < 360; x += 40) box(g, x, 60, 40, 40, 0, (x / 40) % 2 ? PAL.white : PAL.red, 0);
        g.fillStyle = '#d6a06a';
        g.fillRect(0, FLOOR - 20, 360, 80);
      }
      const tt = pickAt ?? t;

      // 다람쥐 딜러: 탁자 뒤 (섞을 때 앞발이 컵 위로)
      const busy = tt >= SH0 && tt < SC0;
      const bob = busy ? Math.sin(tt / 60) * 4 : 0;
      g.save();
      g.beginPath();
      g.rect(0, 0, 360, COUNTER_BACK);
      g.clip();
      const sqOk = fit(g, 'cups/squirrel', SQ_X, COUNTER_BACK + 12 + bob, 196, { anchor: 'bottom' });
      g.restore();
      if (!sqOk) {
        ellipse(g, SQ_X + 52, TABLE_Y - 120, 26, 44, '#e08a3c');
        ellipse(g, SQ_X, TABLE_Y - 96 + bob, 36, 40, '#f0a050');
        circle(g, SQ_X - 12, TABLE_Y - 104 + bob, 4, INK, 0);
        circle(g, SQ_X + 12, TABLE_Y - 104 + bob, 4, INK, 0);
        poly(g, [[SQ_X - 10, TABLE_Y - 70 + bob], [SQ_X + 10, TABLE_Y - 70 + bob], [SQ_X, TABLE_Y - 62 + bob]], INK, 0);
      }

      // 탁자 (배경 그림이 없을 때만 — 그림에는 판매대가 있다)
      if (!bgPic) {
        box(g, -10, TABLE_Y - 6, 380, 26, 6, '#c98d5a');
        box(g, -10, TABLE_Y + 16, 380, 120, 0, PAL.wood);
      }

      // 도토리: 처음 보여 줄 때, 그리고 고른 뒤 정답 컵 아래
      const showLift = tt >= LIFT0 && tt < LIFT1 + DOWN;
      const liftK = showLift ? Math.min(1, (tt - LIFT0) / (120 / speed), (LIFT1 + DOWN - tt) / DOWN) : 0;
      const doneK = game.done && !foul ? Math.min(1, (t - pickAt) / 220) : 0;
      if (showLift) drawAcorn(g, SLOT_X[acornCup], TABLE_Y);
      if (doneK) drawAcorn(g, SLOT_X[answer], TABLE_Y);

      // 컵: 뒤로 도는 컵 먼저
      const cs = [0, 1, 2].map((c) => ({ c, ...cupState(c, tt) })).sort((a, b) => b.depth - a.depth);
      for (const cp of cs) {
        let lift = 0;
        const slot = tt >= SC0 ? finalPos[cp.c] : null;
        if (showLift && cp.c === acornCup) lift = 70 * liftK;
        if (doneK && (slot === pickSlot || slot === answer)) lift = 70 * doneK;
        const s = 1 - cp.depth * 0.12;
        const y = TABLE_Y - cp.depth * 10 - lift;
        if (busy && cp.depth !== 0) drawPaw(g, cp.x, y - CUP_H * s - 8); // 다람쥐 앞발
        drawCup(g, cp.x, y, s);
      }

      // 고를 때: 세 컵 위에 "눌러!" 점(살짝 통통). 고른 뒤: 고른 컵 위에 화살표(초록/빨강).
      if (tt >= SC0 && !game.done) {
        const k = Math.min(1, (t - SC0) / 160);
        // 통통 뛰는 노란 화살표 = 도트 층(나타날 때 alpha)
        pixelLayer(g, (g) => {
          for (let i = 0; i < 3; i++) {
            const ay = TABLE_Y - CUP_H - 26 - Math.abs(Math.sin(t / 160 + i)) * 5;
            poly(g, [[SLOT_X[i] - 15, ay - 16], [SLOT_X[i] + 15, ay - 16], [SLOT_X[i], ay + 2]], PAL.yellow, 3);
          }
        }, { box: { x: 0, y: TABLE_Y - CUP_H - 56, w: 360, h: 40 }, alpha: k });
      }
      const at = game.done && !foul ? pickSlot : -1;
      if (at >= 0) {
        const ax = SLOT_X[at];
        const ay = TABLE_Y - CUP_H - 94;
        const c = game.result.success ? PAL.green : PAL.red;
        pixelLayer(g, (g) => {
          poly(g, [[ax - 18, ay - 20], [ax + 18, ay - 20], [ax, ay + 4]], c, 4);
          box(g, ax - 7, ay - 42, 14, 24, 3, c, 4);
        }, { box: { x: ax - 24, y: ay - 48, w: 48, h: 58 } });
      }

      // 나: 탁자 오른쪽 앞에서 컵을 노려본다 → 고를 때 가리킨다
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : foul ? 'ouch' : 'sad';
      else if (tt >= LIFT0 && tt < LIFT1) mood = 'surprised';
      // 지시봉을 쥐고 컵을 겨누는 동안 옆모습 grab, 컵이 들리는 순간·결과는 앞모습 표정
      const me = { color: PAL.me, mood, flip: true, look: -1, pose: !game.done && mood !== 'surprised' ? 'grab' : undefined };
      const aiming = me.pose === 'grab';
      // 손가락 막대: 겨누는 동안(grab) 고른 컵(고르기 전엔 가운데 컵)을 향한다 — 몸 → 지시봉 → 쥔 앞발.
      // 앞모습(컵이 들릴 때·결과)엔 잠깐 발치 바닥에 내려놓는다 — 얼굴 앞이나 허공에 뜨지 않게.
      const h = aiming ? handOf(ME_X, FLOOR, ME_S, me) : { x: ME_X - 92, y: FLOOR - 8 };
      const tx = SLOT_X[at >= 0 ? at : 1];
      const ang = aiming ? Math.atan2(TABLE_Y + 10 - h.y, tx - h.x) : -0.08;
      const len = 40;
      const wand = () => {
        // 생성 도트 지시봉(별 끝이 오른쪽) — 쥔 점이 막대 몸통(그림 x≈50/256)에 오게 손에서 컵 쪽으로 회전
        g.save();
        g.translate(h.x, h.y);
        g.rotate(ang);
        const ok = drawPic(g, 'cups/wand', -12, -14, 58, 28, { anchor: 'topleft' });
        g.restore();
        if (!ok) {
          line(g, h.x - Math.cos(ang) * 8, h.y - Math.sin(ang) * 8, h.x + Math.cos(ang) * len, h.y + Math.sin(ang) * len, 8, INK);
          line(g, h.x - Math.cos(ang) * 8, h.y - Math.sin(ang) * 8, h.x + Math.cos(ang) * len, h.y + Math.sin(ang) * len, 4, PAL.yellow);
          star(g, h.x + Math.cos(ang) * (len + 6), h.y + Math.sin(ang) * (len + 6), 8, PAL.yellow, 3);
        }
      };
      if (!aiming) wand();
      bean(g, ME_X, FLOOR, ME_S, me);
      if (aiming) {
        wand();
        gripPaw(g, ME_X, FLOOR, ME_S, me);
      }

      if (!game.done) {
        const head = tt < SH0 ? '도토리를 봐!' : tt < SC0 ? '눈으로 쫓아!' : '도토리 컵을 눌러!';
        if (head) label(g, head, 180, 200, 28, PAL.white);
      } else if (foul) {
        label(g, '반칙!', 180, 200, 40, PAL.red);
      } else if (doneK && game.result.success) {
        pxBurst(g, SLOT_X[answer], TABLE_Y - CUP_H - 100, 22, PAL.yellow);
        pxIcon(g, 'star', SLOT_X[answer] - 34, TABLE_Y - 20, 2);
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
