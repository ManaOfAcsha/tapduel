import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxGauge, pxIcon, pxMap, pxOval, HELD_POSES, heldFace, headTop, burstLabel, doneClock, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeBack } from './art.js';

// 규칙 하나: "비 올 때만 꾹". 누르고 있는 동안 우산이 펴지고, 떼면 접힌다(지금 상태 = 손가락 상태 — 외울 게 없다).
// 비가 두 번 온다(먹구름 예고 → 비). 비가 그치면 바람이 불어, 편 채로 버티면(GRACE 넘게) 우산이 날아간다.
// 비 맞은 시간이 한도를 넘어도 실패. 비 길이·간격은 seed. 점수 = −비 맞은 시간.
// 가만히=흠뻑, 처음부터 꾹=첫 비가 그친 뒤 날아감, 연타=절반은 젖어 한도 초과.
// (예전: 탭마다 펴짐↔접힘 토글 + 돌풍 때 잠깐 접기 — 실기기 테스트 "이해하기도 어렵고 게임도 어렵다"
//   → 토글·돌풍 타이밍을 없애고 누르고 떼기 하나로, 예고·여유 시간을 늘렸다)
const FLOOR = 560; // 보도 윗면 (배경 그림의 바닥선)
const ME = { x: 150, y: FLOOR, s: 1.5 };
const OPEN_SIZE = 228; // 편 우산 그림 크기(캐릭터보다 살짝 큼직하게 — 머리를 다 덮는다)
const OPEN_TILT = -0.03; // 거의 똑바로(머리 쪽으로 2°) — 더 기울이면 자루가 볼·코 앞을 지난다

// 달(비 갠 하늘): 밋밋한 노란 원 대신 손으로 찍은 도트 — 왼쪽 위 밝은 면, 오른쪽 아래 그늘 초승, 분화구 넷
const MOON_PAL = { k: INK, m: '#ffe27a', l: '#fff3b8', s: '#e9b94a', d: '#dfae3e', h: '#fff9dc' };
const MOON = (() => {
  const R = 15;
  const inside = (i, j) => (i + 0.5 - R) ** 2 + (j + 0.5 - R) ** 2 <= R * R;
  const rows = [];
  for (let j = 0; j < R * 2; j++) {
    let row = '';
    for (let i = 0; i < R * 2; i++) {
      if (!inside(i, j)) row += '.';
      else if (!inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1)) row += 'k';
      else {
        const far = Math.hypot(i + 0.5 - 11, j + 0.5 - 11); // 빛은 왼쪽 위에서
        row += far > 15.2 ? 's' : far < 5 ? 'l' : 'm';
      }
    }
    rows.push(row);
  }
  return rows;
})();
const CRATER_L = ['.ddd.', 'dddds', 'dddds', 'hddss', '.hhh.'];
const CRATER_M = ['.dd.', 'ddds', 'hdds', '.hh.'];
const CRATER_S = ['dd', 'hd'];
// 젖음 게이지 물방울(뾰족한 머리 + 왼쪽 반짝 + 오른쪽 아래 그늘)
const DROP_PAL = { k: INK, w: PAL.water, l: '#c9ecff', s: PAL.waterDark };
const DROP = [
  '.....kk.....',
  '....kwwk....',
  '....kwwk....',
  '...kwwwwk...',
  '...kwlwwk...',
  '..kwlwwwwk..',
  '..kwlwwwwk..',
  '.kwlwwwwwwk.',
  '.kwlwwwwwsk.',
  'kwlwwwwwwwsk',
  'kwwwwwwwwwsk',
  'kwwwwwwwwssk',
  '.kwwwwwwssk.',
  '..kwwssssk..',
  '...kkkkkk...',
];

