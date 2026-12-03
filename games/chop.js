import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, charK, drawTool, toolPoint, box, circle, drawPic, ellipse, ground, label, line, pic, poly, shadow, sky, pixelLayer, pxFrame, pxIcon, HELD_POSES, heldFace, burstLabel, swingTool, headTop, dustPuff, speedLines, chips, sparkles, hop as hopArc, wobble, hitStop, span, easeIn, easeOut } from './art.js';


// 생성 그림 크기 (가로 기준, 세로는 그림 비율)
const LOG_W = 124;
const STUMP_W = 190;
const picH = (img, w) => (w * img.naturalHeight) / img.naturalWidth;

// 힘 바늘이 좌우로 흔들린다. 가운데 초록 띠에 왔을 때 탭하면 도끼가 내려와 장작이 두 쪽.
// 띠 밖이면 도끼가 튕겨 나간다. 점수 = 가운데에서 얼마나 가까웠나.
const BAND = 0.22; // 초록 띠 반폭 (바늘 진폭 1 기준)
// 연출 시간표(ms, 탭한 뒤 — 그리기 전용): 웅크림 → 솟구침(끝에서 내리찍음) → 쩍! 잠깐 멈춤 → 통나무와 함께 내려옴 → 착지 출렁
const CROUCH = 60;
const RISE = 150;
const T_HIT = CROUCH + RISE; // 날이 통나무 꼭대기에 닿는 순간
const STOP = 50; // 맞은 순간 멈춤(성공일 때만)
const FALL = 200;
// 나: 그루터기 왼쪽 땅 위. 손도끼 자루는 handOf() 쥔 점을 지나고, 그 위에 앞발(gripPaw)을 덮는다.
const ME_X = 66;
const ME_Y = 572;
const ME_S = 1.55;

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
// 힘 바늘(11칸 너비): 세모 머리(왼쪽 밝게) + 가는 흰 심 + 둥근 추
const NEEDLE_HEAD = [
  'kkkkkkkkkkk',
  'kCCCCCCCCck',
  'kcccccccccK',
  '.kcccccccK.',
  '.kcccccccK.',
  '..kcccccK..',
  '..kcccccK..',
  '...kcccK...',
  '...kcccK...',
  '....kcK....',
  '....kwk....',
];
const NEEDLE_BALL = [
  '...kkkkk...',
  '..kwwwwwk..',
  '..kwwwwsk..',
  '..kwwwssk..',
  '...kkkkk...',
];
const NEEDLE_PAL = {
  idle: { k: INK, K: INK, c: '#5a3a48', C: '#8a6674', w: '#fff6e3', s: '#d9b98f' },
  hit: { k: INK, K: INK, c: '#5fcf7a', C: '#c9f2d5', w: '#fff6e3', s: '#d9b98f' },
  miss: { k: INK, K: INK, c: '#ff6b7d', C: '#ffc2cb', w: '#fff6e3', s: '#d9b98f' },
};

