import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ground, holdItem, label, line, pic, pixelLayer, poly, pxDisc, pxFrame, pxIcon, pxLine, pxMap, sky, burstLabel, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeOut, easeBack } from './art.js';

// 크레인에 매달린 블록이 좌우로 흔들린다. 탭하면 떨어뜨린다. 아래 블록 밖으로 삐져나온 부분은 잘려 나가서
// 다음 블록은 그만큼 좁아진다. 3개를 쌓으면 성공(남은 너비가 넓을수록 고득점). 빗나가거나 너무 가늘어지면 와르르.
const CX = 180;
const GROUND = 560;
const BASE_W = 156;
const BASE_TOP = 520;
const BH = 54; // 블록 높이
const HANG = 168; // 매달린 블록 위쪽 y
const JIB = 104; // 크레인 팔 y
const START_W = 132;
const MIN_W = 40;
const COUNT = 3;
const COLORS = ['#ff7b54', '#ffd23f', '#5fc3e4'];
// 층 표시: 밋밋한 원 대신 돌기 달린 작은 블록(도트). 아직 안 쌓은 층은 빈 블록.
const BRICK = [
  '.kkk.kkk.',
  '.klk.klk.',
  'kkkkkkkkk',
  'klllllllk',
  'kccccccck',
  'kccccccck',
  'ksssssssk',
  'kkkkkkkkk',
];
const BRICK_PALS = [
  { k: INK, c: COLORS[0], l: '#ffb39a', s: '#d9583a' },
  { k: INK, c: COLORS[1], l: '#fff0a8', s: '#e0a520' },
  { k: INK, c: COLORS[2], l: '#b4e6f5', s: '#3a9cc4' },
];
const BRICK_EMPTY = { k: INK, c: '#6b6488', l: '#857da3', s: '#544d70' };
// 꼭대기 깃발: 깃대 + 물결치는 삼각 깃발(밝은 윗줄 · 그늘 아랫줄)
const FLAG_PAL = { k: INK, w: '#fff6e3', y: PAL.yellow, r: PAL.red, h: '#ff9a9d', s: '#d93a40' };
const FLAG = [
  '.kk.',
  'kyyk',
  'kyyk',
  '.kkkkkk',
  '.kwkhhhkkk',
  '.kwkrrrhhhkkk',
  '.kwkrrrrrrhhhkk',
  '.kwkrrrrrrrrrrrkk',
  '.kwkrrrrrrrrrrrrrk',
  '.kwkrrrrrrrrrrrkk',
  '.kwkrrrrrrrssskk',
  '.kwkrrrsssskkk',
  '.kwkssskkk',
  '.kwkkkk',
  ...Array(16).fill('.kwk'),
];

