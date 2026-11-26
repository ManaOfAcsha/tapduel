import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxGauge, pxIcon, pxMap, pxOval } from './art.js';

// 탭할 때마다 우산이 펴짐↔접힘. 비가 오면 펴고, 돌풍(나뭇잎이 날아와 닿는 순간)엔 접어야 안 날아간다.
// 비 맞은 시간이 한도를 넘거나, 돌풍 때 펴져 있으면 실패. 비·돌풍 순서는 seed. 점수 = −비 맞은 시간.
// 지금 펴져 있는지 스스로 관리해야 한다(토글) — 가만히=흠뻑, 한 번 펴고 꾹=날아감, 연타=반은 젖음.
const FLOOR = 560; // 보도 윗면 (배경 그림의 바닥선)
const ME = { x: 150, y: FLOOR, s: 1.5 };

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
  hint: '비엔 펴고, 바람엔 접기',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6400,
  assets: ['bg', 'open', 'closed', 'leaf'],
  format: (score) => `비 ${(-score / 1000).toFixed(2)}초`,
  create({ rng, speed, fx }) {
    const slow = Math.sqrt(speed); // 예고·한도는 반응 속도 때문에 덜 줄인다
    const RAIN_WARN = 480 / slow; // 비구름이 몰려오는 예고
    const LEAF = 650 / slow; // 나뭇잎이 오른쪽 끝에서 나에게 닿기까지
    const GUST = 180 / slow; // 돌풍 길이 (짧게 접었다 다시 펴는 시간이 반응 속도에 묶여 있어 덜 줄인다)
    const BUDGET = 500 / slow; // 비 맞아도 되는 시간
    const rains = [];
    const gusts = [];
    const r1s = (750 + rng() * 300) / speed;
    const r1e = r1s + (900 + rng() * 400) / speed;
    const g1 = r1e + (420 + rng() * 160) / speed; // 비 그친 사이 돌풍
    gusts.push(g1);
    const r2s = g1 + GUST + (560 + rng() * 200) / speed; // 돌풍이 지나간 뒤에야 다음 비구름 예고
    const r2e = r2s + (950 + rng() * 350) / speed;
    rains.push([r1s, r1e], [r2s, r2e]);
    const midGust = rng() < 0.5;
    if (midGust) gusts.push(r2s + (r2e - r2s) * (0.45 + rng() * 0.2)); // 비 오는 중 돌풍: 잠깐 접었다 다시 편다
    else gusts.push(r2e + (380 + rng() * 200) / speed); // 비 그치자마자 돌풍
    const endAt = Math.max(r2e, gusts[gusts.length - 1] + GUST) + 250 / speed;

    let open = false;
    let toggledAt = -1e9;
    let wet = 0;
    let last = 0;
    let flewAt = null;
    let soakedAt = null;
    const game = makeGame();

    const raining = (t) => rains.some(([a, b]) => t >= a && t < b);
    const gusting = (t) => gusts.some((g) => t >= g && t < g + GUST);

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      if (game.done) return;
      open = !open;
      toggledAt = t;
      fx.sfx(open ? 'pop' : 'tap');
      game.update(t);
    };
    game.update = (t) => {
      if (game.done) return;
      const dt = Math.max(0, t - last);
      last = t;
      if (!open && raining(t)) wet += dt;
      if (open && gusting(t)) {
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

    // 사람처럼: 비구름을 보고(반응 시간 뒤) 편다. 돌풍은 날아오는 잎을 보고 닿기 직전에 접고, 지나가면 다시 편다.
    game.bot = ({ gauss }) => {
      const RT = () => Math.max(150, gauss(260, 50));
      const want = []; // [시각, 펴짐?]
      for (const [a] of rains) want.push([a - RAIN_WARN + RT(), true]);
      for (const g of gusts) {
        // 비 오는 중이면 최대한 늦게(닿기 직전) 접고, 아니면 잎이 보이자마자 접는다
        const closeAt = raining(g) ? g - Math.max(20, gauss(110, 50)) : Math.max(g - LEAF + RT(), 0);
        want.push([closeAt, false]);
        if (raining(g + GUST + 1)) want.push([g + GUST + Math.max(80, gauss(190, 50)), true]);
      }
      // 비가 그치고 돌풍이 없으면 굳이 접지 않는다 → 다음 돌풍 예고 때 접는다
      want.sort((x, y) => x[0] - y[0]);
      let state = false;
      const taps = [];
      for (const [at, s] of want) {
        if (s !== state) {
          taps.push(at);
          state = s;
        }
      }
      return (t) => taps.some((a) => t >= a && t < a + 60);
    };

    // ---------- 그리기 ----------
    function cloudy(t) {
      // 0..1: 비 예고~비 동안 어두운 구름
      let k = 0;
      for (const [a, b] of rains) {
        if (t >= a - RAIN_WARN && t < b + 300 / speed) {
          const inK = Math.min(1, (t - (a - RAIN_WARN)) / RAIN_WARN);
          const outK = t > b ? 1 - (t - b) / (300 / speed) : 1;
          k = Math.max(k, Math.min(inK, outK));
        }
      }
      return k;
    }

    // HAND = 쥔 점(캐릭터 그림의 앞발, draw 에서 handOf 로). 손잡이 곧은 부분이 그 점을 지나고, 그 뒤에 gripPaw 로 앞발을 덮는다.
    function drawUmbrella(g, t, HAND) {
      const CANOPY_X = HAND.x - 30; // (도형 대체) 편 우산은 머리 위로 기울여 든다
      const flying = flewAt !== null;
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
      const snap = sinceT < 120 ? sinceT / 120 : 1; // 펴고 접히는 연출
      const wind = gusting(t) ? Math.sin(t / 30) * 0.08 : 0;
      if (open) {
        const s = 0.55 + 0.45 * snap;
        // 손잡이: 손에서 위로
        // 그림(손잡이 포함): 손잡이가 손에 오게, 머리 위로 기울여 든다
        const rot = -0.3 + wind;
        const sz = 180 * s;
        const off = sz * 0.3; // 그림 가운데 → 손잡이 곧은 부분(갈고리 바로 위, 그림 y≈197/256)을 쥔다 → 갈고리는 주먹 아래로
        const drew = drawPic(g, 'umbrella/open', HAND.x + Math.sin(rot) * off, HAND.y - Math.cos(rot) * off, sz, sz, { rot });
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
      } else {
        // 접힌 우산: 손에 들고 끝은 아래로
        const rot = 0.12 + (1 - snap) * -0.3;
        // 거꾸로 든 그림(갈고리 위): 갈고리 바로 아래 곧은 손잡이(원본 y≈200/256 → 가운데에서 34px)를 쥔다
        const d = 34;
        if (!drawPic(g, 'umbrella/closed', HAND.x - Math.sin(rot) * d, HAND.y + Math.cos(rot) * d, 52, 120, { anchor: 'center', rot: Math.PI + rot })) {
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
      if (raining(t)) {
        pixelLayer(g, (p) => {
          for (let i = 0; i < 46; i++) {
            const x = (i * 83) % 380;
            const y = ((i * 137 + t * 0.9) % 560) + 80;
            line(p, x, y, x - 4, y + 16, 3, '#78b4ff');
          }
        }, { box: { x: 0, y: 76, w: 360, h: 580 }, alpha: 0.85 });
      }
      // 돌풍: 날아오는 잎(예고) + 바람 줄
      for (const gt of gusts) {
        const u = (t - (gt - LEAF)) / LEAF; // 0 = 오른쪽 끝, 1 = 나에게 닿음
        if (u >= 0 && u < 1.6) {
          const x = 380 - u * (380 - ME.x);
          const y = 300 + Math.sin(u * 9) * 22 - u * 30;
          if (!drawPic(g, 'umbrella/leaf', x, y, 40, 40, { rot: u * 8 })) {
            pxOval(g, x, y, 14, 8, PAL.green);
          }
          if (u > 0.5 && u < 1) label(g, '휘잉', x + 26, y - 28, 18, PAL.white);
        }
        if (t >= gt && t < gt + GUST + 100) {
          for (let i = 0; i < 6; i++) {
            const x = 360 - (((t - gt) * 1.4 + i * 70) % 420);
            line(g, x, 220 + i * 50, x + 60, 220 + i * 50, 4, 'rgba(255,255,255,0.8)');
          }
        }
      }

      // 나 + 우산 (접힌 우산은 몸 앞, 편 우산 손잡이는 몸 앞)
      const done = game.done;
      const wetNow = !open && raining(t) && !done;
      const gustSoon = gusts.some((gt) => t >= gt - LEAF * 0.6 && t < gt + GUST);
      const mood = done ? (game.result.success ? 'happy' : flewAt !== null ? 'surprised' : 'sad') : wetNow ? 'ouch' : gustSoon ? 'surprised' : 'focus';
      // 우산을 쥔 동안 옆모습 grab(뻗은 손이 손잡이에, 바람 오는 오른쪽을 봄). 돌풍 직전엔 머리 위 '!'.
      // 결과가 나오면 앞모습 표정.
      const holding = flewAt === null; // 우산이 손에 있는 동안은 끝나도 쥔 자세(앞모습 표정 대신) — 허공에 뜨지 않게
      // 편 우산은 두 팔 번쩍(reach) 앞발로 높이 들고, 접은 우산은 옆모습(grab) 앞발로 쥔다.
      // 몸 → 우산(손잡이가 앞발을 지남) → 쥔 앞발. 날아간 우산은 쥐지 않는다.
      const me = { color: PAL.me, mood, look: gustSoon ? 1 : 0, squash: wetNow ? 0.05 : 0, pose: holding ? (open && flewAt === null ? 'reach' : 'grab') : undefined };
      bean(g, ME.x, ME.y, ME.s, me);
      drawUmbrella(g, t, handOf(ME.x, ME.y, ME.s, me));
      if (holding && flewAt === null) gripPaw(g, ME.x, ME.y, ME.s, me);
      if (!done && holding && gustSoon && !open) label(g, '!', ME.x + 30, ME.y - 128 * ME.s, 32, PAL.red);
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
          if (soakedAt !== null) pixelLayer(g, (p) => burst(p, ME.x, ME.y - 100, 50, PAL.water, 9), { box: { x: ME.x - 54, y: ME.y - 154, w: 108, h: 108 } });
        }
      } else if (t < 700 / speed) {
        label(g, '탭 = 펴기/접기', 180, 250, 22, PAL.white);
      }
    };
    return game;
  },
};
