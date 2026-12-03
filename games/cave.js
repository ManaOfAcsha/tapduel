import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, poly, pxDisc, pxGauge, pxMap, star, burstLabel , wobble, hop, span, easeIn, easeOut, dustPuff, speedLines, sparkles, shakeAt } from './art.js';

// 누르고 있으면 비행기가 올라가고, 떼면 내려간다. 구불구불한 동굴 벽에 닿지 않고 끝까지 버티면 성공.
// 그냥 꾹(천장 쾅), 가만히(바닥 쾅), 마구 연타(제자리 직진 → 굽은 벽에 쾅)로는 못 지나간다.
const PX = 92; // 비행기 x (화면)
const MID = 340;
const R = 9; // 비행기 판정 반지름(세로) — 그림(동체 높이 약 ±20)보다 넉넉히 작게: 스친 것 같아도 봐준다
const SEG = 250; // 굽이 간격(px)
const TOP_LIM = 86;
const BOT_LIM = 600;

// 도트 소품: 종유석(8×8칸) · 벽에 박힌 돌(6×4칸) · 벽 금 · 출구 밖 해(13×13칸)·구름·들꽃
const STAL_PAL = { k: INK, l: '#c79ac7', m: '#a874a8', d: '#7d527d' };
const STAL = ['kkkkkkkk', 'klmmmddk', 'klmmmddk', '.klmmdk.', '.klmmdk.', '..klmk..', '..klmk..', '...kk...'];
const ROCK_PAL = { k: '#452a4c', l: '#b98ab9', m: '#8f6396', d: '#5b3a63' };
const ROCK = ['.kkkk.', 'kllmmk', 'kmmmdk', '.kkkk.'];
const CRACK = ['k.....', '.k..k.', '..kk..', '..k...'];
const SUN_PAL = { y: '#ffd95a', o: '#ffb347', W: '#fff7c8' };
const SUN = [
  '......o......',
  '..o...o...o..',
  '...o.....o...',
  '....yyyyy....',
  '...yyWWyyy...',
  '...yWWyyyy...',
  'oo.yyyyyyy.oo',
  '...yyyyyyy...',
  '...yyyyyyy...',
  '....yyyyy....',
  '...o.....o...',
  '..o...o...o..',
  '......o......',
];
const CLOUD = ['....www.....', '..wwwwwww...', '.wwwwwwwwww.', 'wwwwwwwwwwww', '.ssssssssss.'];
const MEADOW_PAL = { p: '#ff8fab', W: '#ffffff', y: '#ffd95a', g: '#3f8a5e', G: '#5fb882' };
const MEADOW = [
  '.p.................y...',
  'pWp......g........yWy..',
  '.p......g.g........y...',
  '.g.....G...G.......g...',
];

