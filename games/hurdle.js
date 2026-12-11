import { makeGame } from './util.js';
import { PAL, INK, bean, drawPic, pic, box, circle, clouds, label, line, pixelLayer, pxFrame, pxOval, sky, star, burstLabel, scene, shadow, poseShown, charIdOf, dustPuff, speedLines, joyHop, hop as hopArc, wobble, span, easeIn, easeOut, easeBack } from './art.js';

// 장애물 넘기: 콩이 저절로 달린다. 허들 앞에서 탭하면 점프(높이·길이 고정).
// 공중에서는 다시 못 뛴다. 너무 일찍 뛰면 내려오다 허들에 걸리고, 늦으면 몸으로 부딪친다.
// 허들 3개를 모두 넘으면 성공. 점수 = -(이상적인 점프 시각과의 평균 오차).
const RUN_X = 96; // 화면에서 콩이 서 있는 x
const JUMP_H = 120; // 점프 높이(px)
const HURDLE_H = 52; // 허들 높이(px)
const BODY = 16; // 콩 발치 반폭(px)
const BAR = 7; // 허들 반폭(px)
// 연출 시간(ms, 그리기 전용): 걸린 순간 멈춤 · 골인 뒤 미끄러지며 서는 시간
const TRIP_STOP = 50;
const SKID = 240;
const JUMP_OK = new Set(['tiger', 'snake', 'rooster', 'pig']);

// 그림 소품 크기 (그림 비율 그대로)
const GOAL_W = 100, GOAL_H = 86; // 결승 아치 (현수막 가운데가 비어 있어 흰 판을 뒤에 깐다)

// 생성 배경을 가로로 이어 붙여 흘린다. 이음매가 안 보이게 한 장 건너 좌우 반전.
// y0..y1 띠만 offset 만큼 흘린다 (관중석은 느리게, 트랙은 콩 속도로).
function bgBand(g, img, offset, y0, y1) {
  // 그림 네 귀퉁이의 진갈색 테두리 조각은 잘라 낸다
  const sx = Math.round(img.naturalWidth * 0.04), sw = img.naturalWidth - 2 * sx;
  const sy = Math.round(img.naturalHeight * 0.03), sh = img.naturalHeight - 2 * sy;
  const tile = 360;
  const first = Math.floor(offset / tile);
  for (let i = first; i <= first + 1; i++) {
    const x = Math.round(i * tile - offset); // 정수 좌표 — 이음매에 실선이 안 생기게
    g.save();
    g.beginPath();
    g.rect(x, y0, tile, y1 - y0);
    g.clip();
    g.imageSmoothingEnabled = false;
    if (((i % 2) + 2) % 2) {
      g.translate(x + tile, 0);
      g.scale(-1, 1);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, tile, 640);
    } else g.drawImage(img, sx, sy, sw, sh, x, 0, tile, 640);
    g.restore();
  }
}

