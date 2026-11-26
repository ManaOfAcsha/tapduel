import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, poly, pxDisc, pxFrame, pxIcon, pxLine, pxOval, star, burstLabel } from './art.js';

// 꾹 누르는 동안 콩이 횡단보도를 걷는다. 신호는 초록 → 노랑(경고) → 빨강을 반복한다.
// 빨간불에 움직이면 걸린다. 시간 안에 건너편에 닿으면 성공 (남은 시간이 많을수록 고득점).
const START_Y = 586;
const GOAL_Y = 214;
const ROAD_TOP = 236;
const ROAD_BOT = 500;
const CX = 176; // 횡단보도 중심 x

// 도트 지도: rows(문자열 배열)의 글자마다 pal 색으로 한 칸(u px)씩 칠한다. '.'은 투명. 같은 색이 이어지면 한 번에.
// (게임 파일 안의 작은 도우미 — 여러 게임이 쓰게 되면 art.js 로 옮길 것)
function pxMap(g, rows, pal, x, y, u = 2) {
  const x0 = Math.round(x / u) * u;
  const y0 = Math.round(y / u) * u;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      let n = 1;
      while (i + n < row.length && row[i + n] === c) n++;
      if (pal[c]) {
        g.fillStyle = pal[c];
        g.fillRect(x0 + i * u, y0 + j * u, n * u, u);
      }
      i += n;
    }
  });
}
// 경찰 모자(28×15칸): 둥근 윗통 + 금빛 배지 + 띠 + 챙
const CAP_PAL = { k: INK, N: '#3a3570', n: '#5d57a8', D: '#2a2550', B: '#221c3a', b: '#6a6390', y: '#e8ac38', Y: '#ffe27a' };
const CAP = [
  '........kkkkkkkkkkkk........',
  '......kknnnnnnnnnnnnkk......',
  '....kknNNNNNNNNNNNNNNnkk....',
  '...knNNNNNNNNNNNNNNNNNNnk...',
  '..knNNNNNNNNNNyyNNNNNNNNNNk.',
  '..kNNNNNNNNNNyYYyNNNNNNNNNk.',
  '..kNNNNNNNNNNyYYyNNNNNNNNNk.',
  '...kNNNNNNNNNNyyNNNNNNNNNk..',
  '...kDDDDDDDDDDDDDDDDDDDDDk..',
  '....kBBbBBBBBBBBBBBBBBBBk...',
  '....kBBBBBBBBBBBBBBBBBBBk...',
  '...kkkkkkkkkkkkkkkkkkkkkkk..',
  '..kDnnnnnnnnnnnnnnnnnnnnnDk.',
  '..kkDDDDDDDDDDDDDDDDDDDDDkk.',
  '....kkkkkkkkkkkkkkkkkkkkk...',
];
// 목표 깃발(18칸 너비): 금빛 봉 + 흰 깃대 + 초록 세모 깃발(윗변 밝게, 아랫변 그늘). 깃대는 아래로 이어 그린다.
const FLAG_PAL = { k: INK, w: '#fff6e3', y: '#e8ac38', Y: '#ffe27a', g: '#5fcf7a', G: '#b9f2c4', d: '#3f9a5e' };
const FLAG = [
  '.kkk..............',
  'kyYyk.............',
  'kyyyk.............',
  '.kkkkkkk..........',
  '.kwkGGGkkkk.......',
  '.kwkGggggGkkkk....',
  '.kwkggggggggggkk..',
  '.kwkgggggggggggdk.',
  '.kwkggggggggddkk..',
  '.kwkggggddddkk....',
  '.kwkdddkkkk.......',
  '.kwkkkk...........',
];

