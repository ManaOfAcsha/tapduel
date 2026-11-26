import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, gripPaw, handOf, label, line, pic, shadow, star } from './art.js';

// 생성 그림을 가로 w에 맞춰 비율대로 그린다(없으면 false → 도형 그림).
function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

const TOASTER_W = 196;
const TX = 136; // 토스터·빵 x
const COUNTER = 478; // 조리대 윗면(배경 그림의 바닥선)
const ME_X = 292;
const ME_S = 1.3;

// 토스터에서 빵이 튀어 오른 동안 탭. 꼭대기에 가까울수록 고득점.
export default {
  id: 'toast',
  name: '빵 잡기',
  verb: '잡아라!',
  hint: '빵이 튀어 오르면 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4000,
  assets: ['bg', 'toaster', 'bread'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const popAt = (800 + rng() * 1600) / speed;
    const flight = 900 / speed;
    const peak = popAt + flight / 2;
    let tapAt = null;
    let popped = false;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      tapAt = t;
      if (t < popAt) return game.finish(false, 0, '너무 빨라!');
      if (t > popAt + flight) return game.finish(false, 0, '놓쳤다!');
      const off = Math.abs(t - peak);
      fx.sfx('ding');
      fx.burst(TX, breadY(t) - 60, PAL.yellow, 16);
      game.finish(true, -off, off < 60 / speed ? '완벽!' : '잡았다!');
    };
    game.update = (t) => {
      if (!popped && t >= popAt) {
        popped = true;
        fx.sfx('jump');
      }
      if (t > popAt + flight) game.finish(false, 0, '놓쳤다!');
    };
    game.bot = ({ gauss }) => {
      const at = peak + gauss(0, 220);
      return (t) => t >= at && t < at + 60;
    };

    function breadY(t) {
      const u = (t - popAt) / flight;
      return 400 - (u > 0 && u < 1 ? 4 * u * (1 - u) : 0) * 300;
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'toast/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        // 부엌 벽 + 타일
        g.fillStyle = '#fff1d0';
        g.fillRect(0, 0, 360, 640);
        g.strokeStyle = 'rgba(200,160,100,0.25)';
        g.lineWidth = 2;
        for (let y = 90; y < 470; y += 40) line(g, 0, y, 360, y, 2, 'rgba(200,160,100,0.25)');
        // 창문
        box(g, 40, 110, 110, 90, 10, PAL.sky);
        line(g, 95, 110, 95, 200, 4);
        line(g, 40, 155, 150, 155, 4);
        // 조리대
        box(g, -10, 470, 380, 200, 0, PAL.wood);
        box(g, -10, 470, 380, 22, 0, PAL.woodDark);
      }

      const y = breadY(tapAt ?? t);
      const caught = tapAt !== null && game.result?.success;
      // 잡은 빵은 날아와 앞으로 내민 두 손(grab 자세, handOf 위치)에 쥐어진다
      const hop = caught && t - tapAt < 260 ? Math.sin(((t - tapAt) / 260) * Math.PI) * 26 : 0;
      // 나: 토스터 옆 조리대 위에서 빵을 노린다 → 튀면 깡충 뛰어 잡는다
      const mood = game.done ? (game.result.success ? 'happy' : 'sad') : popped ? 'surprised' : 'focus';
      let squash = popped || game.done ? 0 : 0.06; // 웅크리고 대기
      if (hop) squash = -0.08;
      const meOpts = { color: PAL.me, mood, flip: true, look: -1, squash, pose: caught ? 'grab' : undefined };
      // 빵 밑동이 이 캐릭터의 앞발(잰 자리)에 오게: 빵 가운데는 손보다 조금 앞, 밑변은 손보다 조금 아래
      const paw = handOf(ME_X, COUNTER - hop, ME_S, meOpts);
      const hand = { x: paw.x - 10, y: paw.y + 14 };
      let bx = TX;
      let by = y;
      let brot = 0;
      if (caught) {
        const k = Math.min(1, (t - tapAt) / 220);
        const e = 1 - (1 - k) * (1 - k);
        bx = TX + (hand.x - TX) * e;
        by = y + (hand.y - y) * e;
        brot = -0.06 * e;
      }
      const drawBread = () => {
        g.save();
        g.translate(bx, by);
        g.rotate(brot);
        const bw = caught ? 100 - 34 * Math.min(1, (t - tapAt) / 220) : 100;
        g.scale(bw / 100, bw / 100);
        if (!fit(g, 'toast/bread', 0, 0, 100, { anchor: 'bottom' })) {
          box(g, -46, -98, 92, 98, 30, '#d9954a');
          box(g, -37, -89, 74, 80, 23, '#f6d59a');
          circle(g, -14, -54, 3, '#e3b06a', 0);
          circle(g, 11, -39, 3, '#e3b06a', 0);
        }
        g.restore();
      };
      if (!caught) drawBread();
      // 토스터 (빵 위에 겹쳐 그려서 슬롯에서 나오는 것처럼)
      shadow(g, TX, COUNTER - 6, 104);
      if (!fit(g, 'toast/toaster', TX, COUNTER, TOASTER_W, { anchor: 'bottom' })) {
        box(g, TX - 98, COUNTER - 112, 196, 104, 32, '#dfe4ec');
        box(g, TX - 88, COUNTER - 100, 176, 26, 13, '#c3cad6', 0);
        box(g, TX - 60, COUNTER - 120, 120, 18, 9, INK, 0);
        box(g, TX + 96, COUNTER - 80, 24, 22, 8, PAL.red);
        circle(g, TX - 56, COUNTER - 34, 8, PAL.orange, 3);
        circle(g, TX - 30, COUNTER - 34, 8, '#fffbe8', 3);
      }

      bean(g, ME_X, COUNTER - hop, ME_S, meOpts);

      if (caught) {
        drawBread();
        gripPaw(g, ME_X, COUNTER - hop, ME_S, meOpts); // 몸 → 빵 → 쥔 앞발
        if (t - tapAt < 500) {
          burst(g, hand.x, hand.y - 70, 22, PAL.yellow);
          star(g, hand.x - 50, hand.y - 30, 9);
          star(g, hand.x + 46, hand.y - 70, 7);
        }
      }
    };
    return game;
  },
};