// 도트 허들(옆에서 비스듬히 본 모습): 앞·뒤 기둥 두 개 + 달려오는 쪽으로 뻗은 발 + 뒤로 갈수록 올라가는 줄무늬 가로대.
// 판정과 맞춤: 가운데 x = 허들의 세계 x, 가로대 윗변 = 땅에서 50~56px(판정 높이 HURDLE_H 52), 기둥 사이 = 판정 반폭(BAR) 안팎.
// fallen 이면 달리는 쪽으로 넘어져 누운 모습(같은 격자, 90도 돌린 좌표). 모두 2px 격자 네모라 벡터가 없다.
const HTOP = HURDLE_H - 2; // 가까운 쪽 가로대 윗변 높이
const POST = '#cfc8d8', POST_D = '#9a91ad', H_RED = '#ff5a5f', H_RED_D = '#c93b4b', H_WHITE = '#fff6e3', H_WHITE_D = '#d9cdb8';
function hurdleArt(g, x, y, { fallen = false, done = false } = {}) {
  const x0 = Math.round(x / 2) * 2;
  const R = (c, dx, dy, w, h) => {
    g.fillStyle = c;
    if (fallen) g.fillRect(x0 + 26 - dy - h, y - 6 + Math.round(dx / 4) * 2, h, w);
    else g.fillRect(x0 + dx, y + dy, w, h);
  };
  if (!fallen) shadow(g, x0, y + 2, 30, 0.2); // 장면 조명(노을·밤)을 따르는 바닥 그림자
  scene.tag(g, 'hurdle', x0, y, 44, fallen ? 20 : HTOP + 8);
  const post = (dx, top, bot) => { // 기둥(너비 6) + 달려오는 쪽으로 뻗은 발
    R(INK, dx - 22, bot - 4, 30, 6);
    R(POST_D, dx - 20, bot - 2, 26, 2);
    R(INK, dx, top, 6, bot - top);
    R(POST, dx + 2, top, 2, bot - top - 2);
  };
  post(14, -HTOP + 6, -6); // 뒤 기둥
  post(-18, -HTOP + 12, 4); // 앞 기둥
  // 가로대: 10px 계단 네 칸(뒤로 갈수록 2px 위) — 칸마다 흰색/빨강
  for (let c = 0; c < 4; c++) {
    const dx = -20 + c * 10;
    const top = -HTOP - c * 2;
    const red = c % 2 === 1;
    R(INK, dx, top - 2, 10, 20);
    R(done ? '#8ed9a6' : red ? H_RED : H_WHITE, dx, top, 10, 14);
    R(done ? '#c9f2d5' : red ? '#ff8f96' : '#ffffff', dx, top, 10, 2);
    R(done ? '#5fb882' : red ? H_RED_D : H_WHITE_D, dx, top + 14, 10, 2);
  }
  R(INK, -22, -HTOP - 2, 2, 20);
  R(INK, 20, -HTOP - 8, 2, 20);
}

