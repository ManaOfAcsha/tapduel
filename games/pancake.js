import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxDisc, pxFrame, pxIcon, shadow, burstLabel, HELD_POSES, dustPuff, speedLines, sparkles, joyHop, wobble, span, easeOut, easeBack } from './art.js';

// 팬 위 팬케이크가 날것 → 황금색 → 갈색 → 숯검댕으로 익는다. 황금색으로 반짝일 때 탭하면 뒤집기 성공.
// 일찍 뒤집으면 반죽이 철퍼덕, 늦으면 탄다. 황금 구간 한가운데에 가까울수록 고득점.
// 장면 비율(실기기 피드백: "팬이 너무 크고 캐릭터가 작다") — 팬·팬케이크를 예전의 0.55배로 줄여 화구(배경 그림 y≈480) 위에 올리고,
// 요리사를 주인공 크기(1.3)로 키워 발판 위에 세운다. 판정은 시각만 보므로 그림 위치만 함께 옮겼다.
const PX = 144; // 팬케이크 가운데
const PY = 446;
const K = 0.55; // 팬·팬케이크 축소 배율
const RX = 57; // 팬케이크 반지름(가로·세로)
const RY = 26;
const COOK_S = 1.3;
const HAND = { x: PX + 94, y: PY - 14 }; // 뒤집개를 쥔 점 — 요리사를 이 점에 앞발이 오도록 세운다(캐릭터마다 팔 길이가 달라도 뒤집개 자리는 같다)
// 뒤집기 연출 시간표(ms, 탭한 뒤 — 그리기 전용): 웅크리며 뒤집개를 살짝 내림 → 튕겨 올림(팬케이크가 뜬다) → 공중 한 바퀴 → 착지 출렁
const WIND = 60;
const FLICK = 110;
const AIR = 520;
const LAND = WIND + AIR; // 팬케이크가 팬에 내려앉는 순간
const SPAT = { w: 66, h: 30, gx: 17.5 * 3, gy: 2.5 * 3 }; // 뒤집개 그림(22×10칸 × 3px)과 그 안의 쥔 점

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
  assets: ['bg', 'pan', 'cake_raw', 'cake_gold', 'cake_burnt', 'splat', 'butter', 'spatula'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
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
      const one = (k, a = 1) => a > 0.01 && drawPic(g, `pancake/cake_${k}`, x, y, w, h, { alpha: a, turn: true }); // 뒤집히는 전(한 축이 접혔다 펴진다)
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

    // 뒤집개(손으로 찍은 도트: 나무 자루 + 납작하고 둥근 민트색 머리). 쥔 점(hx, hy)을 축으로 a 만큼 돈다(뒤집는 순간 번쩍).
    // 머리는 팬케이크 오른쪽 가장자리 밑에 반쯤 깔린다 → 팬케이크보다 먼저 그린다. 그림이 없으면 예전 도형 뒤집개.
    function spatula(g0, hx, hy, a) {
      g0.save();
      g0.translate(hx, hy);
      g0.rotate(a);
      const ok = drawPic(g0, 'pancake/spatula', SPAT.w / 2 - SPAT.gx, SPAT.h / 2 - SPAT.gy, SPAT.w, SPAT.h);
      g0.restore();
      if (ok) return;
      const vx = -40, vy = 16;
      const c = Math.cos(a), sn = Math.sin(a);
      const rx = hx + vx * c - vy * sn;
      const ry = hy + vx * sn + vy * c;
      pixelLayer(g0, (g) => spatulaVec(g, hx, hy, rx, ry, a), { box: { x: Math.min(hx, rx) - 50, y: Math.min(hy, ry) - 40, w: Math.abs(hx - rx) + 80, h: Math.abs(hy - ry) + 70 } });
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
      line(g, bx + ux * 2, by + uy * 2, bx + ux * 20, by + uy * 20, 5, '#a8693a');
      g.save();
      g.translate(nx, ny);
      g.rotate(a);
      // 날: 넓적한 쇠판 — 밝은 윗줄, 그늘 아랫줄, 기름 빠지는 구멍 셋
      box(g, -30, -6, 34, 12, 4, '#8ed9a6', 3);
      line(g, -25, -3, -2, -3, 2, '#c9f2d5');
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
        const x = PX - 35 + i * 14 + Math.sin(t / 300 + i) * 7;
        const y = PY - 18 - ph * 150;
        g.globalAlpha = Math.min(1, amount * (1 - ph) * 0.8);
        pxDisc(g, x, y, 9 + ph * 16, '#7c7480', { ink: null });
        g.globalAlpha = 1;
      }
    }

    game.draw = (g, t) => {
      // 부엌 (도트 배경의 화구는 가운데 y≈480 — 팬을 그 위에 올린다)
      if (!drawPic(g, 'pancake/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#d8f1ea';
        g.fillRect(0, 0, 360, 640);
        for (let y = 80; y < 470; y += 44) line(g, 0, y, 360, y, 2, 'rgba(80,140,130,0.25)');
        for (let x = 0; x < 360; x += 44) line(g, x, 80, x, 470, 2, 'rgba(80,140,130,0.25)');
        // 레인지 후드 + 조리대
        box(g, 40, 70, 280, 60, 14, PAL.stone, 4);
        box(g, 70, 120, 220, 18, 8, PAL.stoneDark, 4);
        box(g, -10, 490, 380, 180, 0, '#5b6470', 0);
        box(g, -10, 482, 380, 24, 0, PAL.stoneDark, 4);
      }
      // 불: 팬 밑으로 파란 불꽃 끝이 살짝 보인다
      const FY = PY + 56;
      pixelLayer(g, (p) => {
        for (let i = 0; i < 6; i++) {
          const fx0 = PX - 45 + i * 18;
          const fl = 12 + Math.sin(t / 60 + i * 2) * 3;
          p.beginPath();
          p.moveTo(fx0 - 7, FY);
          p.quadraticCurveTo(fx0, FY - fl * 2, fx0 + 7, FY);
          p.fillStyle = i % 2 ? '#5fb4ff' : '#8fd0ff';
          p.fill();
        }
      }, { box: { x: PX - 60, y: FY - 36, w: 120, h: 40 } });
      // 팬 (손잡이는 요리사 반대쪽인 왼쪽 위로). 팬 그림: 몸통 중심 ≈ 그림의 (0.38, 0.57), 몸통 너비 ≈ 0.76
      if (!drawPic(g, 'pancake/pan', PX - 36 * K, PY - 4 * K, 300 * K, 186 * K, { flip: true })) {
        g.save();
        g.translate(PX, PY);
        g.scale(-K, K);
        shadow(g, 0, 80, 140, 0.25);
        line(g, 130, 4, 200, -20, 20, INK);
        line(g, 130, 4, 196, -19, 11, '#3d3a4b');
        ellipse(g, 0, 16, 142, 72, '#4a4658', 4);
        ellipse(g, 0, 0, 128, 60, '#2f2c3a', 4);
        g.restore();
      }

      const cur = doneAt ?? t;
      const since = doneAt !== null ? t - doneAt : 0;
      const top = colorAt(cur);
      const CY = PY - 3; // 팬케이크 가운데 높이

      // 나: 레인지 오른쪽, 발판 위에 서서 뒤집개를 팬케이크 가장자리 밑에 넣고 있다.
      // 뒤집개를 쥔 동안 옆모습 grab, 결과가 나오면(뒤집는 동작 320ms 뒤) 뒤집개를 팬에 걸쳐 두고 앞모습으로 반응한다: 성공 만세 / 실패 어질
      const mood = game.done ? (game.result.success ? 'happy' : 'ouch') : cur >= goldAt ? 'surprised' : 'focus';
      // 뒤집는 몸짓(팔은 짧은 grab 그대로 — 몸 전체와 뒤집개가 움직인다): d = 탭 뒤 흐른 시간
      const d = flipped ? since : -1;
      const won = game.done && game.result.success;
      let sq = 0;
      let lean = 0;
      let spA = 0; // 뒤집개 각(+ = 머리를 들어 올림)
      if (d < 0) { // 대기: 숨 쉬듯 들썩, 노릇해지면 뒤집개가 달달 떤다
        sq = doneAt === null ? (Math.floor(t / 420) % 2 ? 0.025 : 0) : wobble(since, 300, 0.12);
        if (doneAt === null && cur >= goldAt) spA = (Math.floor(t / 70) % 2 ? 0.05 : -0.03);
      } else if (d < WIND) { // 웅크림: 뒤집개를 살짝 내린다
        const u = easeOut(d / WIND);
        sq = 0.14 * u;
        lean = -0.05 * u;
        spA = -0.14 * u;
      } else if (d < WIND + FLICK) { // 튕겨 올림: 몸이 쭉 늘어나며 앞으로
        const u = easeOut((d - WIND) / FLICK);
        sq = 0.14 - 0.27 * u;
        lean = -0.05 + 0.2 * u;
        spA = -0.14 + 0.99 * u;
      } else if (d < LAND) { // 공중의 팬케이크를 올려다보며 돌아온다
        const u = span(d, WIND + FLICK, WIND + FLICK + 240);
        sq = -0.13 * (1 - easeOut(u)) - 0.03 * Math.sin(span(d, WIND + FLICK, LAND) * Math.PI);
        lean = 0.15 * (1 - easeOut(u));
        spA = 0.85 * (1 - easeBack(u));
      } else sq = wobble(d - LAND, 280, won ? 0.1 : 0.16); // 착지에 맞춰 움찔
      // 성공: 착지 뒤 뒤집개를 쥔 채 폴짝폴짝(두 번) → 그 뒤 만세
      const joy = joyHop(won && d >= LAND + 120 && d < LAND + 120 + 1040 ? d - LAND - 120 : -1, 13);
      if (joy.beat >= 0) spA = (Math.floor((d - LAND - 120) / 130) % 2 ? 0.35 : 0.1);
      // 뒤집는 동안(착지까지)은 실패여도 뒤집개를 쥐고 있다 → 착지 뒤 앞모습 어질
      const holding = !game.done || (d >= 0 && d < LAND) || (won && d < LAND + 120 + 1040);
      const cook = { color: PAL.me, mood, flip: true, look: -1, squash: sq + joy.squash, lean, pose: holding ? (!game.done ? 'grab' : won ? 'grabHappy' : d >= WIND + FLICK ? 'grabSad' : 'grab') : won ? 'cheer' : undefined };
      // 앞발이 HAND 에 오도록 요리사 자리를 정한다(가만히 선 grab 자세 기준)
      const h0 = handOf(0, 0, COOK_S, { color: PAL.me, mood: 'focus', flip: true, pose: 'grab' });
      const cx = Math.round(HAND.x - h0.x);
      const st = Math.round(HAND.y - h0.y); // 발판 윗면 = 발
      const cy = st - joy.up;
      const hand = holding ? handOf(cx, cy, COOK_S, cook) : HAND;
      spatula(g, hand.x, hand.y, holding ? spA : 0);

      if (!flipped) {
        cakePic(g, PX, CY, RX, RY, cur) || cake(g, PX, CY, RX, RY, top);
        if (cur < goldAt) {
          // 보글보글 반죽 기포 (도트 그림에는 이미 기포가 있다)
          if (!pic('pancake/cake_raw'))
          for (let i = 0; i < 8; i++) {
            const bx = PX - 36 + ((i * 23) % 72);
            const by = PY - 18 + ((i * 9) % 26);
            const r = 1 + Math.max(0, Math.sin(t / 140 + i * 1.7)) * 2.5;
            circle(g, bx, by, r, 'rgba(255,255,255,0.7)', 2);
          }
        } else if (cur < goldAt + goldLen) {
          pixelLayer(g, (p) => {
            ellipse(p, PX, CY, RX + 6, RY + 5, null, 0);
            p.lineWidth = 4;
            p.strokeStyle = PAL.yellow;
            p.stroke();
          }, { box: { x: PX - RX - 12, y: CY - RY - 12, w: RX * 2 + 24, h: RY * 2 + 24 }, alpha: 0.5 + 0.3 * Math.sin(t / 70) });
          for (let i = 0; i < 4; i++) {
            const a = t / 200 + i * 1.6;
            pxIcon(g, 'star', PX + Math.cos(a) * (RX - 12), CY - 2 + Math.sin(a) * (RY - 8), 2);
          }
        }
        if (cur >= goldAt + goldLen) smoke(g, t, Math.min(1, (cur - goldAt - goldLen) / (burnAt - goldAt - goldLen)) + (outcome === 'burnt' ? 0.4 : 0));
      } else {
        // 뒤집기: 위로 날아오르며 한 바퀴
        const dur = LAND;
        const u = span(since, WIND, LAND);
        const h = Math.sin(u * Math.PI) * 120;
        const pre = since < WIND ? since / WIND : 0; // 뜨기 직전: 뒤집개에 눌려 살짝 납작
        const rot = Math.cos(u * Math.PI * 2);
        const under = outcome === 'gold' ? '#eaa232' : outcome === 'raw' ? '#fff4da' : '#2b2220';
        const face = u > 0.25 && u < 0.75 ? under : top;
        const underKind = outcome === 'gold' ? 'gold' : outcome === 'raw' ? 'raw' : 'burnt';
        const landed = u >= 1;
        if (!landed) {
          const fh = Math.max(3, Math.abs(rot) * RY) * (1 - 0.18 * pre);
          if (since >= WIND + 40) speedLines(g, PX, CY - h + 14, since - WIND - 40, { dir: 'up', dur: 170, w: 70, len: 16 });
          (u > 0.25 && u < 0.75 ? cakePic(g, PX, CY - h, RX, fh, 0, underKind) : cakePic(g, PX, CY - h, RX, fh, cur)) ||
            cake(g, PX, CY - h, RX, fh, face, rot > 0);
        } else if (outcome === 'raw') {
          // 철퍼덕 — 반죽이 퍼진다
          const spread = easeBack(span(since - dur, 0, 160)); // 짧게(오래 조금씩 키우면 도트 가장자리가 일렁인다)
          // 생성 도트 반죽 웅덩이(방울이 튄 모양)가 옆으로 퍼진다. 그림이 없으면 예전 타원 반죽
          const sw = 98 + 20 * spread;
          if (!drawPic(g, 'pancake/splat', PX + 1, PY, sw, sw * 0.5)) {
          pixelLayer(g, (p) => {
            p.translate(PX, PY);
            p.scale(K, K);
            ellipse(p, -20, -2, 76 + 34 * spread, 38 + 8 * spread, '#fff4da', 4, 0.1);
            ellipse(p, 56, 16, 44 + 22 * spread, 24, '#fff4da', 4);
            circle(p, -96, 30, 9, '#fff4da', 3);
            circle(p, 104, 18, 7, '#fff4da', 3);
          }, { box: { x: PX - 80, y: PY - 36, w: 160, h: 64 } });
          pxOvalLight(g, PX + 10, PY - 4, 16, 4);
          }
          dustPuff(g, PX, PY + 8, since - dur, { n: 5, spread: 62, rise: 10, size: 3, color: '#fff4da' });
          label(g, '철퍼덕!', PX, PY - 110 - (since - dur < 140 ? 4 : 0), 36, PAL.white);
        } else {
          const sq = wobble(since - dur, 360, 0.28, 1.5); // 내려앉아 출렁출렁
          dustPuff(g, PX, PY + 8, since - dur, { n: 4, spread: 58, rise: 12, size: 3 }); // 팬에서 김이 폭
          cakePic(g, PX, CY, RX * (1 + sq * 0.5), RY * (1 - sq), 0, underKind) || cake(g, PX, CY, RX * (1 + sq * 0.5), RY * (1 - sq), under);
          if (outcome === 'gold') {
            // 버터 한 조각(생성 도트 그림) — 없으면 예전 네모 버터
            if (!drawPic(g, 'pancake/butter', PX, PY - 16, 28, 25)) pxFrame(g, PX - 12, PY - 22, 24, 14, { color: 'butter' });
            if (!pic('pancake/cake_gold')) ellipse(g, PX + 16, PY + 1, 14, 5, 'rgba(150,70,20,0.55)', 0);
            for (let i = 0; i < 5; i++) {
              const a = t / 300 + i * 1.25;
              pxIcon(g, 'star', PX + Math.cos(a) * 78, PY - 24 + Math.sin(a) * 40, 2);
            }
            burstLabel(g, '황금빛!', PX, PY - 124, { size: 30, minSize: 18, spikes: 12, minR: 52, maxR: 80, pop: since - dur });
            sparkles(g, PX, PY - 30, since - dur, { n: 4, r: 60 });
          }
        }
        if (outcome === 'burnt') smoke(g, t, 1.2);
      }
      if (outcome === 'burnt') label(g, '탔다!', PX, PY - 130, 36, PAL.white);

      // 발판(아이용 부엌 디딤대): 넓은 윗판 + 다리 둘 + 가로대 둘
      pxFrame(g, cx - 32, st + 12, 12, 606 - st - 12, { color: 'wood', light: false });
      pxFrame(g, cx + 20, st + 12, 12, 606 - st - 12, { color: 'wood', light: false });
      pxFrame(g, cx - 24, st + 44, 48, 8, { color: 'wood', light: false });
      pxFrame(g, cx - 24, st + 86, 48, 8, { color: 'wood', light: false });
      pxFrame(g, cx - 42, st, 84, 16, { color: 'wood', depth: 2 });
      // 몸 → 쥔 앞발(자루 위에 덮어 쥔 것처럼). 노릇해진 순간엔 머리 위 '!'
      if (joy.land >= 0) dustPuff(g, cx, st, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, cx, cy, COOK_S, cook);
      if (holding) gripPaw(g, cx, cy, COOK_S, cook);
      if (holding && mood === 'surprised') label(g, '!', cx - 34, st - 138, 30, PAL.red);
      if (outcome === 'burnt') {
        g.globalAlpha = 0.6;
        pxDisc(g, cx - 30, st - 126, 6, '#3c323c', { ink: null });
        pxDisc(g, cx - 4, st - 138, 5, '#3c323c', { ink: null });
        g.globalAlpha = 1;
      }
    };
    return game;
  },
};
