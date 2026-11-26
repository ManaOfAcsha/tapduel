import { makeGame, hitRect, tapPos, aimAt, reactMs } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, drawPic, ellipse, label, line, pic, star, pixelLayer, pxDisc, pxFrame } from './art.js';

// 밤하늘 왼쪽·오른쪽에 별 무리 두 개(각 1~4개 — 한눈에 셀 수 있는 크기)가 잠깐 반짝이고 사라진다.
// 별이 사라지면 하늘에 1~9 숫자판(3×3)이 뜬다. 본 개수(두 무리 합)를 바로 누른다 — 한 번에 결정.
// 고른 숫자는 내가 든 팻말에 뜬다. 별이 보이는 동안·숫자판이 뜨기 전에 탭하면 반칙. 정답은 3~8.
// 점수 = 고르기까지 걸린 시간(빠를수록).
const FLOOR = 540; // 언덕 위
const ME_X = 104;
const ME_S = 1.4;
const SIGN = { x: 214, y: 418, w: 120 }; // 팻말 판 가운데
// 숫자판: 칸 84×74 (서로 붙어 있어 손가락이 조금 빗나가도 그 숫자), 동그란 버튼 반지름 31
const PAD_X = [96, 180, 264];
const PAD_Y = [178, 252, 326];
const padPos = (n) => ({ x: PAD_X[(n - 1) % 3], y: PAD_Y[Math.floor((n - 1) / 3)] });
const HIT = Array.from({ length: 9 }, (_, i) => {
  const p = padPos(i + 1);
  return { x0: p.x - 42, x1: p.x + 42, y0: p.y - 37, y1: p.y + 37 };
});
const ZONES = [
  { x0: 34, x1: 160, y0: 112, y1: 300 },
  { x0: 200, x1: 326, y0: 112, y1: 300 },
];

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

function scatter(rng, zone, count, out) {
  const pts = [];
  for (let tries = 0; pts.length < count && tries < 400; tries++) {
    const p = { x: zone.x0 + rng() * (zone.x1 - zone.x0), y: zone.y0 + rng() * (zone.y1 - zone.y0) };
    if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 42)) pts.push(p);
  }
  // (만약 자리를 못 찾으면 격자로 채운다 — 개수는 반드시 맞아야 한다)
  while (pts.length < count) pts.push({ x: zone.x0 + 20 + pts.length * 30, y: zone.y1 - 10 });
  for (const p of pts) out.push({ ...p, r: 13 + rng() * 5, ph: rng() * 6.28 });
}

