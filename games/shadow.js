import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, drawPic, label, line, star, pixelLayer, pxFrame, pxIcon, scene , wobble, hop, easeOut, dustPuff, speedLines, sparkles, burstLabel } from './art.js';

// 벽판에 모양 구멍이 하나 뚫려 있다. 나는 같은 모양 블록을 머리 위로 들고 있고, 블록은 빙글빙글 돈다.
// 블록이 구멍과 같은 각도(±12°)일 때 탭하면 던진 블록이 구멍으로 쏙. 아니면 벽에 쾅 튕겨 나온다.
// 모양은 전부 비대칭이라 반 바퀴 돌린 모양(거꾸로 된 그림자)은 오답 — 비슷해 보이는 가짜 정답.
// 시작 각도는 판마다 다르고, 첫 정답 순간은 0.9초 뒤 이후 → 시작하자마자 누르는 연타·꾹은 실패.
const SHAPES = {
  fish: [[1, 0], [0.62, -0.42], [0.05, -0.55], [-0.42, -0.3], [-1, -0.62], [-0.82, 0], [-1, 0.62], [-0.42, 0.3], [0.05, 0.55], [0.62, 0.42]],
  boot: [[-0.55, -1], [0.12, -1], [0.12, 0.25], [0.88, 0.4], [0.98, 1], [-0.55, 1]],
  house: [[-0.8, 0.95], [-0.8, -0.1], [0, -0.92], [0.36, -0.56], [0.36, -0.95], [0.62, -0.95], [0.62, -0.3], [0.8, -0.1], [0.8, 0.95]],
  flag: [[-0.62, 1], [-0.62, -1], [0.9, -0.62], [-0.38, -0.18], [-0.38, 1]],
  key: [[-1, -0.38], [-0.3, -0.38], [-0.3, -0.12], [1, -0.12], [1, 0.38], [0.7, 0.38], [0.7, 0.14], [0.45, 0.14], [0.45, 0.3], [0.2, 0.3], [0.2, 0.14], [-0.3, 0.14], [-0.3, 0.38], [-1, 0.38]],
};
const NAMES = Object.keys(SHAPES);
const COLORS = { fish: PAL.blue, boot: PAL.red, house: PAL.green, flag: PAL.purple, key: PAL.yellow };
const HOLE = { x: 180, y: 232, r: 66 };
const BOARD = { x: 34, y: 128, w: 292, h: 214 };
const FLOOR = 606;
const ME_X = 180;
const ME_S = 1.35;
const HOLD = { x: 180, y: 408, r: 54 }; // 머리 위 블록 자리
const TOL = 12; // 도

const deg = (a) => (a * 180) / Math.PI;
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

function shapePath(g, name, x, y, r, rot) {
  const pts = SHAPES[name];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  g.beginPath();
  pts.forEach(([px, py], i) => {
    const X = x + (px * c - py * s) * r;
    const Y = y + (px * s + py * c) * r;
    if (i) g.lineTo(X, Y);
    else g.moveTo(X, Y);
  });
  g.closePath();
}