// 길바닥(아스팔트 알갱이·연석·횡단보도·보도블록)을 2px 격자 네모만으로 그린다. 움직이지 않아 도트 층에 한 번만 굽는다.
function roadArt(p, hasBg, walk) {
  const R = (c, x, y, w, h) => { p.fillStyle = c; p.fillRect(x, y, w, h); };
  const mid = (ROAD_TOP + ROAD_BOT) / 2;
  const [road, dark, lite] = hasBg ? ['#7d7990', '#6c6880', '#8e8aa2'] : ['#4a4d5c', '#3f424f', '#5a5e6e'];
  R(road, 0, ROAD_TOP, 360, ROAD_BOT - ROAD_TOP);
  // 아스팔트 알갱이(정해진 무늬)
  for (let i = 0; i < 150; i++) {
    const x = ((i * 97 + 13) % 180) * 2;
    const y = ROAD_TOP + 8 + ((i * 57 + i * i * 7) % 124) * 2;
    R(i % 3 ? dark : lite, x, y, i % 4 ? 4 : 2, 2);
  }
  // 가운데 노란 점선(아래 한 줄은 그늘)
  for (let x = 0; x < 360; x += 44) if (x + 24 < CX - 70 || x > CX + 70) {
    R(PAL.yellow, x, mid - 2, 24, 2);
    R('#e8a630', x, mid, 24, 2);
  }
  // 정지선
  R(PAL.white, CX - 84, ROAD_TOP + 8, 4, mid - 14 - ROAD_TOP);
  R(PAL.white, CX + 80, mid + 6, 4, ROAD_BOT - 14 - mid);
  // 횡단보도 줄무늬: 모서리를 한 칸 깎고, 아랫줄 그늘 + 닳은 자국
  let n = 0;
  for (let y = ROAD_TOP + 12; y < ROAD_BOT - 10; y += 32, n++) {
    R('#f7f5ff', CX - 66, y, 132, 18);
    R(PAL.white, CX - 66, y, 132, 2);
    R('#cfcbe2', CX - 66, y + 16, 132, 2);
    for (const cx of [CX - 66, CX + 64]) { R(road, cx, y, 2, 2); R(road, cx, y + 16, 2, 2); }
    for (let k = 0; k < 4; k++) R(k % 2 ? road : '#dcd8ec', CX - 56 + ((n * 53 + k * 37) % 56) * 2, y + 4 + ((n + k * 5) % 5) * 2, k % 2 ? 4 : 6, 2);
  }
  // 연석(인도 끝): 잉크 줄 + 밝은 돌 띠 + 그늘 + 잉크 줄, 40px 마다 이음매
  const curb = (y) => {
    R(INK, 0, y, 360, 2);
    R('#f4eee2', 0, y + 2, 360, 2);
    R('#d6cdbd', 0, y + 4, 360, 2);
    R('#aea493', 0, y + 6, 360, 2);
    R(INK, 0, y + 8, 360, 2);
    for (let x = 18; x < 360; x += 40) R('#aea493', x, y + 2, 2, 4);
  };
  curb(ROAD_TOP - 4);
  // 아래 인도: 엇갈린 보도블록(이음매 + 그 아래 밝은 줄)
  R(walk, 0, ROAD_BOT, 360, 640 - ROAD_BOT);
  const [joint, shine] = hasBg ? ['#d3c6b3', '#fbf6ee'] : ['#c7bfb1', '#f1ece2'];
  let r = 0;
  for (let y = ROAD_BOT + 6; y < 640; y += 28, r++) {
    R(joint, 0, y, 360, 2);
    R(shine, 0, y + 2, 360, 2);
    for (let x = r % 2 ? 20 : 0; x < 360; x += 40) R(joint, x, y + 2, 2, 26);
  }
  for (let i = 0; i < 26; i++) R(joint, ((i * 71 + 9) % 176) * 2, ROAD_BOT + 14 + ((i * 43) % 60) * 2, 4, 2);
  curb(ROAD_BOT - 4);
}

