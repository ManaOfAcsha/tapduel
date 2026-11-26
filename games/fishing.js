import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, clouds, drawPic, ellipse, label, line, pixelLayer, poly, pxDisc, pxLine, sky, star, burstLabel } from './art.js';

// 찌가 물 위에 떠 있다. 톡톡 건드리는 입질(작게 까딱)은 속임수 — 그때 당기면 물고기가 도망간다.
// 찌가 "쑥" 물속으로 빨려 들어가면(물보라) 그때 탭해서 낚아 올린다.
const WATER = 380; // 수면 높이
const FX = 236; // 찌 x

export default {
  id: 'fishing',
  name: '낚시',
  verb: '낚아라!',
  hint: '찌가 쑥 잠기면 탭 (까딱은 참기)',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6000,
  assets: ['bg', 'dock', 'fish', 'rod', 'float'],
  format: (score) => `반응 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const nibbleLen = 230 / speed;
    const windowMs = 700 / speed;
    const nibbles = [];
    let at = (700 + rng() * 500) / speed;
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      nibbles.push(at);
      at += nibbleLen + (i < count - 1 ? (420 + rng() * 500) / speed : 0);
    }
    const biteAt = at + (500 + rng() * 700) / speed;
    const biteEnd = biteAt + windowMs;

    let doneAt = null;
    let outcome = null; // 'catch' | 'early' | 'late'
    const heard = new Set();
    let bitten = false;
    const game = makeGame();

    const end = (t, ok, kind, score, note) => {
      doneAt = t;
      outcome = kind;
      game.finish(ok, score, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < biteAt) {
        fx.sfx('whoosh');
        fx.burst(FX, WATER, PAL.white, 8);
        return end(t, false, 'early', 0, '도망갔다!');
      }
      if (t >= biteEnd) return end(t, false, 'late', 0, '늦었다!');
      const ms = Math.round(t - biteAt);
      fx.sfx('splash');
      fx.shake(5, 150);
      fx.burst(FX, WATER, PAL.water, 22, 1.4);
      end(t, true, 'catch', -ms, ms < 300 ? '대어 낚았다!' : '낚았다!');
    };
    game.update = (t) => {
      if (game.done) return;
      nibbles.forEach((n, i) => {
        if (t >= n && !heard.has(i)) {
          heard.add(i);
          fx.sfx('tick');
        }
      });
      if (!bitten && t >= biteAt) {
        bitten = true;
        fx.sfx('splash');
        fx.burst(FX, WATER, PAL.white, 12);
      }
      if (t >= biteEnd) end(t, false, 'late', 0, '미끼만 뺏겼다!');
    };
    // 찌가 잠기는 걸 보고 반응한다. 입질에 가끔(7%) 손이 먼저 나간다.
    game.bot = ({ gauss, random }) => {
      let pressAt = biteAt + Math.max(180, gauss(300, 70));
      for (const n of nibbles) {
        if (random() < 0.07) pressAt = Math.min(pressAt, n + Math.max(150, gauss(250, 50)));
      }
      return (t) => t >= pressAt && t < pressAt + 60;
    };

    // 찌의 수직 위치(수면 기준 +아래)
    function floatDy(t) {
      let dy = Math.sin(t / 260) * 2.5;
      for (const n of nibbles) {
        const u = (t - n) / nibbleLen;
        if (u > 0 && u < 1) dy += Math.sin(u * Math.PI) * 11;
      }
      if (t >= biteAt) dy += Math.min(1, (t - biteAt) / (110 / speed)) * 56;
      return dy;
    }

    function drawFish(g, x, y, s, rot, wig) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(s, s);
      if (drawPic(g, 'fishing/fish', -8, -4, 100, 89)) {
        g.restore();
        return;
      }
      poly(g, [[-34, 0], [-56, -18 + wig], [-52, 0], [-56, 18 + wig]], PAL.orange, 4);
      ellipse(g, 0, 0, 40, 22, PAL.orange, 4);
      ellipse(g, 6, 6, 26, 10, PAL.yellow, 0);
      poly(g, [[-6, -18], [10, -30], [16, -18]], PAL.red, 3);
      circle(g, 22, -5, 6, PAL.white, 3);
      circle(g, 23, -5, 3, INK, 0);
      line(g, 34, 6, 40, 4, 3);
      g.restore();
    }

    game.draw = (g, t) => {
      // 도트 배경은 수평선이 y≈340이라 40px 내려 WATER(380)에 맞추고, 위 빈칸은 하늘색으로 채운다(HUD 영역)
      const bgPic = drawPic(g, 'fishing/bg', 0, 40, 360, 640, { anchor: 'topleft' });
      if (bgPic) {
        g.fillStyle = '#b0c9c6';
        g.fillRect(0, 0, 360, 41);
      } else {
      sky(g, '#ffd59e', '#bfe8ff');
      circle(g, 300, 120, 34, '#fff3b0', 0);
      clouds(g, t, 100, 0.8);
      // 먼 산
      poly(g, [[-10, WATER], [60, 290], [130, WATER]], '#9fc7a8', 0);
      poly(g, [[90, WATER], [190, 270], [300, WATER]], '#86b897', 0);
      poly(g, [[240, WATER], [320, 300], [380, WATER]], '#9fc7a8', 0);
      // 물
      const grad = g.createLinearGradient(0, WATER, 0, 640);
      grad.addColorStop(0, PAL.water);
      grad.addColorStop(1, PAL.waterDark);
      g.fillStyle = grad;
      g.fillRect(0, WATER, 360, 640 - WATER);
      line(g, 0, WATER, 360, WATER, 4);
      for (let i = 0; i < 7; i++) {
        const x = ((i * 67 + t * 0.02) % 400) - 20;
        const y = WATER + 40 + ((i * 53) % 220);
        line(g, x, y, x + 22, y, 3, 'rgba(255,255,255,0.35)');
      }
      // 연잎, 물풀, 돌
      ellipse(g, 330, 430, 26, 9, PAL.green, 3);
      ellipse(g, 40, 520, 20, 7, PAL.green, 3);
      for (let i = 0; i < 5; i++) {
        const x = 150 + i * 46;
        const sw = Math.sin(t / 400 + i) * 6;
        line(g, x, 610, x + sw, 560 - (i % 2) * 20, 6, '#3f9a5a');
      }
      ellipse(g, 200, 606, 40, 16, PAL.stoneDark, 4);
      ellipse(g, 300, 610, 30, 12, PAL.stone, 4);
      }

      const cur = doneAt ?? t;
      const since = doneAt !== null ? t - doneAt : 0;

      // 물고기 그림자 (입질~물기 동안 찌 아래에 어른거림)
      if (!(outcome === 'catch')) {
        const near = cur >= nibbles[0] - 400 / speed;
        let sx = FX - 40 + Math.sin(t / 300) * 24;
        let sy = WATER + 80;
        if (outcome) { sx = FX + since * 0.35; sy = WATER + 90 + since * 0.05; }
        if (near || outcome) {
          pixelLayer(g, (p) => {
            ellipse(p, sx, sy, 46, 15, INK, 0);
            poly(p, [[sx - 38, sy], [sx - 62, sy - 14], [sx - 62, sy + 14]], INK, 0);
          }, { box: { x: sx - 66, y: sy - 20, w: 116, h: 40 }, alpha: 0.35 });
        }
      }

      // 낚싯대
      const lift = outcome === 'catch' ? Math.min(1, since / 150) : outcome === 'early' ? Math.max(0, 1 - since / 400) : 0;
      const tipX = 186 - 20 * lift;
      const tipY = 220 - 60 * lift;
      // 부두
      if (!drawPic(g, 'fishing/dock', -16, WATER - 18, 140, 103, { anchor: 'topleft' })) {
        box(g, -20, WATER - 8, 130, 22, 4, PAL.wood, 4);
        box(g, 20, WATER + 10, 14, 120, 3, PAL.woodDark, 4);
        box(g, 80, WATER + 10, 14, 120, 3, PAL.woodDark, 4);
      }
      const mood = game.done ? (game.result.success ? 'happy' : 'sad') : cur >= biteAt ? 'surprised' : 'focus';
      // 낚싯대를 쥔 동안 옆모습 grab(두 손이 대에), 놓쳤으면 앞모습 시무룩. 입질 순간엔 머리 위 '!'(옆모습엔 표정 효과가 없다)
      const holding = !game.done || game.result.success;
      const me = { color: PAL.me, mood, look: 1, squash: lift > 0 && lift < 1 ? -0.05 : 0, pose: holding ? 'grab' : undefined };
      bean(g, 58, WATER - 6, 1.2, me);
      if (holding && mood === 'surprised') label(g, '!', 58 + 34, WATER - 6 - 120, 30, PAL.red);
      // 낚싯대: 손잡이 끝은 몸 쪽, 손(handOf — 캐릭터 그림에서 잰 앞발)을 지나 끝으로. 그린 뒤 앞발을 위에 덮는다(gripPaw).
      const hand = handOf(58, WATER - 6, 1.2, me);
      const k = 28 / Math.hypot(tipX - hand.x, tipY - hand.y); // 손잡이 감은 부분이 앞발 속에 오게 꽁지를 몸 쪽으로
      const buttX = hand.x - (tipX - hand.x) * k;
      const buttY = hand.y - (tipY - hand.y) * k;
      // 생성 낚싯대 그림: 손잡이(왼쪽 아래)→끝(오른쪽 위) 대각선 그림을 손잡이→끝 방향으로 돌려 붙인다
      const rodLen = Math.hypot(tipX - buttX, tipY - buttY);
      const rodS = rodLen / Math.SQRT2 + 4;
      const rodRot = Math.atan2(tipY - buttY, tipX - buttX) + Math.PI / 4;
      if (!drawPic(g, 'fishing/rod', (buttX + tipX) / 2, (buttY + tipY) / 2, rodS, rodS, { rot: rodRot })) {
        pixelLayer(g, (p) => {
          line(p, buttX, buttY, tipX, tipY, 6, PAL.woodDark);
          line(p, buttX, buttY, tipX, tipY, 2, '#d9a066');
          circle(p, hand.x, hand.y, 5, PAL.woodDark, 2); // 릴
        }, { box: { x: Math.min(buttX, tipX) - 10, y: Math.min(buttY, tipY) - 10, w: Math.abs(tipX - buttX) + 20, h: Math.abs(tipY - buttY) + 20 } });
      }
      gripPaw(g, 58, WATER - 6, 1.2, me);

      // 찌 / 물고기
      if (outcome === 'catch') {
        const u = Math.min(1, since / 380);
        const fxp = FX + (tipX + 6 - FX) * u;
        const fyp = WATER + 10 - Math.sin(u * Math.PI * 0.5) * (WATER - tipY - 40) - (u < 1 ? Math.sin(u * Math.PI) * 60 : 0);
        pxLine(g, tipX, tipY, fxp, fyp - 24, INK, 1);
        drawFish(g, fxp, fyp + 10, 1.4, -1.3 + Math.sin(t / 70) * 0.25, Math.sin(t / 50) * 6);
        if (since < 260) {
          // 물보라
          for (let i = 0; i < 7; i++) {
            const a = -Math.PI * (0.15 + i * 0.12);
            pxDisc(g, FX + Math.cos(a) * since * 0.3, WATER + Math.sin(a) * since * 0.35 + since * since * 0.0008, 6, PAL.white);
          }
        }
        pixelLayer(g, (p) => {
          star(p, fxp - 46, fyp - 30, 10);
          star(p, fxp + 44, fyp + 10, 8);
        }, { box: { x: fxp - 60, y: fyp - 44, w: 120, h: 70 } });
        label(g, '낚았다!', 180, 110, 40, PAL.yellow);
      } else {
        let dy = floatDy(cur);
        let fx0 = FX;
        if (outcome === 'early') { dy = -30 * Math.max(0, 1 - since / 300) - 6; fx0 = FX - 10; }
        if (outcome === 'late') dy = Math.max(-2, 56 - since * 0.3);
        const fy = WATER + dy;
        // 찌: 생성 그림(빨강 위·하양 아래, 오른쪽 위에 막대). 빨강/하양 경계 = fy - 8, 물에 잠긴 부분은 반투명
        const FW = 44;
        const FH = FW * 256 / 218;
        const top = fy - 8 - 0.55 * FH;
        const antX = fx0 - FW / 2 + 0.76 * FW;
        pxLine(g, tipX, tipY, antX, top, INK, 1);
        const floatPic = (gg, alpha) => drawPic(gg, 'fishing/float', fx0 - FW / 2, top, FW, FH, { anchor: 'topleft', alpha });
        g.save();
        g.beginPath();
        g.rect(0, 0, 360, WATER);
        g.clip();
        const hasFloat = floatPic(g, 1);
        g.restore();
        if (hasFloat) {
          g.save();
          g.beginPath();
          g.rect(0, WATER, 360, 640 - WATER);
          g.clip();
          floatPic(g, 0.5);
          g.restore();
        } else {
          pixelLayer(g, (p) => {
            p.save();
            p.beginPath();
            p.rect(0, 0, 360, WATER);
            p.clip();
            line(p, fx0, fy - 22, fx0, fy - 44, 4);
            circle(p, fx0, fy - 8, 19, PAL.red, 4);
            p.beginPath();
            p.arc(fx0, fy - 8, 19, 0, Math.PI);
            p.fillStyle = PAL.white;
            p.fill();
            p.restore();
          }, { box: { x: fx0 - 26, y: fy - 50, w: 52, h: 76 } });
        }
        // 입질 물결 (작게)
        for (const n of nibbles) {
          const u = (cur - n) / (500 / speed);
          if (u > 0 && u < 1) {
            pixelLayer(g, (p) => ellipse(p, FX, WATER + 2, 18 + u * 30, 5 + u * 8, null, 3), { box: { x: FX - 52, y: WATER - 14, w: 104, h: 32 }, alpha: 1 - u });
          }
        }
        // 쑥! 물보라 링
        if (cur >= biteAt && outcome !== 'early') {
          const u = Math.min(1, ((outcome === 'late' ? t : cur) - biteAt) / (500 / speed));
          if (outcome === 'late') g.globalAlpha = Math.max(0, 1 - since / 300);
          pixelLayer(g, (p) => {
            ellipse(p, FX, WATER + 2, 20 + u * 70, 6 + u * 16, null, 5);
            ellipse(p, FX, WATER + 2, 10 + u * 40, 4 + u * 10, null, 3);
          }, { box: { x: FX - 96, y: WATER - 24, w: 192, h: 52 } });
          if (u < 1) {
            for (let i = 0; i < 6; i++) {
              const a = -Math.PI * (0.12 + i * 0.15);
              pxDisc(g, FX + Math.cos(a) * u * 50, WATER - Math.sin(-a) * u * 60 * (1 - u) * 2, 6, PAL.white);
            }
          }
          g.globalAlpha = 1;
          if (!game.done) {
            burstLabel(g, '!', FX + 56, WATER - 80, { size: 36, minSize: 24, color: PAL.red, spikes: 8, minR: 30, maxR: 42 });
          }
        }
        if (outcome === 'early') label(g, '도망갔다!', 180, 140, 36, PAL.white);
        if (outcome === 'late') label(g, '미끼만 뺏겼다…', 180, 140, 30, PAL.white);
      }
    };
    return game;
  },
};