export default {
  id: 'hurdle',
  name: '장애물 넘기',
  verb: '뛰어라!',
  hint: '허들 앞에서 탭해서 점프',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  assets: ['bg', 'goal'],
  poses: ['runA', 'runB', 'jump'], // 선택 자세: 달리기 두 장·점프(있는 캐릭터만 — 없으면 걷기 그림 + 기울임 그대로)
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const v = 0.3 * speed; // 달리기 속도 px/ms
    const J = 560 / speed; // 점프 체공 시간
    // 허들이 콩 위치를 지나는 시각
    const pass = [];
    let at = (1100 + rng() * 350) / speed;
    for (let i = 0; i < 3; i++) {
      pass.push(at);
      at += (800 + rng() * 350) / speed;
    }
    const hx = pass.map((p) => p * v); // 허들의 세계 좌표 (콩의 세계 x = v·t)
    const ideal = pass.map((p) => p - J / 2); // 허들 위에서 꼭짓점이 오는 점프 시각
    const goal = pass[2] + 320 / speed;
    let jumpAt = null; // 지금 하고 있는 점프의 시작 시각
    const errs = [];
    let cleared = 0;
    let tripAt = null;
    let tripIdx = -1;
    const game = makeGame();

    const height = (t) => {
      if (jumpAt === null) return 0;
      const u = (t - jumpAt) / J;
      return u > 0 && u < 1 ? 4 * u * (1 - u) * JUMP_H : 0;
    };
    const airborne = (t) => jumpAt !== null && t - jumpAt < J;

    function collide(t) {
      const x = v * t;
      for (let i = cleared; i < 3; i++) {
        const d = hx[i] - x;
        if (d > BODY + BAR) break;
        if (d < -(BODY + BAR)) {
          cleared = i + 1;
          fx.sfx('blip');
          continue;
        }
        if (height(t) < HURDLE_H) {
          tripAt = t;
          tripIdx = i;
          fx.sfx('hit');
          fx.shake(10, 220);
          fx.burst(RUN_X + 20, 470 + scene.dy(), PAL.white, 14, 1.2);
          return game.finish(false, 0, d > 0 ? '쿵! 걸렸다' : '착지 실패!');
        }
      }
    }

    game.press = (t) => {
      if (game.done) return;
      collide(t);
      if (game.done || airborne(t)) return; // 공중에서는 못 뛴다
      jumpAt = t;
      fx.sfx('jump');
      // 이 점프로 넘을 허들 = 아직 안 넘은 첫 허들
      if (cleared < 3) errs[cleared] = t - ideal[cleared];
    };
    game.update = (t) => {
      if (game.done) return;
      collide(t);
      if (game.done) return;
      if (cleared >= 3 && t >= goal) {
        const avg = errs.reduce((s, e) => s + Math.abs(e), 0) / 3;
        fx.sfx('ding');
        fx.confetti(RUN_X, 380 + scene.dy(), 22);
        game.finish(true, -avg, avg < 40 / speed ? '완벽한 점프!' : '골인!');
      }
    };
    // 봇: 다가오는 허들을 보고 타이밍을 맞춘다. 사람 손 오차 ±70ms 안팎, 살짝 늦는 경향.
    game.bot = ({ gauss }) => {
      const plan = ideal.map((p) => p + gauss(15, 68));
      return (t) => plan.some((p) => t >= p && t < p + 60);
    };

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      const now = lost ? tripAt : won ? Math.min(t, goal + 200 / speed) : t;
      const cam = v * now; // 콩의 세계 x
      const bgImg = pic('hurdle/bg');
      if (bgImg) {
        bgBand(g, bgImg, cam * 0.25, 0, 468); // 하늘·관중석·잔디 (느리게)
        bgBand(g, bgImg, cam, 468, 640); // 트랙 (콩 속도)
        // 흐르는 트랙 줄 (속도감)
        for (let i = 0; i < 8; i++) {
          const x = ((i * 60 - cam) % 480 + 480) % 480 - 60;
          line(g, x, 505, x + 26, 505, 4, 'rgba(255,255,255,0.6)');
        }
        line(g, 0, 540, 360, 540, 3, 'rgba(255,255,255,0.75)');
      } else {
      sky(g, '#8fd3ff', '#e9f8ff');
      // 먼 배경(느리게 흐름)
      clouds(g, now, 110, 0.85);
      // 관중석 (느리게 흐름)
      box(g, -10, 270, 380, 180, 0, '#8a80bf', 4);
      g.globalAlpha = 0.45;
      const crowd = ['#ff9f1c', '#4d9de0', '#ff5a5f', '#ffd23f', '#3bb273', '#ff8fab', '#fffdf7'];
      const par = cam * 0.25;
      for (let row = 0; row < 5; row++) {
        if (row === 4) continue;
        const y = 296 + row * 30;
        box(g, -10, y + 10, 380, 8, 0, '#5a4f8f', 0);
        for (let i = 0; i < 12; i++) {
          const x = ((i * 34 + row * 17 - par) % 408 + 408) % 408 - 24;
          const c = crowd[(i * 3 + row * 5) % crowd.length];
          const hop = won || (i + row) % 3 === 0 ? Math.abs(Math.sin(now / 110 + i + row)) * 5 : 0;
          circle(g, x, y - hop, 10, c, 0);
          if (won && (i + row) % 2 === 0) line(g, x + 8, y - 8 - hop, x + 14, y - 22 - hop, 3);
        }
      }
      g.globalAlpha = 1;
      box(g, -10, 438, 380, 34, 0, '#8ed36c', 0);
      line(g, -10, 438, 370, 438, 4);
      for (let i = 0; i < 6; i++) {
        const x = ((i * 70 - cam * 0.6) % 420 + 420) % 420 - 40;
        box(g, x, 446, 46, 18, 4, i % 2 ? PAL.white : PAL.yellow, 3);
      }
      // 트랙
      g.fillStyle = '#e07a4f';
      g.fillRect(0, 470, 360, 170);
      g.fillStyle = '#c9653d';
      g.fillRect(0, 470, 360, 10);
      line(g, 0, 470, 360, 470, 4);
      line(g, 0, 540, 360, 540, 4, PAL.white);
      for (let i = 0; i < 8; i++) {
        const x = ((i * 60 - cam) % 480 + 480) % 480 - 60;
        line(g, x, 505, x + 26, 505, 4, 'rgba(255,255,255,0.6)');
      }
      }
      // 결승선
      const gx = RUN_X + (goal * v - cam) + 40;
      const gxs = Math.round(gx / 2) * 2;
      if (gx < 400) for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? PAL.white : INK; g.fillRect(gxs - 6, 470 + k * 28, 12, 28); } // 트랙에 칠한 줄 — 배경에 붙어 있다
      // 여기부터 "트랙 위에 서 있는 것"(결승 아치·허들·콩·먼지): 코드 상수는 땅 = 470 이지만 그림의 달리는 레인은 더 아래다.
      // 판정(높이·거리)은 그대로 두고 그리는 y만 장면 자료(scene.json 의 ground)만큼 옮긴다.
      g.save();
      g.translate(0, scene.dy('ground'));
      if (gx < 400) {
        if (pic('hurdle/goal')) {
          g.fillStyle = PAL.white;
          g.fillRect(gxs - 32, 394, 64, 30);
          drawPic(g, 'hurdle/goal', gx, 474, GOAL_W, GOAL_H, { anchor: 'bottom' });
          label(g, 'GOAL', gx, 409, 16, PAL.red);
        } else {
          line(g, gx - 30, 380, gx - 30, 470, 5);
          line(g, gx + 30, 380, gx + 30, 470, 5);
          box(g, gx - 38, 372, 76, 22, 6, PAL.white, 4);
          label(g, 'GOAL', gx, 383, 16, PAL.red);
        }
      }
      // 허들 (도트 그림 — 판정 x·높이에 맞춤)
      for (let i = 0; i < 3; i++) {
        const x = RUN_X + (hx[i] - cam);
        if (x < -40 || x > 420) continue;
        const knocked = lost && i === tripIdx;
        const fd = knocked ? t - tripAt - TRIP_STOP : 0;
        if (knocked && fd < 200) { // 걸린 허들: 달리는 쪽으로 기울며 넘어간다(그 뒤 누운 그림)
          g.save();
          g.translate(x + 22, 472);
          g.rotate(1.25 * easeIn(Math.max(0, fd) / 200));
          hurdleArt(g, -22, -2);
          g.restore();
        } else hurdleArt(g, x, 470, { fallen: knocked, done: i < cleared && !knocked });
        if (i < cleared && !knocked) pixelLayer(g, (p) => star(p, x, 470 - HURDLE_H - 22, 8, PAL.green, 2), { box: { x: x - 12, y: 470 - HURDLE_H - 34, w: 24, h: 24 } }); // 넘은 허들 표시
      }
      // 콩 — 한 흐름으로: 달리기(숙임·발 박자·뒷발 먼지) → 도약(늘어남·발밑 먼지) → 꼭짓점(다리 모음) → 착지(눌림 출렁·먼지) → 다시 달리기.
      // 걸리면: 쿵! 잠깐 멈춤 → 앞으로 굴러 넘어짐 → 통 튀고 눕는다. 골인하면: 뒤로 젖혀 미끄러지며 멈춤 → 폴짝폴짝. (전부 그리기 전용)
      const h = height(now);
      const air = h > 0;
      const running = !air && !game.done;
      const u = air ? (now - jumpAt) / J : 0; // 점프 진행 0..1
      const landed = jumpAt !== null && !air ? now - (jumpAt + J) : -1; // 착지 뒤 지난 시간
      // 선택 자세는 회장이 좋다고 한 것만 쓴다(용의 달리기, 호랑이·뱀·닭·돼지의 점프). 나머지는 기본 걷기 그림 + 몸 숙임·발 박자·먼지로 달린다.
      const cid = charIdOf(PAL.me);
      const hasRun = cid === 'dragon' && poseShown({ color: PAL.me, pose: 'runA' }) === 'runA' && poseShown({ color: PAL.me, pose: 'runB' }) === 'runB';
      const hasJump = JUMP_OK.has(cid) && poseShown({ color: PAL.me, pose: 'jump' }) === 'jump';
      // 걷기 그림은 art.js 가 실제 시계로 125ms 마다 넘긴다(발 디딘 장 ↔ 발 모은 장) → 들썩임·먼지를 그 박자에 맞춘다. 달리기 두 장은 게임 속도에 맞춰 직접 번갈아 그린다.
      const STEP = 95 / speed; // 달리기 박자 85~100ms(걷기 그림도 낱장 walkA·walkB 를 직접 번갈아 같은 박자로)
      const sp = now / STEP;
      const stepAge = (sp % 1) * STEP;
      const FEET = 472;
      if (lost) {
        const td = t - tripAt;
        const h0 = height(tripAt);
        const k = span(td, TRIP_STOP, TRIP_STOP + 320);
        const land = td - TRIP_STOP - 320;
        const up = h0 * (1 - easeIn(k)) + hopArc(td - TRIP_STOP, 320, 24) + (land >= 0 ? hopArc(land, 180, 8) : 0);
        const rot = 0.15 + 1.2 * easeBack(k);
        const sq = td < TRIP_STOP ? 0.12 : land >= 0 ? wobble(land, 280, 0.16) : -0.05 * Math.sin(k * Math.PI);
        if (land >= 0) dustPuff(g, RUN_X + 96, 470, land, { n: 5, spread: 36 });
        g.save();
        g.translate(RUN_X + 62 * easeOut(k), FEET - up);
        g.rotate(rot);
        bean(g, 0, 0, 1.15, k < 0.35 ? { color: PAL.me, mood: 'surprised', look: 1, squash: sq, pose: 'side' } : { color: PAL.me, mood: 'ouch', squash: sq });
        g.restore();
        if (td < 300) burstLabel(g, '', RUN_X + 14, 436, { r: 26, pop: td, fill: PAL.yellow, spikes: 8 });
        if (land >= 0) pixelLayer(g, (p) => {
          for (let i = 0; i < 3; i++) star(p, RUN_X + 66 + Math.cos(t / 150 + i * 2.1) * 30, 400 + Math.sin(t / 150 + i * 2.1) * 8, 7);
        }, { box: { x: RUN_X - 24, y: 384, w: 132, h: 80 } });
      } else {
        const wd = won ? t - goal : -1; // 골인 뒤 흐른 시간
        const skid = wd >= 0 && wd < SKID;
        const joy = joyHop(wd - SKID, 14);
        let pose;
        let lean = 0;
        let tilt = 0;
        let squash = 0;
        let lift = 0;
        if (air) {
          // 공중: 올라갈 땐 길게 늘어나 뒤로 젖히고, 꼭짓점에서 다리를 모으고, 내려올 땐 앞으로 숙이며 발을 뻗는다
          tilt = hasJump ? -0.12 * (1 - 2 * u) : 0.04 - 0.22 * (1 - 2 * u);
          squash = hasJump ? -0.06 * (1 - span(u, 0, 0.3)) : -0.14 * (1 - span(u, 0, 0.3)) + 0.05 * Math.sin(u * Math.PI) - 0.07 * span(u, 0.78, 1);
          pose = hasJump ? 'jump' : hasRun ? (u < 0.5 ? 'runA' : 'runB') : 'side'; // 그림이 없으면 발을 모은 옆모습으로 난다(늘어남 → 웅크림 → 뻗음은 몸 눌림으로)
        } else if (skid) { // 골인: 뒤로 젖히며 미끄러져 선다
          const k = wd / SKID;
          pose = 'side';
          lean = -0.2 * Math.sin(k * Math.PI);
          squash = 0.08 * (1 - k);
        } else if (running) {
          pose = hasRun ? (Math.floor(sp) % 2 ? 'runB' : 'runA') : Math.floor(sp) % 2 ? 'walkB' : 'walkA';
          lean = hasRun ? 0.06 : 0.22; // 달리기 그림은 이미 숙여 있다
          lift = Math.round(hopArc(stepAge, STEP, hasRun ? 3 : 4));
          if (landed >= 0) squash = wobble(landed, 260, 0.18);
        } else squash = joy.squash;
        const y = FEET - h - lift - joy.up;
        const off = air || joy.up > 1; // 발이 떴다
        // 공중에 떴을 때만 땅 그림자를 따로 그린다(높이 뜰수록 작게). 땅에서는 캐릭터 그림자 하나만 — 두 겹이면 발이 하나 더 있는 것처럼 보였다
        if (off) shadow(g, RUN_X, 474, 27 - (h + joy.up) * 0.1, 0.2);
        // 걸음 먼지는 몸 뒤에·뒷발보다 뒤쪽에 작게(발 위에 겹치면 발과 같은 크림색이라 "세 번째 발"로 보였다)
        if (running) dustPuff(g, RUN_X - 40, 470, stepAge, { n: 2, dur: 190, spread: 16, rise: 8, size: 2, dir: -1 });
        g.save();
        g.translate(RUN_X, y);
        g.rotate(tilt);
        if (off) { // 캐릭터 발밑 그림자가 공중까지 따라 올라오지 않게 발 아래를 잘라 낸다
          g.beginPath();
          g.rect(-120, -220, 240, 221);
          g.clip();
        }
        bean(g, 0, 0, 1.15, { color: PAL.me, mood: won ? 'happy' : 'focus', look: 1, squash, lean, pose });
        g.restore();
        // 발밑: 걸음마다 뒷발에서 날리는 작은 먼지 · 도약 먼지와 솟는 줄 · 착지 먼지 · 미끄러질 때 앞으로 밀리는 먼지 · 기쁨 폴짝 착지
        if (jumpAt !== null && !won) {
          dustPuff(g, RUN_X - 12 - (now - jumpAt) * v * 0.5, 470, now - jumpAt, { n: 4, spread: 26 });
          speedLines(g, RUN_X, y + 6, now - jumpAt, { dir: 'up', dur: 160, w: 40, len: 16 });
        }
        if (landed >= 0 && !won) dustPuff(g, RUN_X, 470, landed, { n: 5, spread: 36 });
        if (skid) dustPuff(g, RUN_X + 22, 470, wd, { n: 4, dur: SKID + 120, spread: 30, dir: 1 });
        if (joy.land >= 0) dustPuff(g, RUN_X, 470, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      }
      g.restore(); // 트랙 위 것들 끝
      // 진행 표시 (넘은 허들 수)
      for (let i = 0; i < 3; i++) {
        const cell = pxFrame(g, 112 + i * 48, 92, 40, 32, { color: i < cleared ? 'mint' : 'cream', depth: 2 });
        if (i < cleared) label(g, '✓', cell.cx, cell.cy, 20, PAL.white);
      }
      if (won) {
        burstLabel(g, '골인!', 180, 230 + Math.round(Math.sin(t / 80) * 4), { size: 42, minSize: 24, spikes: 12, minR: 72, maxR: 100 });
      } else if (lost) {
        label(g, '꽈당!', 180, 230, 48, PAL.white);
      }
    };
    return game;
  },
};
