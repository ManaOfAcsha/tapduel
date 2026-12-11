import { makeGame } from './util.js';
import { PAL, INK, bean, drawPic, pic, box, circle, clouds, gripPaw, handOf, charIdOf, label, line, pixelLayer, poly, pxGauge, pxIcon, pxLine, pxMap, sky, toneColor, burstLabel, HELD_POSES, heldFace, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeOut } from './art.js';

// 자전거 언덕: 연타로 페달을 밟아 언덕 꼭대기 깃발까지. 멈추면 속도가 줄고 뒤로 밀린다.
// 물리는 실제 시간 기준(사람 연타 속도는 게임 속도와 무관) — 빠를수록 언덕이 짧아진다.
const STEP = 5; // 고정 물리 간격(ms) — 프레임 속도가 달라도 같은 입력이면 같은 결과
const A = 1.8e-4; // 한 번 밟을 때 늘어나는 속도 (진행률/ms)
const C = 1 / 350; // 관성 감쇠 (1/ms)
const G = 2.7 * A / 1000; // 언덕 경사 = 초당 2.7번 밟아야 겨우 버틴다

function mashBot(gauss) {
  const rate = Math.min(10, Math.max(4.5, gauss(7.6, 1.0)));
  const start = Math.max(160, gauss(290, 50));
  let next = start;
  let upAt = -1;
  return (t) => {
    if (t >= next) {
      const sec = (t - start) / 1000;
      const period = 1000 / (rate * (1 - 0.03 * sec));
      upAt = t + Math.max(30, period * 0.45);
      next = t + Math.max(60, period * (1 + gauss(0, 0.12)));
    }
    return t < upAt;
  };
}

// 언덕 경로 (진행률 p → 화면 좌표)
// 출발점은 같은 비탈 선 위에서 올려 잡았다(예전 108 → 134 → 166: 자전거를 키우고 안장에 앉히면서 귀·갈기가 왼쪽 밖으로 잘려 더 올림) — 비탈만큼 뒤로 기운 몸이 화면 왼쪽 밖으로 잘리지 않게. 그림 전용(판정은 진행률 p)
const X1 = 276, Y1 = 336, X0 = 166, Y0 = Y1 + ((X1 - X0) * 176) / 168;
const SLOPE = (Y1 - Y0) / (X1 - X0);
const ANG = Math.atan2(Y1 - Y0, X1 - X0);
const posAt = (p) => [X0 + (X1 - X0) * p, Y0 + (Y1 - Y0) * p];

// 그림 배경(파스텔 노을)에 맞춘 언덕 색
const HILL = '#a9cf86', HILL_TOP = '#8cb86c', OUT = '#5a3a3a';
const FLAG_W = 87, FLAG_H = 136; // 깃발 그림 크기 (164×256 비율, 깃대는 그림 가운데보다 8px 왼쪽)

// 언덕 도트 소품: 풀포기 · 들꽃 · 돌 · 능선 풀잎, 그리고 땀방울(5×7칸)
const TURF_PAL = { d: '#7fb061', l: '#c9e8a8', w: '#ffffff', y: '#ffd95a', p: '#ff8fab', k: '#6b8f52', s: '#b9b6a8', L: '#dcd9cc' };
const TUFT = ['d.d.d', '.ddd.'];
const TUFT_L = ['l..l.', '.l.ll'];
const FLOWER_W = ['.w.', 'wyw', '.w.', '.d.'];
const FLOWER_P = ['.p.', 'pyp', '.p.', '.d.'];
const STONE = ['.kkkk.', 'kLLssk', 'kssssk', 'kkkkkk'];
const BLADES = ['l..l..', 'll.ll.'];
// 옆모습 잡기 그림(256², 발바닥 y 252)에서 캐릭터마다 잰 엉덩이 점 = 안장에 얹히는 곳(두 다리 사이 몸 밑, 뱀은 똬리 밑)
const SEAT = { rat: [136, 240], ox: [128, 238], tiger: [124, 236], rabbit: [120, 238], dragon: [126, 236], snake: [126, 249], horse: [132, 238], sheep: [128, 238], monkey: [128, 238], rooster: [124, 236], dog: [132, 238], pig: [120, 238] };
const SEAT_ANY = [128, 238];
const SWEAT = ['..k..', '.kak.', '.kak.', 'kaHak', 'kaaak', 'kaaak', '.kkk.'];

