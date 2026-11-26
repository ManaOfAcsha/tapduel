import { makeGame } from './util.js';
import { PAL, INK, bean, box, gripPaw, handOf, burst, clouds, drawPic, ellipse, ground, label, line, pic, pixelLayer, pxOval, sky, burstLabel } from './art.js';

// 한 번 꾹 눌러 풍선을 분다. 풍선이 떨리기 시작하면(= 터지기 직전 구간) 떼야 성공. 클수록 고득점.
// 너무 일찍 떼면 실패, 늦으면 펑. 터지는 크기는 매번 다르지만 두 사람에게는 같다(같은 seed).
const WARN = 0.2;
const PUMP = { x: 212, y: 588 }; // 펌프 바닥(잔디 위)
const ME = { x: 270, y: 590, s: 1.3 }; // 나: 펌프 오른쪽 // 터지기 이만큼 전부터 떨림 = 성공 구간

export default {
  id: 'balloon',
  name: '풍선 불기',
  verb: '불어라!',
  hint: '꾹 누르고, 풍선이 떨리면 떼기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4500,
  assets: ['bg', 'balloon', 'pump'],
  format: (score) => `크기 ${Math.round(score * 100)}%`,
  create({ rng, speed, fx }) {
    const burstAt = 0.65 + rng() * 0.3;
    const zone = burstAt - WARN;
    const rate = (0.42 * speed) / 1000; // 1ms당 커지는 양
    const start = 0.12;
    let size = start;
    let holding = false;
    let last = 0;
    let popped = false;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      holding = true;
    };
    game.release = (t) => {
      if (game.done || !holding) return;
      game.update(t);
      holding = false;
      if (game.done) return;
      if (size < zone) return game.finish(false, 0, '너무 작아!');
      fx.sfx('ding');
      fx.confetti(180, 240, 20);
      game.finish(true, size, `크기 ${Math.round(size * 100)}%`);
    };
    game.update = (t) => {
      const dt = t - last;
      last = t;
      if (!holding || game.done || dt <= 0) return;
      size += rate * dt;
      if (size >= burstAt) {
        size = burstAt;
        popped = true;
        fx.sfx('pop');
        fx.shake(10);
        fx.burst(180, 280, PAL.red, 24, 1.6);
        game.finish(false, 0, '펑!');
      }
    };
    // 봇은 터지는 크기를 모른다. 사람처럼 떨림을 보고 반응해서 뗀다.
    game.bot = ({ gauss }) => {
      const pressAt = Math.max(0, gauss(150, 50));
      const releaseAt = pressAt + (zone - start) / rate + Math.max(100, gauss(320, 100));
      return (t) => t >= pressAt && t < releaseAt;
    };
    // 펌프 아래에서 풍선 매듭까지 이어진 호스
    function hose(g, x, y) {
      // 도트 층: 굽은 호스를 2px 격자로(계단 가장자리)
      pixelLayer(g, (p) => hoseVec(p, x, y), { box: { x: Math.min(x, PUMP.x - 100) - 8, y: Math.min(y, PUMP.y - 40) - 8, w: Math.max(x, PUMP.x) - Math.min(x, PUMP.x - 100) + 20, h: PUMP.y + 20 - Math.min(y, PUMP.y - 40) + 8 } });
    }
    function hoseVec(g, x, y) {
      g.beginPath();
      g.moveTo(PUMP.x - 22, PUMP.y - 8);
      g.bezierCurveTo(PUMP.x - 90, PUMP.y + 4, x, PUMP.y - 30, x, y);
      g.lineWidth = 7;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 3;
      g.strokeStyle = '#7fb5e8';
      g.stroke();
    }
    game.draw = (g, t) => {
      if (!drawPic(g, 'balloon/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#9fdcff', '#f0faff');
        clouds(g, t, 110);
        ground(g, 540, PAL.grass, PAL.grassDark);
      }
      const cx = 180;
      const cy = 280;
      if (popped) {
        hose(g, 150, 578); // 풍선이 터지고 축 늘어진 호스
        burstLabel(g, '펑!', cx, cy, { size: 54, minSize: 36, fill: PAL.red, spikes: 9, minR: 70, maxR: 104, back: (p, r) => burst(p, cx, cy, Math.max(120, r * 1.6), PAL.yellow, 12) });
      } else {
        const r = 30 + size * 130;
        const nervous = !game.done && size > zone;
        const wob = nervous ? Math.sin(t / 22) * (3 + (size - zone) * 40) : 0;
        const img = pic('balloon/balloon');
        if (img) {
          // 그림: 위쪽 둥근 몸통 + 아래 매듭. 몸통 지름이 약 2r이 되게 맞춘다.
          const w = r * 2.1;
          const h = (w * img.naturalHeight) / img.naturalWidth;
          const top = cy - r * 1.05;
          hose(g, cx, top + h - 2);
          drawPic(g, 'balloon/balloon', cx + wob - w / 2, top, w, h, { anchor: 'topleft' });
          if (nervous) {
            // 떨림 구간: 빨갛게 달아오르며 깜빡인다
            g.globalAlpha = 0.22 + 0.18 * Math.sin(t / 40);
            pxOval(g, cx + wob, top + w * 0.5, w * 0.42, w * 0.44, '#ff2f3f', { ink: null });
            g.globalAlpha = 1;
          }
        } else {
          hose(g, cx, cy + r * 1.1 + 8);
          ellipse(g, cx + wob, cy, r, r * 1.1, nervous ? '#ff3f4f' : PAL.red, 5);
          ellipse(g, cx - r * 0.38 + wob, cy - r * 0.45, r * 0.16, r * 0.26, 'rgba(255,255,255,0.6)', 0, -0.5);
          box(g, cx - 9 + wob, cy + r * 1.1 - 4, 18, 12, 4, '#e0404c', 3);
        }
      }
      // 펌프와 나: 손잡이를 잡고 꾹꾹 누른다(누르는 동안 펌프질 반복). 발은 잔디 위.
      const pumping = holding && !game.done;
      const stroke = pumping ? Math.abs(Math.sin(t / 110)) : 0; // 0 = 위, 1 = 끝까지 눌림
      const push = stroke * 16;
      const mood = popped ? 'ouch' : game.done ? (game.result.success ? 'happy' : 'sad') : !game.done && size > zone ? 'surprised' : holding ? 'focus' : 'happy';
      // 게임 중엔 옆모습 grab — 뻗은 앞발이 펌프 손잡이를 쥐고, 몸이 눌리는 만큼 같이 내려간다. 끝나면 앞모습 표정
      const meO = { color: PAL.me, mood, flip: true, look: -1, squash: holding ? 0.03 + stroke * 0.14 : 0, pose: game.done ? undefined : 'grab' };
      // 펌프 키: 손잡이(가로 막대, 그림 위 약 12%) 가운데가 캐릭터 그림에서 잰 앞발 높이에 오게. 끝나면 예전처럼 쉬는 높이.
      // 앞발이 손잡이(가로 막대) 가운데에 오도록 캐릭터를 옆으로 맞춘다(캐릭터마다 앞발 위치가 다르다). 펌프는 몸 앞, 그 위에 쥔 앞발.
      const hand0 = handOf(ME.x, ME.y, ME.s, meO);
      const mx = game.done ? ME.x : Math.round(ME.x + (PUMP.x - hand0.x));
      const hand = handOf(mx, ME.y, ME.s, meO);
      const ph = game.done ? 70 - push : Math.max(44, PUMP.y - hand.y + 5);
      bean(g, mx, ME.y, ME.s, meO);
      if (!drawPic(g, 'balloon/pump', PUMP.x, PUMP.y, 48, ph, { anchor: 'bottom' })) {
        line(g, PUMP.x, PUMP.y - ph, PUMP.x, PUMP.y - 40, 6, '#7a8a99');
        box(g, PUMP.x - 14, PUMP.y - ph, 28, 10, 4, '#5b6470', 3);
        box(g, PUMP.x - 23, PUMP.y - 42, 46, 42, 10, PAL.stone, 4);
      }
      if (!game.done) gripPaw(g, mx, ME.y, ME.s, meO); // 몸 → 펌프 → 쥔 앞발
      if (pumping && stroke > 0.9) label(g, '슉!', PUMP.x - 34, PUMP.y - 30, 18, PAL.white);
    };
    return game;
  },
};
