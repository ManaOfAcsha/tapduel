import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxFrame, pxMap, frameFor , wobble, hop, span, easeOut, easeInOut, dustPuff, sparkles } from './art.js';

// 각진 사각형(면 + 잉크 테두리 lw px) — box(r=0)은 arcTo 경로라 벡터로 그려진다. 배경 그림의 문 자리(홀수 좌표)에 그대로 맞춘다
function rectPx(g, x, y, w, h, fill, lw = 0) {
  if (lw) { g.fillStyle = INK; g.fillRect(x, y, w, h); }
  g.fillStyle = fill;
  g.fillRect(x + lw, y + lw, w - 2 * lw, h - 2 * lw);
}

// 1층에서 엘리베이터를 탄다. 층 표시는 고장 나서 안 보인다. 한 층 올라갈 때마다 "띵".
// 목표 층(5~7층)에 도착한 띵 뒤, 다음 띵 전에 탭해서 내린다. 층 간격은 판마다 들쭉날쭉(시간으로 못 때움).
// 출발 전 탭 = 반칙. 다른 층에서 탭 = 그 층에서 내림(실패). 목표 층을 지나치면 실패. 점수 = 띵 뒤 빨리 내릴수록.
const FLOOR = 590; // 엘리베이터 바닥 (내가 선 곳)
const DOOR_B = 486; // 문 아래 끝 (배경 그림의 문턱)
const DOOR = { x0: 121, x1: 241, y0: 162 }; // 배경 그림의 문 자리
const DOOR_CX = (DOOR.x0 + DOOR.x1) / 2;
const ME_X = 290;
const ME_S = 1.35;
const LAMP = { x: DOOR_CX, y: 134 };

