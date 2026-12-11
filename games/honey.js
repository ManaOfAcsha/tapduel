import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, clouds, drawPic, ellipse, ground, gripPaw, handOf, label, line, pixelLayer, poly, pxFrame, pxGauge, pxMap, pxOval, sky, star, burstLabel, HELD_POSES, HELD_MS, doneClock, heldFace, dustPuff, chips, sparkles, joyHop, hop as hopArc, wobble, hitStop } from './art.js';

// 꿀 모으기: 탭할 때마다 벌집에서 꿀 한 숟가락(양은 매번 다름). 벌집 위에서 졸던 벌은 퍼 갈수록 깬다.
// 몇 숟가락째에 화낼지는 숨겨져 있다(5~10번째, 같은 seed면 두 사람이 같다). 벌이 떠오르는 높이가 단서지만
// 매번 조금씩 흔들려서 확실하지 않다 → 욕심 vs 안전. 4숟가락 이상 모은 뒤 손을 멈추면(잠깐 쉬면) 그만큼 저장.
// 화낼 차례에 퍼면 쏘여서 실패. 점수 = 모은 꿀(g). 퍼거나 끝날 때마다 sendLive → 상대가 몇 숟가락째인지 보인다.

const GOAL = 4;
const FEET = 566;
const S = 1.3;
const ME_X = 84;
const JAR = { x: 166, y: 568 }; // 병 바닥
const STUMP = { x: 266, top: 468 }; // 그루터기 윗면 (벌집이 놓인 곳)
// 그루터기 도트: 윗면 나이테(44×9칸) · 뿌리 · 옹이 · 이끼 · 버섯
const STUMP_PAL = { k: INK, L: '#e2ae7a', r: '#c98d5a', b: '#8b5a34', l: '#a9713f', d: '#6b3f1d', g: '#7fbf63', G: '#4d8a45', w: '#fff6e3', R: '#e8636f', W: '#ffffff' };
const STUMP_TOP = [
  '..........kkkkkkkkkkkkkkkkkkkkkkkk..........',
  '.....kkkkkLLLLLLLLLLLLLLLLLLLLLLLLkkkkk.....',
  '..kkkLLLLLLLLLLLrrrrrrrrrrrrLLLLLLLLLLLkkk..',
  '.kLLLLLLLLrrrrrrLLLLLLLLLLLLrrrrrrLLLLLLLLk.',
  'kLLLLLLLrrLLLLLLLLrrrrrrrrLLLLLLLLrrLLLLLLLk',
  '.kLLLLLLLLrrrrrrLLLLLLLLLLLLrrrrrrLLLLLLLLk.',
  '..kkkLLLLLLLLLLLrrrrrrrrrrrrLLLLLLLLLLLkkk..',
  '.....kkkkkLLLLLLLLLLLLLLLLLLLLLLLLkkkkk.....',
  '..........kkkkkkkkkkkkkkkkkkkkkkkk..........',
];
const ROOT_L = ['....kk', '...kll', '..klll', '.kllbb', 'kllbbb', 'klbbbb', 'kkkkkk'];
const ROOT_R = ['kk....', 'ddk...', 'dddk..', 'ddddk.', 'dddddk', 'dddddk', 'kkkkkk'];
const KNOT = ['.dddd.', 'dlllld', 'dlddld', 'dlllld', '.dddd.'];
const MOSS = ['..g...g...g.', '.gGg.gGg.gGg', 'gGGGgGGGgGGG'];
const SHROOM = ['..kkk..', '.kRWRk.', 'kRRRRWk', 'kkkkkkk', '..kwk..', '..kwk..', '..kkk..'];
// 꿀방울(9×10칸) · 숟가락에서 떨어지는 작은 방울(5×6칸)
const DROP = ['....k....', '...kak...', '...kak...', '..kaaak..', '.kaHaaak.', '.kHaaaak.', 'kaHaaaaSk', 'kaaaaaaSk', '.kaaaSSk.', '..kkkkk..'];
const DROP_ON = { k: INK, a: '#f5a623', H: '#ffe08a', S: '#d9821a' };
const DROP_GOAL = { k: '#b98a4a', a: '#ffe2a8', H: '#fff6e3', S: '#f3cf8a' };
const DROP_OFF = { k: '#d9b98f', a: '#fff6e3', H: '#ffffff', S: '#f1dcb9' };
const DRIP = ['..k..', '.kak.', '.kak.', 'kaHak', 'kaaak', '.kkk.'];
function drawStump(g) {
  const x0 = STUMP.x - 44;
  const y0 = STUMP.top + 2;
  const h = FEET + 4 - y0;
  const R = (x, y, w, hh, c) => { g.fillStyle = c; g.fillRect(x, y, w, hh); };
  R(x0, y0, 88, h, INK);
  R(x0 + 2, y0, 84, h - 2, STUMP_PAL.b);
  R(x0 + 2, y0, 6, h - 2, STUMP_PAL.l); // 달빛 받는 왼쪽
  R(x0 + 68, y0, 18, h - 2, STUMP_PAL.d); // 그늘진 오른쪽
  R(x0 + 2, y0 + 8, 84, 4, '#54301a'); // 윗면 바로 아래 그림자
  for (const [dx, dy, len] of [[14, 22, 26], [14, 60, 22], [26, 16, 16], [26, 44, 40], [40, 24, 46], [52, 18, 22], [52, 52, 34], [62, 30, 40], [76, 20, 30], [76, 62, 24]]) {
    R(x0 + dx, y0 + dy, 2, len, '#54301a'); // 껍질 골
    if (dx < 60) R(x0 + dx + 2, y0 + dy + 2, 2, len - 6, STUMP_PAL.l);
  }
  pxMap(g, KNOT, STUMP_PAL, x0 + 30, y0 + 70);
  pxMap(g, ROOT_L, STUMP_PAL, x0 - 8, y0 + h - 14);
  pxMap(g, ROOT_R, STUMP_PAL, x0 + 84, y0 + h - 14);
  pxMap(g, MOSS, STUMP_PAL, x0 + 6, y0 + h - 8);
  pxMap(g, MOSS, STUMP_PAL, x0 + 50, y0 + h - 8);
  pxMap(g, SHROOM, STUMP_PAL, x0 + 96, y0 + h - 14);
  pxMap(g, STUMP_TOP, STUMP_PAL, x0, STUMP.top - 8);
}
const HIVE = { x: 266, y: 468, w: 104, h: 112 }; // 벌집 바닥 기준
const HOLE = { x: 262, y: 440 }; // 숟가락이 들어가는 구멍
const BEE0 = { x: 270, y: 344 }; // 벌이 졸던 자리 (벌집 꼭대기)

