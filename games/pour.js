import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pixelLayer, poly, pxDisc, pxFrame, pxOval, shadow, star, toneColor, burstLabel, scene, HELD_POSES, HELD_MS, doneClock, heldFace, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeOut, easeIn, easeBack } from './art.js';

// 꾹 누르면 주전자가 기울어 컵에 주스를 따른다. 떼면 멈추지만 물줄기는 조금 더 흘러내린다.
// 한 번만 따를 수 있다(처음 뗀 순간 끝). 최종 높이가 초록 띠 안이면 성공, 가운데에 가까울수록 고득점.
const JUICE = '#ffb02e';
const JUICE_DARK = '#f08a1c';
const GX = 250; // 컵 중심 x
const RIM = 340; // 컵 입구 y
const BOT = 500; // 컵 바닥(바깥) y
const IN_TOP = RIM + 6;
const IN_BOT = BOT - 14;
const SPOUT = [62, -58]; // 주전자 좌표계의 주둥이 (몸통 중심 기준)
const HANDLE = [-58, -10]; // 주전자 좌표계의 손잡이 = 캐릭터 손이 쥐는 곳 (회전 중심)
const MAX_TILT = 1.12;
// 연출: 캐릭터가 식탁 위 책 더미에 올라서서 주전자 손잡이를 쥐고 기울인다.
const ME_X = 72;
const ME_S = 1.3;
const BOOKS_TOP = 345; // 책 더미 윗면 = 캐릭터 발
const JUG_S = 0.62; // 주전자 크기
const GLASS_HW = 65; // 생성 유리 그림의 반폭 (art/raw/pour/bake.py 가 찍어 준 값)
const TILT_VIS = 0.76; // 그림상 기울기 비율 (손잡이 중심으로 돌려도 주둥이가 컵 위에 오도록)