export default {
  id: 'traffic',
  name: '신호등 건너기',
  verb: '건너라!',
  hint: '초록불에만 꾹 눌러 걷기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'car_red', 'car_blue', 'light'],
  format: (score) => `${(score / 1000).toFixed(1)}초 남김`,
  create({ rng, speed, fx }) {
    const end = 6500 / speed;
    const walkNeed = 2800 / speed; // 걸어야 하는 총 시간
    const yellow = 520 / speed;
    // 신호 일정: [시작, 색]
    const phases = [];
    {
      let at = 0;
      let first = true;
      while (at < end + 1000) {
        const g = (first ? 650 + rng() * 650 : 800 + rng() * 800) / speed;
        phases.push([at, 'green']);
        at += g;
        phases.push([at, 'yellow']);
        at += yellow;
        phases.push([at, 'red']);
        at += (650 + rng() * 550) / speed;
        first = false;
      }
    }
    const phaseAt = (t) => {
      let c = 'green';
      for (const [at, col] of phases) {
        if (at > t) break;
        c = col;
      }
      return c;
    };
    const lastSwitch = (t) => {
      let s = 0;
      for (const [at] of phases) {
        if (at > t) break;
        s = at;
      }
      return s;
    };

    let walked = 0; // 걸은 시간(ms)
    let holding = false;
    let last = 0;
    let endAt = null;
    let caught = false;
    let stepSfx = 0;
    const game = makeGame();
    const progress = () => Math.min(1, walked / walkNeed);

    function catchMe(t) {
      caught = true;
      endAt = t;
      fx.sfx('hit');
      fx.shake(10, 300);
      fx.burst(CX, beanY() - 50, PAL.red, 18, 1.3);
      game.finish(false, 0, '빨간불!');
    }

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      if (game.done) return;
      holding = true;
      if (phaseAt(t) === 'red') catchMe(t);
    };
    game.release = (t) => {
      if (game.done) return;
      game.update(t);
      holding = false;
    };
    game.update = (t) => {
      const dt = Math.max(0, t - last);
      last = t;
      if (game.done) return;
      if (!holding) return;
      if (phaseAt(t) === 'red') return catchMe(t);
      walked += dt;
      if (walked - stepSfx > 300 / speed) {
        stepSfx = walked;
        fx.sfx('tick');
      }
      if (walked >= walkNeed) {
        endAt = t;
        fx.sfx('ding');
        fx.confetti(CX, GOAL_Y - 60, 24);
        const left = Math.max(0, end - t);
        game.finish(true, left, `${(left / 1000).toFixed(1)}초 남기고!`);
      }
    };

    // 봇: 신호가 바뀐 걸 보고 반응 시간(사람마다·매번 다름) 뒤에 멈추거나 출발한다. 초록에서만 걷는다.
    game.bot = ({ gauss }) => {
      let seen = null;
      let pending = null;
      let changeAt = 0;
      return (t) => {
        const actual = phaseAt(t);
        if (actual !== pending) {
          pending = actual;
          changeAt = t + Math.max(160, gauss(270, 70));
        }
        if (t >= changeAt) seen = pending;
        return seen === 'green';
      };
    };

    function beanY() {
      return START_Y - progress() * (START_Y - GOAL_Y);
    }

    function car(g, x, y, color, dir) {
      g.save();
      g.translate(x, y);
      g.scale(dir, 1);
      g.globalAlpha = 0.2;
      pxOval(g, 0, 40, 66, 10, '#140a28', { ink: null });
      g.globalAlpha = 1;
      // 생성 자동차 그림(오른쪽을 본다). 바퀴 바닥 = y 49
      const key = color === PAL.red ? 'traffic/car_red' : 'traffic/car_blue';
      const im = pic(key);
      if (im) {
        const w = 136;
        const h = (w * im.naturalHeight) / im.naturalWidth;
        drawPic(g, key, -w / 2, 50 - h, w, h, { anchor: 'topleft' });
        g.restore();
        return;
      }
      box(g, -62, -6, 124, 42, 14, color);
      box(g, -34, -32, 70, 32, 12, color);
      box(g, -26, -26, 26, 22, 6, '#bfe8ff', 3);
      box(g, 4, -26, 26, 22, 6, '#bfe8ff', 3);
      circle(g, -36, 36, 13, INK, 0);
      circle(g, 38, 36, 13, INK, 0);
      circle(g, -36, 36, 5, PAL.gray, 0);
      circle(g, 38, 36, 5, PAL.gray, 0);
      ellipse(g, 58, 8, 6, 8, PAL.yellow, 3);
      g.restore();
    }

    game.draw = (g, t) => {
      const tt = endAt !== null ? endAt : t;
      const light = phaseAt(tt);
      // 생성 배경(하늘·가게·위 인도). 인도 아래 끝이 ROAD_TOP에 오도록 올려 그린다.
      const hasBg = drawPic(g, 'traffic/bg', 0, -45, 360, 640, { anchor: 'topleft' });
      const walk = hasBg ? '#efe5d8' : '#e3dccf';
      if (!hasBg) {
      // 건물 + 하늘
      g.fillStyle = '#bfe3ff';
      g.fillRect(0, 0, 360, 640);
      const blds = [[0, 70, 70, '#f6c28b'], [72, 96, 64, '#c7b8ea'], [138, 60, 80, '#f7a8b8'], [220, 88, 58, '#9fd8c4'], [280, 66, 80, '#ffd98a']];
      for (const [x, y, w, c] of blds) {
        box(g, x, y, w, 160 - y + 20, 6, c);
        for (let wy = y + 14; wy < 150; wy += 26) for (let wx = x + 10; wx < x + w - 14; wx += 20) box(g, wx, wy, 12, 14, 3, '#fffbe8', 2);
      }
      // 위 인도
      box(g, -10, 150, 380, ROAD_TOP - 150, 0, '#e3dccf');
      for (let x = 0; x < 360; x += 40) line(g, x, 150, x, ROAD_TOP, 2, 'rgba(43,35,64,0.15)');
      }
      // 도로 + 아래 인도 (도트 층에 한 번만 굽는다 — roadArt)
      const mid = (ROAD_TOP + ROAD_BOT) / 2;
      pixelLayer(g, (p) => roadArt(p, hasBg, walk), { cache: hasBg ? 'traffic-road-pic' : 'traffic-road', box: { x: 0, y: ROAD_TOP - 4, w: 360, h: 644 - ROAD_TOP } });

      // 차: 빨간불(보행자)이면 달린다. 콩이 그 차선에 있으면 횡단보도 앞에서 멈춘다.
      const by = beanY();
      const redSince = light === 'red' ? lastSwitch(tt) : null;
      const inUpper = by > ROAD_TOP + 10 && by - 40 < mid + 4;
      const inLower = by > mid - 4 && by - 40 < ROAD_BOT;
      const run = redSince !== null ? (t - redSince) * 0.5 * speed : 0;
      let x1 = 30 + Math.min(run, 600);
      if (inUpper || caught) x1 = Math.min(x1, CX - 140);
      if (x1 > 420) x1 = 420;
      let x2 = 330 - Math.min(run * 0.9, 600);
      if (inLower || caught) x2 = Math.max(x2, CX + 140);
      const idle = light !== 'red' ? Math.sin(t / 40) * 1 : 0;
      car(g, x1 + idle, mid - 64, PAL.red, 1);
      car(g, x2 - idle, ROAD_BOT - 64, PAL.blue, -1);
      if (caught) {
        burstLabel(g, '빵!', CX - 100, mid - 96, { size: 24, minSize: 18, color: PAL.red, spikes: 9, minR: 32, maxR: 50 });
      }

      // 신호등 (오른쪽 위)
      const lx = 300;
      const lightPic = pic('traffic/light');
      if (lightPic) {
        // 생성 신호등 그림(꺼진 등 3개) + 켜진 등만 도트 원으로 덧칠. 등 가운데 = 그림의 x 0.523, y 0.20/0.476/0.751
        const LW = 64;
        const LH = (LW * lightPic.naturalHeight) / lightPic.naturalWidth;
        const L0 = 60;
        pxFrame(g, lx - 5, L0 + LH - 12, 10, 236 - (L0 + LH - 12), { color: 'stone', light: false });
        drawPic(g, 'traffic/light', lx - LW / 2, L0, LW, LH, { anchor: 'topleft' });
        const cxl = lx - LW / 2 + LW * 0.523;
        // 켜진 등: 번짐(반투명 원) + 유리알(아래 그늘 초승달, 위 밝은 면, 반짝 점)
        const lit = (k, col, shade) => {
          const y = Math.round((L0 + LH * k) / 2) * 2;
          const x = Math.round(cxl / 2) * 2;
          g.globalAlpha = 0.3;
          pxDisc(g, x, y, 24, col, { ink: null });
          g.globalAlpha = 1;
          pxDisc(g, x, y, 12, shade, { ink: null });
          pxOval(g, x, y - 2, 10, 10, col, { ink: null, light: '#fff' });
          g.fillStyle = '#ffffff';
          g.fillRect(x - 6, y - 8, 4, 2);
          g.fillRect(x - 8, y - 6, 2, 4);
        };
        if (light === 'red') lit(0.2, PAL.red, '#b3404f');
        else if (light === 'yellow') lit(0.476, PAL.yellow, '#e09a2a');
        else lit(0.751, '#38e07b', '#1f9e58');
      } else {
      line(g, lx, 150, lx, 236, 8, '#5b6470');
      box(g, lx - 34, 66, 68, 186 - 66 + 0, 16, '#3d3a4b');
      }
      const lamp = (y, col, on) => {
        if (lightPic) return;
        circle(g, lx, y, 17, on ? col : '#6c6878', 3);
        if (on) {
          g.globalAlpha = 0.3;
          circle(g, lx, y, 27, col, 0);
          g.globalAlpha = 1;
          circle(g, lx - 5, y - 5, 4, 'rgba(255,255,255,0.7)', 0);
        }
      };
      lamp(88, PAL.red, light === 'red');
      lamp(126, PAL.yellow, light === 'yellow');
      lamp(164, '#38e07b', light === 'green');
      // 크게 보이는 신호 그림 (왼쪽 위)
      if (!game.done) {
        const col = light === 'green' ? '#38e07b' : light === 'yellow' ? PAL.yellow : PAL.red;
        const sg = pxFrame(g, 18, 170, 86, 52, { color: light === 'green' ? 'mint' : light === 'yellow' ? 'butter' : 'rose', depth: 2 });
        label(g, light === 'green' ? '건너요' : light === 'yellow' ? '곧 빨강' : '멈춰!', sg.cx, sg.cy, 18, PAL.white);
      }

      // 경찰 콩 (아래 왼쪽)
      const PS = 0.9;
      bean(g, 300, 600, PS, { color: PAL.purple, mood: caught ? 'surprised' : 'focus', look: -1, flip: true });
      const ht = 600 - 108 * PS * 0.98; // 모자: 머리 꼭대기 (원래 0.7배 기준 위치를 비례 확대)
      pxMap(g, CAP, CAP_PAL, 300 - 28, ht + 2); // 도트 경찰 모자(배지·띠·챙)
      if (caught) {
        burstLabel(g, '삐익!', 238, 528, { size: 24, minSize: 18, color: PAL.red, fill: PAL.white, spikes: 10, minR: 34, maxR: 62 });
      }

      // 나
      const moving = holding && !game.done;
      const bob = moving ? Math.abs(Math.sin(t / (90 / speed))) * 6 : 0;
      const mood = game.done ? (game.result.success ? 'happy' : 'ouch') : light === 'red' ? 'surprised' : moving ? 'focus' : 'happy';
      bean(g, CX + (moving ? Math.sin(t / (180 / speed)) * 4 : 0), by - bob, 1.12, { color: PAL.me, mood, look: 0, squash: moving ? 0.05 : 0, pose: moving ? 'walk' : undefined });
      if (caught) {
        pxLine(g, CX - 40, by - 100, CX + 40, by - 20, PAL.red, 4);
        pxLine(g, CX + 40, by - 100, CX - 40, by - 20, PAL.red, 4);
      }

      // 진행 표시 (오른쪽 세로 막대)
      if (game.done && game.result.success) {
        // 머리와 겹치지 않게 왼쪽 위 빈 하늘에
        pxIcon(g, 'star', 22, GOAL_Y - 92, 2);
        pxIcon(g, 'star', 124, GOAL_Y - 100, 2);
        label(g, '건넜다!', 72, GOAL_Y - 80, 30, PAL.white);
      } else if (game.done && !caught) {
        label(g, '시간 끝…', CX, 380, 32, PAL.white);
      }
      // 목표 깃발
      pxMap(g, FLAG, FLAG_PAL, CX + 70, GOAL_Y - 60);
      for (let y = GOAL_Y - 36; y < GOAL_Y; y += 2) pxMap(g, ['.kwk'], FLAG_PAL, CX + 70, y);
      pxMap(g, ['kkkkk'], FLAG_PAL, CX + 70, GOAL_Y);
    };
    return game;
  },
};