// 도착 종(11×11칸): 테 + 유리알. a/H/S = 켜짐·꺼짐에 따라 바뀌는 면·밝은 점·그늘
const BELL = [
  '...kkkkk...',
  '.kkrrrrrkk.',
  '.krHHaaark.',
  'krHHaaaaark',
  'krHaaaaaark',
  'kraaaaaaark',
  'kraaaaaaSrk',
  'kraaaaaSSrk',
  '.kraaaSSrk.',
  '.kkrrrrrkk.',
  '...kkkkk...',
];
// 풍선(11×18칸): 몸통 + 매듭 + 흔들리는 줄
const BALLOON = [
  '...kkkkk...',
  '.kkaaaaakk.',
  '.kaHHaaaak.',
  'kaHHaaaaaak',
  'kaHaaaaaaak',
  'kaaaaaaaaak',
  'kaaaaaaaaSk',
  'kaaaaaaaSSk',
  '.kaaaaaSSk.',
  '.kkaaaSSkk.',
  '...kaSk....',
  '...kkkk....',
  '....k......',
  '.....k.....',
  '.....k.....',
  '....k......',
  '....k......',
  '.....k.....',
];
const BALLOON_PALS = [
  { k: INK, a: '#ff8f96', H: '#ffe1e3', S: '#e8636f' },
  { k: INK, a: '#ffd95a', H: '#fff7c8', S: '#e8ac38' },
  { k: INK, a: '#8ed9a6', H: '#e2f8e8', S: '#5fb882' },
];
// 문짝 유리 반사(사선 두 줄)
const GLINT = ['....ww', '...ww.', '..ww..', '.ww...', 'ww....'];

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'elevator',
  name: '몇 층?',
  verb: '내려라!',
  hint: '띵 소리를 세다가 목표 층에서 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 7000,
  assets: ['bg'],
  format: (score) => `띵 뒤 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const F = 5 + Math.floor(rng() * 3); // 목표 층 5~7
    const kT = F - 1; // 목표 층에 닿는 띵 번호 (1층 출발 → 띵 1번 = 2층)
    const START = 750 / speed; // 문 닫히고 출발
    const ding = [START]; // ding[k] = k번째 띵 시각 (ding[0] = 출발)
    for (let k = 1; k <= kT + 1; k++) {
      let gap = 450 + rng() * 400;
      if (k === kT + 1) gap = Math.max(gap, 650); // 목표 층에서 내릴 시간은 넉넉히
      ding.push(ding[k - 1] + gap / speed);
    }
    const floorAt = (t) => {
      let k = 0;
      while (k + 1 < ding.length && t >= ding[k + 1]) k++;
      return 1 + k;
    };

    let pressAt = null;
    let outFloor = null;
    let foul = false;
    let passAt = null;
    let dingSeen = 0;
    let oppOut = false;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      pressAt = t;
      if (t < START) {
        foul = true;
        fx.shake(4, 180);
        return game.finish(false, 0, '아직 출발도 안 했다!');
      }
      outFloor = floorAt(t);
      sendLive?.({ out: 1 });
      fx.sfx('whoosh');
      if (outFloor === F) {
        fx.sfx('star');
        const r = t - ding[kT];
        return game.finish(true, -r, r < 350 / speed ? `${F}층! 칼같이 내렸다` : `${F}층 도착!`);
      }
      fx.shake(4, 200);
      game.finish(false, 0, `${outFloor}층에서 내렸다! (${F}층)`);
    };

    game.update = (t) => {
      if (game.done) return;
      while (dingSeen < ding.length && t >= ding[dingSeen]) {
        if (dingSeen > 0) fx.sfx('ding');
        dingSeen++;
      }
      if (t >= ding[kT + 1]) {
        passAt = t;
        fx.shake(3, 200);
        game.finish(false, 0, `${F}층을 지나쳤다!`);
      }
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 띵을 세다가 가끔 한 번 잘못 세고(빠를수록 더), 띵을 듣고 반응해서 탭한다.
      let k = kT;
      if (random() < 0.05 * speed * speed) k += random() < 0.5 ? -1 : 1;
      const at = (k <= kT ? ding[k] : ding[kT + 1]) + Math.max(150, gauss(270, 55));
      return (t) => t >= at && t < at + 60;
    };

    game.onLive = () => { oppOut = true; };

    // ---------- 그리기 ----------
    function cabin(g) {
      if (drawPic(g, 'elevator/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      box(g, -10, -10, 380, 660, 0, '#e9dcc4', 0);
      for (let x = 20; x < 360; x += 80) box(g, x, 120, 60, 400, 6, '#f3e8d4', 2);
      box(g, -10, FLOOR, 380, 100, 0, PAL.stone, 0);
      for (let x = 0; x < 360; x += 40) for (let y = FLOOR; y < 640; y += 40) if (((x + y) / 40) % 2 < 1) box(g, x, y, 40, 40, 0, PAL.stoneDark, 0);
      line(g, 0, FLOOR, 360, FLOOR, 4);
      line(g, 260, 420, 360, 420, 8, PAL.stoneDark);
    }

    function hallway(g, floor, ok) {
      // 문 너머: 그 층 복도와 층 번호 팻말
      const dw = DOOR.x1 - DOOR.x0;
      rectPx(g, DOOR.x0, DOOR.y0, dw, DOOR_B - DOOR.y0, ok ? '#fff2b8' : '#d9e3f2');
      // 허리 판벽 + 걸레받이 + 체크 바닥 (밋밋한 색면 대신 복도처럼 보이게)
      rectPx(g, DOOR.x0, DOOR_B - 112, dw, 68, ok ? '#ffe394' : '#c6d2e5');
      rectPx(g, DOOR.x0, DOOR_B - 114, dw, 2, ok ? '#e8ac38' : '#9fb0cc');
      for (let x = DOOR.x0 + 18; x < DOOR.x1; x += 24) rectPx(g, x, DOOR_B - 108, 2, 60, ok ? '#f3cc6c' : '#b1bfd6');
      rectPx(g, DOOR.x0, DOOR_B - 40, dw, 40, ok ? '#f0cf96' : '#b9c2d2');
      for (let i = 0; i < 6; i++) rectPx(g, DOOR.x0 + i * 20, DOOR_B - 36 + (i % 2 ? 18 : 0), 20, 18, ok ? '#e2b877' : '#a3adc0');
      rectPx(g, DOOR.x0, DOOR_B - 44, dw, 4, ok ? '#c98d4a' : '#7f8ba3');
      rectPx(g, DOOR.x0, DOOR_B - 46, dw, 2, INK);
      const plate = pxFrame(g, DOOR_CX - 40, DOOR.y0 + 90, 80, 58, { color: 'cream', depth: 2 });
      label(g, `${floor}층`, plate.cx, plate.cy, 30, ok ? PAL.green : PAL.red);
      if (ok) for (let i = 0; i < 3; i++) pxMap(g, BALLOON, BALLOON_PALS[i], DOOR.x0 + 19 + i * 30, DOOR.y0 + 164 - i * 6);
    }

    function doors(g, open) {
      const half = (DOOR.x1 - DOOR.x0) / 2;
      const o = Math.round((open * half * 0.92) / 2) * 2;
      const h = DOOR_B - DOOR.y0;
      g.save();
      g.beginPath();
      g.rect(DOOR.x0, DOOR.y0, DOOR.x1 - DOOR.x0, DOOR_B - DOOR.y0);
      g.clip();
      for (const [x, dir] of [[DOOR.x0 - o, -1], [DOOR_CX + o, 1]]) {
        // 철문짝: 밝은 윗줄·그늘 아랫줄, 오목한 판 두 장(유리 반사), 발판(리벳), 맞닿는 쪽 고무띠
        const y = DOOR.y0;
        rectPx(g, x, y, half, h, '#cfd6e2', 2);
        rectPx(g, x + 2, y + 2, half - 4, 2, '#f1f4f9');
        rectPx(g, dir < 0 ? x + 2 : x + half - 4, y + 4, 2, h - 8, '#e6eaf1');
        rectPx(g, dir < 0 ? x + half - 6 : x + 2, y + 2, 4, h - 4, '#7a8296');
        for (const [py, ph] of [[y + 18, 124], [y + 156, 108]]) {
          const px = x + (dir < 0 ? 8 : 12);
          rectPx(g, px, py, 40, ph, '#939cb0');
          rectPx(g, px + 2, py + 2, 38, ph - 2, '#f1f4f9');
          rectPx(g, px + 2, py + 2, 36, ph - 4, '#dde3ec');
          pxMap(g, GLINT, { w: '#f7f9fc' }, px + 7, py + 9);
          pxMap(g, GLINT, { w: '#f7f9fc' }, px + 15, py + 17);
        }
        const ky = y + 278;
        rectPx(g, x + 2, ky, half - 4, 2, '#7a8296');
        rectPx(g, x + 2, ky + 2, half - 4, h - 4 - (ky + 2 - y), '#aeb7c8');
        rectPx(g, x + 2, y + h - 6, half - 4, 4, '#939cb0');
        for (const rx of [x + 10, x + half - 12]) for (const ry of [ky + 8, y + h - 14]) rectPx(g, rx, ry, 2, 2, '#5f677b');
      }
      g.restore();
    }

    game.draw = (g, t) => {
      const tt = pressAt ?? passAt ?? t;
      const fl = floorAt(tt);
      const lastDing = ding.filter((d, k) => k > 0 && d <= tt).pop();
      const since = lastDing === undefined ? Infinity : tt - lastDing;
      const jolt = since < 120 && !game.done ? Math.sin(since / 12) * 2 : 0;
      g.save();
      g.translate(0, jolt);
      cabin(g);

      // 문: 출발 전엔 닫히는 중, 내릴 땐 열린다
      // 흐름(그리기 전용): 문은 스르륵 닫히다 쿵(살짝 덜컹) → 출발할 때 몸이 눌렸다 펴짐 → 띵마다 종이 통 튀고 몸이 들썩 → 내릴 땐 문이 휙 열리고(끝에서 감속) 폴짝폴짝 걸어 나가 착지
      const closing = tt < START ? 1 - easeInOut(Math.min(1, tt / (START * 0.8))) : 0;
      const exitK = pressAt !== null && !foul ? Math.min(1, (t - pressAt) / (300 / speed)) : 0;
      const shut = tt - START * 0.8; // 문이 닫힌 뒤
      if (shut >= 0 && shut < 120 && !game.done) g.translate(shut < 60 ? 2 : -2, 0);
      // 문틀(글씨 상자가 아니라 장식이라 fillRect 로 — pxFrame 은 화면 검사기에 글씨 틀로 잡힌다)
      rectPx(g, DOOR.x0 - 10, DOOR.y0 - 10, DOOR.x1 - DOOR.x0 + 20, DOOR_B - DOOR.y0 + 10, PAL.stoneDark, 2);
      if (exitK > 0) hallway(g, outFloor, outFloor === F);
      else if (closing > 0) hallway(g, 1, false);
      doors(g, Math.max(closing, easeOut(exitK)));

      // 문 위 층 표시 — 고장! (출발 전엔 1, 그다음은 ?)
      pxFrame(g, LAMP.x - 50, LAMP.y - 24, 100, 40, { color: { face: INK, light: '#5a3a44', shade: '#2a141b' } });
      const flash = since < 220;
      if (tt < START) label(g, '1', LAMP.x - 14, LAMP.y - 4, 26, PAL.orange);
      else {
        label(g, '?', LAMP.x - 14, LAMP.y - 4, 26, Math.floor(t / 140) % 3 ? '#6a6680' : PAL.orange);
        if (Math.floor(t / 300) % 4 === 0) pixelLayer(g, (p) => burst(p, LAMP.x - 34, LAMP.y - 18, 8, PAL.yellow, 6, 2), { box: { x: LAMP.x - 46, y: LAMP.y - 30, w: 24, h: 24 } });
      }
      const lampOn = flash && tt >= START;
      if (lampOn && !game.done) {
        const r = 18 + since / 10;
        pixelLayer(g, (p) => burst(p, LAMP.x + 24, LAMP.y - 4, r, PAL.yellow), { box: { x: LAMP.x + 20 - r, y: LAMP.y - 8 - r, w: 2 * r + 8, h: 2 * r + 8 } });
      }
      const bellUp = lampOn && !game.done ? Math.round(hop(since, 160, 5) / 2) * 2 : 0;
      pxMap(g, BELL, lampOn ? { k: INK, r: '#b9a26a', a: PAL.yellow, H: '#ffffff', S: '#e8ac38' } : { k: INK, r: '#565068', a: '#6a6680', H: '#8f8ba6', S: '#55516b' }, LAMP.x + 13, LAMP.y - 15 - bellUp);
      if (lampOn && !game.done) {
        label(g, '띵!', LAMP.x + 96, LAMP.y + 30 - hop(since, 180, 8), 34, PAL.yellow);
      }

      // 층 버튼판 (오른쪽 벽) — 목표 층 버튼에 불
      if (!pic('elevator/bg')) {
        box(g, 318, 330, 36, 140, 6, PAL.stone, 3);
        for (let i = 0; i < 7; i++) circle(g, 336, 455 - i * 18, 6, i + 1 === F ? PAL.orange : PAL.white, 2);
      }

      // 나: 문 쪽을 보고 선다 → 내릴 땐 문으로 걸어간다
      let mood = 'focus';
      let pose = 'side';
      let x = ME_X;
      let up = 0;
      let sq = 0;
      let lean = 0;
      const ed = pressAt !== null ? t - pressAt : -1; // 누른 뒤
      const walkT = 300 / speed;
      const stepHop = exitK < 1 ? hop(ed % 150, 150, 5) : 0; // 폴짝폴짝 걸음
      if (game.done) {
        if (game.result.success) {
          mood = 'happy'; pose = exitK < 1 ? 'walk' : 'cheer'; x = ME_X - easeOut(exitK) * 80;
          up = stepHop; lean = exitK < 1 ? 0.1 : 0; sq = wobble(ed - walkT, 260, 0.14);
          dustPuff(g, x, FLOOR + 2, ed - walkT, { n: 4, size: 3, spread: 24 });
          sparkles(g, DOOR_CX, DOOR.y0 + 200, ed - walkT, { n: 2, r: 40 });
        } else if (passAt !== null) { mood = 'ouch'; pose = undefined; up = hop(t - passAt, 220, 8); }
        else if (foul) { mood = 'sad'; pose = undefined; up = hop(ed, 200, 6); }
        else { mood = 'sad'; pose = exitK < 1 ? 'walk' : undefined; x = ME_X - easeOut(exitK) * 40; up = stepHop; }
      } else {
        if (flash && tt >= START) mood = 'surprised';
        // 출발 덜컹 + 띵마다 들썩(옆모습 그대로 — 얼굴 그림은 안 바뀐다)
        sq = wobble(tt - START, 280, 0.1) + wobble(since, 220, 0.07);
      }
      bean(g, x, FLOOR - up, ME_S, { color: PAL.me, mood, flip: true, pose, squash: sq, lean });
      g.restore();

      // 목표 쪽지
      const note = pxFrame(g, ...frameFor(70, 70, 220, 46, `1층 → ${F}층`, 30, { depth: 2 }), { color: 'cream', depth: 2 });
      label(g, `1층 → ${F}층`, note.cx, note.cy, 30, PAL.orange);
      if (!game.done) {
        const head = tt < START ? '문 닫힘…' : '띵 소리를 세라!';
        label(g, head, 180, 214, 18, PAL.white); // Galmuri 는 한 글자 = 1em 폭이라 22(→24)면 문틀 밖으로 나감
      } else if (foul) {
        label(g, '반칙!', 180, 214, 36, PAL.red);
      } else if (passAt !== null) {
        label(g, `${F + 1}층…?`, 180, 214, 30, PAL.red);
      }
      if (oppOut && !game.done) label(g, '상대가 내렸다!', 180, 238, 14, PAL.opp); // 문 안 안내 글씨 아래(쪽지·층 표시등과 안 겹치게)
    };
    return game;
  },
};
