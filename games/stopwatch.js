import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, gripPaw, handOf, label, line, pixelLayer, poly, pxFrame, star, burstLabel, frameFor, HELD_POSES, HELD_MS, doneClock, heldFace , wobble as settle, hop, easeIn, dustPuff, sparkles, joyHop } from './art.js';

// 큰 스톱워치가 0.00부터 올라간다. 1초 남짓 보여 주고 숫자를 스티커로 가린다.
// 마음속으로 세다가 3.00초라고 생각될 때 탭. ±0.25초 안이면 성공. 점수 = -오차(ms).
//
// 속도 처리(가이드의 "/speed" 예외): 목표 3.00초는 "실제 3초"라서 속도로 나누면 숫자와 체감이 어긋난다.
// 그래서 목표 시각은 그대로 두고, 대신 빨라질수록 ① 숫자를 더 일찍 가리고(1.0~1.4초 / speed)
// ② 허용 오차를 줄인다(0.25초 / √speed). 그래도 제한 시간(ms / speed)을 넘지 않도록
// 아주 빠른 속도(약 2.0배 이상)에서만 목표를 0.5초 단위로 낮추고, 화면에 목표를 늘 표시한다.
const MS = 7000;

export default {
  id: 'stopwatch',
  name: '3초 맞추기',
  verb: '멈춰라!',
  hint: '숫자가 가려져도 3.00초에 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: MS,
  assets: ['bg', 'watch', 'cover'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `오차 ${(-score / 1000).toFixed(2)}초`,
  create({ rng, speed, fx }) {
    const target = Math.min(3000, Math.floor((MS / speed - 700) / 500) * 500);
    const tol = 250 / Math.sqrt(speed);
    const coverAt = (1000 + rng() * 400) / speed;
    const wobble = rng() * Math.PI * 2; // 스티커 기울기
    let stopAt = null;
    let err = 0;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    game.press = (t) => {
      if (game.done) return;
      stopAt = t;
      err = t - target;
      fx.sfx('tick');
      if (Math.abs(err) <= tol) {
        fx.sfx('ding');
        fx.confetti(180, 300, 26);
        fx.shake(4, 120);
        game.finish(true, -Math.round(Math.abs(err)), Math.abs(err) < 40 ? '딱 맞췄다!' : `${(t / 1000).toFixed(2)}초!`);
      } else {
        fx.shake(6, 160);
        game.finish(false, 0, err < 0 ? '너무 빨라!' : '너무 늦었어!');
      }
    };
    game.update = (t) => {
      if (stopAt === null && t > target + tol) {
        err = t - target;
        fx.shake(6, 160);
        game.finish(false, 0, '너무 늦었어!');
      }
    };

    // 사람처럼: 숫자가 보이는 동안 박자를 잡고, 가려진 뒤엔 속으로 센다.
    // 시간 감각 오차는 목표의 6~7% 정도, 일찍 가려질수록 조금 더 흔들린다. 가끔(3%) 조급해서 일찍 누름.
    game.bot = ({ gauss, random }) => {
      const sd = target * 0.062 * (1 + (0.4 * (target - coverAt)) / target);
      const at = random() < 0.03 ? target - Math.abs(gauss(600, 200)) : target + gauss(10, sd);
      return (t) => t >= at && t < at + 60;
    };

    const CX = 180;
    const CY = 334;
    const R = 104;
    const COVER_D = 2 * (R + 18); // 스티커 그림 지름
    // 나: 오른쪽 바닥에 서서 줄 달린 버저를 손에 쥐고 있다 (버저 줄은 시계 옆 꼭지로)
    const ME = { x: 266, y: 598, s: 1.35 };

    function sticker(g, t) {
      // 붙는 순간 살짝 커졌다 작아지고, 멈추면 떨어져 날아간다
      let k = Math.min(1, (t - coverAt) / 120);
      if (k <= 0) return;
      g.save();
      let rot = -0.12 + Math.sin(wobble) * 0.08;
      let dx = 0;
      let dy = 0;
      if (game.done) {
        const doneT = stopAt ?? target + tol;
        const p = Math.min(1, Math.max(0, (t - doneT) / 380));
        if (p >= 1) {
          g.restore();
          return;
        }
        // 떼어 낼 때: 살짝 들렸다가(0.06초) 휙 — 처음은 천천히, 갈수록 빠르게
        const q = easeIn(p);
        rot += q * 1.6;
        dx = q * 260;
        dy = -p * 140 + p * p * 260;
      }
      // 붙는 순간: 커다랗게 내려와 척 → 살짝 눌렸다 자리 잡고, 기울기도 한 번 출렁(그리기 전용)
      const cd = t - coverAt - 120;
      const s = k < 1 ? 1.25 - 0.25 * k : 1 - settle(cd, 80, 0.05); // 크기 출렁은 짧게(오래 끌면 도트 가장자리가 일렁인다)
      if (!game.done) rot += settle(cd, 260, 0.1);
      // 스티커 원판·줄무늬는 기울어진 채 도트 층으로 굽고, 글씨는 도트 격자에 바로 세워 쓴다(기운 도트 글씨 금지)
      g.restore();
      // 생성 그림: 물결 테두리 줄무늬 스티커(256², 물결 안쪽 반지름이 문자판 R 을 다 덮는 크기). 기울기·튕김·날아가기는 그대로
      g.save();
      g.translate(CX + dx, CY + dy);
      g.rotate(rot);
      g.scale(s, s);
      const coverPic = drawPic(g, 'stopwatch/cover', 0, 0, COVER_D, COVER_D);
      // 그림에는 도형 기록이 없으니, 화면 검사기(글씨-틀 맞춤)가 "이 원판 위 글씨"로 재도록 같은 자리의 원을 알려 둔다(채움·선 없음 = 그려지는 것 없음)
      if (coverPic) circle(g, 0, 0, R + 8, null, 0);
      g.restore();
      if (!coverPic) pixelLayer(g, (g) => {
        g.translate(CX + dx, CY + dy);
        g.rotate(rot);
        g.scale(s, s);
        circle(g, 0, 0, R + 8, PAL.yellow, 5);
        g.save();
        g.beginPath();
        g.arc(0, 0, R + 5, 0, Math.PI * 2);
        g.clip();
        for (let x = -260; x < 200; x += 36) poly(g, [[x, -140], [x + 17, -140], [x + 117, 140], [x + 100, 140]], '#ffc04a', 0);
        g.restore();
      });
      const at = (yo) => [CX + dx, CY + dy + Math.cos(rot) * yo * s]; // 글씨는 똑바로 세워 원판 가운데 줄에
      // 날아가는 원판 위 글씨는 똑바로 선 채라 원판과 따로 논다 — 날기 시작하면 글씨는 지운다(화면 밖으로 잘린 "?" 방지)
      if (dx > 0) return;
      const [qx, qy] = at(-14);
      label(g, '?', qx, qy, Math.round((110 * s) / 6) * 6, PAL.white);
      const [cx2, cy2] = at(70);
      label(g, '속으로 세!', cx2, cy2, 24, PAL.white);
    }

    game.draw = (g, t) => {
      // 배경: 햇살 무늬 방 (그림 없으면 돌아가는 햇살 도형)
      if (!drawPic(g, 'stopwatch/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
      g.fillStyle = '#ffcf5c';
      g.fillRect(0, 0, 360, 640);
      g.save();
      g.translate(CX, CY);
      g.rotate(t / 4000);
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        poly(g, [[0, 0], [Math.cos(a) * 600, Math.sin(a) * 600], [Math.cos(a + 0.2) * 600, Math.sin(a + 0.2) * 600]], '#ffe08a', 0);
      }
      g.restore();
      g.fillStyle = '#ffb347';
      g.fillRect(0, 540, 360, 100);
      line(g, 0, 540, 360, 540, 4);
      }

      const now = stopAt ?? (game.done ? target + tol : t);
      // 목표 표시
      const goalText = `목표 ${(target / 1000).toFixed(2)}초`;
      const goal = pxFrame(g, ...frameFor(96, 100, 168, 42, goalText, 24, { depth: 2 }), { color: 'cream', depth: 2 });
      label(g, goalText, goal.cx, goal.cy, 24, PAL.red);

      // 나 (버저를 쥔 동안 옆모습 grab, 결과가 나오면 앞모습 표정) — 손 위치는 캐릭터 그림의 앞발에서
      const pressD = stopAt === null ? Infinity : t - stopAt;
      const ok = game.done && game.result.success;
      const down = game.done && react(t) >= HELD_MS; // 결과 직후엔 버저를 쥔 채 웃음·울상, 그 뒤 발치에 내려놓고 앞모습
      const mood = pressD < 200 ? 'surprised' : !game.done ? 'focus' : ok ? 'happy' : 'sad';
      // 흐름(그리기 전용): 누르는 순간 꾹 눌렸다 → 폴짝 → 착지 출렁·먼지 → 맞으면 버저를 쥔 채 기쁨 폴짝, 틀리면 뒤로 움찔.
      // 세는 동안엔 일부러 가만히 — 일정한 박자로 움직이면 속으로 세는 것(판정)의 힌트가 된다.
      const rd = game.done ? t - (stopAt ?? target + tol) : -1; // 결과가 난 뒤
      const joy = joyHop(ok && !down ? rd - 320 : -1, 12);
      const sq = rd < 0 ? 0 : rd < 60 ? 0.12 : rd < 240 ? -0.06 : settle(rd - 240, 220, 0.12) + joy.squash;
      const lean = game.done && !ok && !down ? -0.12 * Math.sin(Math.min(1, rd / 320) * Math.PI) : 0;
      const MY = ME.y - hop(rd - 60, 180, 8) - joy.up;
      const me = { color: PAL.me, mood, flip: true, look: -1, squash: sq, lean, pose: down ? undefined : game.done ? heldFace(ok) : 'grab' };
      const hand = handOf(ME.x, MY, ME.s, me);
      // 버저 몸통 가운데는 쥔 점보다 조금 앞(왼쪽) — 앞발이 몸통 옆구리를 감싸 쥔다
      // 결과가 나오면(앞모습) 버저는 발치 바닥에 내려놓는다 — 허공에 뜨지 않게
      const bx = down ? ME.x - 50 * ME.s : hand.x - 10;
      const byy = down ? ME.y - 16 : hand.y - 4;
      // 줄(시계 뒤로 지나간다): 버저 → 시계 오른쪽 위 꼭지
      pixelLayer(g, (g) => {
      g.beginPath();
      g.moveTo(bx + 6, byy + 12);
      g.bezierCurveTo(bx + 60, byy + 60, CX + R * 1.7, CY + R * 0.2, CX + R * 0.98, CY - R * 1.12);
      g.lineWidth = 5;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 2.5;
      g.strokeStyle = '#9097a6';
      g.stroke();
      }, { box: { x: bx - 4, y: CY - R * 1.2 - 8, w: CX + R * 1.8 - bx + 8, h: byy - CY + R * 1.2 + 30 } });
      // 스톱워치 몸통 (도트 그림: 문자판 중심 ≈ (110,150), 반지름 ≈ 85 / 221×256)
      const WK = R / 85;
      const pressed = stopAt !== null ? 4 : 0;
      if (drawPic(g, 'stopwatch/watch', CX - 110 * WK, CY - 150 * WK + pressed, 221 * WK, 256 * WK, { anchor: 'topleft' })) {
        if (stopAt !== null) { g.fillStyle = PAL.red; g.fillRect(CX - 16, CY - R - 48, 32, 10); g.fillRect(CX - 18, CY - R - 46, 36, 6); }
      } else {
      box(g, CX - 22, CY - R - 40, 44, 26, 8, PAL.stoneDark, 4);
      box(g, CX - 34, CY - R - 54, 68, 20, 10, stopAt !== null ? PAL.red : '#ff7a7f', 4);
      poly(g, [[CX + 82, CY - R + 2], [CX + 104, CY - R - 20], [CX + 118, CY - R - 6], [CX + 96, CY - R + 16]], PAL.stoneDark, 4);
      circle(g, CX, CY, R + 14, PAL.stone, 5);
      circle(g, CX, CY, R, PAL.white, 4);
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const big = i % 5 === 0;
        const r1 = R - (big ? 16 : 8);
        line(g, CX + Math.cos(a) * r1, CY + Math.sin(a) * r1, CX + Math.cos(a) * (R - 4), CY + Math.sin(a) * (R - 4), big ? 4 : 2, big ? INK : '#9097a6');
      }
      }
      // 별·바늘(정확한 각도) → 도트 층
      const ang = (now / target) * Math.PI * 2 - Math.PI / 2;
      pixelLayer(g, (g) => {
        star(g, CX, CY - R + 30, 11, PAL.red);
        // 바늘: 목표 시간에 한 바퀴 (= 별 위치)
        line(g, CX, CY, CX + Math.cos(ang) * (R - 22), CY + Math.sin(ang) * (R - 22), 5, PAL.red);
        circle(g, CX, CY, 9, INK, 0);
      }, { box: { x: CX - R, y: CY - R, w: 2 * R, h: 2 * R } });
      // 숫자
      const lcd = pxFrame(g, CX - 70, CY + 22, 140, 54, { color: { face: '#2f3a4a', light: '#46546a', shade: '#232c39' } });
      const shown = (now / 1000).toFixed(2);
      label(g, shown, CX, lcd.cy, 30, !game.done ? '#9ff5c8' : ok ? '#9ff5c8' : '#ff9aa0');

      sticker(g, t);

      // 나 (가려지면 눈가리개) + 손에 쥔 버저
      dustPuff(g, ME.x, ME.y + 2, rd - 240, { n: 3, size: 3, spread: 22, dur: 300 });
      bean(g, ME.x, MY, ME.s, me);
      if (!game.done && t >= coverAt) {
        // 자세 그림의 눈 높이 ≈ 발 − 70·s (옆모습이라 얼굴이 바라보는 왼쪽으로 조금 치우침)
        const ey = ME.y - 70 * ME.s;
        const ex = ME.x - 6 * ME.s;
        pxFrame(g, ex - 36 * ME.s, ey - 9 * ME.s, 72 * ME.s, 17 * ME.s, { color: 'lilac' });
        pixelLayer(g, (p) => line(p, ex + 34 * ME.s, ey, ex + 44 * ME.s, ey + 14 * ME.s, 4, PAL.purple), { box: { x: ex + 28 * ME.s, y: ey - 6, w: 24 * ME.s, h: 30 * ME.s } });
      }
      // 버저 (누르면 빨간 꼭지가 쑥 들어간다)
      const pushed = pressD < Infinity ? 6 : 0;
      pxFrame(g, bx - 11, byy - 16 + pushed, 22, 16 - pushed, { color: stopAt !== null ? 'rose' : { face: PAL.red, light: '#ff9aa0', shade: '#d93a40' } });
      pxFrame(g, bx - 18, byy - 6, 36, 22, { color: { face: PAL.dark, light: '#5a566e', shade: '#2a2836' } });
      gripPaw(g, ME.x, MY, ME.s, me); // 몸 → 버저 → 쥔 앞발
      if (pressD < 220) pixelLayer(g, (p) => burst(p, bx, byy - 18, 22, PAL.yellow, 8), { box: { x: bx - 26, y: byy - 44, w: 52, h: 52 } });

      if (game.done) {
        const d = t - (stopAt ?? target + tol);
        const sign = err >= 0 ? '+' : '−';
        if (ok && d < 500) burstLabel(g, shown, CX, lcd.cy, { size: 30, minSize: 30, color: '#3bb273', spikes: 12, minR: 90, maxR: 104, pop: d });
        if (ok) sparkles(g, CX, CY - 20, d - 380, { n: 5, r: 120 });
        else if (ok) label(g, shown, CX, lcd.cy, 30, '#3bb273'); // 숫자판(높이 54)에 위아래 여백 10%↑ 되는 30px
        label(g, `${sign}${(Math.abs(err) / 1000).toFixed(2)}초`, 100, 588, 30, ok ? PAL.green : PAL.red);
        label(g, ok ? '딱!' : err < 0 ? '성급했다!' : '늦었다!', 100, 552 - hop(d - 380, 200, 8), 24, PAL.white);
      } else if (t >= coverAt) {
        // 박자 표시 없이 그냥 기다림
        label(g, '지금일까…?', 100, 572, 22, PAL.white);
      } else {
        label(g, '숫자를 잘 봐!', 100, 572, 22, PAL.white);
      }
    };
    return game;
  },
};