export default {
  id: 'honey',
  name: '꿀 모으기',
  verb: '적당히!',
  hint: '탭=한 숟가락, 벌이 깨기 전에 멈추기',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  assets: ['bg', 'hive', 'jar', 'spoon', 'bee'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `꿀 ${Math.round(score)}g`,
  create({ rng, speed, fx, sendLive }) {
    const angry = 5 + Math.floor(rng() * 6); // 이 번째 숟가락에서 쏜다 (5~10)
    const sizes = [];
    const alert = []; // k숟가락 퍼낸 뒤 벌이 깬 정도(보이는 단서) = k/angry + 흔들림
    for (let k = 1; k <= 12; k++) {
      sizes.push(16 + Math.round(rng() * 14));
      const noise = (rng() + rng() + rng() - 1.5) * 0.16; // 대략 ±0.08 흔들림
      alert.push(Math.max(0, Math.min(0.95, k / angry + noise)));
    }
    const end = 6500 / speed;
    const scoopMs = 190 / speed; // 한 숟가락 푸는 동작 (그 사이 탭은 무시)
    const restMs = 1100 / speed; // 이만큼 손을 멈추면 그만 = 저장
    let spoons = 0;
    let grams = 0;
    let lastScoop = -9999;
    let stungAt = null;
    let bankedAt = null;
    let oppLive = null;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응
    const level = () => (spoons ? alert[spoons - 1] : 0);

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      if (game.done || t - lastScoop < scoopMs) return;
      lastScoop = t;
      if (spoons + 1 >= angry) {
        stungAt = t;
        fx.sfx('hit');
        fx.shake(10, 260);
        fx.burst(ME_X, FEET - 70, PAL.red, 18, 1.4);
        sendLive?.({ spoons, stung: true });
        return game.finish(false, 0, `쏘였다! (${spoons + 1}번째에 화냄)`);
      }
      spoons++;
      grams += sizes[spoons - 1];
      fx.sfx('pour');
      sendLive?.({ spoons, grams });
    };
    game.update = (t) => {
      if (game.done) return;
      if (spoons >= GOAL && t - lastScoop >= restMs) {
        bankedAt = t;
        fx.sfx('ding');
        fx.confetti(JAR.x, JAR.y - 80, 20);
        sendLive?.({ spoons, grams, banked: true });
        return game.finish(true, grams, `꿀 ${grams}g (${spoons}숟가락)`);
      }
      if (t >= end - 30) {
        if (spoons >= GOAL) return game.finish(true, grams, `꿀 ${grams}g (${spoons}숟가락)`);
        game.finish(false, 0, spoons ? `${GOAL}숟가락은 모아야지! (${spoons})` : '하나도 안 펐다');
      }
    };
    game.onLive = (data) => {
      if (data && typeof data.spoons === 'number') oppLive = data;
    };
    // 봇: 사람처럼 일정한 박자로 퍼다가, 숟가락마다 벌이 떠오른 높이를 보고(반응 지연 포함)
    // 자기 배짱(threshold)보다 높아 보이면 손을 멈춘다. 4숟가락까지는 무조건 판다.
    game.bot = ({ gauss }) => {
      const nerve = Math.min(0.92, Math.max(0.6, gauss(0.79, 0.06)));
      const gap = Math.max(260, gauss(380, 60)) / speed;
      const start = Math.max(220, gauss(380, 80)) / speed;
      let n = 0; // 지금까지 누른 횟수
      let next = start;
      let upAt = -1;
      let stop = false;
      return (t) => {
        if (stop) return false;
        if (t >= next && t >= upAt) {
          if (n >= GOAL && alert[n - 1] >= nerve) { stop = true; return false; }
          n++;
          upAt = t + 60;
          next = t + Math.max(scoopMs + 20, gap + gauss(0, 40) / speed);
        }
        return t < upAt;
      };
    };

    function bee(g, x, y, lv, mad, t) {
      const buzz = mad ? 6 : lv * 5;
      const bx = x + Math.sin(t / (mad ? 25 : 45)) * buzz;
      const by = y + Math.cos(t / 33) * buzz * 0.6;
      // 날갯짓 선 (깰수록 많아진다)
      if (lv > 0.25 || mad) {
        const n = mad ? 3 : Math.round(lv * 3);
        pixelLayer(g, (g) => {
          for (let i = 0; i < n; i++) {
            const r = 22 + i * 8 + (t / 4) % 8;
            g.beginPath();
            g.arc(bx, by, r, -2.4, -0.7);
            g.lineWidth = 3;
            g.strokeStyle = INK;
            g.stroke();
          }
        }, { box: { x: bx - 52, y: by - 56, w: 104, h: 50 }, alpha: 0.7 });
      }
      if (!drawPic(g, 'honey/bee', bx, by, 54, 46, { flip: mad && x < 200 })) {
        const flap = lv > 0.2 || mad ? Math.sin(t / 18) * 6 : 0;
        ellipse(g, bx + 4, by - 16 - flap, 10, 14, 'rgba(255,255,255,0.8)', 3, -0.4);
        ellipse(g, bx, by, 22, 16, PAL.yellow, 3);
        line(g, bx - 6, by - 14, bx - 6, by + 14, 5);
        line(g, bx + 8, by - 13, bx + 8, by + 13, 5);
        poly(g, [[bx + 20, by], [bx + 30, by + 3], [bx + 20, by + 6]], INK, 0);
      }
      if (mad) {
        pixelLayer(g, (p) => {
          line(p, bx - 16, by - 24, bx - 6, by - 18, 4, PAL.red);
          line(p, bx + 2, by - 18, bx + 12, by - 24, 4, PAL.red);
        }, { box: { x: bx - 20, y: by - 28, w: 36, h: 14 } });
      } else if (lv < 0.3) {
        label(g, 'z', bx + 22, by - 26 - ((t / 20) % 10), 16, PAL.white);
        label(g, 'z', bx + 34, by - 40 - ((t / 26) % 10), 12, PAL.white);
      }
    }

    // 숟가락: 자루 끝(from) → 머리(to)
    // 숟가락 길이(spoonL)는 판 내내 같다(예전엔 손 → 머리 거리만큼 그림을 늘였다 줄였다): 자루 꽁지는 손(from) 조금 뒤, 머리는 to 쪽으로
    function spoon(g, from, to, spoonL = 0) {
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      spoonL ||= len + 22;
      g.save();
      g.translate(from.x, from.y);
      g.rotate(ang);
      if (!drawPic(g, 'honey/spoon', spoonL / 2 - 7, 0, spoonL / Math.SQRT2, spoonL / Math.SQRT2, { rot: Math.PI / 4 })) {
        line(g, -10, 0, len - 8, 0, 6, PAL.wood);
        ellipse(g, len, 0, 12, 9, PAL.wood, 3);
      }
      g.restore();
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'honey/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#ffe8a8', '#e8f8ff');
        clouds(g, t, 120, 0.7);
        ellipse(g, 40, 548, 110, 44, '#9edc7c', 0);
        ellipse(g, 330, 548, 120, 50, '#8ed36c', 0);
        ground(g, 548, PAL.grass, PAL.grassDark);
      }
      const stung = stungAt !== null;
      const lv = level();

      // 그루터기 + 벌집
      // 도트 그루터기: 나무껍질 판 + 윗면 나이테(계단 타원)
      drawStump(g);
      // 한 숟가락의 흐름(그리기 전용): 몸째 숙이며 숟가락을 쑥 → 구멍에 콕(33ms 멈춤, 벌집이 움찔·꿀 부스러기) → 병으로 돌아와 퐁당 → 몸이 출렁
      const since = t - lastScoop;
      const DUR = scoopMs * 1.6;
      const PEAK = DUR / 2;
      const sc = hitStop(since, PEAK, 33);
      const scooping = !game.done && since >= 0 && sc < DUR;
      const poke = scooping && since >= PEAK && since < PEAK + 90 ? 2 : 0;
      const shake = (stung ? Math.sin(t / 20) * 3 : 0) + poke;
      if (!drawPic(g, 'honey/hive', HIVE.x + shake, HIVE.y + 4, HIVE.w, HIVE.h, { anchor: 'bottom' })) {
        for (let i = 0; i < 4; i++) {
          const w = 46 - Math.abs(i - 1.5) * 9;
          ellipse(g, HIVE.x + shake, HIVE.y - 14 - i * 24, w, 16, i % 2 ? '#f5b83d' : PAL.yellow, 4);
        }
        ellipse(g, HOLE.x, HOLE.y, 12, 9, INK, 0);
      }

      // 꿀병 (모은 만큼 차오른다)
      const fill = Math.min(1, grams / 240);
      const jw = 80, jh = 86; // 그림 비율(240×256) 그대로
      // 끝나면(앞모습 표정) 숟가락은 손을 떠나 병 속에 비스듬히 꽂아 둔다 — 병보다 먼저 그려 머리는 병 속에 잠기고 자루만 위로
      if (game.done && (stung || react(t) >= HELD_MS)) spoon(g, { x: JAR.x - 30, y: JAR.y - jh - 30 }, { x: JAR.x + 4, y: JAR.y - 34 });
      const hasJar = drawPic(g, 'honey/jar', JAR.x, JAR.y, jw, jh, { anchor: 'bottom' });
      if (!hasJar) box(g, JAR.x - jw / 2, JAR.y - jh, jw, jh, 14, 'rgba(220,240,255,0.35)', 4);
      // 꿀은 유리 위에 반투명으로 (병 그림이 불투명해도 차오르는 게 보이게)
      if (fill > 0) {
        const h = (jh - 26) * fill;
        pixelLayer(g, (p) => {
          box(p, JAR.x - jw / 2 + 11, JAR.y - 10 - h, jw - 22, h, 8, '#f5a623', 0);
          ellipse(p, JAR.x, JAR.y - 10 - h, jw / 2 - 11, 4, '#ffcf5a', 0);
        }, { box: { x: JAR.x - jw / 2, y: JAR.y - jh - 6, w: jw, h: jh + 6 }, alpha: 0.85 });
      }
      if (!hasJar) box(g, JAR.x - jw / 2 + 6, JAR.y - jh - 8, jw - 12, 12, 5, PAL.cream, 3);
      // 목표선 (4숟가락)
      const goalH = (jh - 26) * Math.min(1, (GOAL * 23) / 240);
      line(g, JAR.x - jw / 2 - 6, JAR.y - 10 - goalH, JAR.x - jw / 2 + 4, JAR.y - 10 - goalH, 4, PAL.red);

      // 나: 왼쪽에서 오른쪽(벌집)을 본다. 숟가락은 손에.
      const won = game.done && game.result.success;
      const mood = stung ? 'ouch' : won ? 'happy' : game.done ? 'sad' : lv > 0.6 ? 'surprised' : 'focus';
      // 숟가락을 쥔 동안은 늘 옆모습 grab(뻗은 손이 숟가락 자루에) — 쉬는 중에도. 벌이 깨어나면 머리 위 '!', 쏘이거나 끝나면 앞모습 표정
      const holding = !game.done || (!stung && react(t) < HELD_MS); // 결과 직후엔 숟가락을 쥔 채 웃음·울상(쏘이면 바로 어질)
      const u = scooping ? Math.sin((sc / DUR) * Math.PI) : 0; // 0 병 → 1 벌집 구멍 → 0 병
      const sd = stung ? t - stungAt : -1; // 벌이 250ms 뒤에 닿는다 → 그때 펄쩍
      const joy = joyHop(won ? t - (bankedAt ?? end - 30) - 200 : -1, 12);
      let MX = ME_X + Math.round(4 * u);
      const MY = FEET - (sd >= 0 ? hopArc(sd - 250, 280, 14) : 0) - joy.up;
      const meOpts = { color: PAL.me, mood, look: 1, lean: holding ? 0.16 * u : 0, squash: -0.05 * u + (!game.done && since >= DUR ? wobble(since - DUR, 200, 0.07) : 0) + (sd >= 0 ? wobble(sd - 530, 260, 0.14) : 0) + joy.squash, pose: holding ? (game.done ? heldFace(won) : 'grab') : undefined };
      if (sd >= 530) dustPuff(g, ME_X, FEET, sd - 530, { n: 4, spread: 26 });
      if (joy.land >= 0) dustPuff(g, ME_X, FEET, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      // 숟가락은 늘 같은 길이(쉬는 자세의 손 → 병 위). 예전엔 벌집까지 닿게 그림을 1.3배 늘였다 → 대신 몸이 그만큼 벌집 쪽으로 쑥 내민다(그리기 전용)
      const h0 = handOf(ME_X, FEET, S, { ...meOpts, squash: 0, lean: 0, peak: -1 });
      const reach0 = Math.hypot(JAR.x + 4 - h0.x, JAR.y - jh - 14 - h0.y);
      const reach1 = Math.hypot(HOLE.x - 26 - h0.x, HOLE.y - h0.y);
      if (holding) MX = ME_X + Math.round(Math.max(4, reach1 - reach0) * u);
      bean(g, MX, MY, S, meOpts);
      if (holding && mood === 'surprised') label(g, '!', ME_X + 24, FEET - 132 * S, 30, PAL.red);
      // 몸 → 숟가락(자루 꽁지가 쥔 점 조금 뒤) → 쥔 앞발(gripPaw)
      const h = handOf(MX, MY, S, meOpts);
      // 숟가락 머리 위치: 쉬는 중 = 병 위, 푸는 중 = 벌집 구멍까지 갔다가 병으로 돌아온다
      const tip = { x: JAR.x + 4 + (HOLE.x - 26 - JAR.x) * u, y: JAR.y - jh - 14 + (HOLE.y - (JAR.y - jh - 14)) * u };
      const ang = Math.atan2(tip.y - h.y, tip.x - h.x);
      const len = reach0; // 숟가락 머리까지(늘 같은 길이)
      if (holding) {
        spoon(g, h, tip, Math.round((reach0 + 22) / 2) * 2);
        gripPaw(g, MX, MY, S, meOpts);
        if (joy.beat >= 0) sparkles(g, tip.x, tip.y - 8, joy.beat * 520, { n: 3, r: 26 });
      }
      if (!game.done) {
        chips(g, HOLE.x - 12, HOLE.y, since - PEAK, { n: 3, dur: 300, power: 26, fall: 30, color: '#ffcf5a', w: 6, h: 4 }); // 콕 — 꿀 부스러기
        if (spoons > 0) chips(g, JAR.x, JAR.y - jh - 2, since - DUR - 33, { n: 3, dur: 300, power: 22, fall: 26, color: '#f5a623', w: 6, h: 4 }); // 퐁당
      }
      if (holding && (spoons > 0 || scooping)) pxOval(g, h.x + Math.cos(ang) * len - Math.sin(ang) * 2, h.y + Math.sin(ang) * len + Math.cos(ang) * 2, 8, 6, '#f5a623', { ink: null, light: '#ffcf5a' });
      // 꿀 방울
      if (holding && !scooping && spoons > 0 && !stung && Math.floor(t / 300) % 2 === 0) pxMap(g, DRIP, DROP_ON, tip.x - 5, tip.y + 4 + ((t / 10) % 14));

      // 벌: 깨어날수록 떠오른다(단서). 화나면 나에게 날아온다.
      if (stung) {
        const k = Math.min(1, (t - stungAt) / 250);
        bee(g, BEE0.x + (ME_X + 30 - BEE0.x) * k, BEE0.y + (FEET - 110 - BEE0.y) * k, 1, true, t);
if (sd >= 250 && sd < 600) burstLabel(g, '', ME_X + 20, FEET - 96, { r: sd < 520 ? 24 : 16, pop: sd - 250, fill: PAL.red, spikes: 8 }); // 따끔! 몽글 팡(계속 얼굴을 가리지 않게 잠깐만)
      } else {
        bee(g, BEE0.x, BEE0.y - lv * 150, lv, false, t);
      }

      // 위: 숟가락 수
      pxFrame(g, 40, 86, 280, 44, { color: 'cream', depth: 2 });
      for (let i = 0; i < 10; i++) {
        const x = 64 + i * 26;
        const got = i < spoons;
        pxMap(g, DROP, got ? DROP_ON : i < GOAL ? DROP_GOAL : DROP_OFF, x - 9, 96);
      }
      g.fillStyle = PAL.red;
      g.fillRect(64 + GOAL * 26 - 14, 90, 2, 32);
      label(g, `${grams}g`, 180, 156, 26, '#ffcf5a');

      // 상대 상황 (실시간)
      if (oppLive) {
        const txt = oppLive.stung ? '상대 쏘였다!' : oppLive.banked ? `상대 ${oppLive.spoons}숟가락 끝` : `상대 ${oppLive.spoons}숟가락째`;
        const ob = pxFrame(g, 186, 170, 166, 32, { color: 'cream' });
        label(g, txt, ob.cx, ob.cy, 18, PAL.opp);
      }

      if (won) {
        pixelLayer(g, (p) => star(p, JAR.x + 40, JAR.y - 110, 11), { box: { x: JAR.x + 20, y: JAR.y - 130, w: 40, h: 40 } });
        burstLabel(g, '냠냠\n저장!', 180, 230, { size: 30, minSize: 24, spikes: 12, minR: 66, maxR: 100 });
      } else if (stung) {
        label(g, '따끔!', 180, 236, 50, PAL.red);
      } else if (game.done) {
        label(g, '너무 조금…', 180, 236, 30, PAL.white);
      } else if (spoons >= GOAL && since > 250 / speed) {
        // 손을 멈추면 저장까지 남은 시간
        const r = Math.min(1, (since - 250 / speed) / (restMs - 250 / speed));
        label(g, '그만할까…', 180, 236, 24, PAL.white);
        pxGauge(g, 120, 252, 120, 16, r, { color: 'mint' });
      }
    };
    return game;
  },
};
