import { makeGame } from './util.js';
import { PAL, INK, bean, box, gripPaw, handOf, burst, clouds, drawPic, ellipse, ground, label, line, pic, pixelLayer, pxOval, sky, burstLabel, doneClock, dustPuff, chips, sparkles, joyHop, hop as hopArc, wobble, easeOut } from './art.js';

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
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용)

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
    // 펌프 그림(153×256: 손잡이 0~66 · 막대 67~91 · 통 92~203 · 받침 204~)은 눌러 찌그러뜨리지 않는다(도트가 깨진다) —
    // 세 토막으로 잘라 망원경처럼 접는다: 손잡이·막대가 통 속으로, 더 눌리면 통이 받침 속으로. ph = 받침 밑 → 손잡이 위(화면 px)
    function pumpPic(g, ph) {
      if (!pic('balloon/pump')) return false;
      const H = 80, Wd = (H * 153) / 256, sc = H / 256, top = PUMP.y - H;
      const s = Math.max(0, Math.min(36, H - ph));
      const s1 = Math.min(s, 24 * sc);
      const s2 = s - s1;
      const part = (y0, y1, dy) => {
        g.save();
        g.beginPath();
        g.rect(PUMP.x - 40, y0, 80, y1 - y0);
        g.clip();
        drawPic(g, 'balloon/pump', PUMP.x, PUMP.y + dy, Wd, H, { anchor: 'bottom', part: dy > 0 });
        g.restore();
      };
      const yA = Math.round(top + 92 * sc + s2), yB = Math.round(top + 204 * sc);
      part(top - 2, yA, s);
      part(yA, yB, s2);
      part(yB, PUMP.y + 4, 0);
      return true;
    }
    game.draw = (g, t) => {
      if (!drawPic(g, 'balloon/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#9fdcff', '#f0faff');
        clouds(g, t, 110);
        ground(g, 540, PAL.grass, PAL.grassDark);
      }
      const cx = 180;
      const cy = 280;
      const rd = react(t);
      const won = game.done && game.result.success;
      const pumping = holding && !game.done;
      const stroke = pumping ? Math.abs(Math.sin(t / 110)) : 0; // 0 = 위, 1 = 끝까지 눌림
      if (popped) {
        hose(g, 150, 578); // 풍선이 터지고 축 늘어진 호스
        burstLabel(g, '펑!', cx, cy, { size: 44, minSize: 30, spikes: 10, minR: 56, maxR: 78, pop: rd }); // 글씨가 읽히는 몽글 팡 하나(겹 폭발은 글씨가 깨알만 해졌다)
        chips(g, cx, cy, rd, { n: 7, power: 120, fall: 160, color: '#ff5a66', w: 12, h: 8, spreadAng: 5.2, dur: 620 }); // 풍선 조각
      } else {
        // 펌프질마다 숨 쉬듯 볼록(1.5%) · 떼면 통 하고 출렁 · 너무 작으면 피식 줄어든다(그리기 전용 — 크기 판정은 size 그대로)
        const breathe = 1 + 0.015 * stroke + (won ? wobble(rd, 420, 0.07, 2) : game.done ? -0.14 * easeOut(rd / 500) : 0);
        const r = (30 + size * 130) * breathe;
        const nervous = !game.done && size > zone;
        const wob = nervous ? Math.sin(t / 22) * (3 + (size - zone) * 40) : 0;
        const img = pic('balloon/balloon');
        if (img) {
          // 그림: 위쪽 둥근 몸통 + 아래 매듭. 몸통 지름이 약 2r이 되게 맞춘다.
          const w = r * 2.1;
          const h = (w * img.naturalHeight) / img.naturalWidth;
          const top = cy - r * 1.05;
          hose(g, cx, top + h - 2);
          drawPic(g, 'balloon/balloon', cx + wob - w / 2, top, w, h, { anchor: 'topleft', grow: true }); // 커지는 것이 놀이 자체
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
      const push = stroke * 16;
      const mood = popped ? 'ouch' : game.done ? (game.result.success ? 'happy' : 'sad') : !game.done && size > zone ? 'surprised' : holding ? 'focus' : 'happy';
      // 게임 중엔 옆모습 grab — 뻗은 앞발이 펌프 손잡이를 쥐고, 몸이 눌리는 만큼 같이 내려간다. 끝나면 앞모습 표정
      const joy = joyHop(won ? rd - 100 : -1, 14);
      const up = joy.up + (popped ? hopArc(rd, 240, 14) : 0); // 펑! 깜짝 폴짝
      const meO = { color: PAL.me, mood, flip: true, look: -1, squash: (holding && !game.done ? 0.03 + stroke * 0.14 : 0) + (!holding && !game.done ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0) + joy.squash + (game.done && !won ? wobble(rd - (popped ? 240 : 0), 320, 0.16) : 0), lean: pumping ? 0.1 * stroke : 0, pose: game.done ? undefined : 'grab' };
      // 펌프 키: 손잡이(가로 막대, 그림 위 약 12%) 가운데가 캐릭터 그림에서 잰 앞발 높이에 오게. 끝나면 예전처럼 쉬는 높이.
      // 앞발이 손잡이(가로 막대) 가운데에 오도록 캐릭터를 옆으로 맞춘다(캐릭터마다 앞발 위치가 다르다). 펌프는 몸 앞, 그 위에 쥔 앞발.
      const hand0 = handOf(ME.x, ME.y, ME.s, meO);
      const grab0 = handOf(ME.x, ME.y, ME.s, { ...meO, pose: 'grab', squash: 0, lean: 0 });
      const mx = Math.round(ME.x + (PUMP.x - (game.done ? grab0.x : hand0.x)) * (game.done ? 1 - easeOut(rd / 200) : 1)); // 끝나면 제자리로 스르륵(툭 옮겨지지 않게)
      const hand = handOf(mx, ME.y, ME.s, meO);
      const ph = game.done ? 70 - push : Math.max(44, PUMP.y - hand.y + 5);
      if (joy.land >= 0) dustPuff(g, mx, ME.y, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      if (pumping) dustPuff(g, PUMP.x - 26, PUMP.y - 6, (t % (110 * Math.PI)) - 110 * Math.PI * 0.5, { n: 2, spread: 14, rise: 6, size: 2, dir: -1, dur: 150 }); // 누를 때마다 바람이 픽
      if (won) sparkles(g, cx, cy, rd - 100, { n: 4, r: 30 + size * 130 });
      bean(g, mx, ME.y - up, ME.s, meO);
      if (!pumpPic(g, ph)) {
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
