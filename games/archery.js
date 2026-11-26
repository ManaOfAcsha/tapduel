import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, clouds, drawPic, ellipse, ground, label, line, poly, shadow, sky, star, pic, pixelLayer, pxFrame, pxIcon, pxLine } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 오른쪽 과녁이 위아래로 오르내린다. 탭하면 화살이 수평으로 날아가는데 도착까지 시간이 걸린다.
// 그러니 과녁이 "올 곳"을 미리 노려야 한다. 점수 = 정중앙에서 몇 px.
const AIM_Y = 340; // 화살이 지나가는 높이
const BOW_X = 88;
// 나: 화살 높이(AIM_Y)에 손이 오도록 땅 위 나무 사대(射臺)에 선다.
const ME_X = 58;
const ME_S = 1.45;
const DECK_Y = AIM_Y + 44 * ME_S; // 사대 윗면 = 발 위치
const FLOOR_Y = 528; // 배경 그림의 땅

const TARGET_X = 300;
const RING = 42; // 과녁 반지름 = 맞는 범위

export default {
  id: 'archery',
  name: '활쏘기',
  verb: '맞혀라!',
  hint: '과녁이 올 때를 노려 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'target', 'arrow', 'bow'],
  format: (score) => { const d = Math.round(-score); return d <= 3 ? '정중앙 명중!' : `명중 ${Math.max(1, 100 - d * 2)}점`; },
  create({ rng, speed, fx }) {
    const period = (1450 + rng() * 550) / speed;
    const amp = 120 + rng() * 40;
    const flight = 480 / speed;
    let ph = rng() * Math.PI * 2;
    const targetY = (t) => AIM_Y + amp * Math.sin((2 * Math.PI * t) / period + ph);
    // 시작하자마자 쏴서 맞는 일은 없게: t=flight 때 과녁이 조준선에서 멀리 있도록 위상을 민다
    while (Math.abs(targetY(flight) - AIM_Y) < amp * 0.75) ph += 0.3;
    const limit = 5000 / speed - 20;

    let shotAt = null;
    let arriveAt = null;
    let off = 0; // 과녁 중심 기준 화살이 꽂힌 높이 (+ = 과녁 중심보다 아래)
    let hit = false;
    let landed = false;
    const game = makeGame();

    function land() {
      if (landed) return;
      landed = true;
      if (hit) {
        fx.sfx('hit');
        fx.burst(TARGET_X, targetY(arriveAt) + off, PAL.yellow, 16, 1.2);
        fx.shake(6, 160);
        game.finish(true, -Math.round(Math.abs(off)), Math.abs(off) < 10 ? '정중앙!' : '명중!');
      } else {
        fx.sfx('whoosh');
        game.finish(false, 0, off < 0 ? '위로 빗나감!' : '아래로 빗나감!');
      }
    }

    game.press = (t) => {
      if (game.done || shotAt !== null) return;
      shotAt = t;
      arriveAt = t + flight;
      off = AIM_Y - targetY(arriveAt);
      hit = Math.abs(off) < RING;
      fx.sfx('shoot');
      if (arriveAt > limit) land(); // 시간이 모자라면 바로 판정
    };
    game.update = (t) => {
      if (arriveAt !== null && t >= arriveAt) land();
    };

    // 사람처럼: 한 번 오르내리는 걸 본 다음, 과녁이 조준선에 올 순간보다 "날아가는 시간"만큼 먼저 쏜다.
    // 날아가는 시간 감각에 오차가 있고, 손이 반응하는 데도 흔들림이 있다.
    game.bot = ({ gauss }) => {
      const w = (2 * Math.PI) / period;
      const watch = 700 / speed + Math.max(0, gauss(250, 80));
      // 조준선 통과 시각: sin(w t + ph) = 0
      const k = Math.ceil((w * (watch + flight) + ph) / Math.PI);
      const cross = (k * Math.PI - ph) / w;
      const lead = flight * (1 + gauss(0, 0.12));
      const at = cross - lead + gauss(0, 45);
      return (t) => t >= at && t < at + 60;
    };

    function arrow(g, x, y, ang = 0) {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      // 생성 도트 화살(촉 오른쪽) — 도형 화살과 같은 길이(-82..18)
      if (drawPic(g, 'archery/arrow', -82, -12, 100, 24, { anchor: 'topleft' })) {
        g.restore();
        return;
      }
      line(g, -70, 0, 0, 0, 6);
      line(g, -70, 0, 0, 0, 3, '#e9b97a');
      poly(g, [[0, -9], [18, 0], [0, 9]], '#9aa4b5', 3);
      poly(g, [[-72, 0], [-82, -11], [-62, -11], [-54, 0]], PAL.red, 3);
      poly(g, [[-72, 0], [-82, 11], [-62, 11], [-54, 0]], PAL.red, 3);
      g.restore();
    }

    // 나무 사대: 위판 + 다리 + 가새 + 사다리 디딤
    function drawDeck(g0) {
      const x0 = -12;
      const x1 = 128;
      shadow(g0, (x0 + x1) / 2, FLOOR_Y, 70);
      // 움직이지 않는 나무 사대 → 도트 층(캐시)
      pixelLayer(g0, (g) => {
      for (const x of [6, 104]) box(g, x, DECK_Y + 6, 14, FLOOR_Y - DECK_Y - 4, 3, PAL.woodDark, 3);
      line(g, 14, DECK_Y + 20, 110, FLOOR_Y - 10, 5, PAL.woodDark);
      line(g, 110, DECK_Y + 20, 14, FLOOR_Y - 10, 5, PAL.woodDark);
      box(g, x0, DECK_Y, x1 - x0, 16, 4, PAL.wood, 4);
      line(g, x0 + 4, DECK_Y + 6, x1 - 4, DECK_Y + 6, 2, '#e2ae7a');
      }, { box: { x: 0, y: DECK_Y - 4, w: 140, h: FLOOR_Y - DECK_Y + 8 }, cache: 'archery-deck' });
    }

    function target(g, y, wob) {
      // 레일에 매달린 과녁
      g.save();
      g.translate(TARGET_X, y);
      g.rotate(wob);
      if (drawPic(g, 'archery/target', 0, 0, (RING + 8) * 2, (RING + 8) * 2)) {
        g.restore();
        return;
      }
      circle(g, 0, 0, RING + 6, '#a96a35', 4);
      circle(g, 0, 0, RING, PAL.white, 3);
      circle(g, 0, 0, RING * 0.76, PAL.red, 3);
      circle(g, 0, 0, RING * 0.52, PAL.white, 3);
      circle(g, 0, 0, RING * 0.28, PAL.red, 3);
      circle(g, 0, 0, RING * 0.1, PAL.yellow, 2);
      g.restore();
    }

    game.draw = (g, t) => {
      const bg = drawPic(g, 'archery/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (!bg) {
        sky(g, '#8fd3ff', '#e9f8ff');
        clouds(g, t, 110);
        // 먼 언덕
        ellipse(g, 60, 520, 170, 90, '#9bd77a', 0);
        ellipse(g, 300, 530, 160, 80, '#8ccd6a', 0);
        ground(g, FLOOR_Y - 8, PAL.grass, PAL.grassDark);
      }

      const tt = landed ? arriveAt : t; // 맞은 뒤엔 과녁이 멈춘다
      const ty = targetY(tt);
      // 레일 기둥과 짚더미 벽
      
      pxFrame(g, 230, 92, 150, 14, { color: 'wood', light: false });
      g.fillStyle = INK;
      g.fillRect(TARGET_X - 1, 104, 3, Math.max(0, ty - RING - 4 - 104));
      // 짚더미 벽 (생성 배경에는 오른쪽에 이미 그려져 있다)
      if (!bg) for (let y = 130; y < 520; y += 56) { box(g, 340, y, 44, 54, 8, '#e8c86a', 4); line(g, 346, y + 18, 384, y + 18, 2, '#c9a24a'); line(g, 346, y + 36, 384, y + 36, 2, '#c9a24a'); }
      // 조준선 (화살이 지나갈 높이)
      // 가로 점선 = 네모 점(도트)으로 직접
      g.fillStyle = 'rgba(58,29,38,0.35)';
      for (let x = BOW_X + 30; x < TARGET_X + 40; x += 20) g.fillRect(x, AIM_Y - 2, 10, 4);
      const hitNow = landed && hit;
      // 아래로 비추는 큰 그림자 대신 땅 위 짚단
      if (!bg) for (const x of [150, 220]) { box(g, x, 500, 58, 34, 8, '#e8c86a', 4); line(g, x + 6, 517, x + 52, 517, 2, '#c9a24a'); }
      target(g, ty, hitNow ? Math.sin((t - arriveAt) / 50) * 0.08 * Math.max(0, 1 - (t - arriveAt) / 500) : 0);
      // 과녁 안쪽 범위 표시 화살표 (조준선 끝)
      pixelLayer(g, (p) => poly(p, [[TARGET_X + 46, AIM_Y], [TARGET_X + 30, AIM_Y - 9], [TARGET_X + 30, AIM_Y + 9]], PAL.yellow, 3), { box: { x: TARGET_X + 24, y: AIM_Y - 16, w: 30, h: 32 }, cache: 'archery-aim' });

      // 화살
      if (shotAt !== null) {
        const u = Math.min(1, (t - shotAt) / flight);
        if (!landed || hit) {
          const x = BOW_X + 10 + (TARGET_X - 6 - BOW_X - 10) * u;
          arrow(g, x, AIM_Y);
        } else {
          // 빗나간 화살은 뒤 짚더미에 꽂힌다
          arrow(g, 352, AIM_Y, 0);
        }
      }

      // 나 + 활
      const mood = !game.done ? (shotAt !== null ? 'surprised' : 'focus') : hit ? 'happy' : 'sad';
      drawDeck(g);
      const recoil = shotAt !== null && t - shotAt < 120 ? -0.06 : 0;
      // 겨누는 동안은 옆모습 grab(두 팔을 앞으로 뻗어 활을 쥠), 결과가 나오면 앞모습 표정
      const meO = { color: PAL.me, mood, look: 1, squash: recoil, pose: game.done ? undefined : 'grab' };
      bean(g, ME_X, DECK_Y, ME_S, meO);
      // 활: 앞손(handOf — 캐릭터 그림에서 잰 앞발)이 활 한가운데(손잡이, 그림의 배 쪽 BOW_X+30)를 쥔다 → 그린 뒤 앞발을 위에 덮는다
      const hand = handOf(ME_X, DECK_Y, ME_S, meO);
      g.save();
      g.translate(hand.x - (BOW_X + 30), hand.y - AIM_Y); // 몸 바로 앞으로 내민 활
      const pull = shotAt === null ? 14 + Math.sin(t / 200) * 2 : 0;
      if (pic('archery/bow')) {
        // 생성 도트 활(줄 없음, 좌우 뒤집어 배가 오른쪽) + 당겨지는 줄은 도트 선
        drawPic(g, 'archery/bow', BOW_X - 6, AIM_Y - 58, 44, 116, { anchor: 'topleft', flip: true });
        pxLine(g, BOW_X + 2, AIM_Y - 54, BOW_X - 10 - pull, AIM_Y, INK, 1);
        pxLine(g, BOW_X - 10 - pull, AIM_Y, BOW_X + 2, AIM_Y + 54, INK, 1);
        if (shotAt === null) arrow(g, BOW_X + 18 - pull, AIM_Y);
        g.restore();
      } else {
      g.beginPath();
      g.arc(BOW_X - 22, AIM_Y, 58, -1.05, 1.05);
      g.lineWidth = 9;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 5;
      g.strokeStyle = PAL.woodDark;
      g.stroke();
      const sx = BOW_X - 22 + 58 * Math.cos(1.05);
      line(g, sx, AIM_Y - 50, BOW_X - 10 - pull, AIM_Y, 2);
      line(g, BOW_X - 10 - pull, AIM_Y, sx, AIM_Y + 50, 2);
      if (shotAt === null) arrow(g, BOW_X + 18 - pull, AIM_Y);
      g.restore();
      }
      gripPaw(g, ME_X, DECK_Y, ME_S, meO);

      if (landed) {
        const d = t - arriveAt;
        if (hit) {
          const y = ty + off;
          if (d < 500) pxBurst(g, TARGET_X - 10, y, 30 + d * 0.05, PAL.yellow, 10);
          label(g, Math.abs(off) < 10 ? '정중앙!' : '명중!', 210, 230, 44, PAL.yellow);
          pxIcon(g, 'star', 270, 270, 2);
          pxIcon(g, 'star', 336, 250, 2);
        } else {
          label(g, '휘익…', 220, 230, 40, PAL.white);
          label(g, off < 0 ? '과녁이 아래였다 ↓' : '과녁이 위였다 ↑', 220, 470, 20, PAL.white);
        }
      }
    };
    return game;
  },
};
