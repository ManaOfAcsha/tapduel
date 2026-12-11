import { makeGame } from './util.js';
import { PAL, INK, bean, pic, drawPic, box, circle, clouds, ellipse, ground, label, line, pixelLayer, pxIcon, pxLine, pxMap, pxOval, sky, burstLabel, dustPuff, sparkles, joyHop, hop as hopArc, wobble, span, easeIn } from './art.js';

// 공 튕기기: 떨어지는 공이 콩 머리에 닿을 때 탭해서 헤딩으로 다시 띄운다. 3번 성공하면 끝.
// 공이 멀리 있을 때 탭하면 헛손질(실패), 그냥 떨어뜨려도 실패. 튀는 높이는 매번 다르다(두 사람 같음).
const HEAD_Y = 486; // 콩 머리 꼭대기
const HIT_Y = HEAD_Y - 22; // 공이 머리에 닿을 때의 공 중심 y
const BALL_R = 22;
const WIN = 115; // 판정 창(ms, 속도 1) — 닿는 순간 앞뒤
const FLOOR_Y = 560;

// 횟수 칸 = 작은 공(16×15칸): 받아 낸 만큼 색이 들어온다
const BALL_TOKEN = [
  '.....kkkkkk.....',
  '...kkwwwwwwkk...',
  '..kwwwwppwwwwk..',
  '.kwwwwppppwwwwk.',
  '.kwwwwppppwwwwk.',
  'kwpwwwwppwwwwpwk',
  'kppwwwwwwwwwwppk',
  'kppwwwwwwwwwwppk',
  'kwpwwwwwwwwwwpwk',
  'kwwwwwwwwwwwwwwk',
  '.kwwpwwwwwwpwwk.',
  '.kwpppwwwwpppwk.',
  '..kwppwwwwppwk..',
  '...kkwwwwwwkk...',
  '.....kkkkkk.....',
];
const TOKEN_ON = { k: INK, w: '#ffffff', p: '#ff8f96' };
const TOKEN_OFF = { k: 'rgba(58,29,38,0.4)', w: 'rgba(255,253,247,0.55)', p: 'rgba(58,29,38,0.14)' };

