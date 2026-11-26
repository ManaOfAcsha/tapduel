import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, holdItem, label, line, pic, pixelLayer, pxDisc, pxFrame, pxIcon, pxLine, shadow, burstLabel } from './art.js';

// 팬 위 팬케이크가 날것 → 황금색 → 갈색 → 숯검댕으로 익는다. 황금색으로 반짝일 때 탭하면 뒤집기 성공.
// 일찍 뒤집으면 반죽이 철퍼덕, 늦으면 탄다. 황금 구간 한가운데에 가까울수록 고득점.
const PX = 170;
const PY = 380;
const COOK = { x: 312, y: 500, s: 1.25 }; // 요리사(나): 발판 윗면 기준

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, k) {
  k = Math.max(0, Math.min(1, k));
  const A = hex(a);
  const B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`;
}

export default {
  id: 'pancake',
  name: '팬케이크 뒤집기',
  verb: '뒤집어라!',
  hint: '노릇노릇 반짝일 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5500,
  assets: ['bg', 'pan', 'cake_raw', 'cake_gold', 'cake_burnt', 'splat', 'butter'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const goldAt = (1400 + rng() * 1400) / speed;
    const goldLen = 450 / speed;
    const perfect = goldAt + goldLen / 2;
    const burnAt = goldAt + goldLen + 750 / speed;

    let doneAt = null;
    let outcome = null; // 'gold' | 'raw' | 'burnt'
    let flipped = false; // 뒤집기 애니메이션을 하는지
    let smoked = false;
    const game = makeGame();

    const end = (t, ok, kind, score, note) => {
      doneAt = t;
      outcome = kind;
      game.finish(ok, score, note);
    };

    game.press = (t) => {
      if (game.done) return;
      flipped = true;
      fx.sfx('whoosh');
      if (t < goldAt) {
        fx.burst(PX, PY - 20, PAL.cream, 14);
        return end(t, false, 'raw', 0, '덜 익었다!');
      }
      if (t >= goldAt + goldLen) {
        fx.burst(PX, PY - 40, PAL.dark, 14);
        return end(t, false, 'burnt', 0, '타 버렸다!');
      }
      const off = Math.abs(t - perfect);
      fx.sfx('ding');
      fx.confetti(PX, PY - 140, 16);
      end(t, true, 'gold', -off, off < 60 / speed ? '완벽한 황금빛!' : '노릇노릇!');
    };
    game.update = (t) => {
      if (game.done) return;
      if (!smoked && t >= goldAt + goldLen + 300 / speed) {
        smoked = true;
        fx.sfx('pour');
      }
      if (t >= burnAt) {
        fx.sfx('fail');
        fx.shake(6, 200);
        end(t, false, 'burnt', 0, '숯이 됐다!');
      }
    };
    // 반짝임(황금색)을 보고 반응해서 뒤집는다. 가끔(5%) 덜 익었는데 성급하게 뒤집는다.
    game.bot = ({ gauss, random }) => {
      const pressAt = random() < 0.05 ? goldAt - Math.max(80, gauss(350, 150)) : goldAt + Math.max(120, gauss(270, 85));
      return (t) => t >= pressAt && t < pressAt + 60;
    };

    // 윗면 색
    function colorAt(t) {
      if (t < goldAt) return mix('#fff4d6', '#f8e2a4', t / goldAt);
      if (t < goldAt + goldLen) return mix('#f4b43a', '#e5952a', (t - goldAt) / goldLen);
      return mix('#c47530', '#2f2420', (t - goldAt - goldLen) / (burnAt - goldAt - goldLen));
    }

    // 도트 팬케이크: 날것 → 황금 → 숯을 겹쳐 그려 익어 가는 모습을 만든다. kind를 주면 그 그림만.
    const CW = 214 / 104; // 도형 반지름(rx 104) → 그림 너비 214
    function cakePic(g, x, y, rx, ry, tt, kind) {
      if (!pic('pancake/cake_gold')) return false;
      const w = rx * CW;
      const h = ry * (130 / 48);
      const one = (k, a = 1) => a > 0.01 && drawPic(g, `pancake/cake_${k}`, x, y, w, h, { alpha: a });
      if (kind) return one(kind) || true;
      if (tt < goldAt) {
        one('raw');
        one('gold', Math.max(0, (tt / goldAt - 0.55) / 0.45) * 0.45);
      } else if (tt < goldAt + goldLen) {
        one('gold');
      } else {
        one('gold');
        one('burnt', Math.min(1, (tt - goldAt - goldLen) / (burnAt - goldAt - goldLen)));
      }
      return true;
    }

    function cake(g, x, y, rx, ry, fill, top = true) {
      ellipse(g, x, y + 6, rx, ry, mix('#c98a3a', '#2b2220', outcome === 'burnt' ? 1 : 0), 4);
      ellipse(g, x, y, rx, ry, fill, 4);
      if (top) ellipse(g, x - rx * 0.35, y - ry * 0.35, rx * 0.25, ry * 0.18, 'rgba(255,255,255,0.35)', 0, -0.2);
    }

    // 뒤집개: 앞발(hx, hy)에서 비스듬히 뻗은 자루가 팬케이크 오른쪽 아래 가장자리(목 = nx, ny)에 닿고,
    // 납작한 날은 거기서 왼쪽으로 팬케이크 밑에 깔린다. 뒤집을 때는 쥔 점을 축으로 자루·날이 한 덩어리로 돈다(a = 돈 각도).
    function spatula(g0, hx, hy, nx, ny, a) {
      const c = Math.cos(a), s = Math.sin(a);
      const vx = nx - hx, vy = ny - hy;
      const rx = hx + vx * c - vy * s; // 쥔 점 기준으로 돌린 목 위치
      const ry = hy + vx * s + vy * c;
      pixelLayer(g0, (g) => spatulaVec(g, hx, hy, rx, ry, a), { box: { x: Math.min(hx, rx) - 70, y: Math.min(hy, ry) - 60, w: Math.abs(hx - rx) + 140, h: Math.abs(hy - ry) + 100 } });
    }
    function spatulaVec(g, hx, hy, nx, ny, a) {
      // 자루 끝은 쥔 점보다 조금 더 뒤까지 — 앞발(gripPaw)이 덮으면 주먹 뒤로 자루 꽁지가 삐져나온다
      const len = Math.hypot(nx - hx, ny - hy) || 1;
      const bx = hx - ((nx - hx) / len) * 12;
      const by = hy - ((ny - hy) / len) * 12;
      const ux = (nx - hx) / len, uy = (ny - hy) / len;
      line(g, bx, by, nx, ny, 9, INK);
      line(g, bx, by, nx, ny, 5, PAL.wood);
      // 자루: 쥐는 쪽은 짙은 손잡이, 날 쪽은 쇠 목(자루와 날을 잇는 부분)
      line(g, bx + ux * 2, by + uy * 2, bx + ux * 30, by + uy * 30, 5, '#a8693a');
      line(g, nx - ux * 22, ny - uy * 22, nx - ux * 2, ny - uy * 2, 5, '#aab0bd');
      g.save();
      g.translate(nx, ny);
      g.rotate(a);
      // 날: 넓적한 쇠판 — 밝은 윗줄, 그늘 아랫줄, 기름 빠지는 구멍 셋
      box(g, -52, -7, 56, 15, 3, '#c9ced8', 3);
      line(g, -46, -4, -2, -4, 2, '#ffffff');
      line(g, -47, 5, -1, 5, 2, '#9aa0ae');
      for (const sx of [-40, -28, -16]) line(g, sx, 1, sx + 6, 1, 3, '#6f7686');
      g.restore();
    }

    function pxOvalLight(g, x, y, rx, ry) {
      g.globalAlpha = 0.6;
      g.fillStyle = '#fff';
      for (let j = -ry; j < ry; j += 2) {
        const hw = Math.round((rx * Math.sqrt(Math.max(0, 1 - ((j + 1) / ry) ** 2))) / 2) * 2;
        g.fillRect(Math.round(x / 2) * 2 - hw, Math.round(y / 2) * 2 + j, hw * 2, 2);
      }
      g.globalAlpha = 1;
    }

    function smoke(g, t, amount) {
      for (let i = 0; i < 6; i++) {
        const ph = ((t / 900 + i / 6) % 1);
        const x = PX - 60 + i * 24 + Math.sin(t / 300 + i) * 10;
        const y = PY - 30 - ph * 220;
        g.globalAlpha = Math.min(1, amount * (1 - ph) * 0.8);
        pxDisc(g, x, y, 14 + ph * 26, '#7c7480', { ink: null });
        g.globalAlpha = 1;
      }
    }

    game.draw = (g, t) => {
      // 부엌 (도트 배경은 화구가 y≈482라 70px 올려 팬 밑에 맞추고, 아래 빈칸은 오븐 아랫단을 늘려 채운다)
      const bgImg = pic('pancake/bg');
      if (bgImg) {
        g.imageSmoothingEnabled = false;
        g.drawImage(bgImg, 0, 0, bgImg.naturalWidth, bgImg.naturalHeight, 0, -70, 360, 640);
        g.drawImage(bgImg, 0, bgImg.naturalHeight * (600 / 640), bgImg.naturalWidth, bgImg.naturalHeight * (40 / 640), 0, 569, 360, 71);
      } else {
      g.fillStyle = '#d8f1ea';
      g.fillRect(0, 0, 360, 640);
      for (let y = 80; y < 470; y += 44) line(g, 0, y, 360, y, 2, 'rgba(80,140,130,0.25)');
      for (let x = 0; x < 360; x += 44) line(g, x, 80, x, 470, 2, 'rgba(80,140,130,0.25)');
      // 레인지 후드 + 조리대
      box(g, 40, 70, 280, 60, 14, PAL.stone, 4);
      box(g, 70, 120, 220, 18, 8, PAL.stoneDark, 4);
      box(g, -10, 470, 380, 180, 0, '#5b6470', 0);
      box(g, -10, 462, 380, 24, 0, PAL.stoneDark, 4);
      }
      const FY = bgImg ? PY + 40 : PY + 92;
      // 불
      pixelLayer(g, (p) => {
        for (let i = 0; i < 7; i++) {
          const fx0 = PX - 72 + i * 24;
          const fl = 22 + Math.sin(t / 60 + i * 2) * 6;
          p.beginPath();
          p.moveTo(fx0 - 9, FY);
          p.quadraticCurveTo(fx0, FY - fl * 2, fx0 + 9, FY);
          p.fillStyle = i % 2 ? '#5fb4ff' : '#8fd0ff';
          p.fill();
        }
      }, { box: { x: PX - 90, y: FY - 64, w: 180, h: 68 } });
      // 팬
      // 팬 그림: 몸통 중심 ≈ 그림의 (0.38, 0.57), 몸통 너비 ≈ 0.76
      if (!drawPic(g, 'pancake/pan', PX + 36, PY - 4, 300, 186)) {
        shadow(g, PX, PY + 80, 140, 0.25);
        line(g, PX + 130, PY + 4, PX + 200, PY - 20, 20, INK);
        line(g, PX + 130, PY + 4, PX + 196, PY - 19, 11, '#3d3a4b');
        ellipse(g, PX, PY + 16, 142, 72, '#4a4658', 4);
        ellipse(g, PX, PY, 128, 60, '#2f2c3a', 4);
      }

      const cur = doneAt ?? t;
      const since = doneAt !== null ? t - doneAt : 0;
      const top = colorAt(cur);

      if (!flipped) {
        cakePic(g, PX, PY - 6, 104, 48, cur) || cake(g, PX, PY - 6, 104, 48, top);
        if (cur < goldAt) {
          // 보글보글 반죽 기포 (도트 그림에는 이미 기포가 있다)
          if (!pic('pancake/cake_raw'))
          for (let i = 0; i < 8; i++) {
            const bx = PX - 66 + ((i * 41) % 132);
            const by = PY - 34 + ((i * 17) % 48);
            const r = 2 + Math.max(0, Math.sin(t / 140 + i * 1.7)) * 4;
            circle(g, bx, by, r, 'rgba(255,255,255,0.7)', 2);
          }
        } else if (cur < goldAt + goldLen) {
          pixelLayer(g, (p) => {
            ellipse(p, PX, PY - 6, 112, 54, null, 0);
            p.lineWidth = 6;
            p.strokeStyle = PAL.yellow;
            p.stroke();
          }, { box: { x: PX - 120, y: PY - 68, w: 240, h: 124 }, alpha: 0.5 + 0.3 * Math.sin(t / 70) });
          for (let i = 0; i < 4; i++) {
            const a = t / 200 + i * 1.6;
            pxIcon(g, 'star', PX + Math.cos(a) * 70, PY - 8 + Math.sin(a) * 30, 2);
          }
        }
        if (cur >= goldAt + goldLen) smoke(g, t, Math.min(1, (cur - goldAt - goldLen) / (burnAt - goldAt - goldLen)) + (outcome === 'burnt' ? 0.4 : 0));
      } else {
        // 뒤집기: 위로 날아오르며 한 바퀴
        const dur = 520;
        const u = Math.min(1, since / dur);
        const h = Math.sin(u * Math.PI) * 170;
        const rot = Math.cos(u * Math.PI * 2);
        const under = outcome === 'gold' ? '#eaa232' : outcome === 'raw' ? '#fff4da' : '#2b2220';
        const face = u > 0.25 && u < 0.75 ? under : top;
        const underKind = outcome === 'gold' ? 'gold' : outcome === 'raw' ? 'raw' : 'burnt';
        const landed = u >= 1;
        if (!landed) {
          const fh = Math.max(5, Math.abs(rot) * 48);
          (u > 0.25 && u < 0.75 ? cakePic(g, PX, PY - 6 - h, 104, fh, 0, underKind) : cakePic(g, PX, PY - 6 - h, 104, fh, cur)) ||
            cake(g, PX, PY - 6 - h, 104, fh, face, rot > 0);
        } else if (outcome === 'raw') {
          // 철퍼덕 — 반죽이 퍼진다
          const spread = Math.min(1, (since - dur) / 200);
          // 생성 도트 반죽 웅덩이(방울이 튄 모양)가 옆으로 퍼진다. 그림이 없으면 예전 타원 반죽
          const sw = 176 + 36 * spread;
          if (!drawPic(g, 'pancake/splat', PX + 2, PY, sw, sw * 0.5)) {
          pixelLayer(g, (p) => {
            ellipse(p, PX - 20, PY - 2, 76 + 34 * spread, 38 + 8 * spread, '#fff4da', 4, 0.1);
            ellipse(p, PX + 56, PY + 16, 44 + 22 * spread, 24, '#fff4da', 4);
            circle(p, PX - 96, PY + 30, 9, '#fff4da', 3);
            circle(p, PX + 104, PY + 18, 7, '#fff4da', 3);
          }, { box: { x: PX - 140, y: PY - 60, w: 280, h: 110 } });
          pxOvalLight(g, PX + 20, PY - 6, 28, 8);
          }
          label(g, '철퍼덕!', PX, PY - 140, 36, PAL.white);
        } else {
          const sq = Math.max(0, 1 - (since - dur) / 160) * 0.25;
          cakePic(g, PX, PY - 6, 104 * (1 + sq * 0.5), 48 * (1 - sq), 0, underKind) || cake(g, PX, PY - 6, 104 * (1 + sq * 0.5), 48 * (1 - sq), under);
          if (outcome === 'gold') {
            // 버터 한 조각(생성 도트 그림) — 없으면 예전 네모 버터
            if (!drawPic(g, 'pancake/butter', PX, PY - 30, 46, 41)) pxFrame(g, PX - 20, PY - 36, 40, 24, { color: 'butter' });
            if (!pic('pancake/cake_gold')) ellipse(g, PX + 30, PY + 2, 26, 10, 'rgba(150,70,20,0.55)', 0);
            for (let i = 0; i < 5; i++) {
              const a = t / 300 + i * 1.25;
              pxIcon(g, 'star', PX + Math.cos(a) * 120, PY - 40 + Math.sin(a) * 60, 2);
            }
            burstLabel(g, '황금빛!', PX, PY - 150, { size: 30, minSize: 18, spikes: 12, minR: 56, maxR: 92 });
          }
        }
        if (outcome === 'burnt') smoke(g, t, 1.2);
      }
      if (outcome === 'burnt') label(g, '탔다!', PX, PY - 170, 44, PAL.white);

      // 나: 레인지 오른쪽 앞, 발판 위에 서서 뒤집개를 팬케이크 밑에 넣고 있다
      const mood = game.done ? (game.result.success ? 'happy' : 'ouch') : cur >= goldAt ? 'surprised' : 'focus';
      const lift = flipped ? Math.max(0, 1 - since / 320) : 0; // 뒤집는 순간 번쩍 들어 올림
      const kick = flipped && since < 200 ? -0.12 * (1 - since / 200) : 0;
      // 발판
      const st = COOK.y;
      pxFrame(g, COOK.x - 34, st + 12, 10, 606 - st - 12, { color: 'wood', light: false });
      pxFrame(g, COOK.x + 24, st + 12, 10, 606 - st - 12, { color: 'wood', light: false });
      pxFrame(g, COOK.x - 28, st + 46, 56, 8, { color: 'wood', light: false });
      pxFrame(g, COOK.x - 40, st, 80, 16, { color: 'wood', depth: 2 });
      // 뒤집개를 쥔 동안 옆모습 grab(손잡이가 두 손에), 태우면 앞모습 어질. 노릇해진 순간엔 머리 위 '!'
      const holding = mood !== 'ouch';
      const cook = { color: PAL.me, mood, flip: true, look: -1, squash: kick, pose: holding ? 'grab' : undefined };
      bean(g, COOK.x, st, COOK.s, cook);
      if (holding && mood === 'surprised') label(g, '!', COOK.x - 30, st - 128, 30, PAL.red);
      const jig = !game.done ? Math.sin(t / 90) * 2 : 0;
      // 날의 목: 팬케이크 오른쪽 아래 가장자리 바로 안쪽(날은 여기서 왼쪽으로 팬케이크 밑에)
      const neckX = PX + 78;
      const neckY = PY + 14 + jig;
      // 몸 → 뒤집개 → 쥔 앞발 (holdItem: 손잡이가 앞발 뒤로 들어가 쥔 것처럼). 뒤집는 순간 쥔 점을 축으로 휙 젖힌다
      holdItem(g, COOK.x, st, COOK.s, cook, (g, hand) => spatula(g, hand.x, hand.y, neckX, neckY, lift * 0.6));
      if (outcome === 'burnt') {
        g.globalAlpha = 0.6;
        pxDisc(g, COOK.x - 30, st - 120, 6, '#3c323c', { ink: null });
        pxDisc(g, COOK.x - 4, st - 132, 5, '#3c323c', { ink: null });
        g.globalAlpha = 1;
      }
    };
    return game;
  },
};
