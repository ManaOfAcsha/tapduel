import { makeGame, hitRect, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, handOf, holdItem, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxDisc, pxFrame, pxIcon, pxLine, scene, toneColor, HELD_POSES, HELD_MS, doneClock, heldFace, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeOut, easeBack } from './art.js';

// 장난감 가게 선반에 장난감 여섯 개. 전등이 깜빡(어두운 화면 0.12초)할 때마다 그림이 A ↔ B로 바뀐다.
// B에서는 딱 하나가 다른 장난감으로 바뀌어 있다. 빈 화면을 끼우면 큰 변화도 잘 안 보인다(변화맹).
// 깜빡임이 끝나면(B 그대로) 바뀐 장난감을 직접 누른다 — 한 번에 결정(다른 장난감·빈 곳 = 실패).
// 보여 주는 동안 탭 = 반칙 → 연타·꾹은 이미 반칙. 점수 = 고르기까지 걸린 시간(빠를수록).
const TOYS = ['teddy', 'duck', 'car', 'robot', 'rocket', 'ball', 'drum', 'blocks'];
const SHELF_Y = [318, 474]; // 선반 윗면 (장난감 발 기준)
const SLOT_X = [78, 180, 282];
const TOY_W = 84;
const TOY_H = 86;
const FLOOR = 618;
const ME_X = 300;
const ME_S = 1.3;

const slotPos = (i) => ({ x: SLOT_X[i % 3], y: SHELF_Y[Math.floor(i / 3)] });
// 누르는 칸: 장난감 한 칸 = 가로 102 × 세로 136 (서로 붙어 있어 손가락이 조금 빗나가도 그 칸)
const HIT = [0, 1, 2, 3, 4, 5].map((i) => {
  const p = slotPos(i);
  return { x0: p.x - 51, x1: p.x + 51, y0: p.y - 112, y1: p.y + 24 };
});
const aimOf = (i) => ({ x: SLOT_X[i % 3], y: SHELF_Y[Math.floor(i / 3)] - 44 });

function fitBox(g, key, x, yBottom, maxW, maxH) {
  const img = pic(key);
  if (!img) return false;
  const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  return drawPic(g, key, x, yBottom, img.naturalWidth * k, img.naturalHeight * k, { anchor: 'bottom' });
}

function drawToy(g, type, x, y, s = 1) {
  if (fitBox(g, `spot/${type}`, x, y, TOY_W * s, TOY_H * s)) return;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  switch (type) {
    case 'teddy':
      circle(g, -18, -58, 10, PAL.brown); circle(g, 18, -58, 10, PAL.brown);
      ellipse(g, 0, -20, 24, 20, PAL.brown); circle(g, 0, -48, 20, PAL.brown);
      ellipse(g, 0, -42, 9, 7, '#e8c39a', 0); circle(g, -7, -52, 3, INK, 0); circle(g, 7, -52, 3, INK, 0);
      break;
    case 'duck':
      ellipse(g, 0, -20, 30, 20, PAL.yellow); circle(g, 14, -46, 15, PAL.yellow);
      poly(g, [[26, -48], [40, -44], [26, -40]], PAL.orange, 3); circle(g, 16, -50, 3, INK, 0);
      break;
    case 'car':
      box(g, -32, -34, 64, 24, 8, PAL.red); box(g, -18, -52, 34, 20, 6, PAL.skyLight);
      circle(g, -18, -10, 9, PAL.dark); circle(g, 18, -10, 9, PAL.dark);
      break;
    case 'robot':
      box(g, -20, -44, 40, 40, 6, PAL.stone); box(g, -14, -70, 28, 24, 6, PAL.stone);
      circle(g, -6, -58, 3, PAL.red, 0); circle(g, 6, -58, 3, PAL.red, 0); line(g, 0, -70, 0, -78, 3);
      break;
    case 'rocket':
      poly(g, [[0, -78], [14, -50], [14, -12], [-14, -12], [-14, -50]], PAL.white);
      poly(g, [[0, -78], [10, -58], [-10, -58]], PAL.red, 3);
      poly(g, [[-14, -26], [-24, -4], [-14, -12]], PAL.red, 3); poly(g, [[14, -26], [24, -4], [14, -12]], PAL.red, 3);
      break;
    case 'ball':
      circle(g, 0, -28, 27, PAL.blue); ellipse(g, 0, -28, 10, 27, PAL.white, 3); ellipse(g, 0, -28, 27, 6, 'rgba(255,90,95,0.8)', 0);
      break;
    case 'drum':
      box(g, -26, -42, 52, 38, 6, PAL.red); ellipse(g, 0, -42, 26, 8, PAL.cream, 3);
      line(g, -26, -36, 26, -10, 3, PAL.yellow); line(g, 26, -36, -26, -10, 3, PAL.yellow);
      break;
    default: // blocks
      box(g, -28, -26, 26, 24, 4, PAL.green); box(g, 2, -26, 26, 24, 4, PAL.blue); box(g, -13, -52, 26, 24, 4, PAL.orange);
  }
  g.restore();
}