export default {
  id: 'stars',
  name: '별 세기',
  verb: '몇 개?!',
  hint: '별 개수를 세고, 그 숫자를 눌러!',
  input: 'point', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5200,
  pointer: true,
  format: (score) => `${(-score / 1000).toFixed(2)}초 만에`,
  assets: ['bg', 'star', 'sign'],
  create({ rng, speed, fx, sendLive }) {
    const total = 3 + Math.floor(rng() * 6); // 3~8
    const lo = Math.max(1, total - 4);
    const hi = Math.min(4, total - 1);
    const left = lo + Math.floor(rng() * (hi - lo + 1));
    const stars = [];
    scatter(rng, ZONES[0], left, stars);
    scatter(rng, ZONES[1], total - left, stars);

    const S0 = 550 / speed; // 별 켜짐
    const SHOW = 1000 / speed; // 별 보이는 시간
    const BD0 = S0 + SHOW + 200 / speed; // 숫자판이 뜬다 (고르기 시작)
    const END = BD0 + 2800 / speed;

    let pickAt = null;
    let picked = 0;
    let oppPicked = false;
    let goSeen = false;
    const game = makeGame();

    game.press = (t, pos) => {
      if (game.done) return;
      pickAt = t;
      if (t < BD0) {
        fx.shake(4, 180);
        return game.finish(false, 0, t < S0 + SHOW ? '세는 중엔 기다려!' : '아직 숫자가 안 나왔다!');
      }
      picked = hitRect(tapPos(pos), HIT) + 1;
      sendLive?.({ picked: 1 });
      if (picked === total) {
        fx.sfx('star');
        fx.confetti(SIGN.x, SIGN.y, 20);
        game.finish(true, -Math.round(t - BD0), `${total}개 정답!`);
      } else if (!picked) {
        fx.shake(5, 220);
        game.finish(false, 0, '숫자를 눌러야지!');
      } else {
        fx.shake(5, 220);
        game.finish(false, 0, `${picked}개? 정답은 ${total}개`);
      }
    };

    game.update = (t) => {
      if (game.done) return;
      if (t >= BD0 && !goSeen) { goSeen = true; fx.sfx('blip'); }
      if (t >= END) game.finish(false, 0, '숫자를 못 골랐다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 많거나 빠를수록 가끔 하나 틀리게 세고, 숫자판에서 그 숫자를 찾아 누른다(손가락은 조금 빗나감).
      const miss = (total >= 7 ? 0.1 : total >= 5 ? 0.05 : 0.02) * speed * speed;
      const seen = random() < miss ? total + (random() < 0.5 ? -1 : 1) : total;
      const at = BD0 + reactMs(gauss, 560, 130);
      const p = aimAt(padPos(seen), gauss, 9);
      return (t) => t >= at && t < at + 60 && p;
    };

    game.onLive = () => { oppPicked = true; };

    game.draw = (g, t) => {
      if (!drawPic(g, 'stars/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        const gr = g.createLinearGradient(0, 0, 0, FLOOR);
        gr.addColorStop(0, '#1d1b45');
        gr.addColorStop(1, '#3d3a78');
        g.fillStyle = gr;
        g.fillRect(0, 0, 360, 640);
        g.fillStyle = PAL.grassDark;
        g.beginPath();
        g.ellipse(180, FLOOR + 160, 330, 170, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#2f6b3a';
        g.fillRect(0, FLOOR + 30, 360, 120);
      }
      const tt = pickAt ?? t;
      const showing = tt >= S0 && tt < S0 + SHOW;
      const reveal = game.done;

      // 별 — 켜질 때 살짝 커지고, 꺼질 때 사그라든다. 끝나면 다시 보여 준다(답 확인).
      if (showing || reveal) {
        const k = reveal ? 1 : Math.min(1, (tt - S0) / 90, (S0 + SHOW - tt) / 90);
        stars.forEach((s, i) => {
          const r = s.r * (0.6 + 0.4 * k) * (1 + 0.08 * Math.sin(t / 120 + s.ph));
          g.save();
          g.globalAlpha = reveal ? 0.9 : k;
          if (!drawPic(g, 'stars/star', s.x, s.y, r * 2.4, r * 2.4)) star(g, s.x, s.y, r, PAL.yellow, 3);
          g.restore();
          if (reveal) label(g, `${i + 1}`, s.x + r, s.y + r, 14, PAL.white);
        });
      }

      // 나: 언덕 위에서 하늘을 올려다보다가, 팻말을 들고 넘긴다
      const n = game.done && pickAt !== null && pickAt >= BD0 ? picked : 0;
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      else if (showing) mood = 'surprised';
      const flipK = n ? Math.max(0, 1 - (t - pickAt) / 120) : 0; // 고른 숫자를 팻말에 척 붙일 때 접혔다 펴짐
      // 판이 끝나기 전엔 늘 옆모습 grab(뻗은 앞발이 막대를 쥔다 — 별이 뜨는 동안에도 쥔 채 올려다본다). 결과는 앞모습 표정 + 팻말은 눈밭에 꽂아 둔다
      const pose = game.done ? undefined : 'grab';
      const meOpts = { color: PAL.me, mood, look: showing ? 0 : 1, squash: flipK * 0.05, pose };
      bean(g, ME_X, FLOOR, ME_S, meOpts);
      const h = game.done ? { x: SIGN.x, y: FLOOR - 4 } : handOf(ME_X, FLOOR, ME_S, meOpts); // 이 캐릭터 그림에서 잰 앞발(주먹 가운데) | 결과: 땅에 꽂힌 막대 밑동
      // 막대: 손 → 팻말 아래
      const tilt = game.done && !game.result.success ? 0.12 : 0;
      g.save();
      g.translate(h.x, h.y);
      g.rotate(tilt);
      g.translate(-h.x, -h.y);
      pixelLayer(g, (p) => {
        // 막대는 주먹을 지나 아래로 조금 더(앞발을 덮으면 주먹 밑으로 막대 끝이 삐져나온다)
        const len = Math.hypot(SIGN.x - h.x, SIGN.y + 76 - h.y) || 1;
        const bx = h.x - ((SIGN.x - h.x) / len) * 14;
        const by = h.y - ((SIGN.y + 76 - h.y) / len) * 14;
        line(p, bx, by, SIGN.x, SIGN.y + 76, 9, INK);
        line(p, bx, by, SIGN.x, SIGN.y + 76, 5, PAL.wood);
      }, { box: { x: Math.min(h.x, SIGN.x) - 30, y: Math.min(h.y, SIGN.y + 76) - 30, w: Math.abs(h.x - SIGN.x) + 60, h: Math.abs(h.y - SIGN.y - 76) + 60 } });
      // 판: 넘길 때 세로로 살짝 접혔다 펴진다
      g.save();
      g.translate(SIGN.x, SIGN.y);
      g.scale(1, 1 - flipK * 0.7);
      if (!fit(g, 'stars/sign', 0, 80, SIGN.w * 1.04, { anchor: 'bottom' })) {
        box(g, -SIGN.w / 2, -SIGN.w / 2, SIGN.w, SIGN.w, 14, PAL.wood);
        box(g, -SIGN.w / 2 + 10, -SIGN.w / 2 + 10, SIGN.w - 20, SIGN.w - 20, 8, PAL.white, 3);
      }
      g.restore();
      g.restore();
      gripPaw(g, ME_X, FLOOR, ME_S, meOpts); // 몸 → 막대·판 → 쥔 앞발 (쥐는 자세일 때만 덮는다)
      // 판 글씨: 판이 기울어도(실패) 글씨는 도트 격자에 바로 세운다(기운 도트 글씨 금지) — 기운 판의 가운데로만 옮긴다
      {
        const ox = SIGN.x - h.x;
        const oy = SIGN.y - 4 * (1 - flipK * 0.7) - h.y;
        const lx = h.x + ox * Math.cos(tilt) - oy * Math.sin(tilt);
        const ly = h.y + ox * Math.sin(tilt) + oy * Math.cos(tilt);
        g.save();
        g.translate(lx, ly);
        g.scale(1, 1 - flipK * 0.7);
        if (n) label(g, `${n}`, 0, 0, 70, game.done ? (game.result.success ? PAL.green : PAL.red) : PAL.orange);
        else label(g, '?', 0, 0, 60, PAL.gray);
        g.restore();
      }

      // 숫자판: 별이 사라진 하늘 자리에 뜬다 (끝나면 걷히고 별이 다시 보인다 — 답 확인)
      if (tt >= BD0 && !game.done) {
        const k = Math.min(1, (t - BD0) / 140);
        // 숫자판: 밤색 도트 판 + 크림 도트 단추(아래 두께 = 그늘 원)
        g.save();
        g.globalAlpha = 0.7 * k;
        pxFrame(g, 50, 138, 260, 228, { color: 'night', ink: null });
        g.restore();
        for (let m = 1; m <= 9; m++) {
          const p = padPos(m);
          const pop = 0.7 + 0.3 * k;
          pxDisc(g, p.x, p.y + 4, 31 * pop, '#d9b98f');
          pxDisc(g, p.x, p.y, 31 * pop, PAL.cream, { light: '#ffffff' });
          label(g, `${m}`, p.x, p.y + 1, 32 * pop, PAL.orange);
        }
      }
      if (game.done && n && pickAt >= BD0) {
        // 반칙(숫자판 전에 누름)이면 숫자판이 없었으니 남길 것도 없다 — '반칙!' 글씨만
        // 고른 버튼이 잠깐 눌린 채 남았다가 사라진다 (어느 숫자를 눌렀는지 보이게)
        const u = Math.min(1, (t - pickAt) / 380);
        const p = padPos(n);
        g.save();
        g.globalAlpha = 1 - u * 0.85;
        pxDisc(g, p.x, p.y + 2, 28, game.result.success ? PAL.green : PAL.red);
        label(g, `${n}`, p.x, p.y + 3, 30, PAL.white);
        g.restore();
      }

      if (!game.done) {
        const head = tt < S0 ? '하늘을 봐!' : showing ? '' : tt < BD0 ? '몇 개였지?' : '몇 개? 눌러!';
        if (head) label(g, head, 180, tt >= BD0 ? 110 : 210, 30, PAL.yellow);
      } else if (pickAt !== null && pickAt < BD0) {
        label(g, '반칙!', 180, 340, 40, PAL.red); // 별 자리(y 112~300) 아래 — 다시 보이는 별 번호와 안 겹치게
      } else if (!game.result.success && pickAt !== null && pickAt >= BD0) {
        label(g, `정답 ${total}`, 180, 330, 26, PAL.yellow);
      }
      if (game.done && game.result.success) {
        pixelLayer(g, (p) => burst(p, SIGN.x, SIGN.y - 70, 22, PAL.yellow), { box: { x: SIGN.x - 26, y: SIGN.y - 96, w: 52, h: 52 } });
      }
      if (oppPicked && !game.done) label(g, '상대가 골랐다!', 270, 92, 15, PAL.opp);
    };
    return game;
  },
};