export default {
  id: 'umbrella',
  name: '우산 펴고 접기',
  verb: '펴라!',
  hint: '비 올 때만 꾹! 그치면 손 떼기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6400,
  assets: ['bg', 'open', 'closed', 'leaf'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `비 ${(-score / 1000).toFixed(2)}초`,
  create({ rng, speed, fx }) {
    const slow = Math.sqrt(speed); // 예고·한도는 반응 속도 때문에 덜 줄인다
    const WARN = 450 / slow; // 먹구름이 몰려오는 예고 — 이때부터는 펴도 안전
    const GRACE = 520 / slow; // 비가 그친 뒤 이 시간 안에 손을 떼야 한다 (넘기면 바람에 날아감)
    const BUDGET = 700 / slow; // 비 맞아도 되는 시간(두 번 합쳐)
    const r1s = (950 + rng() * 250) / speed;
    const r1e = r1s + (850 + rng() * 400) / speed;
    const r2s = r1e + (1150 + rng() * 200) / slow; // 사이: 떼고(GRACE) → 잠깐 쉼 → 다음 예고(WARN)
    const r2e = r2s + (850 + rng() * 400) / speed;
    const rains = [[r1s, r1e], [r2s, r2e]];
    const endAt = r2e + GRACE + 250 / speed; // 마지막 비가 그친 뒤에도 떼야 끝난다

    let open = false;
    let toggledAt = -1e9;
    let wet = 0;
    let dryOpen = 0; // 비도 예고도 없는데 펴고 버틴 시간(이어서)
    let last = 0;
    let flewAt = null;
    let soakedAt = null;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용)

    const raining = (t) => rains.some(([a, b]) => t >= a && t < b);
    const warning = (t) => rains.some(([a]) => t >= a - WARN && t < a);
    const safe = (t) => raining(t) || warning(t); // 펴고 있어도 되는 때

    const set = (t, v) => {
      if (game.done) return;
      game.update(t);
      if (game.done || open === v) return;
      open = v;
      toggledAt = t;
      fx.sfx(v ? 'pop' : 'tap');
    };
    game.press = (t) => set(t, true);
    game.release = (t) => set(t, false);
    game.update = (t) => {
      if (game.done) return;
      const dt = Math.max(0, t - last);
      last = t;
      if (!open && raining(t)) wet += dt;
      if (open && !safe(t)) dryOpen += dt;
      else dryOpen = 0;
      if (dryOpen > GRACE) {
        flewAt = t;
        fx.sfx('whoosh');
        fx.shake(8, 240);
        return game.finish(false, 0, '우산이 날아갔다!');
      }
      if (wet > BUDGET) {
        soakedAt = t;
        fx.sfx('splash');
        return game.finish(false, 0, '흠뻑 젖었다!');
      }
      if (t >= endAt) {
        fx.sfx('ding');
        fx.confetti(ME.x, ME.y - 160, 18);
        game.finish(true, -Math.round(wet), wet < 150 ? '뽀송뽀송!' : '살짝 젖었지만 OK!');
      }
    };

    // 사람처럼: 먹구름을 보고(반응 시간 뒤) 누르고, 비가 그친 걸 보고(반응 시간 뒤) 뗀다.
    // 가끔 구름을 못 보고 비를 맞고서야 누르거나, 그친 걸 늦게 알아채 떼는 게 늦는다.
    game.bot = ({ gauss, random }) => {
      const spans = rains.map(([a, b]) => {
        const late = random() < 0.12 * speed; // 구름을 놓침
        const on = late ? a + Math.max(200, gauss(420, 130)) : a - WARN + Math.max(150, gauss(300, 80));
        const off = b + Math.max(120, gauss(315, 120));
        return [on, off];
      });
      return (t) => spans.some(([a, b]) => t >= a && t < b);
    };

    // ---------- 그리기 ----------
    function cloudy(t) {
      // 0..1: 비 예고~비 동안 어두운 구름
      let k = 0;
      for (const [a, b] of rains) {
        if (t >= a - WARN && t < b + 300 / speed) {
          const inK = Math.min(1, (t - (a - WARN)) / WARN);
          const outK = t > b ? 1 - (t - b) / (300 / speed) : 1;
          k = Math.max(k, Math.min(inK, outK));
        }
      }
      return k;
    }

    // HAND = 쥔 점(캐릭터 그림의 앞발, draw 에서 handOf 로). 손잡이 곧은 부분이 그 점을 지나고, 그 뒤에 gripPaw 로 앞발을 덮는다.
    // part: 'back' = 편 우산 전체를 몸 뒤에(먼저) · 'front' = 쥔 점 아래 갈고리만 몸 앞에(나중) · null = 한 번에 전부
    // 편 우산 그림(256²): 지붕 꼭대기 y≈4, 지붕 아랫단 y≈128, 자루 112~190, 분홍 손잡이 190~, 갈고리 ~250
    const GRIP_ROW = 214; // 쥐는 곳 = 분홍 손잡이 곧은 부분
    const CUT_ROW = 182; // 이 위(자루)를 늘인다
    const EDGE_ROW = 126; // 지붕 아랫단(머리 위에 와야 하는 줄)
    // 편 우산의 치수: 지붕 아랫단이 머리 꼭대기(headY) 위 4px 에 오도록 자루를 늘이는 길이 ext
    function openGeom(HAND, headY) {
      const q = OPEN_SIZE / 256;
      const ext = Math.max(8, Math.min(40, HAND.y - (GRIP_ROW - EDGE_ROW) * q - (headY - 4)));
      return { q, ext, len: (GRIP_ROW - 4) * q + ext, edge: (GRIP_ROW - EDGE_ROW) * q + ext };
    }
    function drawUmbrella(g, t, HAND, rock = 0, part = null, headY = HAND.y - 110) {
      const CANOPY_X = HAND.x - 30; // (도형 대체) 편 우산은 머리 위로 기울여 든다
      const flying = flewAt !== null;
      if (flying && part === 'back') return;
      if (flying) {
        // 뒤집혀서 왼쪽 위로 날아간다
        const d = t - flewAt;
        const x = HAND.x - d * 0.35;
        const y = HAND.y - 120 - d * 0.22;
        const rot = -0.6 - d * 0.006;
        if (!drawPic(g, 'umbrella/open', x, y, 150, 150, { rot: rot + Math.PI })) {
          g.save();
          g.translate(x, y);
          g.rotate(rot);
          poly(g, [[-70, -10], [-40, 30], [0, 10], [40, 30], [70, -10]], PAL.red, 4);
          line(g, 0, 10, 0, -70, 5);
          g.restore();
        }
        return;
      }
      const sinceT = t - toggledAt;
      const snap = easeBack(span(sinceT, 0, 190)); // 펴고 접히는 연출: 확 넘쳤다 제자리(190ms)
      const wind = open && !safe(t) ? Math.sin(t / 30) * (0.03 + 0.09 * Math.min(1, dryOpen / GRACE)) : 0; // 바람에 점점 세게 흔들린다
      if (open) {
        const s = 0.72 + 0.28 * snap; // 머리 위에서 팡 — 너무 작게 시작하면 얼굴 앞에 뜬다
        // 편 우산은 머리 "위"에: 앞발로 자루(분홍 손잡이 곧은 부분)를 쥐고 거의 똑바로 세운다 → 살(지붕)이 머리를 덮고, 자루는 몸 옆으로 내려와 주먹을 지나고, 갈고리는 주먹 아래.
        //   예전엔 머리 뒤로 비스듬히(−22°) 기울여 → 회장 "우산이 왼쪽에 있지 그 아래에 있는 게 아니다" + 자루가 몸 뒤로 숨어 앞발이 빨간 덩어리를 쥔 듯 보였다.
        //   지붕 아랫단이 이 캐릭터의 머리 꼭대기(모자·귀 끝, headTop) 바로 위에 오도록 자루 길이만 늘인다(자루 조각을 이어 붙임 — 팔·지붕은 그대로).
        const rot = OPEN_TILT + wind;
        const drew = !!pic('umbrella/open');
        if (drew) {
          const u = openGeom(HAND, headY);
          g.save();
          g.translate(HAND.x, HAND.y);
          g.rotate(rot);
          g.scale(s, s);
          const cy = (128 - GRIP_ROW) * u.q; // 그림 가운데(쥔 점 기준)
          const cutY = (CUT_ROW - GRIP_ROW) * u.q;
          const band = (y0, y1, off) => { // y0..y1 띠에만, 그림을 off 만큼 올려 찍는다
            g.save();
            g.beginPath();
            g.rect(-OPEN_SIZE, y0, OPEN_SIZE * 2, y1 - y0);
            g.clip();
            drawPic(g, 'umbrella/open', 0, cy - off, OPEN_SIZE, OPEN_SIZE, { flip: true }); // 좌우로 뒤집어 갈고리가 몸 바깥쪽으로 휜다(다리를 안 가린다)
            g.restore();
          };
          band(cutY, OPEN_SIZE, 0); // 손잡이·갈고리 + 자루 아랫부분
          const STEP = 8;
          for (let k = 0; k * STEP < u.ext; k++) band(Math.max(cutY - u.ext, cutY - (k + 1) * STEP) - 0.5, cutY - k * STEP + 0.5, k * STEP); // 늘인 자루
          band(-OPEN_SIZE * 2, cutY - u.ext + 0.5, u.ext); // 지붕 + 자루 윗부분
          g.restore();
          const cx = HAND.x + Math.sin(rot) * u.len * s, topY = HAND.y - Math.cos(rot) * u.len * s; // 지붕 꼭대기
          if (sinceT < 200) dustPuff(g, cx, topY + 50, sinceT, { n: 4, spread: 90, rise: 10, size: 3, dur: 200 }); // 팡! 펴지는 바람
          if (raining(t) && snap >= 1) { // 우산 위에서 튀는 빗방울: 지붕 둥근 면을 따라 떨어진 자리에서 양옆으로 포물선(늘 외곽선)
            for (let i = 0; i < 4; i++) {
              const k = (t / 300 + i * 0.37) % 1;
              const bx = cx + (i - 1.5) * 50;
              const by = topY + 10 + (i - 1.5) ** 2 * 16;
              if (k > 0.85) continue;
              for (const sd of [-1, 1]) pxOval(g, bx + sd * (4 + 20 * k), by - 8 - Math.sin(k * Math.PI) * 22, k < 0.5 ? 6 : 5, k < 0.5 ? 7 : 5, '#bfe3ff', { ink: INK });
            }
          }
        }
        if (!drew) {
          line(g, HAND.x, HAND.y + 6, CANOPY_X, HAND.y - 108, 6);
          line(g, HAND.x, HAND.y + 6, CANOPY_X, HAND.y - 108, 2, '#e9d6b0');
        }
        if (!drew) {
          g.save();
          g.translate(CANOPY_X, HAND.y - 104);
          g.rotate(wind - 0.12);
          g.scale(s, s);
          g.beginPath();
          g.moveTo(-92, 10);
          g.quadraticCurveTo(-80, -70, 0, -76);
          g.quadraticCurveTo(80, -70, 92, 10);
          for (let i = 0; i < 4; i++) g.quadraticCurveTo(69 - i * 46, -6, 46 - i * 46, 10);
          g.closePath();
          g.fillStyle = PAL.red;
          g.fill();
          g.lineWidth = 4;
          g.strokeStyle = INK;
          g.stroke();
          line(g, 0, -76, -20, 10, 3);
          line(g, 0, -76, 20, 10, 3);
          circle(g, 0, -80, 5, INK, 0);
          g.restore();
        }
      } else if (part !== 'back') {
        // 접힌 우산: 손에 들고 끝은 아래로
        const rot = 0.12 + (1 - snap) * -0.3 + rock;
        if (sinceT < 260 && toggledAt > 0) dustPuff(g, HAND.x + 4, HAND.y + 86, sinceT, { n: 3, spread: 22, rise: -10, size: 2, dur: 260, color: '#cfe6ff', edge: '#6f9fd6' }); // 접으며 물기를 턴다
        // 거꾸로 든 그림(갈고리 위): 갈고리 바로 아래 곧은 손잡이(원본 y≈200/256 → 가운데에서 34px)를 쥔다
        const d = 34;
        if (!drawPic(g, 'umbrella/closed', HAND.x - Math.sin(rot) * d, HAND.y + Math.cos(rot) * d, 60, 114, { anchor: 'center', rot: Math.PI + rot })) {
          g.save();
          g.translate(HAND.x, HAND.y);
          g.rotate(rot);
          poly(g, [[-10, 0], [10, 0], [3, 92], [-3, 92]], PAL.red, 4);
          line(g, 0, 92, 0, 104, 4);
          g.beginPath();
          g.arc(-10, -8, 10, 0, Math.PI, true);
          g.lineWidth = 5;
          g.strokeStyle = INK;
          g.stroke();
          g.restore();
        }
      }
    }

    game.draw = (g, t) => {
      const cl = cloudy(t);
      if (!drawPic(g, 'umbrella/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#bfe3f5';
        g.fillRect(0, 0, 360, 640);
        for (let i = 0; i < 5; i++) {
          box(g, 10 + i * 72, 330 - (i % 2) * 30, 60, 240, 6, ['#ffd1dc', '#fff0b3', '#cdeccd', '#d9d2f5', '#ffe0c2'][i], 4);
          poly(g, [[4 + i * 72, 334 - (i % 2) * 30], [40 + i * 72, 296 - (i % 2) * 30], [76 + i * 72, 334 - (i % 2) * 30]], PAL.brown, 4);
        }
        box(g, -10, FLOOR, 380, 120, 0, PAL.stone);
        box(g, -10, FLOOR, 380, 12, 0, PAL.stoneDark);
      }
      // 날씨: 비구름 / 해
      if (cl > 0) {
        g.save();
        g.globalAlpha = cl * 0.35;
        g.fillStyle = '#3a4466';
        g.fillRect(0, 0, 360, 640);
        g.restore();
        // 비구름 4덩이: 도트 층 하나로(반투명은 alpha 옵션으로)
        pixelLayer(g, (p) => {
          for (let i = 0; i < 4; i++) {
            const x = 40 + i * 96 + Math.sin(t / 900 + i) * 8;
            const y = 84 + 40 * (1 - cl) - 40 + (i % 2) * 18;
            // 외곽선은 실루엣 둘레에만(먼저 잉크로 한 칸 크게, 그 위에 면)
            for (const [c, e] of [[INK, 3], ['#8a93ad', 0]]) {
              ellipse(p, x, y + 60, 62 + e, 30 + e, c, 0);
              circle(p, x - 22, y + 46, 26 + e, c, 0);
              circle(p, x + 18, y + 40, 30 + e, c, 0);
            }
            p.fillStyle = '#a4acc4';
            p.fillRect(x - 30, y + 36, 14, 4);
            p.fillRect(x + 6, y + 30, 18, 4);
          }
        }, { box: { x: 0, y: 30, w: 360, h: 150 }, alpha: Math.min(1, cl * 1.4) });
      } else {
        pxMap(g, MOON, MOON_PAL, 32, 110);
        pxMap(g, CRATER_L, MOON_PAL, 32 + 34, 110 + 16);
        pxMap(g, CRATER_M, MOON_PAL, 32 + 14, 110 + 32);
        pxMap(g, CRATER_S, MOON_PAL, 32 + 30, 110 + 42);
        pxMap(g, CRATER_S, MOON_PAL, 32 + 22, 110 + 12);
      }
      // 편 우산이 가리는 자리(지붕 아랫단 아래 기둥) — 서 있는 자세 기준 어림(그리기 전용)
      let dryZone = null;
      if (open && flewAt === null && pic('umbrella/open')) {
        const o = { color: PAL.me, pose: 'grab' };
        const h = handOf(ME.x, ME.y, ME.s, o);
        const u = openGeom(h, headTop(ME.x, ME.y, ME.s, o));
        const cx = h.x + Math.sin(OPEN_TILT) * u.len;
        dryZone = { x0: cx - OPEN_SIZE * 0.44, x1: cx + OPEN_SIZE * 0.46, y: h.y - u.edge - 14 };
      }
      if (raining(t)) {
        pixelLayer(g, (p) => {
          for (let i = 0; i < 46; i++) {
            const x = (i * 83) % 380;
            const y = ((i * 137 + t * 0.9) % 560) + 80;
            if (dryZone && y + 16 > dryZone.y && x > dryZone.x0 && x < dryZone.x1) continue; // 편 우산 아래로는 비가 안 떨어진다
            line(p, x, y, x - 4, y + 16, 3, '#78b4ff');
          }
        }, { box: { x: 0, y: 76, w: 360, h: 580 }, alpha: 0.85 });
      }
      // 비가 없을 때는 바람이 분다: 바람 줄 + 날아가는 잎 (편 우산이 왜 날아가는지 보이게)
      const dry = !safe(t) && !game.done;
      if (dry || flewAt !== null) {
        const strong = open || flewAt !== null;
        for (let i = 0; i < (strong ? 6 : 3); i++) {
          const x = 360 - ((t * 0.9 + i * 150) % 480);
          const y = 290 + ((i * 97) % 220); // 안내 글씨(y 232) 아래로만
          g.fillStyle = strong ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.4)';
          g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, strong ? 60 : 40, 4);
        }
        const u = ((t / (1300 / speed)) % 1);
        const lx = 390 - u * 430;
        const ly = 300 + Math.sin(u * 9) * 22 - u * 30;
        if (!drawPic(g, 'umbrella/leaf', lx, ly, 40, 40, { rot: u * 8 })) pxOval(g, lx, ly, 14, 8, PAL.green);
      }

      // 나 + 우산 (접힌 우산은 몸 앞, 편 우산 손잡이는 몸 앞)
      const done = game.done;
      const wetNow = !open && raining(t) && !done;
      const gustSoon = dry && open; // 바람 속에 편 채로 버티는 중 (위험)
      const mood = done ? (game.result.success ? 'happy' : flewAt !== null ? 'surprised' : 'sad') : wetNow ? 'ouch' : gustSoon ? 'surprised' : 'focus';
      // 우산을 쥔 동안 옆모습 grab(뻗은 손이 손잡이에, 바람 오는 오른쪽을 봄). 돌풍 직전엔 머리 위 '!'.
      // 결과가 나오면 앞모습 표정.
      // 흠뻑 젖은 결과: 물벼락(0.5초)이 지나면 앞모습 울상 — 접은 우산은 쥐던 자리 그대로 몸 뒤에 둔다(먼저 그려 손 없이 떠 보이지 않게)
      const drenched = soakedAt !== null && t - soakedAt >= 500;
      const holding = flewAt === null && !drenched; // 그 밖에 우산이 손에 있는 동안은 끝나도 쥔 자세 — 허공에 뜨지 않게
      // 편 우산도 접은 우산도 옆모습(grab) 한 손으로 쥔다. 예전엔 편 우산을 두 팔 번쩍(reach)으로 들었다 →
      // 회장 "우산 든 애 팔이 네 개다" (번쩍 든 두 팔 + 그 그림의 배 앞 두 발 + 다시 찍은 앞발이 한꺼번에 보였다). 도구를 쥔 채 만세 자세는 쓰지 않는다(가이드 8-2).
      // 편 우산(몸 뒤) → 몸 → 갈고리(몸 앞) → 쥔 앞발.  접은 우산: 몸 → 우산 → 쥔 앞발. 날아간 우산은 쥐지 않는다.
      // 몸짓: 펴고 접을 때마다 꾹 눌렸다 쭉(출렁) · 비 맞으면 오들오들 · 우산이 날아가면 끌려가듯 폴짝 · 성공하면 접은 우산을 쥔 채 폴짝폴짝
      const sinceT = t - toggledAt;
      const rd = react(t);
      const won = done && game.result.success;
      const joy = joyHop(won ? rd - 100 : -1, 13);
      const up = joy.up + (flewAt !== null ? hopArc(t - flewAt, 260, 16) : 0);
      const sq = wobble(sinceT, 260, 0.14) + (wetNow ? 0.05 + (Math.floor(t / 70) % 2 ? 0.015 : 0) : !done && !open ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0) + joy.squash
        + (flewAt !== null ? wobble(t - flewAt - 260, 300, 0.16) : 0) + (soakedAt !== null ? wobble(t - soakedAt, 320, 0.16) : 0);
      const me = { color: PAL.me, mood, look: gustSoon ? 1 : 0, squash: sq, lean: gustSoon ? -0.06 * Math.min(1, dryOpen / GRACE) : 0, pose: holding ? (done ? heldFace(game.result.success) : 'grab') : undefined };
      const mx = ME.x + (wetNow ? (Math.floor(t / 50) % 2 ? 1 : -1) : 0);
      const my = ME.y - up;
      const rock = joy.beat >= 0 ? (Math.floor((rd - 100) / 130) % 2 ? -0.22 : 0.06) : 0;
      if (joy.land >= 0) dustPuff(g, ME.x, ME.y, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      if (drenched) drawUmbrella(g, t, handOf(mx, my, ME.s, { ...me, pose: 'grab' }));
      // 몸 → 우산(편 우산도 몸 앞: 자루가 몸 옆으로 보이고, 지붕은 모자·귀 끝보다 앞) → 쥔 앞발(자루를 감싸게 조금 넓게)
      bean(g, mx, my, ME.s, me);
      if (!drenched) drawUmbrella(g, t, handOf(mx, my, ME.s, me), rock, null, headTop(mx, my, ME.s, me));
      if (holding && flewAt === null) gripPaw(g, mx, my, ME.s, { ...me, cover: open ? 22 : 0 });
      if (won) sparkles(g, ME.x, ME.y - 150, rd - 200, { n: 4, r: 80 });
      // 비를 맞는 중: 머리에 물 튀김
      if (wetNow || (soakedAt !== null && t - soakedAt < 1500)) {
        for (let i = 0; i < 4; i++) {
          const k = ((t / 260 + i / 4) % 1);
          pxOval(g, ME.x - 30 + i * 20, ME.y - 128 * ME.s / 1.2 + k * 20, 4, 6, '#9ccaff');
        }
      }

      // 젖음 게이지 (물방울 칸)
      const k = Math.min(1, wet / BUDGET);
      pxGauge(g, 230, 96, 110, 26, k, { color: k > 0.7 ? 'lilac' : 'sky' });
      // 물방울 아이콘(계단 타원 + 뾰족한 머리)
      pxMap(g, DROP, DROP_PAL, 210, 94);
      label(g, '젖음', 285, 136, 15, PAL.white);

      if (done) {
        if (game.result.success) {
          pxIcon(g, 'star', ME.x - 70, ME.y - 230, 3);
          pxIcon(g, 'star', ME.x + 80, ME.y - 210, 2);
          label(g, game.note, 180, 250, 34, PAL.yellow);
        } else {
          label(g, game.note, 180, 250, 30, PAL.red);
          if (soakedAt !== null && !drenched) burstLabel(g, '', ME.x, ME.y - 100, { r: 50, pop: t - soakedAt, fill: PAL.water, spikes: 9 });
        }
      } else {
        // 지금 뭘 해야 하는지 한마디 (손가락 상태 기준)
        if (raining(t)) {
          if (open) label(g, '그대로 꾹!', 180, 232, 22, PAL.white);
          else label(g, '꾹 눌러!', 180, 232, 36, PAL.red);
        } else if (warning(t)) {
          if (!open) label(g, '비 온다! 꾹 눌러!', 180, 232, 28, PAL.yellow);
          else label(g, '그대로 꾹!', 180, 232, 22, PAL.white);
        } else if (open) {
          label(g, '손 떼!', 180, 232, 40, PAL.red);
        } else if (t < r1s) {
          label(g, '비 올 때만 꾹!', 180, 232, 26, PAL.white);
        } else {
          label(g, '바람! 접고 기다려', 180, 232, 22, PAL.white);
        }
      }
    };
    return game;
  },
};