export default {
  id: 'spot',
  name: '뭐가 바뀌었지?',
  verb: '바뀐거!',
  hint: '깜빡임 뒤 바뀐 장난감을 눌러!',
  input: 'point', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6200,
  pointer: true,
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  assets: ['bg', ...TOYS],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  create({ rng, speed, fx, sendLive }) {
    // 문제: 여섯 칸에 서로 다른 장난감, 정답 칸은 B에서 안 쓰인 장난감으로 바뀐다
    const pool = TOYS.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const A = pool.slice(0, 6);
    const answer = Math.floor(rng() * 6);
    const B = A.slice();
    B[answer] = pool[6 + Math.floor(rng() * 2)];

    // 깜빡임 순서: A(첫 보기는 길게) · 빈 · B · 빈 · A · 빈 · B → 훑기 (B 그대로)
    const LOOK = 720 / speed;
    const SHOW = 430 / speed;
    const BLANK = 120 / speed;
    const seq = [['A', LOOK], ['_', BLANK], ['B', SHOW], ['_', BLANK], ['A', SHOW], ['_', BLANK], ['B', SHOW]];
    const marks = [];
    let acc = 0;
    for (const [k, d] of seq) { marks.push({ k, t0: acc, t1: acc + d }); acc += d; }
    const SC0 = acc + 160 / speed; // 고르기 시작
    const END = SC0 + 3200 / speed;
    const frameAt = (t) => {
      if (t >= acc) return 'B';
      return marks.find((m) => t >= m.t0 && t < m.t1).k;
    };

    let pickAt = null;
    let pickSlot = -1;
    let foul = false;
    let oppPicked = false;
    let frameSeen = '';
    let goSeen = false;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    game.press = (t, pos) => {
      if (game.done) return;
      pickAt = t;
      if (t < SC0) {
        foul = true;
        fx.shake(5, 220);
        return game.finish(false, 0, '보는 중엔 손대지 마!');
      }
      pickSlot = hitRect(tapPos(pos), HIT);
      sendLive?.({ picked: 1 });
      const p = slotPos(answer);
      if (pickSlot === answer) {
        fx.sfx('ding');
        fx.burst(p.x, p.y - 40, PAL.yellow, 18);
        const ms = Math.round(t - SC0);
        game.finish(true, -ms, ms < 900 / speed ? '바로 찾았다!' : '찾았다!');
      } else if (pickSlot < 0) {
        fx.shake(4, 200);
        game.finish(false, 0, '장난감을 눌러야지!');
      } else {
        fx.shake(4, 200);
        game.finish(false, 0, '그건 안 바뀌었어!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      const f = frameAt(t);
      if (f !== frameSeen) {
        if (f === '_') fx.sfx('tick');
        frameSeen = f;
      }
      if (t >= SC0 && !goSeen) { goSeen = true; fx.sfx('blip'); }
      if (t >= END) game.finish(false, 0, '못 골랐다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 변화맹 — 빠를수록 바뀐 걸 놓치기 쉽고, 놓치면 짐작으로 고른다.
      // 찾았으면 바로, 못 찾았으면 한참 둘러보다 짐작. 손가락은 장난감 가운데에서 조금 빗나간다.
      const seen = random() < 0.9 - 0.3 * (speed - 1);
      const target = seen ? answer : Math.floor(random() * 6);
      const at = SC0 + reactMs(gauss, seen ? 650 : 1300, 160);
      const p = aimAt(aimOf(target), gauss, 10);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    function shelves(g) {
      if (drawPic(g, 'spot/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        // 배경 그림엔 윗줄 장난감 발밑(SHELF_Y[0])에 선반이 없다(장 밑 허공) → 장 밑에 붙은 선반 판을 그려 받친다(그리기 전용)
        pxFrame(g, 14, SHELF_Y[0], 332, 14, { color: { face: toneColor('#b9773f'), light: toneColor('#d79a5e'), shade: toneColor('#8a5428'), deep: toneColor('#6e411d') }, depth: 2 });
        scene.tag(g, 'shelf', 180, SHELF_Y[0], 332, 14);
        return;
      }
      g.fillStyle = '#ffe6ef';
      g.fillRect(0, 0, 360, 640);
      for (let x = 0; x < 360; x += 36) box(g, x, 64, 18, 520, 0, 'rgba(255,255,255,0.5)', 0);
      box(g, 18, 170, 324, 330, 12, '#d9a46e');
      box(g, 30, 182, 300, 306, 6, '#f6dcb6', 0);
      for (const y of SHELF_Y) box(g, 20, y - 2, 320, 16, 4, PAL.wood);
      g.fillStyle = '#c98d5a';
      g.fillRect(0, 560, 360, 80);
    }

    game.draw = (g, t) => {
      const tt = pickAt ?? t;
      shelves(g);
      const f = game.done && !foul ? 'B' : frameAt(tt);
      const toys = f === 'A' ? A : B;

      // 전등 (천장, 배경 그림에 있으면 그것을 쓴다): 빈 화면일 때 꺼진다
      if (!pic('spot/bg')) {
        line(g, 180, 64, 180, 96, 3);
        poly(g, [[156, 120], [204, 120], [192, 96], [168, 96]], PAL.yellow, 3);
        circle(g, 180, 124, 8, PAL.white, 3);
      }

      if (f !== '_') {
        for (let i = 0; i < 6; i++) {
          const p = slotPos(i);
          const hop = game.done && i === pickSlot && !foul ? Math.max(0, Math.sin(Math.min(1, (t - pickAt) / 260) * Math.PI)) * 16 : 0;
          drawToy(g, toys[i], p.x, p.y - hop);
        }
      }

      // 고를 때: 여섯 칸 모두 누를 수 있다는 표시(점선 틀). 고른 뒤: 고른 칸에 초록/빨강 틀.
      const choosing = tt >= SC0 && !game.done;
      if (choosing) {
        const k = Math.min(1, (t - SC0) / 160);
        g.save();
        g.globalAlpha = 0.75 * k;
        g.lineWidth = 3;
        g.strokeStyle = PAL.white;
        g.setLineDash?.([8, 6]);
        for (let i = 0; i < 6; i++) {
          const p = slotPos(i);
          g.strokeRect(p.x - 46, p.y - 100, 92, 104);
        }
        g.restore();
      }
      const at = game.done && !foul ? pickSlot : -1;
      const pd = at >= 0 ? t - pickAt : -1; // 고른 뒤 흐른 시간(그리기 전용)
      if (at >= 0) {
        const p = slotPos(at);
        const m = Math.round((6 * (1 - easeBack(span(pd, 0, 160)))) / 2) * 2; // 틀이 바깥에서 통 조여 든다
        g.save();
        g.lineWidth = 6;
        g.strokeStyle = INK;
        g.strokeRect(p.x - 46 - m, p.y - 96 - m, 92 + 2 * m, 100 + 2 * m);
        g.lineWidth = 3;
        g.strokeStyle = game.done ? (game.result.success ? PAL.green : PAL.red) : PAL.yellow;
        g.strokeRect(p.x - 46 - m, p.y - 96 - m, 92 + 2 * m, 100 + 2 * m);
        g.restore();
      }

      // 끝난 뒤: 정답 칸에 "원래 → 바뀐" 표시
      if (game.done && !foul && (pd < 0 || game.result.success || pd >= 220)) { // 틀린 칸을 골랐으면 한 박자 뒤에 정답이 뜬다
        const p = slotPos(answer);
        pxFrame(g, p.x - 40, p.y - 150, 80, 48, { color: 'cream' });
        drawToy(g, A[answer], p.x - 20, p.y - 108, 0.42);
        label(g, '→', p.x, p.y - 126, 16, PAL.red);
        drawToy(g, B[answer], p.x + 20, p.y - 108, 0.42);
        if (game.result.success) pixelLayer(g, (q) => burst(q, p.x + 34, p.y - 150, 12, PAL.yellow), { box: { x: p.x + 18, y: p.y - 166, w: 32, h: 32 } });
        if (game.result.success) sparkles(g, p.x, p.y - 50, pd - 120, { n: 4, r: 44 });
        else if (pickSlot >= 0) {
          const q = slotPos(pickSlot);
          pxLine(g, q.x - 22, q.y - 70, q.x + 22, q.y - 26, INK, 5);
          pxLine(g, q.x + 22, q.y - 70, q.x - 22, q.y - 26, INK, 5);
          pxLine(g, q.x - 22, q.y - 70, q.x + 22, q.y - 26, PAL.red, 3);
          pxLine(g, q.x + 22, q.y - 70, q.x - 22, q.y - 26, PAL.red, 3);
        }
      }

      // 나: 선반 오른쪽 아래, 고른 장난감을 지휘봉으로 가리킨다 (고르기 전엔 가운데 아래 칸)
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : foul ? 'ouch' : 'sad';
      else if (f === '_') mood = 'surprised';
      // 지휘봉을 쥔 동안 옆모습 grab(앞발이 봉을 쥔다). 결과가 나오면 앞모습으로 반응한다(성공 만세 / 실패 울상 / 반칙 어질).
      const holding = !game.done || (!foul && react(t) < HELD_MS); // 결과 직후엔 봉으로 가리킨 채 웃음·울상(반칙은 바로 어질)
      // 팔은 늘 짧은 grab 그대로(길게 뻗은 가리키기 그림은 안 쓴다) — 가리킴은 몸 숙임 12° + 폴짝 + 지휘봉이 그 칸으로 휙 도는 것으로 판다.
      const joy = joyHop(game.done && game.result.success ? pd - 420 : -1, 12);
      const up = (pd >= 0 ? hopArc(pd, 180, 5) : 0) + joy.up;
      const MY = FLOOR - up;
      const meOpts = {
        color: PAL.me, mood, flip: true, look: -1,
        squash: (pd >= 0 ? -0.06 * (1 - span(pd, 0, 180)) + wobble(pd - 180, 220, 0.1) : 0) + joy.squash,
        lean: holding ? (pd >= 0 ? 0.2 * easeOut(span(pd, 0, 90)) * (1 - 0.5 * span(pd, 300, 600)) : 0.05) : 0,
        pose: holding ? (game.done ? heldFace(game.result.success) : 'grab') : game.result.success ? 'cheer' : undefined,
      };
      if (pd >= 180) dustPuff(g, ME_X, FLOOR, pd - 180, { n: 2, spread: 16, size: 2, dur: 160 });
      if (joy.land >= 0) dustPuff(g, ME_X, FLOOR, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      const tp0 = slotPos(4);
      const tp1 = slotPos(at >= 0 ? at : 4);
      const aimK = at >= 0 ? easeBack(span(pd, 0, 140)) : 0; // 고르면 그 칸으로 휙(살짝 넘쳤다 돌아옴)
      const tp = { x: tp0.x + (tp1.x - tp0.x) * aimK, y: tp0.y + (tp1.y - tp0.y) * aimK };
      const len = 52;
      // 몸 → 지휘봉(쥔 점 조금 뒤에서 시작) → 쥔 앞발. 각도가 바뀌어 도트 층으로, 끝 별은 도트 부품
      const wand = (g, h) => {
        const ang = Math.atan2(tp.y - 30 - h.y, tp.x - h.x);
        const bx = h.x - Math.cos(ang) * 10;
        const by = h.y - Math.sin(ang) * 10;
        pixelLayer(g, (p) => {
          line(p, bx, by, h.x + Math.cos(ang) * len, h.y + Math.sin(ang) * len, 8, INK);
          line(p, bx, by, h.x + Math.cos(ang) * len, h.y + Math.sin(ang) * len, 4, PAL.yellow);
        }, { box: { x: h.x - len - 8, y: h.y - len - 8, w: len * 2 + 16, h: len * 2 + 16 } });
        pxIcon(g, 'star', h.x + Math.cos(ang) * (len + 6), h.y + Math.sin(ang) * (len + 6), 2);
      };
      // 결과 뒤: 봉은 가리키던 자리 그대로 몸 뒤에(밑동이 몸에 가려 손 없이 떠 보이지 않는다). 반칙이면 봉 없음
      if (!holding && mood !== 'ouch') wand(g, handOf(ME_X, FLOOR, ME_S, { ...meOpts, pose: 'grab' }));
      bean(g, ME_X, MY, ME_S, meOpts);
      if (holding) holdItem(g, ME_X, MY, ME_S, meOpts, wand);

      // 빈 화면: 전등이 꺼져 가게 전체가 어둡다
      if (f === '_') {
        g.fillStyle = 'rgba(30,24,52,0.94)';
        g.fillRect(0, 0, 360, 640);
      }

      if (!game.done) {
        const head = tt < SC0 ? '잘 봐! 뭐가 바뀌지?' : '바뀐 걸 눌러!';
        label(g, head, 180, tt < SC0 ? 232 : 192, 24, PAL.white);
      } else if (foul) {
        label(g, '반칙!', 180, 232, 40, PAL.red);
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