export default {
  id: 'bike',
  name: '킥보드 언덕',
  verb: '밀어라!',
  hint: '연타로 킥보드 밀어 꼭대기까지',
  input: 'mash', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  mash: true,
  assets: ['bg', 'scooter', 'scooter-handle', 'flag', 'hill'],
  poses: HELD_POSES, // 결과 순간: 손잡이를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `${(score / 1000).toFixed(2)}초 남김`,
  create({ rng, speed, fx }) {
    const end = 4800 / speed;
    const steep = 0.94 + rng() * 0.12; // 오늘 언덕의 경사 (두 사람 같음)
    const kick = A * speed;
    const grav = G * speed * steep;
    let p = 0; // 진행률 0..1
    let v = 0;
    let sim = 0;
    let lastTap = -9999;
    let topAt = null;
    const game = makeGame();

    function advance(t) {
      while (sim + STEP <= t) {
        sim += STEP;
        v -= (grav + C * v) * STEP;
        p += v * STEP;
        if (p <= 0) { p = 0; if (v < 0) v = 0; }
        if (p >= 1) { p = 1; break; }
      }
    }
    function check(t) {
      if (game.done) return;
      if (p >= 1) {
        topAt = t;
        fx.sfx('ding');
        fx.confetti(X1, Y1 - 80, 26);
        fx.burst(X1 + 64, Y1 - 104, PAL.yellow, 14);
        const left = Math.max(0, end - t);
        return game.finish(true, left, `${(left / 1000).toFixed(2)}초 남기고 도착!`);
      }
      if (t >= end - 20) {
        fx.shake(6, 200);
        game.finish(false, 0, p > 0.85 ? '조금만 더!' : '힘이 빠졌다…');
      }
    }

    game.press = (t) => {
      if (game.done) return;
      advance(t);
      v += kick;
      lastTap = t;
      fx.sfx('tap');
      check(t);
    };
    game.update = (t) => {
      if (game.done) return;
      advance(t);
      check(t);
    };
    game.bot = ({ gauss }) => mashBot(gauss);

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      // 그림 테두리(진갈색 액자)는 화면 밖으로 살짝 밀어낸다
      if (!drawPic(g, 'bike/bg', -7, -8, 374, 656, { anchor: 'topleft' })) {
        sky(g, '#ffb07c', '#ffe9c4');
        circle(g, 80, 150, 40, '#fff1a8', 0);
        clouds(g, t, 120, 0.85);
        // 먼 산
        poly(g, [[-20, 520], [90, 330], [200, 520]], '#c7a0d8', 0);
        poly(g, [[140, 560], [260, 380], [380, 560]], '#b08cc8', 0);
      }
      // 언덕 (경사면 + 꼭대기 평지)
      // 비탈은 판정 좌표(posAt)와 정확히 맞아야 해서 도형 그대로 도트 층(2px 계단)으로 굽는다. 움직이지 않으니 캐시.
      const yL = Y0 + (-20 - X0) * SLOPE;
      // 생성 그림: 풀밭 언덕(art/raw/bike/bake.py 가 이 윤곽 아래를 채워 구웠다 → 상자 x 0..360, y Y1..640). 달리는 선은 판정 좌표 그대로 긋는다
      const hillPic = !!pic('bike/hill');
      pixelLayer(g, (p) => {
        if (hillPic && drawPic(p, 'bike/hill', 0, Y1, 360, 640 - Y1, { anchor: 'topleft' })) {
          line(p, -20, yL, X1, Y1, 5, OUT);
          line(p, X1, Y1, 380, Y1, 5, OUT);
          return;
        }
        poly(p, [[-20, yL], [X1, Y1], [380, Y1], [380, 660], [-20, 660]], HILL, 0);
        poly(p, [[-20, yL], [X1, Y1], [380, Y1], [380, Y1 + 14], [X1 + 6, Y1 + 14], [-20, yL + 14]], HILL_TOP, 0);
        line(p, -20, yL, X1, Y1, 5, OUT);
        line(p, X1, Y1, 380, Y1, 5, OUT);
        // 길 표시 (눈금)
        for (let i = 1; i < 10; i++) {
          const [x, y] = posAt(i / 10);
          line(p, x + 6, y + 18, x + 16, y + 30, 4, HILL_TOP);
        }
        // 밋밋한 초록 면 대신: 아래로 갈수록 짙어지는 계단 그늘 + 풀포기·들꽃·돌 (판정과 무관한 무늬, 한 번만 그려 캐시)
        const surf = (x) => (x <= X1 ? Y0 + (x - X0) * SLOPE : Y1);
        for (const [y0, c] of [[Y1 + 110, '#9dc67b'], [Y1 + 210, '#90ba6f']]) {
          p.fillStyle = c;
          for (let y = y0; y < 640; y += 2) {
            const xs = Math.max(0, Math.ceil((X0 + (y - 22 - Y0) / SLOPE) / 2) * 2);
            const edge = y - y0 < 12; // 경계 6줄은 한 칸 건너 한 칸(도트 번짐)
            if (!edge) p.fillRect(xs, y, 360 - xs, 2);
            else for (let x = xs + (((y - y0) / 2) % 2) * 4; x < 360; x += 8) p.fillRect(x, y, 4, 2);
          }
        }
        for (let i = 0; i < 46; i++) {
          const x = (i * 73 + 11) % 352;
          const y = surf(x) + 34 + ((i * 47) % 250);
          if (y > 628) continue;
          pxMap(p, [TUFT, TUFT_L, TUFT, FLOWER_W, TUFT, STONE, TUFT_L, FLOWER_P][i % 8], TURF_PAL, x, y);
        }
        for (let x = 4; x < 360; x += 22) pxMap(p, BLADES, TURF_PAL, x, surf(x + 6) - 7);
      }, { cache: hillPic ? `bike-hill-pic-${toneColor(HILL)}` : 'bike-hill', box: { x: 0, y: Math.min(yL, Y1) - 6, w: 360, h: 640 - Math.min(yL, Y1) + 6 } });
      // 깃발
      const wave = Math.sin(t / 120) * 6;
      if (!drawPic(g, 'bike/flag', X1 + 58, Y1 + 4, FLAG_W, FLAG_H, { anchor: 'bottom', rot: won ? Math.sin(t / 90) * 0.08 : 0 })) {
        line(g, X1 + 50, Y1, X1 + 50, Y1 - 120, 5);
        poly(g, [[X1 + 50, Y1 - 120], [X1 + 84, Y1 - 104 + wave], [X1 + 50, Y1 - 88]], won ? PAL.yellow : PAL.red, 4);
      }
      if (won) pxIcon(g, 'star', X1 + 64, Y1 - 104, 2);

      // 자전거 + 콩
      const [bx, by] = posAt(p);
      // 도착하면 앞바퀴는 꼭대기 평지, 뒷바퀴는 경사면에 걸친 자세로 멈춘다 (화면 안에 다 들어오게)
      const BS = 1.6; // 자전거+콩 묶음 크기
      const RS = 0.74; // 묶음 안에서 콩 크기(실제 ≈ 0.62 × 1.6 ≈ 1.0) — 안장~손잡이 간격에 짧은 팔이 닿는 크기
      // 한 흐름으로(그리기 전용, 늘 손잡이를 쥔 grab 그대로): 탭마다 엉덩이를 들며 앞으로 숙였다 내려앉고(뒷바퀴 먼지) → 밀릴 땐 더 엎드려 버티고
      // → 꼭대기에 닿으면 자전거가 통 튀어 오르며 수평으로 눕고(220ms) 착지 출렁·먼지 → 자전거째 폴짝폴짝. 못 오르면 손잡이에 축 엎어진다.
      const td = t - lastTap;
      const pk = !game.done && td >= 0 && td < 180 ? 1 - easeOut(td / 180) : 0; // 밟는 힘 1 → 0
      const wd = won ? t - topAt : -1;
      const ld = lost ? Math.max(0, t - (end - 20)) : -1;
      const level = won ? easeOut(span(wd, 0, 220)) : 0;
      const joy = joyHop(won ? wd - 420 : -1, 10);
      const angle = ANG * (1 - level / 2);
      let gx = bx;
      let gy = by;
      if (won) {
        const fa = ANG / 2;
        const fdx = 30 * BS * Math.cos(fa);
        const fdy = 30 * BS * Math.sin(fa);
        const ty = Y1 - fdy; // 앞바퀴 접점 = 평지
        const tx = X1 - (ty - fdy - Y1) / -SLOPE + fdx; // 뒷바퀴 접점 = 경사면
        gx = bx + (tx - bx) * level;
        gy = by + (ty - by) * level - hopArc(wd, 260, 10) - joy.up;
      }
      const pedal = p * 60; // 바퀴·페달 회전 = 이동 거리
      const pulse = !game.done && t - lastTap < 70;
      // 바퀴 접점(화면 좌표) — 먼지 자리
      const rear = [gx - 30 * BS * Math.cos(angle), gy - 30 * BS * Math.sin(angle)];
      const front = [gx + 30 * BS * Math.cos(angle), gy + 30 * BS * Math.sin(angle)];
      if (!game.done) {
        dustPuff(g, rear[0] - 4, rear[1], td, { n: 2, dur: 240, spread: 18, rise: 10, size: 3, dir: -1 });
        if (v < 0) dustPuff(g, front[0], front[1], t % 260, { n: 2, dur: 260, spread: 16, rise: 8, size: 2, dir: 1 });
      }
      if (wd >= 260) for (const w of [rear, front]) dustPuff(g, w[0], w[1], wd - 260, { n: 3, spread: 22, size: 3 });
      if (joy.land >= 0) for (const w of [rear, front]) dustPuff(g, w[0], w[1], joy.land, { n: 2, spread: 14, size: 2, dur: 160 });
      g.save();
      g.translate(gx, gy);
      g.rotate(angle);
      g.scale(BS, BS);
      const R = 22;
      const wheel = (wx) => {
        circle(g, wx, -R, R, 'rgba(255,255,255,0.35)', 5);
        for (let k = 0; k < 3; k++) {
          const a = pedal + (k * Math.PI) / 3;
          line(g, wx - Math.cos(a) * (R - 3), -R - Math.sin(a) * (R - 3), wx + Math.cos(a) * (R - 3), -R + Math.sin(a) * (R - 3), 2);
        }
        circle(g, wx, -R, 4, INK, 0);
      };
      const bikePic = pic('bike/scooter');
      // 자전거 그림 기준점(자전거 좌표, 바퀴 접점 = 0). 그림 256×176 → 100×69: 안장 윗면 y −57(x −25..−5), 손잡이 고무 y −65(x 7..16), 페달 축
      const SEAT_Y = bikePic ? -12.6 : -53; // 엉덩이가 얹히는 높이(안장 윗면 −57 에서 3px 폭 눌러 앉는다 — 안장은 엉덩이 앞에 다시 그려 보이게 한다)
      const SEAT_X = bikePic ? [-13, -2] : [-18, -8]; // 안장 위에서 엉덩이가 놓일 수 있는 범위(뒤..앞)
      const BAR_Y = bikePic ? -39.2 : -66;
      const BAR_X = bikePic ? [15, 21.5] : [20, 30]; // 손잡이 고무에서 쥘 수 있는 범위(뒤..앞)
      const CRANK = { x: -4, y: -R };
      const pa = pedal * 1.6;
      // 콩: 안장 "위에" 털썩 앉는다 — 자전거를 먼저 그리고 그 위에 캐릭터(엉덩이가 안장을 누르고 짧은 다리는 안장 앞으로 달랑).
      //   예전엔 캐릭터를 자전거 뒤에 그리고 발바닥을 안장 아래 뒷바퀴 쪽에 뒀다 → 회장 "토끼가 안장 옆에 있다".
      //   캐릭터마다 잰 엉덩이 점(SEAT)을 안장 위에, 쥔 점(handOf)을 손잡이 고무 위에 정확히 맞춘다: 팔 길이에 따라 안장 앞뒤·손잡이 앞뒤로 조금씩 옮기고,
      //   남는 차이는 몸을 앞으로 숙이는 각도로 푼다(팔을 늘이지 않는다). 몸은 자전거와 한 덩어리로 비탈만큼 기운다.
      // 밟는 순간엔 손잡이를 쥔 채 엉덩이가 살짝 들린다(힘주는 들썩임).
      const ropt = { color: PAL.me, mood: won ? 'happy' : lost ? 'sad' : 'focus', look: 1, squash: -0.06 * pk + (!game.done && td >= 180 ? wobble(td - 180, 200, 0.06) : 0) + (won ? wobble(wd - 260, 260, 0.14) : 0) + joy.squash + (lost ? 0.06 * span(ld, 0, 400) : 0), pose: game.done ? heldFace(won) : 'grab' };
      const hand = handOf(0, 0, RS, ropt); // 발바닥 기준 쥔 점
      let sy, lean, fx0, fy0;
      let grip = null; // 킥보드: 손잡이가 놓일 자리(쥔 점) — 기둥을 거기까지 그린다
      if (bikePic) {
        // 킥보드: 두 발로 발판 위에 "똑바로" 선다. 발판은 비탈만큼 기울지만 몸은 그 기울기의 대부분을 되세워(UP) 뒤로 넘어가 보이지 않게 하고,
        //   손잡이는 선 자세의 쥔 점에 맞춰 올린다(기둥 길이를 코드가 정한다 — 팔을 늘이거나 몸을 숙여 맞추지 않는다).
        const UP = 0.5;
        lean = -angle * UP + 0.07 * pk + (lost ? 0.16 * span(ld, 0, 400) : 0); // 밀 때 살짝 앞으로, 못 오르면 손잡이에 축
        sy = SEAT_Y - 1.5 * pk;
        const cl = Math.cos(lean), sl = Math.sin(lean);
        const hx = hand.x * cl - hand.y * sl, hy = hand.x * sl + hand.y * cl;
        fx0 = Math.max(-19, Math.min(2, 16 - hx)); // 발판 위(−21..11) 안에서, 쥔 점이 기둥 바로 뒤에 오게
        fy0 = sy;
        grip = { x: fx0 + hx, y: fy0 + hy };
      } else {
        const seatPx = SEAT[charIdOf(PAL.me)] ?? SEAT_ANY;
        const kk = (108 * RS) / 180; // 캐릭터 그림 1px → 자전거 좌표
        const seat = { x: (seatPx[0] - 128) * kk * (1 + ropt.squash), y: (seatPx[1] - 252) * kk * (1 - ropt.squash) };
        const vx = hand.x - seat.x, vy = hand.y - seat.y; // 엉덩이 → 쥔 점
        sy = SEAT_Y - 3 * pk - (!game.done ? Math.max(0, Math.sin(pa)) * 0.8 : 0); // 밟을 때 들썩
        const dyb = BAR_Y - sy;
        const need = Math.sqrt(Math.max(0, vx * vx + vy * vy - dyb * dyb));
        const dMin = BAR_X[0] - SEAT_X[1], dMax = BAR_X[1] - SEAT_X[0];
        const u = Math.max(0, Math.min(1, (need - dMin) / (dMax - dMin)));
        const sx = SEAT_X[1] - u * (SEAT_X[1] - SEAT_X[0]);
        const bx2 = BAR_X[0] + u * (BAR_X[1] - BAR_X[0]);
        lean = Math.atan2(dyb, bx2 - sx) - Math.atan2(vy, vx) + (lost ? 0.05 * span(ld, 0, 400) : 0);
        const cl = Math.cos(lean), sl = Math.sin(lean);
        fx0 = bx2 - (hand.x * cl - hand.y * sl);
        fy0 = BAR_Y - (hand.x * sl + hand.y * cl);
      }
      const bikeBox = { x: gx - 130, y: gy - 150, w: 260, h: 180 };
      if (bikePic) {
        // 그림 자전거 + 돌아가는 바퀴살(가는 선)
        drawPic(g, 'bike/scooter', 0, 1, 100, 56.25, { anchor: 'bottom' });
        pixelLayer(g, (q) => {
          for (const [wx, wr, sl] of [[-30, 11, 5], [30, 14, 7]]) { // 킥보드: 작은 뒷바퀴 · 조금 큰 앞바퀴
            for (let k = 0; k < 2; k++) {
              const a = pedal * 2 + (k * Math.PI) / 2;
              line(q, wx - Math.cos(a) * sl, -wr - Math.sin(a) * sl, wx + Math.cos(a) * sl, -wr + Math.sin(a) * sl, 2, '#5a3c46');
            }
          }
        }, { box: bikeBox, alpha: 0.7 });
        // 기둥 위쪽(쇠 대): 그림의 기둥 끝(27.5, −25)에서 손잡이까지
        pixelLayer(g, (q) => {
          line(q, 27.5, -25, grip.x + 6.3, grip.y, 4.6, '#4d4660');
          line(q, 27.5, -25, grip.x + 6.3, grip.y, 3.2, '#cfcadb');
        }, { box: bikeBox });
      } else {
        wheel(-30);
        wheel(30);
        // 프레임
        line(g, -30, -R, -4, -R, 6, PAL.red);
        line(g, -4, -R, -14, -52, 6, PAL.red);
        line(g, -14, -52, 22, -52, 6, PAL.red);
        line(g, 22, -52, 30, -R, 6, PAL.red);
        line(g, 22, -52, -4, -R, 6, PAL.red);
        line(g, 22, -52, 24, -64, 5);
        line(g, 18, -66, 32, -66, 5);
      }
      g.save();
      g.translate(fx0, fy0);
      g.rotate(lean);
      bean(g, 0, 0, RS, ropt);
      g.restore();
      // 안장과 손잡이 고무를 몸 위에 다시 그리고(그림의 그 조각만), 그 위에 쥔 앞발 → 엉덩이는 안장에 폭 얹히고 짧은 다리가 안장 아래로 달랑, 손잡이는 주먹을 지나간다
      if (bikePic) {
        drawPic(g, 'bike/scooter-handle', grip.x + 2.46, grip.y + 0.7, 15.625, 7.8125); // 손잡이 고무가 쥔 점에 온다 → 그 위에 앞발
      }
      g.save();
      g.translate(fx0, fy0);
      g.rotate(lean);
      gripPaw(g, 0, 0, RS, ropt);
      g.restore();
      // 페달(도는 축 + 발판)
      const px = CRANK.x + Math.cos(pa) * 10;
      const py = CRANK.y + Math.sin(pa) * 10;
      if (!bikePic) pixelLayer(g, (q) => { // 킥보드에는 페달이 없다(그림이 없을 때의 옛 자전거만)
        line(q, CRANK.x, CRANK.y, px, py, 4);
        box(q, px - 7, py - 3, 14, 6, 3, PAL.dark, 2);
      }, { box: bikeBox });
      g.restore();
      if (joy.beat >= 0) sparkles(g, gx, gy - 96, wd - 420, { n: 4, r: 44 });

      // 땀 / 속도선
      if (!game.done && v > 0) {
        const n = Math.min(4, Math.floor(v * 5000));
        for (let i = 0; i < n; i++) pxLine(g, bx - 88 - i * 6, by - 30 + i * 12 + 10, bx - 112 - i * 6, by - 20 + i * 12 + 18, PAL.white, 1);
      }
      if (lost || (!game.done && v < 0)) {
        const sweat = { k: INK, a: PAL.water, H: '#ffffff' };
        pxMap(g, SWEAT, sweat, bx - 22, by - 150);
        pxMap(g, SWEAT, sweat, bx - 4, by - 134);
      }

      // 위: 진행 게이지 (몇 m 남았나)
      pxGauge(g, 30, 83, 300, 48, p, { color: won ? 'mint' : 'peach' });
      label(g, won ? '도착!' : `${Math.ceil((1 - p) * 100)}m`, 180, 107, 24, PAL.white);

      if (won) {
        burstLabel(g, '꼭대기!', 90, 186 + Math.round(Math.sin(t / 80) * 4), { size: 28, minSize: 22, spikes: 12, minR: 48, maxR: 66 }); // 타는 캐릭터 귀·모자에 닿지 않게 작게, 왼쪽 위로
      } else if (lost) {
        label(g, '헉헉…', 110, 160, 36, PAL.white);
      } else if (v < 0) {
        label(g, '밀린다!', 120, 220, 36, PAL.red);
      } else {
        label(g, '연타!', 110, 160 + (pulse ? -4 : 0), 32, PAL.yellow);
      }
    };
    return game;
  },
};