export default {
  id: 'shadow',
  name: '그림자 맞추기',
  verb: '딱맞게!',
  hint: '블록이 구멍과 같은 각도일 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 7000,
  assets: ['bg'],
  format: (score) => `각도 오차 ${Math.round(-score)}°`,
  create({ rng, speed, fx, sendLive }) {
    const name = NAMES[Math.floor(rng() * NAMES.length)];
    const holeRot = rng() * Math.PI * 2;
    const dir = rng() < 0.5 ? 1 : -1;
    const wDeg = (125 + rng() * 40) * speed; // 도/초
    const period = (360 / wDeg) * 1000;
    // 첫 정답 순간: 0.9초 뒤 이후, 그리고 시작 각도가 구멍과 60° 이상 어긋나게 (한 바퀴 전 정답이 0초 근처에 오지 않게)
    const T1 = 900 / speed + rng() * (period * (300 / 360) - 900 / speed);
    const rot0 = holeRot - (dir * wDeg * T1) / 1000 * (Math.PI / 180);
    const blockRot = (t) => rot0 + (dir * wDeg * t) / 1000 * (Math.PI / 180);
    const END = T1 + period + 260 / speed; // 두 번째 기회까지
    const FLY = 260 / speed;

    let throwAt = null;
    let errDeg = 0;
    let oppThrow = null;
    let tickSeen = -1;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      throwAt = t;
      errDeg = Math.abs(wrapDeg(deg(blockRot(t) - holeRot)));
      sendLive?.({ err: Math.round(errDeg) });
      fx.sfx('whoosh');
      if (errDeg <= TOL) {
        fx.burst(HOLE.x, HOLE.y, PAL.yellow, 18);
        game.finish(true, -Math.round(errDeg), errDeg < 4 ? '딱 맞았다!' : '쏙 들어갔다!');
      } else {
        fx.shake(6, 220);
        game.finish(false, 0, Math.abs(errDeg - 180) < 30 ? '거꾸로였다!' : '모양이 안 맞아!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      const k = Math.floor(t / (period / 4));
      if (k !== tickSeen) { tickSeen = k; fx.sfx('tick'); }
      if (t >= END) game.finish(false, 0, '못 던졌다!');
    };

    game.bot = ({ gauss }) => {
      // 사람처럼: 도는 블록을 보고 맞는 순간을 미리 노린다 (손 오차는 시간 기준).
      const at = T1 + gauss(0, 62);
      return (t) => t >= at && t < at + 60;
    };

    game.onLive = (data) => { if (typeof data?.err === 'number') oppThrow = data.err; };

    game.draw = (g, t) => {
      if (!drawPic(g, 'shadow/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#e8ddff';
        g.fillRect(0, 0, 360, 640);
        for (let i = 0; i < 9; i++) star(g, 30 + i * 40, 90 + (i % 2) * 20, 5, PAL.white, 0);
        g.fillStyle = '#e2b47c';
        g.fillRect(0, 500, 360, 140);
      }
      // 벽판 + 구멍
      // 벽판: 도트 창틀(다리 두 개 + 크림 판 + 안쪽 판)
      const WOOD = { face: PAL.woodDark, light: '#a8703f', shade: '#6e411d' };
      // 다리 길이는 그리기 전용: 이 배경의 바닥(scene.json 의 stand 선)까지 닿게 늘인다 — 판·구멍(판정)은 그대로
      const LEG = 120 + scene.dy('stand');
      pxFrame(g, BOARD.x - 8, BOARD.y + BOARD.h - 6, 20, LEG, { color: WOOD });
      pxFrame(g, BOARD.x + BOARD.w - 12, BOARD.y + BOARD.h - 6, 20, LEG, { color: WOOD });
      scene.tag(g, 'stand', BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h - 6 + LEG, BOARD.w + 16, BOARD.h + LEG - 6);
      pxFrame(g, BOARD.x, BOARD.y, BOARD.w, BOARD.h, { color: 'cream', depth: 2 });
      pxFrame(g, BOARD.x + 10, BOARD.y + 10, BOARD.w - 20, BOARD.h - 24, { color: { face: '#ffe7b8', light: '#fff3d6', shade: '#f1d29a' }, ink: null });
      // 구멍: 각도가 판정이라 모양은 그대로 두고 도트 층으로(판 내내 안 움직임 → 캐시)
      pixelLayer(g, (p) => {
        shapePath(p, name, HOLE.x, HOLE.y, HOLE.r, holeRot);
        p.fillStyle = '#3a2f55';
        p.fill();
        p.lineWidth = 5;
        p.strokeStyle = INK;
        p.lineJoin = 'round';
        p.stroke();
      }, { box: { x: HOLE.x - HOLE.r - 8, y: HOLE.y - HOLE.r - 8, w: HOLE.r * 2 + 16, h: HOLE.r * 2 + 16 }, cache: `shadow-hole:${name}:${holeRot.toFixed(4)}` });

      const tt = throwAt ?? t;
      const rot = blockRot(tt);
      const ok = game.done && game.result.success;
      const thrown = throwAt !== null;
      const u = thrown ? Math.min(1, (t - throwAt) / FLY) : 0;

      // 나: 블록을 머리 위로 들고 있다 → 던진다
      let mood = 'focus';
      if (game.done) mood = ok ? 'happy' : 'ouch';
      // 못 던지고 끝나면(시간 끝) 팔을 내리고 어질한 앞모습 — 든 자세 그대로면 실패 표정이 안 보인다
      // 흐름(그리기 전용): 던지는 순간 꾹 눌렸다(0.05초) 쭉 늘어나며 폴짝(두 팔은 든 채 — 밀어 올림) → 착지 출렁·먼지 → 만세 / 어질.
      const pd = thrown ? t - throwAt : -1;
      const fly = thrown && u < 1; // 블록이 날아가는 동안은 던진 자세 그대로
      const pose = fly ? 'reach' : thrown || game.done ? (ok ? 'cheer' : undefined) : 'reach';
      const sq = pd < 0 ? 0 : pd < 50 ? 0.14 : pd < 50 + 200 ? -0.1 * Math.sin(((pd - 50) / 200) * Math.PI) : wobble(pd - 250, 240, 0.14);
      dustPuff(g, ME_X, FLOOR + 2, pd - 250, { n: 4, size: 3, spread: 26 });
      bean(g, ME_X, FLOOR - hop(pd - 50, 200, 12), ME_S, { color: PAL.me, mood: fly ? 'focus' : mood, pose, squash: sq });

      // 블록
      let bx = HOLD.x;
      let by = HOLD.y;
      let br = HOLD.r;
      let alpha = 1;
      if (thrown) {
        if (ok) {
          const e = easeOut(u); // 휙 날아가 구멍 앞에서 감속 → 쏙
          const k = t - throwAt - FLY;
          bx = HOLD.x + (HOLE.x - HOLD.x) * e;
          by = HOLD.y + (HOLE.y - HOLD.y) * e;
          br = (HOLD.r + (HOLE.r * 0.92 - HOLD.r) * e) * (1 - wobble(k, 220, 0.08)); // 쏙 들어가며 한 번 출렁
          alpha = 1 - Math.max(0, (t - throwAt - FLY) / 220);
        } else {
          // 벽에 쾅 → 튕겨 떨어진다
          const back = Math.max(0, (t - throwAt - FLY) / 380);
          const up = easeOut(Math.min(1, u));
          bx = HOLD.x + (HOLE.x - HOLD.x) * up + back * 150; // 옆으로 크게 튕겨 캐릭터 얼굴 위를 지나지 않게
          by = HOLD.y + (HOLE.y + 20 - HOLD.y) * up + back * back * 300 - hop(back * 380, 300, 26); // 벽에 맞고 통 튀어 올랐다 떨어진다
          br = HOLD.r + (HOLE.r * 0.95 - HOLD.r) * up;
        }
      } else {
        by += Math.sin(t / 120) * 3;
      }
      const brot = thrown && !ok ? rot + Math.max(0, t - throwAt - FLY) / 120 : rot;
      if (fly) speedLines(g, bx, by + br * 0.6, pd, { dir: 'up', dur: FLY, n: 3, len: 20, w: 56 });
      if (alpha > 0) {
        // 도는 블록: 각도가 판정이라 모양은 그대로 두고 도트 층으로
        pixelLayer(g, (p) => {
          shapePath(p, name, bx, by, br, brot);
          p.fillStyle = COLORS[name];
          p.fill();
          p.lineWidth = 5;
          p.strokeStyle = INK;
          p.lineJoin = 'round';
          p.stroke();
          // 반짝 무늬 (돌아가는 게 잘 보이게)
          const c = Math.cos(brot);
          const s = Math.sin(brot);
          const px = bx + (0.3 * c + 0.2 * s) * br;
          const py = by + (0.3 * s - 0.2 * c) * br;
          p.beginPath();
          p.arc(px, py, Math.max(3, br * 0.1), 0, Math.PI * 2);
          p.fillStyle = 'rgba(255,255,255,0.7)';
          p.fill();
        }, { box: { x: bx - br - 8, y: by - br - 8, w: br * 2 + 16, h: br * 2 + 16 }, alpha });
      }
      if (thrown && u >= 1) {
        if (ok) {
          const k = t - throwAt - FLY;
          if (k < 450) burstLabel(g, '', HOLE.x, HOLE.y, { r: 30 + k / 18, pop: k, fill: PAL.yellow, spikes: 12 });
          pxIcon(g, 'star', HOLE.x + 80, HOLE.y - 50, 3);
          pxIcon(g, 'star', HOLE.x - 84, HOLE.y + 40, 2);
          sparkles(g, HOLE.x, HOLE.y, k - 200, { n: 5, r: 84 });
        } else if (t - throwAt - FLY < 260) {
          const k = t - throwAt - FLY;
          burstLabel(g, '', HOLE.x, HOLE.y + 20, { r: 34, pop: k, fill: PAL.white, spikes: 10 });
          label(g, '쾅!', HOLE.x - 90, HOLE.y - 70 - hop(k, 180, 8), 34, PAL.red);
        }
      }
      if (game.done) {
        label(g, `${Math.round(errDeg)}° 어긋남`, 180, 380 - 0, 20, ok ? PAL.green : PAL.red);
      } else {
        label(g, '구멍과 같은 모양이 되면!', 180, 98, 20, PAL.white);
      }
      if (oppThrow !== null && !game.done) label(g, oppThrow <= TOL ? '상대 쏙!' : '상대 쾅!', 300, 480, 16, PAL.opp);
    };
    return game;
  },
};