export default {
  id: 'stack',
  name: '블록 쌓기',
  verb: '쌓아라!',
  hint: '블록이 탑 위에 올 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'block0', 'block1', 'block2', 'base'],
  poses: ['grabHappy'],
  format: (score) => `너비 ${Math.round(score)}`,
  create({ rng, speed, fx }) {
    const A = 108; // 흔들림 폭
    const period = 1000 / speed;
    const omega = (Math.PI * 2) / period;
    const fall = 320 / speed;
    const gap = 380 / speed; // 착지 후 다음 블록이 나올 때까지
    const firstAt = 250 / speed;
    const sides = [];
    for (let i = 0; i < COUNT; i++) sides.push(rng() < 0.5 ? -1 : 1);

    const tower = []; // { x, w, landAt }
    const pieces = []; // 잘려 나간 조각 { x, w, y, dir, at }
    let top = { x: CX, w: BASE_W };
    let cur = { idx: 0, readyAt: firstAt, w: START_W, phase0: (sides[0] * Math.PI) / 2 };
    let drop = null; // { x, at, w }
    let failInfo = null; // { x, w, y, at, dir }
    let perfectAt = -1e9;
    const game = makeGame();

    const swingX = (t) => CX + A * Math.sin(omega * (t - cur.readyAt) + cur.phase0);
    const ready = (t) => !game.done && drop === null && cur && t >= cur.readyAt;
    const landY = (i) => BASE_TOP - BH * (i + 1);

    game.press = (t) => {
      if (!ready(t)) return; // 떨어지는 중·다음 블록 준비 중 탭은 무시
      drop = { x: swingX(t), at: t, w: cur.w };
      fx.sfx('whoosh');
    };
    game.update = (t) => {
      if (game.done || !drop || t < drop.at + fall) return;
      const i = cur.idx;
      let { x, w } = drop;
      const left = Math.max(x - w / 2, top.x - top.w / 2);
      const right = Math.min(x + w / 2, top.x + top.w / 2);
      let ow = right - left;
      if (Math.abs(x - top.x) < 4) {
        // 거의 딱 맞으면 맞춰 준다 (잘림 없음)
        x = top.x;
        ow = Math.min(w, top.w);
        perfectAt = t;
        fx.sfx('star');
        fx.burst(x, landY(i) + BH, PAL.white, 12);
      }
      if (ow < MIN_W) {
        failInfo = { x, w, y: landY(i), at: t, dir: x >= top.x ? 1 : -1, miss: ow <= 0 };
        drop = null;
        cur = null;
        fx.sfx('hit');
        fx.shake(12, 400);
        fx.burst(x, landY(i) + BH, PAL.dirt, 20, 1.4);
        return game.finish(false, 0, ow <= 0 ? '빗나갔다!' : '와르르!');
      }
      if (perfectAt !== t) {
        // 잘린 조각(왼쪽 또는 오른쪽)
        if (x - w / 2 < left - 0.5) pieces.push({ x: (x - w / 2 + left) / 2, w: left - (x - w / 2), y: landY(i), dir: -1, at: t, c: COLORS[i] });
        if (x + w / 2 > right + 0.5) pieces.push({ x: (right + x + w / 2) / 2, w: x + w / 2 - right, y: landY(i), dir: 1, at: t, c: COLORS[i] });
        x = (left + right) / 2;
        fx.sfx('chop');
      } else {
        x = top.x;
      }
      fx.shake(4, 120);
      tower.push({ x, w: ow, landAt: t, c: COLORS[i] });
      top = { x, w: ow };
      drop = null;
      if (tower.length >= COUNT) {
        cur = null;
        fx.sfx('ding');
        fx.confetti(x, landY(i) - 20, 26);
        return game.finish(true, ow, ow >= START_W - 6 ? '완벽한 탑!' : '다 쌓았다!');
      }
      cur = { idx: i + 1, readyAt: t + gap, w: ow, phase0: (sides[i + 1] * Math.PI) / 2 };
    };

    // 봇: 블록이 나타나면 움직임을 보고(반응 시간), 블록이 탑 위를 지나가는 순간을 노려 탭. 손 오차 포함.
    game.bot = ({ gauss }) => {
      let planFor = -1;
      let tapAt = Infinity;
      return (t) => {
        if (!cur || drop) return false;
        if (planFor !== cur.idx) {
          planFor = cur.idx;
          const r = cur.readyAt;
          const s = Math.max(-1, Math.min(1, (top.x - CX) / A));
          const base = [Math.asin(s), Math.PI - Math.asin(s)];
          const earliest = r + Math.max(180, gauss(300, 60));
          let best = Infinity;
          for (let k = -1; k < 6; k++) {
            for (const b of base) {
              const tt = r + (b + k * Math.PI * 2 - cur.phase0) / omega;
              if (tt >= earliest && tt < best) best = tt;
            }
          }
          tapAt = best + gauss(0, 40);
        }
        return t >= tapAt && t < tapAt + 60;
      };
    };

    // sq = 눌림(밑변 기준: + 납작, − 길쭉) — 착지 출렁·낙하 늘어남(그리기 전용)
    function block(g, x, y, w, c, rot = 0, sq = 0) {
      g.save();
      if (sq) {
        g.translate(x, y + BH);
        g.scale(1 + sq * 0.5, 1 - sq);
        g.translate(-x, -y - BH);
      }
      g.translate(x, y + BH / 2);
      g.rotate(rot);
      // 생성 블록 그림: 너비가 계속 바뀌므로 양 끝(모서리)은 그대로, 가운데만 늘려 그린다(3분할).
      const im = pic(`stack/block${COLORS.indexOf(c)}`);
      if (im) {
        const sw = im.naturalWidth;
        const cap = Math.round(sw * 0.08);
        const dc = Math.min(w / 2, (cap * BH) / im.naturalHeight);
        g.imageSmoothingEnabled = false;
        g.drawImage(im, 0, 0, cap, im.naturalHeight, -w / 2, -BH / 2, dc, BH);
        g.drawImage(im, cap, 0, sw - cap * 2, im.naturalHeight, -w / 2 + dc, -BH / 2, Math.max(0, w - dc * 2), BH);
        g.drawImage(im, sw - cap, 0, cap, im.naturalHeight, w / 2 - dc, -BH / 2, dc, BH);
        g.restore();
        return;
      }
      box(g, -w / 2, -BH / 2, w, BH, 8, c);
      box(g, -w / 2 + 6, -BH / 2 + 6, Math.max(0, w - 12), 8, 4, 'rgba(255,255,255,0.4)', 0);
      if (w > 30) {
        line(g, -w / 2 + 12, 4, w / 2 - 12, 4, 3, 'rgba(43,35,64,0.25)');
        circle(g, -w / 2 + 10, 12, 3, 'rgba(43,35,64,0.35)', 0);
        circle(g, w / 2 - 10, 12, 3, 'rgba(43,35,64,0.35)', 0);
      }
      g.restore();
    }

    game.draw = (g, t) => {
      // 생성 배경(노을 하늘·먼 건물·흙바닥 y≈556)
      const hasBg = drawPic(g, 'stack/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (!hasBg) {
      sky(g, '#ffcf9e', '#fff3d6');
      circle(g, 286, 170, 38, '#ffe9a8', 0);
      // 먼 건물들
      for (const [x, w, h, c] of [[0, 60, 150, '#f0b98c'], [64, 46, 110, '#e8a8a0'], [250, 50, 130, '#e8a8a0'], [304, 60, 170, '#f0b98c']]) box(g, x, GROUND - h, w, h, 4, c, 0);
      ground(g, GROUND, PAL.dirt, '#a8703f');
      }

      // 크레인 (왼쪽 기둥 + 위쪽 팔) — 도트: 네모 점 사선 격자 + 잉크 기둥 + 버터 창틀 팔·조종실
      for (let y = JIB; y < GROUND; y += 28) {
        pxLine(g, 24, y, 44, y + 28, '#c9902c', 1);
        pxLine(g, 44, y, 24, y + 28, '#c9902c', 1);
      }
      g.fillStyle = INK;
      g.fillRect(18, JIB, 6, GROUND - JIB);
      g.fillRect(44, JIB, 6, GROUND - JIB);
      const jib = pxFrame(g, 4, JIB - 14, 352, 18, { color: 'butter' });
      g.fillStyle = '#b97c22';
      for (let x = 20; x < 346; x += 24) for (let k = 0; k < 5; k++) g.fillRect(x + k * 2, jib.y + 2 + k * 2, 2, 2);
      pxFrame(g, 8, JIB - 44, 52, 32, { color: 'butter' });
      pxFrame(g, 16, JIB - 38, 22, 18, { color: 'sky' });

      // 받침대
      if (!drawPic(g, 'stack/base', CX - BASE_W / 2 - 8, BASE_TOP - 2, BASE_W + 16, 80, { anchor: 'topleft' })) {
        box(g, CX - BASE_W / 2 - 8, BASE_TOP, BASE_W + 16, GROUND - BASE_TOP + 4, 6, PAL.stone);
        line(g, CX - BASE_W / 2, BASE_TOP + 18, CX + BASE_W / 2, BASE_TOP + 18, 3, PAL.stoneDark);
      }

      // 실패: 탑이 흔들리며 와르르
      let wob = 0;
      if (failInfo) wob = Math.sin((t - failInfo.at) / 50) * Math.max(0, 1 - (t - failInfo.at) / 700) * 0.06;
      // 방금 얹힌 블록: 납작 눌렸다 출렁이고, 탑 전체가 살짝 휘청했다 선다. 이음매 양옆으로 먼지.
      const lastLand = tower.length ? t - tower[tower.length - 1].landAt : -1;
      if (!failInfo && lastLand >= 0) wob = Math.sin(lastLand / 45) * 0.014 * Math.max(0, 1 - lastLand / 420);
      g.save();
      g.translate(CX, BASE_TOP);
      g.rotate(wob);
      g.translate(-CX, -BASE_TOP);
      tower.forEach((b, i) => {
        block(g, b.x, landY(i), b.w, b.c, 0, wobble(t - b.landAt, 300, 0.16, 1.5));
        dustPuff(g, b.x - b.w / 2, landY(i) + BH + 2, t - b.landAt, { n: 2, spread: 22, rise: 8, size: 3, dir: -1, dur: 300 });
        dustPuff(g, b.x + b.w / 2, landY(i) + BH + 2, t - b.landAt, { n: 2, spread: 22, rise: 8, size: 3, dir: 1, dur: 300 });
      });
      g.restore();
      // 잘린 조각이 떨어진다
      for (const p of pieces) {
        const d = Math.max(0, t - p.at);
        const yy = p.y + 0.0012 * d * d;
        if (yy < GROUND + 40) block(g, p.x + p.dir * d * 0.08, Math.min(GROUND - BH + 10, yy), p.w, p.c, p.dir * Math.min(1.2, d / 300));
      }
      // 빗나간 블록
      if (failInfo) {
        const d = t - failInfo.at;
        const fy = failInfo.miss ? Math.min(GROUND - BH, failInfo.y + 0.0016 * d * d) : Math.min(GROUND - BH, failInfo.y + 0.0011 * d * d);
        const rot = failInfo.dir * Math.min(1.5, d / 260);
        block(g, Math.max(30, Math.min(330, failInfo.x + failInfo.dir * Math.min(50, d * 0.1))), fy, failInfo.w, COLORS[Math.min(COUNT - 1, tower.length)], rot);
        burstLabel(g, failInfo.miss ? '빗나감!' : '와르르!', CX, 300, { size: 30, minSize: 18, color: PAL.red, fill: PAL.white, spikes: 11, minR: 36, maxR: 62 });
      }

      // 트롤리 + 케이블 + 매달린 블록 / 떨어지는 블록
      let tx = CX;
      if (drop) {
        tx = drop.x;
        g.fillStyle = INK;
        const hook = HANG - 6 - 34 * easeBack(span(t - drop.at, 0, 220)); // 놓는 순간 갈고리가 통 튀어 올라간다
        g.fillRect(Math.round(tx / 2) * 2 - 1, JIB, 2, hook - JIB);
        pxDisc(g, tx, hook, 5, PAL.gray);
        const u = Math.min(1, (t - drop.at) / fall);
        const y = HANG + (landY(cur.idx) - HANG) * u * u;
        block(g, drop.x, y, drop.w, COLORS[cur.idx], 0, -0.1 * u); // 떨어지며 살짝 길쭉
      } else if (cur && !game.done) {
        if (t >= cur.readyAt) {
          tx = swingX(t);
          g.fillStyle = INK;
          g.fillRect(Math.round(tx / 2) * 2 - 1, JIB, 2, HANG - 6 - JIB);
          pxLine(g, tx, HANG - 6, tx - cur.w / 2 + 10, HANG, INK, 1);
          pxLine(g, tx, HANG - 6, tx + cur.w / 2 - 10, HANG, INK, 1);
          block(g, tx, HANG, cur.w, COLORS[cur.idx]);
          // 그림자 안내선(도트 점선)
          g.fillStyle = 'rgba(58,29,38,0.3)';
          for (let y = HANG + BH + 6; y < landY(cur.idx) - 8; y += 14) g.fillRect(Math.round(tx / 2) * 2 - 1, y, 2, 6);
        } else {
          // 다음 블록 올리는 중 (케이블만 내려온다)
          const k = 1 - (cur.readyAt - t) / gap;
          tx = CX + A * (cur.phase0 > 0 ? 1 : -1) * k;
          g.fillStyle = INK;
          g.fillRect(Math.round(tx / 2) * 2 - 1, JIB, 2, Math.round((HANG - JIB) * k));
        }
      }
      pxFrame(g, tx - 14, JIB - 4, 28, 14, { color: 'night' });
      pxDisc(g, tx, JIB + 12, 4, PAL.gray);

      // 완벽 표시
      if (t - perfectAt < 500 && tower.length) {
        const i = tower.length - 1;
        label(g, '딱!', tower[i].x + 70, landY(i) + 10 - (t - perfectAt < 120 ? 4 : 0), 24, PAL.yellow);
        sparkles(g, tower[i].x, landY(i) + BH, t - perfectAt, { n: 4, r: 70 });
      }
      // 성공: 꼭대기 깃발 + 나
      const won = game.done && game.result.success;
      if (won) {
        const tp = tower[COUNT - 1];
        const fy = landY(COUNT - 1);
        pxMap(g, FLAG, FLAG_PAL, tp.x - 5, fy - 60);
        pxIcon(g, 'star', tp.x - 60, fy - 40, 2);
        pxIcon(g, 'star', tp.x + 66, fy - 70, 2);
        label(g, '완성!', CX, 236, 36, PAL.white);
      }
      // 층 표시
      for (let i = 0; i < COUNT; i++) pxMap(g, BRICK, i < tower.length ? BRICK_PALS[i] : BRICK_EMPTY, 291 + i * 20, 128);
      // 신호수 나: 탑 옆 땅(받침대 바닥선 y 598)에 서서 깃발로 크레인에 신호를 보낸다.
      const ME_X = 302;
      const ME_S = 1.2;
      const FEET = 598;
      const mood = game.done ? (won ? 'happy' : 'ouch') : drop ? 'surprised' : 'focus';
      // 대기: 옆모습 grab 으로 깃발을 앞으로 쥐고 흔든다 → 떨어뜨리는 순간·완성: reach(두 팔 번쩍)로 깃발을 치켜든다.
      // 무너지면 앞모습 어질(깃발은 손에서 축 늘어짐).
      const pose = mood === 'ouch' ? undefined : won ? 'grabHappy' : 'grab'; // 떨어뜨리는 동안은 자세를 안 바꾸고(툭 바뀌어 보인다) 깃발만 탑 쪽으로 홱 내린다
      // 몸짓: 떨어뜨리는 순간 꾹 눌렸다 쭉 펴지며 깃발을 치켜들고, 블록이 얹히면 같이 폴짝. 완성하면 깃발을 흔들며 폴짝폴짝.
      const dd = drop ? t - drop.at : -1;
      const landHop = !game.done && lastLand >= 0 ? hopArc(lastLand, 220, 9) : 0;
      const joy = joyHop(won ? lastLand - 80 : -1, 13);
      const sq = (dd >= 0 ? wobble(dd, 260, 0.14) : 0) + (!game.done && !drop ? wobble(lastLand - 220, 200, 0.1) + (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0) + joy.squash + (failInfo ? wobble(t - failInfo.at, 320, 0.16) : 0);
      const me = { color: PAL.me, mood, flip: true, look: -1, squash: sq, pose };
      const feet = FEET - landHop - joy.up;
      if (joy.land >= 0) dustPuff(g, ME_X, FEET, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      const limp = mood === 'ouch'; // 어질한 앞모습엔 쥔 앞발이 없다 → 늘어진 깃발은 몸 뒤에(먼저 그려 깃대 밑동이 몸에 가리게)
      if (!limp) bean(g, ME_X, feet, ME_S, me);
      // 손에 든 신호 깃발: 몸 → 깃대(쥔 점을 지나 아래로 조금 삐져나옴) → 쥔 앞발. grab 은 앞으로 뻗은 앞발, reach 는 탑 쪽(왼쪽) 위 앞발.
      const wave = (tt) => -0.3 + Math.sin(tt / 220) * 0.25;
      const ang = game.done ? (won ? -0.35 + Math.sin(t / 90) * 0.35 : -0.2 - (failInfo ? wobble(t - failInfo.at, 760, 0.9, 1.75) : 0)) : drop ? wave(drop.at) + (-1.05 - wave(drop.at)) * easeBack(dd / 150) : wave(t);
      holdItem(g, ME_X, feet, ME_S, me, (g, { x: hx, y: hy }) => pixelLayer(g, (p) => {
        p.translate(hx, hy);
        p.rotate(ang);
        line(p, 0, 14, 0, -84, 5, INK);
        line(p, 0, 14, 0, -84, 2, '#e8c07a');
        if (limp) {
          // 무너지면: 깃대는 옆구리에 끼운 채 휘청휘청하다 서고, 깃발 천은 팔랑거리다 축 늘어진다(예전엔 뻣뻣하게 옆으로 뻗어 있었다)
          const fd = failInfo ? t - failInfo.at : 1e9;
          const fl = fd < 900 ? Math.sin(fd / 70) * 4 * (1 - fd / 900) : 0;
          poly(p, [[0, -84], [-15 - fl, -70], [-9 + fl, -52], [0, -60]], PAL.red, 3);
        } else {
        poly(p, [[0, -84], [-34, -74], [0, -60]], won ? PAL.green : PAL.red, 3);
        poly(p, [[-5, -80], [-12, -78], [-12, -67], [-5, -64.5]], '#fff6e3', 0); // 신호 깃발의 흰 띠
        }
      }, { box: { x: hx - 100, y: hy - 100, w: 200, h: 140 } }));
      if (limp) bean(g, ME_X, feet, ME_S, me);
    };
    return game;
  },
};
