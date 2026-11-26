import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, drawPic, ellipse, ground, label, line, pic, poly, shadow, sky, star, pixelLayer, pxFrame, pxIcon } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 생성 그림 크기 (가로 기준, 세로는 그림 비율)
const LOG_W = 124;
const STUMP_W = 190;
const picH = (img, w) => (w * img.naturalHeight) / img.naturalWidth;

// 힘 바늘이 좌우로 흔들린다. 가운데 초록 띠에 왔을 때 탭하면 도끼가 내려와 장작이 두 쪽.
// 띠 밖이면 도끼가 튕겨 나간다. 점수 = 가운데에서 얼마나 가까웠나.
const BAND = 0.22; // 초록 띠 반폭 (바늘 진폭 1 기준)
const SWING = 110; // 도끼가 내려오는 시간(ms, 연출용)
// 나: 그루터기 왼쪽 땅 위. 도끼 손잡이 끝은 handOf() 손 위치에 붙는다.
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
  assets: ['bg', 'stump', 'log', 'axe'],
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
      fx.sfx('whoosh');
      if (hit) {
        fx.sfx('chop');
        fx.burst(200, 350, PAL.wood, 18, 1.3);
        fx.burst(200, 350, PAL.cream, 10, 1);
        fx.shake(9, 220);
        game.finish(true, -Math.round(off * 100), off < 0.05 ? '정중앙! 쩍!' : '쩍!');
      } else {
        fx.sfx('hit');
        fx.shake(5, 160);
        game.finish(false, 0, '팅! 빗맞았다');
      }
    };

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

    // 도끼 각도 (손잡이 축, 캔버스 각도). 들고 있음 → 내리침 → (실패 시) 튕김
    // 손 위치는 캐릭터 그림마다 다르다 → 그릴 때 handOf(…, 같은 bean 옵션)로 구한다(그리기 전용 값)
    const UP = -2.05; // 머리 위로 치켜듦
    function axeAngle(t, HAND) {
      const DOWN = Math.atan2(352 - HAND.y, 200 - HAND.x); // 날이 통나무 꼭대기에 닿는 각
      if (tapAt === null) return UP + Math.sin(t / 180) * 0.04;
      const d = t - tapAt;
      if (d < SWING) {
        const u = d / SWING;
        return UP + (DOWN - UP) * u * u;
      }
      if (hit) return DOWN + 0.12; // 장작을 가르고 그루터기에 박힘
      const b = Math.min(1, (d - SWING) / 260);
      return DOWN - Math.sin(b * Math.PI) * 0.75 - b * 0.35 + Math.sin(d / 40) * 0.05 * (1 - b);
    }

    // 치켜든 동안은 reach 자세(두 팔 위) → 손잡이 끝이 바라보는 쪽 위 손에. 내리칠 땐 grab 자세 손.
    function drawAxe(g, ang, at) {
      g.save();
      g.translate(at.x, at.y);
      g.rotate(ang);
      // 생성 도트 도끼(손잡이 왼쪽, 머리 오른쪽·날 아래) — 도형 도끼와 같은 자리
      if (drawPic(g, 'chop/axe', -6, -22, 182, 75, { anchor: 'topleft' })) {
        g.restore();
        return;
      }
      // 손잡이
      box(g, -6, -9, 162, 18, 9, '#c98d5a', 4);
      line(g, 20, -2, 120, -2, 3, 'rgba(255,255,255,0.35)');
      // 도끼 머리
      // 도끼 머리: 손잡이 끝에 가로로 꽂힌 쇠, 날은 휘두르는 방향(+y)
      box(g, 124, -22, 34, 30, 6, '#7d8696', 4);
      poly(g, [[126, 4], [156, 4], [176, 46], [106, 46]], '#9aa4b5', 4);
      poly(g, [[110, 40], [172, 40], [176, 46], [106, 46]], '#eef2f7', 0);
      g.restore();
    }

    function drawLog(g, t) {
      const X = 200;
      const TOP = 350;
      const BOT = 482;
      const R = 62;
      const img = pic('chop/log');
      if (img) {
        const h = picH(img, LOG_W);
        const bot = BOT + 8;
        if (tapAt !== null && hit && t - tapAt >= SWING) {
          // 그림을 가운데서 반으로 잘라 양쪽으로 쓰러뜨린다. 잘린 면은 밝은 나뭇결 띠.
          const k = Math.min(1, (t - tapAt - SWING) / 260);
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
        if (tapAt !== null && t - tapAt >= SWING) {
          pixelLayer(g, (p) => poly(p, [[X - 10, TOP - 4], [X + 4, TOP + 12], [X + 14, TOP - 2]], PAL.woodDark, 3), { box: { x: X - 16, y: TOP - 10, w: 36, h: 28 } });
        }
        return;
      }
      if (tapAt !== null && hit && t - tapAt >= SWING) {
        const k = Math.min(1, (t - tapAt - SWING) / 260);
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
      if (tapAt !== null && t - tapAt >= SWING) {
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

      drawLog(g, t);

      // 나 (도끼 든 콩)
      const done = game.done;
      const mood = !done ? 'focus' : hit ? 'happy' : 'ouch';
      // 치켜든 동안엔 도끼가 머리 뒤(몸 뒤), 내려칠 땐 몸 앞
      const since = tapAt === null ? -1 : t - tapAt;
      // 대기: 두 팔로 도끼를 치켜듦(reach) → 내리침·튕김: 옆모습 grab → 끝나면 앞모습 표정(성공은 만세, 도끼는 통나무에 박힌 채)
      const pose = tapAt === null ? 'reach' : since < SWING + 320 ? 'grab' : hit ? 'cheer' : undefined;
      const me = { color: PAL.me, mood, look: 1, squash: tapAt !== null && since < SWING + 80 ? 0.06 : 0, pose };
      // 내리치는 손(grab 자세 앞발). 끝난 뒤(만세·어질)에도 도끼는 그 자리(통나무에 박힘)에 남는다.
      const HAND = handOf(ME_X, ME_Y, ME_S, { ...me, pose: 'grab' });
      const ang = axeAngle(t, HAND);
      // 그리는 순서: 손잡이가 뒤로(머리 쪽, 바라보는 반대편 위) 넘어가 있으면 도끼를 몸 "뒤"에 → 몸 → 쥔 앞발만 위에.
      //   치켜든 동안은 늘 뒤(손잡이는 머리 뒤로 지나가고 날만 머리 위로 보인다 — 손잡이 어느 부분도 얼굴 앞을 지나지 않는다).
      //   내리치기 시작해 손잡이가 머리 위(수직)를 넘어 앞으로 오면 몸 "앞"에 그린다.
      const grip = tapAt === null ? handOf(ME_X, ME_Y, ME_S, me) : HAND;
      const behind = tapAt === null || ang < -Math.PI / 2;
      if (behind) drawAxe(g, ang, grip);
      bean(g, ME_X, ME_Y, ME_S, me);
      if (!behind) drawAxe(g, ang, grip);
      gripPaw(g, ME_X, ME_Y, ME_S, me);

      if (tapAt !== null && t - tapAt >= SWING) {
        const d = t - tapAt - SWING;
        if (hit) {
          if (d < 700) pxBurst(g, 200, 350, 46 + d * 0.04, PAL.yellow, 12);
          label(g, '쩍!', 200, 290, 54, PAL.yellow);
          // 튀는 나뭇조각
          for (let i = 0; i < 6; i++) {
            const a = -Math.PI / 2 + (i - 2.5) * 0.45;
            const r = 30 + Math.min(1, d / 400) * 90;
            const cx = Math.round((200 + Math.cos(a) * r - 6) / 2) * 2;
            const cy = Math.round((350 + Math.sin(a) * r - 3 + Math.min(1, d / 400) * 30) / 2) * 2;
            g.fillStyle = INK;
            g.fillRect(cx, cy, 14, 8);
            g.fillStyle = '#f6d59a';
            g.fillRect(cx + 2, cy + 2, 10, 4);
          }
        } else {
          if (d < 260) pxBurst(g, 200, 352, 26, PAL.white, 8);
          label(g, '팅!', 240, 290, 46, PAL.white);
          pxIcon(g, 'star', HAND.x - 30, HAND.y - 60, 2);
          pxIcon(g, 'star', HAND.x + 6, HAND.y - 72, 2);
        }
      } else if (tapAt === null) {
        label(g, '초록에서 탭!', 180, 268, 22, PAL.white);
      }
    };
    return game;
  },
};