export default {
  id: 'chop',
  name: '장작 패기',
  verb: '패라!',
  hint: '바늘이 초록에 오면 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4000,
  assets: ['bg', 'stump', 'log', 'hatchet'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `중심 오차 ${Math.round(-score)}%`,
  create({ rng, speed, fx }) {
    const period = (1150 + rng() * 550) / speed; // 한 번 왕복
    // 처음엔 바늘이 한쪽 끝 근처에서 출발 → 시작하자마자 누르면 실패
    const ph = (rng() < 0.5 ? 1 : -1) * (Math.PI / 2) + (rng() - 0.5) * 0.7;
    const theta = (t) => (2 * Math.PI * t) / period + ph;
    const needle = (t) => Math.sin(theta(t));
    let tapAt = null;
    let off = 0;
    let hit = false;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      tapAt = t;
      off = Math.abs(needle(t));
      hit = off < BAND;
      fx.sfx('whoosh'); // 폴짝 — 쩍·팅 소리와 조각·흔들림은 날이 닿는 순간(T_HIT 뒤)에 그리기 쪽에서 한 번(impact)
      if (hit) game.finish(true, -Math.round(off * 100), off < 0.05 ? '정중앙! 쩍!' : '쩍!');
      else game.finish(false, 0, '팅! 빗맞았다');
    };
    // 날이 닿는 순간의 소리·조각·흔들림(그리기에서 한 번만 — 판정과 무관). 한참 지난 장면을 그릴 땐(맞춤 도구·검사) 내지 않는다.
    let impacted = false;
    function impact(d) {
      if (impacted || d < T_HIT) return;
      impacted = true;
      if (d > T_HIT + 300) return;
      if (hit) {
        fx.sfx('chop');
        fx.burst(200, 350, PAL.wood, 18, 1.3);
        fx.burst(200, 350, PAL.cream, 10, 1);
        fx.shake(7, 180);
      } else {
        fx.sfx('hit');
        fx.shake(5, 160);
      }
    }

    // 사람처럼: 바늘이 한 번 지나가는 걸 본 다음, 다음 통과 순간을 노려서 누른다.
    game.bot = ({ gauss, random }) => {
      const watch = 0.55 * period + Math.max(0, gauss(250, 80));
      let k = Math.ceil(ph / Math.PI);
      let cross = ((k * Math.PI - ph) * period) / (2 * Math.PI);
      while (cross < watch) {
        k++;
        cross = ((k * Math.PI - ph) * period) / (2 * Math.PI);
      }
      const at = random() < 0.05 ? cross - Math.abs(gauss(140, 50)) : cross + gauss(0, 38);
      return (t) => t >= at && t < at + 60;
    };

    // ---- 손도끼(그리기 전용 — 판정과 무관) ----
    // 캐릭터 그림과 같은 칸으로 찍은 손도끼(art/src/chop-axe.py, 15° 마다 한 장). 통나무 꼭대기가 캐릭터 머리보다 높아서,
    // 탭하면 웅크렸다 폴짝 뛰어올라 꼭대기를 내리찍고, 쪼개진 통나무와 함께 내려와 착지한다. 빗맞으면 꼭대기에서 팅 — 튕겨 내려온다.
    // 팔은 늘 짧은 grab 그림 그대로(치켜든 팔 그림 strike 는 팔이 grab 의 1.4~2.1배라 안 쓴다) — 몸 전체(웅크림·늘어남·숙임)와 도끼가 움직인다.
    const D15 = Math.PI / 12;
    const AXE = { key: 'chop/hatchet', L: 31, tip: 26.5 }; // 칸: 쥔 점 → 머리 가운데, 머리 가운데 → 날 끝 (chop-axe.py 와 같게)
    const READY = -5 * D15; // 대기: 앞으로 비스듬히 세워 든다(얼굴을 안 가리게)
    const COCK = -7 * D15; // 뛰어오르는 동안: 뒤로 살짝 젖혀 세움(더 넘기면 큰 머리 뒤로 도끼가 통째로 숨는다 — 해 봤다)
    const CLEAR = 252; // 힘 눈금판 아래(246) + 여유 — 뛰어오른 머리(모자·왕관)와 도끼가 이 위로 못 올라간다
    // d = 탭 뒤 흐른 시간(성공이면 멈춤 STOP 을 뺀 시간) → { ang 도끼 각, up 발이 뜬 높이, lean 숙임, squash 눌림, land 착지 뒤 흐른 시간(없으면 -1) }
    function swing(t, d, hop, hitA) {
      if (d < 0) { // 대기: 숨 쉬듯 살짝 들썩이며 도끼를 까딱
        const b = Math.floor(t / 420) % 2;
        return { ang: READY + (b ? D15 : 0), up: 0, lean: 0, squash: b ? 0.02 : 0, land: -1 };
      }
      if (d < CROUCH) { // 웅크림(뒤로 살짝 젖히며 도끼를 세운다)
        const u = easeOut(d / CROUCH);
        return { ang: READY + (COCK - READY) * u, up: 0, lean: -0.08 * u, squash: 0.16 * u, land: -1 };
      }
      if (d < T_HIT) { // 솟구침: 처음엔 길게 늘어나고, 뒤 절반에서 몸을 숙이며 내리찍는다
        const u = (d - CROUCH) / RISE;
        const w = easeIn(span(u, 0.4, 1));
        return { ang: COCK + (hitA - COCK) * w, up: hop * easeOut(u), lean: -0.1 + 0.3 * w, squash: -0.13 * (1 - u), land: -1 };
      }
      const f = span(d, T_HIT, T_HIT + FALL);
      const up = hop * (1 - f * f);
      const land = f >= 1 ? d - T_HIT - FALL : -1;
      const squash = land >= 0 ? wobble(land, 280, 0.15) : -0.06 * f;
      if (hit) return { ang: hitA + (D15 - hitA) * f, up, lean: 0.2 * (1 - f), squash, land }; // 통나무를 가르며 같이 내려온다
      const b = Math.min(1, (d - T_HIT) / 260);
      return { ang: hitA * (1 - b) - Math.sin(b * Math.PI) * 4 * D15 - b * 2 * D15, up, lean: -0.12 * Math.sin(b * Math.PI), squash, land }; // 팅 — 튕겨 올랐다가 내려온다
    }

    // sp = 쪼개진 뒤 흐른 시간(아직이면 -1), dent = 빗맞은 자국, sq = 맞는 순간 눌림(밑동 기준)
    function drawLog(g, sp, dent, sq = 0) {
      if (sq && !pic('chop/log')) { // (그림 통나무는 눌러 찌그러뜨리지 않는다 — 도트가 깨진다)
        g.save();
        g.translate(200, 490);
        g.scale(1 + sq, 1 - sq);
        g.translate(-200, -490);
        drawLog(g, sp, dent);
        g.restore();
        return;
      }
      const X = 200;
      const TOP = 350;
      const BOT = 482;
      const R = 62;
      const img = pic('chop/log');
      if (img) {
        const h = picH(img, LOG_W);
        const bot = BOT + 8;
        if (sp >= 0) {
          // 그림을 가운데서 반으로 잘라 양쪽으로 쓰러뜨린다. 잘린 면은 밝은 나뭇결 띠.
          const k = Math.min(1, sp / 260);
          const e = 1 - (1 - k) * (1 - k);
          for (const s of [-1, 1]) {
            g.save();
            g.translate(X + s * (LOG_W / 2 + e * 22), bot);
            g.rotate(s * e * 0.5);
            g.translate(-X - (s * LOG_W) / 2, -bot);
            g.beginPath();
            g.rect(s < 0 ? X - LOG_W : X, bot - h - 4, LOG_W, h + 8);
            g.clip();
            drawPic(g, 'chop/log', X, bot, LOG_W, h, { anchor: 'bottom' });
            g.restore();
            g.save();
            g.translate(X + s * (LOG_W / 2 + e * 22), bot);
            g.rotate(s * e * 0.5);
            g.translate(-X - (s * LOG_W) / 2, -bot);
            const top = bot - h + h * 0.12;
            // 잘린 면: 밝은 속살 띠 + 나뭇결 두어 줄
            pixelLayer(g, (p) => {
              const fx0 = s < 0 ? X - 12 : X;
              box(p, fx0, top, 12, bot - top - 4, 0, '#f6d59a', 3);
              line(p, fx0 + 4, top + 12, fx0 + 4, top + 44, 2, '#dfae6c');
              line(p, fx0 + 8, top + 56, fx0 + 8, bot - 22, 2, '#dfae6c');
            }, { box: { x: X - 110, y: top - 60, w: 220, h: bot - top + 80 } });
            g.restore();
          }
          return;
        }
        drawPic(g, 'chop/log', X, bot, LOG_W, h, { anchor: 'bottom' });
        if (dent) {
          pixelLayer(g, (p) => poly(p, [[X - 10, TOP - 4], [X + 4, TOP + 12], [X + 14, TOP - 2]], PAL.woodDark, 3), { box: { x: X - 16, y: TOP - 10, w: 36, h: 28 } });
        }
        return;
      }
      if (sp >= 0) {
        const k = Math.min(1, sp / 260);
        const e = 1 - (1 - k) * (1 - k);
        for (const s of [-1, 1]) {
          g.save();
          g.translate(X + s * (R + e * 22), BOT);
          g.rotate(s * e * 0.5);
          g.translate(-X - s * R, -BOT);
          // 반쪽 통나무: 바깥은 껍질, 안쪽은 밝은 나뭇결
          const x0 = s < 0 ? X - R : X;
          box(g, x0, TOP, R, BOT - TOP, 0, PAL.wood, 4);
          box(g, s < 0 ? X - 14 : X, TOP, 14, BOT - TOP, 0, '#f6d59a', 4);
          for (let i = 1; i < 4; i++) line(g, x0 + (s < 0 ? 10 + i * 9 : R - 10 - i * 9), TOP + 14, x0 + (s < 0 ? 10 + i * 9 : R - 10 - i * 9), BOT - 12, 3, PAL.woodDark);
          g.beginPath();
          g.ellipse(X, TOP, R, 16, 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, s < 0 ? (3 * Math.PI) / 2 : Math.PI / 2);
          g.closePath();
          g.fillStyle = '#f6d59a';
          g.fill();
          g.lineWidth = 4;
          g.strokeStyle = INK;
          g.stroke();
          g.restore();
        }
        return;
      }
      // 서 있는 통나무
      box(g, X - R, TOP, R * 2, BOT - TOP, 8, PAL.wood, 4);
      for (const dx of [-36, -12, 14, 38]) line(g, X + dx, TOP + 18, X + dx + 3, BOT - 10, 3, PAL.woodDark);
      ellipse(g, X, TOP, R, 16, '#f6d59a', 4);
      ellipse(g, X, TOP, R * 0.62, 10, 0, 2);
      ellipse(g, X, TOP, R * 0.28, 5, 0, 2);
      if (dent) {
        // 튕긴 자국
        poly(g, [[X - 10, TOP - 4], [X + 4, TOP + 12], [X + 14, TOP - 2]], PAL.woodDark, 3);
      }
    }

    function drawMeter(g, t) {
      const x0 = 40;
      const w = 280;
      const y = 196;
      // 도트 나무 판 + 크림 속판
      pxFrame(g, x0 - 14, y - 46, w + 28, 92, { color: 'wood', depth: 2 });
      pxFrame(g, x0 - 6, y - 38, w + 12, 72, { color: 'cream', ink: null, light: false });
      // 칸: 빨강-노랑-초록-노랑-빨강 (판정 폭 그대로, 네모 칸)
      const inn = pxFrame(g, x0, y - 18, w, 36, { color: 'rose', light: false });
      g.fillStyle = PAL.yellow;
      g.fillRect(Math.round(x0 + w * 0.2), inn.y, Math.round(w * 0.6), inn.h);
      g.fillStyle = PAL.green;
      g.fillRect(Math.round(x0 + w * (0.5 - BAND / 2)), inn.y, Math.round(w * BAND), inn.h);
      g.fillStyle = INK;
      g.fillRect(Math.round(x0 + w * (0.5 - BAND / 2)) - 1, inn.y, 2, inn.h);
      g.fillRect(Math.round(x0 + w * (0.5 + BAND / 2)) - 1, inn.y, 2, inn.h);
      // 눈금판 느낌: 칸 윗줄은 밝게·아랫줄은 그늘, 10% 마다 작은 눈금, 초록 칸 가운데 선
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(inn.x, inn.y, inn.w, 2);
      g.fillStyle = 'rgba(58,29,38,0.2)';
      g.fillRect(inn.x, inn.y + inn.h - 2, inn.w, 2);
      for (let i = 1; i < 10; i++) {
        if (i === 5) continue;
        g.fillRect(Math.round((x0 + (w * i) / 10) / 2) * 2 - 1, inn.y + inn.h - (i % 2 ? 6 : 10), 2, i % 2 ? 6 : 10);
      }
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillRect(x0 + w / 2 - 1, inn.y + 2, 2, inn.h - 4);
      pxIcon(g, 'star', x0 + w / 2, y - 30, 2);
      const p = needle(tapAt ?? t);
      const nx = x0 + w / 2 + (p * w) / 2;
      // 바늘(정확한 위치, 2px 격자) — 도트 지도: 머리 → 심 → 추
      const np = NEEDLE_PAL[tapAt === null ? 'idle' : hit ? 'hit' : 'miss'];
      for (let yy = y - 14; yy < y + 22; yy += 2) pxMap(g, ['....kwk....'], np, nx - 11, yy);
      pxMap(g, NEEDLE_HEAD, np, nx - 11, y - 36);
      pxMap(g, NEEDLE_BALL, np, nx - 11, y + 22);
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'chop/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#9fdcff', '#fff4d6');
        // 해와 먼 숲
        circle(g, 296, 120, 34, '#ffe27a', 0);
        for (let i = 0; i < 8; i++) {
          const x = i * 52 - 10;
          circle(g, x, 400 - (i % 3) * 14, 46 + (i % 2) * 10, i % 2 ? '#4fa236' : '#5db540', 0);
        }
        for (let i = 0; i < 6; i++) box(g, i * 66 + 16, 380, 10, 90, 4, '#7a4a24', 0);
        ground(g, 470, PAL.grass, PAL.grassDark);
        // 잔디 포기 (t로 흔들림)
        for (let i = 0; i < 9; i++) {
          const x = 20 + i * 42;
          const sw = Math.sin(t / 400 + i) * 3;
          line(g, x, 590, x + sw - 6, 574, 3, PAL.grassDark);
          line(g, x, 590, x + sw + 5, 572, 3, PAL.grassDark);
        }
        // 장작 더미 (오른쪽 뒤)
        for (const [x, y] of [[300, 520], [336, 520], [318, 492]]) {
          circle(g, x, y, 17, PAL.wood, 4);
          circle(g, x, y, 9, '#f6d59a', 0);
        }
      }

      drawMeter(g, t);

      // 그루터기
      shadow(g, 200, 572, 110);
      const stump = pic('chop/stump');
      if (stump) {
        const h = picH(stump, STUMP_W);
        drawPic(g, 'chop/stump', 200, 482 - h * 0.17 + h, STUMP_W, h, { anchor: 'bottom' });
      } else {
        box(g, 120, 482, 160, 76, 14, '#a96a35', 4);
        for (const dx of [-50, -10, 30]) line(g, 200 + dx, 496, 200 + dx + 4, 550, 3, PAL.woodDark);
        ellipse(g, 200, 482, 80, 16, '#e9b97a', 4);
      }

      // 시계: d = 탭 뒤 흐른 시간, dd = 맞는 순간 STOP 만큼 멈춘 시간(성공일 때만), sp = 통나무가 쪼개진 뒤 흐른 시간
      const d = tapAt === null ? -1 : t - tapAt;
      const dd = hit ? hitStop(d, T_HIT, STOP) : d;
      const sp = hit && d >= T_HIT + STOP ? d - T_HIT - STOP : -1;
      const stopped = hit && d >= T_HIT && d < T_HIT + STOP;
      if (d >= 0) impact(d);
      drawLog(g, sp, d >= T_HIT && !hit, stopped ? 0.07 : 0);

      // 나 (손도끼를 쥔 캐릭터) — 늘 옆모습 grab(짧은 팔). 결과가 나면 쥔 채 웃음·울상, 빗맞으면 잠시 뒤 앞모습 어질(도끼는 떨어뜨림).
      const mood = !game.done ? 'focus' : hit ? 'happy' : 'ouch';
      const holding = d < 0 || hit || d < T_HIT + 320;
      const K = charK(ME_S);
      const G0 = handOf(ME_X, ME_Y, ME_S, { color: PAL.me, look: 1, pose: 'grab' }); // 땅에 선 채 앞으로 뻗은 앞발
      // 날 끝이 통나무 꼭대기(352)에 박히는 높이까지 뛴다. 그런데 자루를 수평으로 찍으려면 머리가 힘 눈금판을 뚫고 올라가야 한다(캐릭터 키 ≈ 통나무 높이)
      // → 캐릭터마다 "머리·도끼가 눈금판 아래에 머무는" 가장 완만한 찍는 각(hitA: 0 = 수평, −15° 씩 위로 든 채 앞으로 찍음)을 고른다.
      const tall = ME_Y - headTop(ME_X, ME_Y, ME_S, { color: PAL.me, look: 1, pose: 'grab' });
      let hitA = 0;
      let hop = 0;
      for (let i = 0; i <= 5; i++) {
        hitA = -i * D15;
        hop = Math.max(0, G0.y - (352 + 14 - toolPoint(hitA, 0, 0, K, AXE.L, AXE.tip).y));
        const toolTop = Math.min(toolPoint(hitA, 0, 0, K, AXE.L + 9, 0).y, toolPoint(hitA, 0, 0, K, AXE.L + 8, -8).y, toolPoint(hitA, 0, 0, K, AXE.L - 8, -8).y);
        if (ME_Y - hop - tall * 1.03 >= CLEAR && G0.y - hop + toolTop >= CLEAR) break;
      }
      const sw = swing(t, dd, hop, hitA);
      // 성공 뒤(착지하고 자리 잡은 다음): 도끼를 든 채 폴짝폴짝 — 만세(두 팔 번쩍) 대신. 520ms 마다 한 번.
      const joy = hit && sw.land >= 320 ? sw.land - 320 : -1;
      const jd = joy >= 0 ? joy % 520 : -1;
      const jUp = jd >= 0 ? hopArc(jd - 60, 300, 16) : 0;
      const jSq = jd < 0 ? 0 : jd < 60 ? 0.1 * (jd / 60) : jd < 360 ? -0.05 : wobble(jd - 360, 160, 0.1);
      const pose = d < 0 || d < T_HIT ? 'grab' : heldFace(hit);
      const me = { color: PAL.me, mood, look: 1, squash: sw.squash + jSq, lean: sw.lean, pose: holding ? pose : undefined, cover: 26 };
      const y = ME_Y - sw.up - jUp;
      const footX = G0.x - 50 * K;
      if (sw.up > 1) shadow(g, footX, ME_Y, 40 - sw.up * 0.08);
      const HAND = handOf(ME_X, y, ME_S, me);
      // 발밑 먼지: 뛰어오를 때 · 착지할 때 · 기쁨 폴짝 착지마다(작게). 솟구칠 땐 발밑에 속도선.
      if (d >= CROUCH) dustPuff(g, footX, ME_Y, d - CROUCH, { n: 4, spread: 30, size: 3 });
      if (sw.land >= 0) dustPuff(g, footX, ME_Y, sw.land, { n: 5, spread: 38 });
      if (jd >= 360) dustPuff(g, footX, ME_Y, jd - 360, { n: 2, spread: 16, size: 2, dur: 160 });
      if (d >= CROUCH && d < T_HIT) speedLines(g, footX, y + 4, d - CROUCH, { dir: 'up', dur: RISE, w: 44, len: 18 });

      if (d >= T_HIT) {
        const e = d - T_HIT;
        if (hit) {
          // 몽글 팡이 통 튀어나오고(140ms) 0.6초 뒤 사라진다. 글씨 "쩍!" 은 그 위에 남는다.
          if (e < 300) burstLabel(g, '', 200, 358, { r: e < 240 ? 48 : 30, pop: e, fill: PAL.yellow, spikes: 12 });
          label(g, '쩍!', 200, 290 - (e < 60 ? 0 : e < 140 ? 6 : 0), e < 60 ? 42 : 54, PAL.yellow);
          if (sp >= 0) chips(g, 200, 346, sp, { n: 6, power: 84, fall: 70 }); // 튀는 나뭇조각
        } else {
          if (e < 260) burstLabel(g, '', 200, 352, { r: 28, pop: e, fill: PAL.white, spikes: 8 });
          label(g, '팅!', 240, 290, 46, PAL.white);
          pxIcon(g, 'star', HAND.x - 30, HAND.y - 60, 2);
          pxIcon(g, 'star', HAND.x + 6, HAND.y - 72, 2);
        }
      } else if (tapAt === null) {
        label(g, '초록에서 탭!', 180, 268, 22, PAL.white);
      }

      // 캐릭터와 도끼는 팡(쩍!·팅!) 위에 — 내리찍는 순간이 가려지지 않게. 몸 → 도끼(자루가 쥔 점을 지남, 내리찍을 땐 날 쪽에 잔상) → 쥔 앞발.
      if (!holding) drawTool(g, AXE.key, Math.PI, G0.x + 46, ME_Y - 6, K); // 떨어뜨린 도끼(몸 뒤, 날을 위로 눕혀서)
      // 기쁨 폴짝: 도끼를 곧추세워 까딱까딱(±15°) + 날 둘레 반짝이
      const ang = joy >= 0 ? READY + Math.round(Math.sin((joy / 520) * 2 * Math.PI)) * D15 : sw.ang;
      bean(g, ME_X, y, ME_S, me);
      if (holding) {
        // 내리찍는 동안과 맞은 순간(멈춤): 날이 지나온 호에 초승달 잔상(도구 머리에만 — 앞발은 그대로)
        const from = stopped ? COCK : d >= CROUCH && d < T_HIT + (hit ? 0 : 40) ? swing(t, dd - 60, hop, hitA).ang : null;
        swingTool(g, AXE.key, HAND, K, ang, { from, L: AXE.L + 8, thick: 14 });
        gripPaw(g, ME_X, y, ME_S, me);
        if (joy >= 0) {
          const head = toolPoint(ang, HAND.x, HAND.y, K, AXE.L, 8);
          sparkles(g, head.x, head.y - 6, joy, { n: 4, r: 34 });
        }
      }
    };
    return game;
  },
};