export default {
  id: 'pour',
  name: '물 따르기',
  verb: '따라라!',
  hint: '꾹 따르고 띠에서 떼기',
  input: 'hold', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'kettle', 'plant', 'glass'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `오차 ${(-score * 100).toFixed(1)}%`,
  create({ rng, speed, fx }) {
    const center = 0.45 + rng() * 0.33;
    const half = 0.06;
    const rate = speed / 1700; // 1ms당 차오르는 양 (컵 가득 = 1)
    const tiltT = 220 / speed; // 기울이는 데 걸리는 시간 (그동안은 안 나옴)
    const lag = 260 / speed; // 떼고 나서 물줄기가 끊길 때까지
    const back = 220 / speed;
    let pressAt = null;
    let releaseAt = null;
    let spillAt = null;
    let endAt = null;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    const flowStart = () => pressAt + tiltT;
    // 시각 t의 컵 높이 (닫힌 식 → 프레임 간격과 무관하게 같은 결과)
    function levelAt(t) {
      if (pressAt === null || t <= flowStart()) return 0;
      const s = flowStart();
      if (releaseAt === null || t <= releaseAt) return rate * (t - s);
      if (releaseAt <= s) return 0;
      const u = Math.min(t - releaseAt, lag);
      return rate * (releaseAt - s) + rate * (u - (u * u) / (2 * lag));
    }
    function flowAt(t) {
      if (pressAt === null || t < flowStart()) return 0;
      if (releaseAt === null || t <= releaseAt) return 1;
      if (releaseAt <= flowStart()) return 0;
      return Math.max(0, 1 - (t - releaseAt) / lag);
    }
    function tiltAt(t) {
      if (pressAt === null) return 0;
      if (releaseAt === null || t <= releaseAt) return MAX_TILT * Math.min(1, (t - pressAt) / tiltT);
      const a0 = MAX_TILT * Math.min(1, (releaseAt - pressAt) / tiltT);
      return a0 * Math.max(0, 1 - (t - releaseAt) / back);
    }
    const frozen = (t) => (endAt !== null ? Math.min(t, endAt) : t);

    game.press = (t) => {
      if (game.done || pressAt !== null) return; // 한 번만
      pressAt = t;
      fx.sfx('tap');
    };
    game.release = (t) => {
      if (game.done || pressAt === null || releaseAt !== null) return;
      releaseAt = t;
      game.update(t);
    };
    game.update = (t) => {
      if (game.done || pressAt === null) return;
      if (t >= flowStart() && t - 10 < flowStart() && releaseAt === null) fx.sfx('pour');
      const lv = levelAt(t);
      if (lv >= 1) {
        spillAt = flowStart() + 1 / rate;
        endAt = t;
        fx.sfx('splash');
        fx.shake(8, 250);
        fx.burst(GX, RIM, JUICE, 22, 1.3);
        return game.finish(false, 0, '넘쳤다!');
      }
      if (releaseAt === null) return;
      const stopAt = releaseAt <= flowStart() ? releaseAt : releaseAt + lag;
      if (t < stopAt) return;
      endAt = t;
      const final = levelAt(t);
      const off = Math.abs(final - center);
      if (off <= half) {
        fx.sfx('ding');
        fx.burst(GX, yOf(final), PAL.yellow, 18);
        return game.finish(true, -off, off < 0.015 ? '딱 맞게!' : '알맞게!');
      }
      if (final < center) return game.finish(false, 0, final < 0.05 ? '한 방울도…' : '모자라!');
      fx.burst(GX, yOf(final), JUICE, 10);
      return game.finish(false, 0, '너무 많아!');
    };

    // 봇: 차오르는 주스를 눈으로 보다가, "늦게 끊긴다"는 감(오차 있음)을 반영해 조금 일찍 뗀다.
    game.bot = ({ gauss }) => {
      const pressT = Math.max(80, gauss(320, 90));
      const lagGuess = rate * (lag / 2) * Math.max(0.3, gauss(1, 0.3));
      const react = 260;
      const cue = center - lagGuess - rate * react;
      let relT = null;
      return (t) => {
        if (t < pressT) return false;
        if (relT === null && levelAt(t) >= cue) relT = t + Math.max(140, gauss(react, 65));
        return relT === null || t < relT;
      };
    };

    function yOf(lv) {
      return IN_BOT - Math.min(1, lv) * (IN_BOT - IN_TOP);
    }
    function halfWidthAt(y) {
      // 컵은 위가 조금 넓은 사다리꼴
      const u = (BOT - y) / (BOT - RIM);
      return 54 + u * 12;
    }

    // 식탁 위 책 더미 (발판)
    function drawBooks(g) {
      const books = [[PAL.red, 120, 44, 0], [PAL.blue, 108, 38, 6], [PAL.green, 114, 40, -4], [PAL.yellow, 100, 33, 3]];
      shadow(g, ME_X, BOT + 2, 66, 0.2);
      let y = BOT;
      for (const [c, w, h, dx] of books) {
        y -= h;
        const x = ME_X - w / 2 + dx;
        // 도트 책(계단 모서리 + 밝은 윗줄·그늘 아랫줄). 장면 빛(노을·밤)에 맞춘 색
        const f = pxFrame(g, x, y, w, h, { color: { face: toneColor(c), light: toneColor('#ffffff'), shade: toneColor(PAL.dark) } });
        g.fillStyle = toneColor(PAL.cream); // 책장 면
        g.fillRect(f.x + f.w - 14, f.y + 4, 10, f.h - 8);
        g.fillStyle = 'rgba(255,255,255,0.45)'; // 제목 띠
        g.fillRect(f.x + 8, Math.round((f.y + f.h / 2) / 2) * 2 - 1, f.w - 30, 2);
      }
    }

    game.draw = (g, t) => {
      const tt = frozen(t);
      // 생성 배경(벽지·창문·식탁). 식탁 윗면이 컵 바닥(BOT)에 오도록 살짝 올려 그린다.
      if (drawPic(g, 'pour/bg', 0, -12, 360, 652, { anchor: 'topleft' })) {
        drawPic(g, 'pour/plant', 330, BOT + 10, 40, 48, { anchor: 'bottom' });
      } else {
      // 벽 + 줄무늬 벽지
      g.fillStyle = '#fff1d6';
      g.fillRect(0, 0, 360, 640);
      for (let x = 0; x < 360; x += 36) {
        g.fillStyle = 'rgba(255,170,120,0.16)';
        g.fillRect(x, 0, 18, 500);
      }
      // 창문
      box(g, 236, 96, 104, 112, 12, '#bfe8ff');
      ellipse(g, 268, 128, 16, 10, PAL.white, 0);
      line(g, 288, 96, 288, 208, 4);
      line(g, 236, 152, 340, 152, 4);
      // 식탁 위 화분 (오른쪽 끝)
      box(g, 316, BOT - 34, 30, 34, 6, PAL.red);
      ellipse(g, 324, BOT - 44, 12, 16, PAL.green, 3, -0.4);
      ellipse(g, 340, BOT - 46, 11, 15, PAL.green, 3, 0.4);
      // 식탁
      box(g, -10, BOT, 380, 160, 0, PAL.wood);
      box(g, -10, BOT, 380, 18, 0, PAL.woodDark);
      for (let x = 20; x < 360; x += 80) line(g, x, BOT + 40, x + 40, BOT + 40, 3, 'rgba(120,60,20,0.25)');
      }

      // 장면 맞춤: 식탁 위의 것(책 더미·나·컵·주전자·주스)을 한 덩어리로 이 배경의 식탁 윗면에 올린다(그리기 전용 — 컵과 눈금·주스가 같이 움직여 판정과 무관)
      g.save();
      g.translate(0, scene.dy('table'));
      const lv = levelAt(tt);
      const flow = game.done && endAt !== null && t > endAt ? 0 : flowAt(tt);
      const tilt = tiltAt(t);
      const spilled = spillAt !== null;

      // 넘친 웅덩이
      if (spilled) {
        const k = Math.min(1, (t - spillAt) / 500 + 0.3);
        pxOval(g, GX, BOT + 12, 70 + 70 * k, 12 + 10 * k, JUICE);
      }

      // 컵 뒤쪽 그림자
      shadow(g, GX, BOT + 4, 80, 0.22);
      // 주스
      const ly = yOf(lv);
      const CUP = { x: GX - 100, y: RIM - 30, w: 200, h: BOT - RIM + 50 };
      if (lv > 0.002) pixelLayer(g, (g) => {
        const hw = halfWidthAt(ly) - 6;
        const bw = halfWidthAt(IN_BOT) - 6;
        const wob = flow > 0 ? Math.sin(t / 50) * 3 : endAt !== null ? wobble(t - endAt, 520, 0.14, 2) * 30 : 0; // 따르는 동안 찰랑 → 멈추면 출렁이다 잔잔해진다
        poly(g, [[GX - hw, ly - wob], [GX + hw, ly + wob], [GX + bw, IN_BOT], [GX - bw, IN_BOT]], JUICE, 0);
        ellipse(g, GX, ly, hw, 6, '#ffd36b', 0);
        // 거품
        for (let i = 0; i < 4; i++) {
          const by = IN_BOT - 10 - ((t / 6 + i * 37) % Math.max(1, IN_BOT - ly - 14));
          circle(g, GX - 30 + i * 19 + Math.sin(t / 200 + i) * 3, by, 3, 'rgba(255,255,255,0.6)', 0);
        }
      }, { box: CUP });
      // 목표 띠 (컵 위에 반투명 초록 + 오른쪽 괄호)
      const yHi = yOf(center + half);
      const yLo = yOf(center - half);
      const win = game.done && game.result.success;
      g.fillStyle = win ? 'rgba(80,220,120,0.45)' : 'rgba(80,220,120,0.28)';
      g.fillRect(GX - halfWidthAt(yHi) + 6, yHi, (halfWidthAt(yHi) - 6) * 2, yLo - yHi);
      // 컵 유리
      const gl = [[GX - 66, RIM], [GX + 66, RIM], [GX + 54, BOT], [GX - 54, BOT]];
      // 생성 유리(비치는 유리면·반짝임·두꺼운 바닥): art/raw/pour/bake.py 가 이 사다리꼴(gl) 안쪽에 줄 단위로 맞춰 구웠다
      // → 상자 = GX±GLASS_HW, RIM .. BOT. 외곽선·입구 타원은 아래에서 판정 기하 그대로 긋는다.
      const glassPic = drawPic(g, 'pour/glass', GX - GLASS_HW, RIM, GLASS_HW * 2, BOT - RIM, { anchor: 'topleft' });
      if (!glassPic) {
      pixelLayer(g, (p) => poly(p, gl, toneColor('#dff4ff'), 0), { box: CUP, alpha: 0.22, cache: `pour-glass-${toneColor("#dff4ff")}` });
      pixelLayer(g, (p) => ellipse(p, GX, RIM, 66, 8, '#ffffff', 0), { box: CUP, alpha: 0.35, cache: "pour-rim" });
      }
      // 컵 테두리·눈금·괄호(정확한 기하는 그대로, 도트로)
      const bx = GX + 80;
      pixelLayer(g, (g) => {
      g.setLineDash?.([8, 7]);
      line(g, GX - 66, yHi, GX + 66, yHi, 3, '#1f9a55');
      line(g, GX - 66, yLo, GX + 66, yLo, 3, '#1f9a55');
      g.setLineDash?.([]);
      poly(g, gl, null, 5);
      if (!glassPic) line(g, GX - 48, RIM + 22, GX - 40, BOT - 30, 6, 'rgba(255,255,255,0.75)');
      ellipse(g, GX, RIM, 66, 8, null, 4);
      // 괄호 + 표시
      line(g, bx, yHi, bx + 10, yHi, 5, '#1f9a55');
      line(g, bx + 10, yHi, bx + 10, yLo, 5, '#1f9a55');
      line(g, bx, yLo, bx + 10, yLo, 5, '#1f9a55');
      poly(g, [[bx - 4, (yHi + yLo) / 2], [bx + 8, (yHi + yLo) / 2 - 8], [bx + 8, (yHi + yLo) / 2 + 8]], PAL.green, 3);
      }, { box: { x: GX - 76, y: RIM - 20, w: 176, h: BOT - RIM + 40 } });
      label(g, '여기!', bx + 6, yHi - 16, 16, PAL.green);

      // 넘침 (컵 벽을 타고 흐름)
      if (spilled) {
        const k = Math.min(1, (t - spillAt) / 350 + 0.2);
        pixelLayer(g, (g) => {
          ellipse(g, GX, RIM - 2, 70, 9, JUICE, 3);
          box(g, GX - 72, RIM, 12, (BOT - RIM) * k, 6, JUICE, 3);
          box(g, GX + 58, RIM, 12, (BOT - RIM) * k * 0.8, 6, JUICE, 3);
          burst(g, GX - 40, RIM - 18, 16, JUICE, 7);
          burst(g, GX + 46, RIM - 14, 13, JUICE, 7);
        }, { box: { x: GX - 80, y: RIM - 36, w: 160, h: BOT - RIM + 40 } });
      }

      // 주전자 + 물줄기
      // 책 더미 + 나 (주전자보다 먼저 그려서 주전자가 손 앞에 오게)
      drawBooks(g);
      const down = game.done && (spilled || react(t) >= HELD_MS); // 결과 직후엔 주전자를 쥔 채 웃음·울상, 그 뒤(넘쳤으면 바로) 책 위에 내려놓고 앞모습
      const mood = game.done ? (game.result.success ? 'happy' : spilled ? 'ouch' : 'sad') : flow > 0 ? 'focus' : pressAt !== null ? 'surprised' : 'focus';
      // 몸짓(팔은 짧은 grab 그대로): 누르면 살짝 웅크렸다 주전자와 함께 앞으로 숙이고, 떼면 살짝 넘치며 돌아온다. 성공하면 주전자를 쥔 채 폴짝.
      const rd = react(t);
      const k0 = pressAt === null ? 0 : easeOut((t - pressAt) / tiltT);
      const kb = releaseAt === null ? 0 : easeBack(span(t - releaseAt, 0, back + 80));
      const leanK = k0 * (1 - kb);
      const won = game.done && game.result.success;
      const joy = joyHop(won && !down ? rd - 120 : -1, 11);
      const startle = spilled ? hopArc(t - endAt, 240, 12) : 0; // 넘치면 깜짝 폴짝
      const bob = pressAt === null ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0;
      const flinch = game.done && !won ? wobble(spilled ? t - endAt - 240 : rd, 320, 0.15) : 0;
      // 실패 흐름(그리기 전용, 주전자를 쥔 0.9초): 모자람 = 들여다보며 주전자를 탈탈 → 마지막 한 방울 똑 → 어깨가 축, 주전자도 축.
      //   너무 많음 = 깜짝 젖히며 주전자를 번쩍 세웠다가 → 축.
      const missed = game.done && !won && !spilled && !down;
      const short = missed && lv < center;
      const peekK = short ? span(rd, 60, 180) * (1 - span(rd, 520, 640)) : 0; // 탈탈 터는 동안
      const yankK = missed && !short ? easeOut(span(rd, 0, 110)) * (1 - span(rd, 420, 640)) : 0; // 번쩍 세움
      const slumpK = missed ? easeOut(span(rd, 620, 800)) : 0; // 축 처짐
      const failLean = 0.1 * peekK - 0.1 * yankK;
      const failSquash = 0.08 * slumpK - 0.05 * yankK;
      const dip = pressAt !== null && t - pressAt < 90 ? 0.1 * Math.sin(((t - pressAt) / 90) * Math.PI) : 0;
      const meOpts = { color: PAL.me, mood, look: 1, squash: bob + dip + 0.04 * leanK + joy.squash + flinch + failSquash, lean: down ? 0 : 0.13 * leanK + failLean, pose: down ? undefined : game.done ? heldFace(game.result.success) : 'grab' };
      const FEET = BOOKS_TOP - joy.up - startle;
      if (joy.land >= 0) dustPuff(g, ME_X, BOOKS_TOP, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, ME_X, FEET, ME_S, meOpts);

      // 주전자 손잡이(HANDLE) = 쥔 앞발(handOf, 캐릭터 그림마다 잰 자리). 끝나면 앞모습이라 주전자는 책 위에 내려놓는다.
      const hand = handOf(ME_X, FEET, ME_S, meOpts);
      const px = hand.x;
      const py = down ? BOOKS_TOP - (46 - HANDLE[1]) * JUG_S : hand.y;
      const vt = tilt * TILT_VIS * (spilled ? 1 - easeOut(span(t - endAt, 60, 320)) : 1) + (joy.beat >= 0 ? (Math.floor((rd - 120) / 130) % 2 ? -0.12 : 0.04) : 0) // 기쁨 폴짝: 주전자를 까딱까딱
        + peekK * (0.62 + (Math.floor(rd / 70) % 2 ? 0.1 : 0)) - 0.22 * yankK + 0.24 * slumpK; // 탈탈 · 번쩍 · 축
      const ca = Math.cos(vt);
      const sa = Math.sin(vt);
      const ox = (SPOUT[0] - HANDLE[0]) * JUG_S;
      const oy = (SPOUT[1] - HANDLE[1]) * JUG_S;
      const sx = px + ox * ca - oy * sa;
      const sy = py + ox * sa + oy * ca;
      if (flow > 0) {
        const w = 4 + flow * 12;
        const endY = Math.min(ly, RIM + 40) > ly ? ly : ly;
        pixelLayer(g, (g) => {
        g.beginPath();
        g.moveTo(sx, sy);
        g.quadraticCurveTo(sx + 26, sy + 10, GX - 20, endY);
        g.lineWidth = w + 6;
        g.strokeStyle = INK;
        g.lineCap = 'round';
        g.stroke();
        g.lineWidth = w;
        g.strokeStyle = JUICE;
        g.stroke();
        circle(g, GX - 20 + Math.sin(t / 40) * 6, endY - 4, 5 + flow * 3, '#ffe39a', 0);
        // 떨어지는 자리에서 튀는 방울(좌우로 번갈아)
        for (let i = 0; i < 3; i++) {
          const u = ((t / 220 + i / 3) % 1);
          circle(g, GX - 20 + (i - 1) * 16 * u * 1.4 + (i - 1) * 4, endY - 6 - Math.sin(u * Math.PI) * 14 * flow, 3 * (1 - u) + 1, '#ffd36b', 0);
        }
        }, { box: { x: Math.min(sx, GX - 40) - 20, y: Math.min(sy, endY) - 20, w: Math.abs(GX - sx) + 80, h: Math.abs(endY - sy) + 40 } });
      }
      // 마지막 한 방울: 주둥이 끝에 맺혔다가 똑 떨어져 주스에 작은 물결
      if (short && rd >= 200 && rd < 760) {
        const fall = easeIn(span(rd, 330, 560));
        const dy0 = sy + 6;
        const dyy = dy0 + (ly - dy0) * fall;
        pixelLayer(g, (p) => {
          if (rd < 560) { circle(p, sx + 2, dyy, rd < 330 ? 3 + 2 * span(rd, 200, 330) : 5, JUICE, 3); }
          else { const u = span(rd, 560, 760); ellipse(p, sx + 2, ly, 6 + 16 * u, 2 + 3 * u, null, 3); circle(p, sx - 8 - 8 * u, ly - 10 * Math.sin(u * Math.PI), 2.5, '#ffd36b', 2); circle(p, sx + 12 + 8 * u, ly - 8 * Math.sin(u * Math.PI), 2.5, '#ffd36b', 2); }
        }, { box: { x: sx - 40, y: Math.min(sy, ly) - 20, w: 90, h: Math.abs(ly - sy) + 50 } });
      }
      g.save();
      g.translate(px, py);
      g.rotate(vt);
      g.scale(JUG_S, JUG_S);
      g.translate(-HANDLE[0], -HANDLE[1]);
      // 생성 주전자 그림: 오른쪽 위 끝 = 주둥이(SPOUT) 근처에 맞춘다.
      if (drawPic(g, 'pour/kettle', 66 - 134, -64, 134, 138, { anchor: 'topleft' })) {
        g.restore();
      } else {
      // 손잡이
      g.beginPath();
      g.arc(-58, -10, 26, Math.PI * 0.5, Math.PI * 1.5);
      g.lineWidth = 14;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 7;
      g.strokeStyle = '#e8f4ff';
      g.stroke();
      // 몸통
      poly(g, [[-48, -50], [44, -50], [66, -62], [56, -40], [50, 46], [-52, 46]], '#e8f4ff', 5);
      // 안의 주스
      const inside = Math.max(0.15, 0.85 - lv * 0.7);
      g.save();
      g.beginPath();
      g.rect(-48, 46 - 92 * inside, 100, 92 * inside);
      g.clip();
      poly(g, [[-44, -46], [44, -46], [48, 42], [-48, 42]], JUICE, 0);
      g.restore();
      poly(g, [[-48, -50], [44, -50], [66, -62], [56, -40], [50, 46], [-52, 46]], null, 5);
      line(g, -36, -36, -36, 30, 6, 'rgba(255,255,255,0.7)');
      g.restore();
      }

      // 쥔 앞발을 주전자 손잡이 위에 (몸 → 주전자 → 앞발)
      if (!down) gripPaw(g, ME_X, FEET, ME_S, meOpts);

      if (game.done && endAt !== null) {
        if (game.result.success) {
          const k = Math.min(1, (t - endAt) / 250);
          burstLabel(g, '딱!', GX, RIM - 52, { r: 62, size: 30, minSize: 24, spikes: 10, pop: t - endAt }); // 몽글 팡이 통 튀어나온다
          sparkles(g, GX, yOf(lv) + 10, t - endAt - 140, { n: 4, r: 56 });
          pixelLayer(g, (g) => {
            star(g, GX - 84, RIM + 10, 10 * k + 2);
            star(g, GX + 92, RIM - 30, 8 * k + 2);
            star(g, GX - 70, RIM - 60, 7 * k + 2);
          }, { box: { x: GX - 100, y: RIM - 100, w: 210, h: 126 } });
        } else if (!spilled) {
          label(g, lv < center ? '모자라…' : '너무 많아…', GX, RIM - 104, 30, PAL.white); // 주전자 위로(주전자를 덮지 않게)
        } else {
          label(g, '넘쳤다!', GX, RIM - 60, 36, PAL.white);
        }
      }
      g.restore();
    };
    return game;
  },
};