export default {
  id: 'cave',
  name: '동굴 비행',
  verb: '날아라!',
  hint: '누르면 위로, 떼면 아래로',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'plane', 'crystal'],
  format: (score) => `벽과 거리 ${Math.max(1, Math.round(score))}점`,
  create({ rng, speed, fx }) {
    // 실기기 플레이 테스트 "너무 어렵다" → 느리게(0.17→0.135), 통로 넓게(178→214), 굽이 완만하게(70~102→46~72),
    // 오르내림 부드럽게(0.32→0.26, 반응 110→150ms), 판정 작게(R 13→9, 잔돌기 10→6px).
    const scroll = 0.135 * speed; // px/ms
    const vmax = 0.26 * speed; // 올라가는 최고 속도 px/ms
    const sink = 0.75; // 내려가는 속도는 그보다 느리다
    const tau = 150 / speed; // 속도 반응 시간
    const end = 5000 / speed;
    // 동굴 중심선 굽이: 처음은 곧게, 그다음부터 위아래로 번갈아 크게 휜다.
    const pts = [MID, MID];
    let sign = rng() < 0.5 ? -1 : 1;
    const total = scroll * end + 400;
    while (pts.length * SEG < total + SEG * 2) {
      pts.push(MID + sign * (50 + rng() * 28));
      sign = -sign;
    }
    const gapAt = (wx) => 200 - Math.min(1, wx / (scroll * end)) * 26 + Math.max(0, 1 - wx / 300) * 50; // 입구는 넓고 점점 좁아짐
    function centerAt(wx) {
      const i = Math.max(0, Math.floor(wx / SEG));
      const u = Math.max(0, wx / SEG - i);
      const a = pts[Math.min(i, pts.length - 1)];
      const b = pts[Math.min(i + 1, pts.length - 1)];
      const k = (1 - Math.cos(u * Math.PI)) / 2;
      return a + (b - a) * k;
    }
    // 울퉁불퉁한 잔돌기 (보기용 + 판정에도 포함 — 보이는 대로 부딪힌다)
    const bumps = [];
    for (let i = 0; i < 40; i++) bumps.push(rng());
    const rough = (wx, side) => {
      const i = Math.floor(wx / 40);
      const u = wx / 40 - i;
      const a = bumps[(i * 2 + side) % bumps.length];
      const b = bumps[((i + 1) * 2 + side) % bumps.length];
      return (a + (b - a) * u) * 6;
    };
    const ceilAt = (wx) => Math.max(TOP_LIM, centerAt(wx) - gapAt(wx) / 2 + rough(wx, 0));
    const floorAt = (wx) => Math.min(BOT_LIM, centerAt(wx) + gapAt(wx) / 2 - rough(wx, 1));

    let y = MID;
    let vy = 0;
    let holding = false;
    let last = 0;
    let endAt = null;
    let crashY = null;
    let minGap = Infinity;
    let flapAt = null; // 그리기 전용: 마지막으로 누른·뗀 시각(날갯짓 출렁) — 판정과 무관
    let dropAt = null;
    const game = makeGame();
    const camAt = (t) => t * scroll;

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      holding = true;
      if (!game.done) flapAt = t;
      fx.sfx('blip');
    };
    game.release = (t) => {
      if (game.done) return;
      game.update(t);
      if (holding && !game.done) dropAt = t;
      holding = false;
    };
    game.update = (t) => {
      if (game.done) return;
      let dt = t - last;
      last = t;
      // 고정 간격으로 쪼개 적분 (프레임 간격이 달라도 결과가 같게)
      while (dt > 0) {
        const h = Math.min(5, dt);
        dt -= h;
        const want = holding ? -vmax : vmax * sink;
        vy += (want - vy) * Math.min(1, h / tau);
        y += vy * h;
      }
      const wx = camAt(t) + PX;
      let hit = false;
      for (const dx of [-10, 0, 12]) {
        const c = ceilAt(wx + dx);
        const f = floorAt(wx + dx);
        if (y - R < c || y + R > f) hit = true;
        minGap = Math.min(minGap, y - R - c, f - (y + R));
      }
      if (hit) {
        endAt = t;
        crashY = y;
        fx.sfx('hit');
        fx.shake(12, 350);
        fx.burst(PX, y, PAL.orange, 22, 1.5);
        return game.finish(false, 0, '쾅!');
      }
      if (t >= end - 30) {
        endAt = t;
        fx.sfx('ding');
        fx.confetti(PX + 60, y, 24);
        return game.finish(true, Math.max(0, minGap), '빠져나왔다!');
      }
    };

    // 봇: 화면에 보이는 앞쪽 동굴 가운데를 노린다. 내 위치는 반응 지연만큼 늦게 보고(관성은 대충 보정),
    // 손가락은 끊어 누르며(약 250ms 주기) 누르는 비율로 높이를 맞춘다. 조준·손떨림 오차 포함.
    // 예전 봇(반응 250ms·130ms 주기·조준 오차 12px)은 실제 사람보다 훨씬 잘해서 "너무 어렵다"를 못 잡았다 →
    // 서툰 사람 쪽으로 맞췄다(반응 345ms·250ms 주기·오차 29px). 이 봇으로 예전 동굴은 12%, 지금 동굴은 88%.
    game.bot = ({ gauss }) => {
      const delay = Math.max(170, gauss(345, 50));
      const lead = Math.max(80, gauss(260, 60));
      const comp = Math.max(0.3, gauss(1.0, 0.2)); // 관성 보정 감각
      const cycle = Math.max(90, gauss(250, 30));
      const hist = [];
      let aimNoise = 0;
      let noiseAt = 0;
      return (t) => {
        hist.push([t, y, vy]);
        while (hist.length > 2 && hist[1][0] <= t - delay) hist.shift();
        const [, sy, svy] = hist[0];
        if (t >= noiseAt) {
          aimNoise = gauss(0, 29);
          noiseAt = t + 350;
        }
        const wx = camAt(t + lead) + PX;
        const target = (ceilAt(wx) + floorAt(wx)) / 2 + aimNoise;
        const guess = sy + svy * delay * comp;
        const duty = Math.max(0, Math.min(1, sink / (1 + sink) + (guess - target) / (190 * speed)));
        return (t % cycle) / cycle < duty;
      };
    };

    game.draw = (g, t) => {
      const tt = endAt !== null ? endAt : t;
      const cam = camAt(tt);
      // 배경: 어두운 동굴 + 멀리 보이는 바위(시차)
      // 생성 배경(동굴 안쪽 벽)은 고정, 수정 장식만 시차로 흘러간다. 벽(판정 지형)은 아래에서 도형으로 정확히 그린다.
      const hasBg = drawPic(g, 'cave/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (!hasBg) {
      g.fillStyle = '#2b2440';
      g.fillRect(0, 0, 360, 640);
      }
      for (let i = 0; i < 8 && !hasBg; i++) {
        const x = ((i * 97 - cam * 0.3) % 460 + 460) % 460 - 50;
        ellipse(g, x, 200 + ((i * 131) % 300), 40 + (i % 3) * 16, 24 + (i % 2) * 14, '#3a3158', 0);
      }
      // 반짝이는 수정
      for (let i = 0; i < 6; i++) {
        const x = ((i * 151 - cam * 0.5) % 480 + 480) % 480 - 60;
        const yy = 150 + ((i * 89) % 380);
        if (!drawPic(g, 'cave/crystal', x, yy, 22 + (i % 3) * 6, 22 + (i % 3) * 6, { alpha: 0.85 })) poly(g, [[x, yy - 12], [x + 6, yy], [x, yy + 12], [x - 6, yy]], ['#8be0c3', '#c7b8ea', '#ff8fab'][i % 3], 0);
      }
      // 출구 빛 (끝 무렵 오른쪽에서 다가온다)
      const exitX = PX + scroll * end - cam + 40;
      if (exitX < 460) {
        const cy = centerAt(scroll * end + PX);
        const ex = exitX + 60;
        const exitBox = { x: ex - 114, y: cy - 134, w: 228, h: 268 };
        pixelLayer(g, (p) => ellipse(p, ex, cy, 110, 130, '#fff3b0', 0), { box: exitBox, alpha: 0.5 });
        pixelLayer(g, (g) => {
        ellipse(g, ex, cy, 70, 92, '#bfe8ff', 4);
        g.save();
        g.beginPath();
        g.ellipse(ex, cy, 68, 90, 0, 0, Math.PI * 2);
        g.clip();
        pxMap(g, SUN, SUN_PAL, ex + 6, cy - 54);
        pxMap(g, CLOUD, { w: '#ffffff', s: '#dff1ff' }, ex - 44, cy - 14);
        ellipse(g, ex - 50, cy + 74, 60, 34, '#8fd08a', 0);
        ellipse(g, ex, cy + 80, 90, 40, PAL.grass, 0);
        pxMap(g, MEADOW, MEADOW_PAL, ex - 28, cy + 50);
        g.restore();
        }, { box: exitBox });
      }
      // 천장/바닥 벽
      const step = 8;
      const ceil = [[-10, 0]];
      const flo = [[-10, 640]];
      for (let x = -8; x <= 368; x += step) {
        ceil.push([x, ceilAt(cam + x)]);
        flo.push([x, floorAt(cam + x)]);
      }
      ceil.push([370, 0]);
      flo.push([370, 640]);
      // 도트 그림처럼 6단 색띠(부드러운 그라데이션 대신)
      const BANDS = ['#4e3256', '#5b3a63', '#694370', '#784d7f', '#8a5a90', '#a06aa3'];
      const banded = (y0, y1, cols) => {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        cols.forEach((c, i) => { gr.addColorStop(i / cols.length, c); gr.addColorStop((i + 1) / cols.length, c); });
        return gr;
      };
      const gc = banded(80, 340, BANDS);
      const gf = banded(340, 600, [...BANDS].reverse());
      // 벽은 판정과 같은 기하(ceilAt/floorAt) 그대로 — 2px 도트 격자로 구워 계단 가장자리로
      pixelLayer(g, (g) => {
      poly(g, ceil, gc, 5);
      poly(g, flo, gf, 5);
      });
      // 벽 무늬(박힌 돌·금) + 종유석 — 도트 지도로 (예전 세모·동그라미 자리 그대로)
      for (let i = 0; i < 9; i++) {
        const wx0 = Math.floor(cam / 50) * 50 + i * 50;
        const x = wx0 - cam;
        const c = ceilAt(wx0);
        const f = floorAt(wx0 + 25);
        const odd = ((wx0 / 50) % 2 + 2) % 2 >= 1;
        pxMap(g, odd ? CRACK : ROCK, ROCK_PAL, x + 19, f + 18);
        pxMap(g, odd ? ROCK : CRACK, ROCK_PAL, x + 4, c - 28);
        if (i % 2 === 0) pxMap(g, STAL, STAL_PAL, x - 8, c - 2);
      }
      // 시작/끝 표지
      if (cam < 30) label(g, 'START', 76 - cam, MID - 120, 18, PAL.yellow); // 느려진 스크롤에서도 글씨가 화면 왼쪽 밖으로 잘리기 전에 사라지게

      // 비행기
      let py = endAt !== null ? (crashY ?? y) : y;
      const after = endAt !== null ? t - endAt : 0;
      const crashed = game.done && !game.result.success;
      // 흐름(그리기 전용): 누르면 통 하고 늘어났다 출렁(뒤로 바람 뭉치) · 떼면 살짝 눌림 → 부딪히면 잠깐 멈칫(50ms)·튕겨 올랐다 빙글 떨어져 바닥에서 한 번 통 → 탈출은 살짝 움츠렸다 쌩(속도선).
      const fd = flapAt !== null && !game.done ? t - flapAt : Infinity;
      const rd = dropAt !== null && !game.done ? t - dropAt : Infinity;
      const fall = Math.max(0, after - 50); // 쾅! 멈칫 뒤
      const restY = floorAt(cam + PX) - 12;
      if (crashed) {
        const fy = py - hop(fall, 240, 14) + fall * fall * 0.0006;
        const landT = Math.sqrt(Math.max(0, restY - py) / 0.0006) + 120; // 바닥에 닿는 때(대략)
        py = Math.min(restY, fy) - (fy >= restY ? hop(fall - landT, 200, 8) : 0);
      }
      const won = game.done && game.result.success;
      const zoom = won ? -10 * Math.sin(span(after, 0, 160) * Math.PI) + 0.5 * 0.0022 * Math.max(0, after - 120) ** 2 : 0; // 움츠렸다 가속
      const px = (won ? PX + zoom : PX) + (crashed ? shakeAt(after, 80, 2).x : 0);
      const tilt = crashed ? Math.min(1.2, fall / 300) : won ? -0.12 * span(after, 100, 300) : Math.max(-0.45, Math.min(0.45, vy * 1.6));
      // 날갯짓 출렁: 누른 순간 앞뒤로 늘어났다(−) 돌아오고, 떼면 살짝 눌린다
      const flex = crashed ? (after < 50 ? 0.16 : wobble(fall, 260, 0.12)) : won ? -0.1 * span(after, 120, 320) : -wobble(fd, 240, 0.12) + wobble(rd, 200, 0.06);
      if (fd < 300) dustPuff(g, PX - 44, py + 6, fd, { n: 3, size: 3, spread: 26, rise: -8, dir: -1, dur: 300, color: '#ffffff', edge: '#b9b4d6' });
      if (won) speedLines(g, px - 30, py, after - 120, { dir: 'right', dur: 500, n: 4, len: 26, w: 36 });
      if (!crashed) {
        for (let i = 1; i < 4; i++) {
          const lx = (-40 - i * 14) * 1.15;
          const ly = Math.sin(t / 60 + i) * 3 * 1.15;
          pxDisc(g, px + lx * Math.cos(tilt) - ly * Math.sin(tilt), py + lx * Math.sin(tilt) + ly * Math.cos(tilt), (6 - i) * 1.2 + 1, 'rgba(255,255,255,0.4)', { ink: null });
        }
      }
      const baseT = g.getTransform();
      g.save();
      g.translate(px, py);
      g.rotate(tilt);
      // 그림 비행기·조종사는 같은 배율로만 — 날갯짓·부딪힘 한순간(120ms · 6%)만 stretch 로 출렁
      const flexAt = crashed ? after : won ? -1 : fd >= 0 && (rd < 0 || fd <= rd) ? fd : rd;
      if (pic('cave/plane')) g.scale(1.15, 1.15);
      else g.scale(1.15 * (1 - flex), 1.15 * (1 + flex));
      // 프로펠러 바람
      // (프로펠러 바람·회전 날개는 아래에서 도트 층으로)
      if (pic('cave/plane')) {
        // 생성 비행기 그림(오른쪽을 본다) + 조종석의 나
        // 조종석에 앉은 나(12지신 캐릭터): 동체가 하반신을 가려 머리·어깨만 보인다
        const pmood = crashed ? 'ouch' : won ? 'happy' : 'focus';
        // 나는 동안은 진행 방향(오른쪽)을 보는 옆모습 grab(조종간을 쥔 팔), 끝나면 앞모습 표정
        bean(g, -4, 6, 0.4, { color: PAL.me, mood: pmood, pose: game.done ? undefined : 'grab' });
        drawPic(g, 'cave/plane', 0, -2, 82, 48, { stretch: won ? 0 : flex, peak: flexAt });
        if (!crashed) {
          const blur = Math.abs(Math.sin(t / 25)) * 16 + 4;
          g.save();
          g.setTransform(baseT);
          pixelLayer(g, (p) => {
            p.translate(px, py);
            p.rotate(tilt);
            p.scale(1.15, 1.15);
            ellipse(p, 40, 0, 3, blur, '#ffffff', 0);
          }, { box: { x: px + 10, y: py - 40, w: 60, h: 80 }, alpha: 0.5 });
          g.restore();
        }
      } else {
      ellipse(g, 0, 0, 34, 15, PAL.red, 4);
      poly(g, [[-26, -4], [-40, -22], [-30, -22], [-16, -6]], PAL.red, 4);
      ellipse(g, -2, 8, 22, 6, PAL.yellow, 3);
      circle(g, 6, -12, 11, PAL.me, 3);
      circle(g, 9, -14, 2, INK, 0);
      circle(g, 14, -14, 2, INK, 0);
      box(g, -2, -24, 16, 6, 3, '#5b6470', 0);
      const prop = Math.abs(Math.sin(t / 25)) * 14;
      ellipse(g, 36, 0, 4, crashed ? 12 : prop + 2, PAL.gray, 3);
      }
      g.restore();
      if (crashed) {
        if (after < 600) burstLabel(g, '쾅!', PX + 10, crashY ?? py, { size: 24, minSize: 18, color: PAL.red, spikes: 10, minR: 38, maxR: 56, pop: after });
        for (let i = 0; i < 3; i++) pxDisc(g, PX - 10 + i * 18, py - 30 - ((after / 8 + i * 25) % 60), 9 + i * 2, 'rgba(160,160,180,0.7)', { ink: null });
      }
      if (won) {
        label(g, '탈출!', 200, 150 - hop(after, 240, 8), 40, PAL.yellow);
        sparkles(g, 200, 150, after, { n: 4, r: 70 });
        pixelLayer(g, (p) => {
          star(p, 120, 130, 10);
          star(p, 290, 140, 9);
        }, { box: { x: 106, y: 116, w: 198, h: 38 } });
      }
      // 남은 거리 표시 (위쪽 작은 막대)
      const prog = Math.min(1, tt / end);
      pxGauge(g, 40, 72, 280, 18, prog, { color: 'butter' });
      pxDisc(g, 44 + 272 * prog, 81, 7, PAL.red, { light: '#ffc9cb' });
    };
    return game;
  },
};