export default {
  id: 'juggle',
  name: '공 튕기기',
  verb: '튕겨라!',
  hint: '공이 머리에 닿을 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  assets: ['bg', 'ball'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const grav = 0.00155 * speed * speed; // px/ms²
    const win = WIN / speed;
    const apexes = [0, 1, 2].map(() => 120 + rng() * 150); // 매 번 튀어 오를 꼭대기 y
    // 비행 구간: y(t) = y0 + vy·(t−t0) + ½g(t−t0)²
    let fl = { t0: 380 / speed, y0: 160, vy: 0 };
    let hits = 0;
    const errs = [];
    let hitAt = -9999;
    let failAt = null;
    let whiffAt = null;
    const game = makeGame();

    const yAt = (f, t) => {
      const d = t - f.t0;
      if (d < 0) return f.y0;
      return Math.min(FLOOR_Y, f.y0 + f.vy * d + 0.5 * grav * d * d);
    };
    // 이번 비행에서 공이 머리에 닿는 시각
    const contactOf = (f) => {
      const a = 0.5 * grav;
      const b = f.vy;
      const c = f.y0 - HIT_Y;
      return f.t0 + (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
    };
    let contact = contactOf(fl);

    game.press = (t) => {
      if (game.done) return;
      const err = t - contact;
      if (Math.abs(err) > win) {
        whiffAt = t;
        failAt = t;
        fx.sfx('whoosh');
        return game.finish(false, 0, err < 0 ? '헛손질! 너무 빨라' : '헛손질! 늦었다');
      }
      hits++;
      errs.push(Math.abs(err));
      hitAt = t;
      fx.sfx('pop');
      fx.burst(180, HEAD_Y, PAL.yellow, 12, 1);
      if (hits >= 3) {
        const avg = errs.reduce((s, e) => s + e, 0) / 3;
        // 마지막 공은 하늘 높이 날려 보낸다
        fl = { t0: t, y0: Math.min(yAt(fl, t), HIT_Y + 10), vy: -1.6 * speed };
        fx.confetti(180, 300, 22);
        return game.finish(true, -avg, avg < 30 / speed ? '완벽!' : '3번 성공!');
      }
      // 다음 꼭대기까지 올라갈 초속도
      const y0 = Math.min(yAt(fl, t), HIT_Y + 10);
      const rise = y0 - apexes[hits];
      fl = { t0: t, y0, vy: -Math.sqrt(2 * grav * rise) };
      contact = contactOf(fl);
    };
    game.update = (t) => {
      if (game.done) return;
      if (t > contact + win) {
        failAt = t;
        fx.sfx('hit');
        fx.shake(6, 160);
        game.finish(false, 0, '떨어뜨렸다!');
      }
    };
    // 봇: 공이 떨어지는 걸 보고 닿는 순간을 노린다. 손 오차 ±60ms, 살짝 늦는 경향.
    game.bot = ({ gauss }) => {
      let planFor = null;
      let at = 0;
      return (t) => {
        if (planFor !== contact) {
          planFor = contact;
          at = contact + gauss(15, 60);
        }
        return t >= at && t < at + 60;
      };
    };

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      if (!drawPic(g, 'juggle/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#bfe6ff', '#fff6dc');
        clouds(g, t, 130, 0.9);
        // 공원: 나무 두 그루 + 울타리
        for (const [x, s] of [[46, 1], [318, 0.85]]) {
          box(g, x - 9 * s, 470 - 120 * s, 18 * s, 120 * s, 6, PAL.wood, 4);
          circle(g, x, 470 - 140 * s, 52 * s, PAL.green, 4);
          circle(g, x - 22 * s, 470 - 120 * s, 30 * s, '#4cc283', 0);
        }
        for (let x = 10; x < 360; x += 40) box(g, x, 482, 12, 50, 4, PAL.cream, 3);
        ground(g, 520, PAL.grass, PAL.grassDark);
      }

      // 공 위치 (끝난 뒤엔 실패 시점에서 계속 떨어짐/날아감)
      const by = yAt(fl, t);
      // 놓친 공은 머리에 맞고 옆으로 굴러간다
      const bx = 180 + (lost ? Math.min(120, Math.max(0, t - contact) * 0.3) : 0);
      const near = !game.done && Math.abs(t - contact) < win * 2.2;
      // 콩 (헤딩하면 살짝 뛰어오른다)
      const jumpT = whiffAt !== null ? t - whiffAt : t - hitAt;
      // 몸짓(자세는 안 바꾼다 — 두 팔 번쩍이 툭 끼어들면 끊겨 보인다): 공이 다가오면 점점 웅크리고 → 헤딩하며 쭉 늘어나 폴짝 → 착지 출렁
      const JUMP = 220;
      const joy = joyHop(won ? jumpT - JUMP - 120 : -1, 14);
      const hop = hopArc(jumpT, JUMP, 18) + joy.up;
      const crouch = !game.done ? 0.13 * easeIn(span(t, contact - 300, contact - 20)) : 0;
      const sq = crouch + (jumpT >= 0 && jumpT < JUMP ? -0.12 * (1 - jumpT / JUMP) : wobble(jumpT - JUMP, 260, 0.15)) + joy.squash + (lost && whiffAt === null ? wobble(t - failAt, 320, 0.18) : 0);
      const mood = won ? 'happy' : lost ? 'ouch' : near ? 'surprised' : 'focus';
      // 판정 구간: 공이 가까워지면 머리 위 고리가 빛난다
      g.globalAlpha = near ? 0.75 : 0.35;
      pxOval(g, 180, HEAD_Y - hop, 40, 10, near ? PAL.yellow : PAL.white, { ink: near ? INK : null });
      g.globalAlpha = 1;
      // 헤딩하며 뛰어오르는 순간엔 두 팔을 번쩍(reach), 3번 다 받으면 만세(cheer)
      const pose = won ? 'cheer' : undefined;
      if (jumpT >= JUMP) dustPuff(g, 180, 598, jumpT - JUMP, { n: 4, spread: 30, size: 3 });
      if (joy.land >= 0) dustPuff(g, 180, 598, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, 180, 598 - hop, 1.2, { color: PAL.me, mood, look: 0, squash: sq, pose });
      // 공 그림자 (머리 위)
      const dist = Math.max(0, HIT_Y - by);
      if (!lost && !won) {
        g.globalAlpha = 0.25;
        pxOval(g, 180, HEAD_Y + 6, Math.max(6, 22 - dist * 0.05), 4, '#140a28', { ink: null });
        g.globalAlpha = 1;
      }
      // 공
      const spin = t / 140;
      // 머리에 닿는 순간 공이 납작 눌렸다 출렁(160ms)
      const bsq = wobble(t - hitAt, 180, 0.3);
      g.save();
      g.translate(bx, by + BALL_R);
      if (!pic('juggle/ball')) g.scale(1 + bsq * 0.5, 1 - bsq);
      g.translate(-bx, -by - BALL_R);
      // 그림 공: 닿는 한순간(120ms · 6%)만 납작 — 예전 30% 눌림은 도는 도트 공을 찌그러뜨렸다
      if (!drawPic(g, 'juggle/ball', bx, by, BALL_R * 2 + 4, BALL_R * 2 + 4, { rot: spin, stretch: -wobble(t - hitAt, 120, 0.06), peak: t - hitAt })) {
      circle(g, bx, by, BALL_R, PAL.white, 4);
      g.save();
      g.beginPath();
      g.arc(bx, by, BALL_R - 2, 0, Math.PI * 2);
      g.clip();
      for (let k = 0; k < 3; k++) {
        const a = spin + (k * Math.PI * 2) / 3;
        circle(g, bx + Math.cos(a) * 12, by + Math.sin(a) * 12, 7, PAL.red, 0);
      }
      g.restore();
      circle(g, bx, by, BALL_R, null, 4);
      }
      g.restore();
      if (t - hitAt < 200) burstLabel(g, '', 180, HEAD_Y - hop - 16, { r: 26, pop: t - hitAt, fill: PAL.yellow, spikes: 8 });

      // 횟수
      for (let i = 0; i < 3; i++) {
        pxMap(g, BALL_TOKEN, i < hits ? TOKEN_ON : TOKEN_OFF, 132 + i * 48 - 16, 108 - 15);
        if (i < hits) pxIcon(g, 'check', 132 + i * 48 + 10, 108 + 10, 2);
      }
      if (won) {
        burstLabel(g, '나이스!', 180, 220 + Math.round(Math.sin(t / 80) * 4), { size: 36, minSize: 24, spikes: 12, minR: 70, maxR: 100, pop: t - hitAt });
        sparkles(g, 180, 300, t - hitAt - 200, { n: 5, r: 110 });
        pxIcon(g, 'star', 90, 200, 3);
        pxIcon(g, 'star', 276, 250, 2);
      } else if (lost) {
        label(g, whiffAt !== null ? '헛손질!' : '툭…', 180, 220, 46, PAL.white);
        if (whiffAt !== null) {
          pxLine(g, 124, 470, 104, 462, INK, 2);
          pxLine(g, 236, 470, 256, 462, INK, 2);
        }
      }
    };
    return game;
  },
};
