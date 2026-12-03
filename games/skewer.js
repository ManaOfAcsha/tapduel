import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, drawPic, ellipse, label, line, pic, poly, shadow, star, pixelLayer, pxDisc, pxFrame, pxIcon, pxMap, pxOval, scene, HELD_POSES, HELD_MS, doneClock , dustPuff, speedLines, joyHop, wobble, span, easeBack, easeOut } from './art.js';

// 과일 4개가 벨트를 타고 꼬챙이 앞으로 온다. 꼬챙이 끝에 닿을 때 탭하면 꽂힌다.
// 그런데 1~2개는 다가오는 도중(도착 0.26~0.46초 전) 매운 고추로 휙 바뀐다 → 누르려던 손을 거둬야 한다.
// 과일은 전부 꽂고 고추는 그냥 보내면 성공. 빈 곳을 찌르면 실패. 점수 = 평균 타이밍 오차.
const COUNTER = 476; // 탁자 윗면 (배경 그림의 바닥선)
const BELT_Y = COUNTER - 40; // 벨트 윗면 (다리 달린 벨트)
const BELT_L = 214; // 벨트 왼쪽 끝 (여기서 떨어진다)
const R = 23; // 과일 반지름
const ITEM_Y = BELT_Y - R;
const STAB_X = BELT_L + R + 6; // 과일이 이 x에 오면 꽂을 때
const ME = { x: 62, y: COUNTER, s: 1.4 };
const TIP_REST = STAB_X - R - 14; // 꼬챙이 끝(평소)
const TIP_STAB = STAB_X + 6; // 꼬챙이 끝(찌를 때)
const STICK = 128; // 꼬챙이 길이
const THRUST = 130; // 찔렀다 돌아오는 시간(연출)
const KINDS = ['tangerine', 'grape', 'pineapple'];
const N = 4;
// 꼬치 칸 표시: 밋밋한 원 대신 도트 과일(꽂으면 색이 든다, 아직이면 빈 과일)
const SLOT = [
  '......kkk..',
  '.....kgggk.',
  '..kkkbkkk..',
  '.koooboook.',
  'kohhooooook',
  'kohoooooosk',
  'kooooooossk',
  'kooooooossk',
  '.kooooossk.',
  '..kkkkkkk..',
];
const SLOT_ON = { k: INK, o: '#ffa23f', h: '#ffd9a0', s: '#e0762a', g: '#5fb882', b: '#8a5428' };
const SLOT_OFF = { k: INK, o: '#f4efe6', h: '#ffffff', s: '#d9d0c2', g: '#d9e2cf', b: '#c9bcae' };

export default {
  id: 'skewer',
  name: '꼬치 꽂기',
  verb: '꽂아라!',
  hint: '과일만 꽂고 고추는 참기',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  assets: ['bg', 'tangerine', 'grape', 'pineapple', 'pepper'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const slow = Math.sqrt(speed); // 반응·참기 시간은 속도만큼 줄지 않는다(사람 반응 속도는 그대로)
    const W = 100 / slow; // 꽂히는 시간 창 반폭 (늦게 눌러 참기 시간을 버는 꼼수를 줄이려 좁게)
    const vel = 0.2 * speed; // px/ms
    const items = [];
    let at = (1050 + rng() * 300) / speed;
    for (let i = 0; i < N; i++) {
      items.push({ at, kind: KINDS[Math.floor(rng() * KINDS.length)], change: Infinity, state: 'come', err: 0, doneAt: 0 });
      at += (560 + rng() * 260) / speed;
    }
    // 고추로 바뀔 것: 1개, 가끔 2개 (어느 것인지는 seed)
    const order = [0, 1, 2, 3];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const nPep = rng() < 0.4 ? 2 : 1;
    for (let k = 0; k < nPep; k++) {
      const it = items[order[k]];
      it.change = it.at - (260 + rng() * 200) / slow;
    }
    const isPepper = (it, t) => t >= it.change;

    let stabAt = null;
    let stabHit = null; // 꽂은 과일
    let skewered = [];
    let failNote = null;
    let failAt = 0;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    function fail(t, note, sfx = 'fail') {
      failNote = note;
      failAt = t;
      fx.sfx(sfx);
      game.finish(false, 0, note);
    }

    game.press = (t) => {
      if (game.done) return;
      game.update(t);
      if (game.done) return;
      stabAt = t;
      stabHit = null;
      fx.sfx('whoosh');
      const it = items.find((x) => x.state === 'come' && Math.abs(t - x.at) <= W);
      if (it) {
        if (isPepper(it, t)) {
          it.state = 'stabbed';
          it.doneAt = t;
          stabHit = it;
          fx.shake(8, 220);
          fx.burst(STAB_X, ITEM_Y, PAL.red, 16, 1.3);
          return fail(t, '앗 매워!', 'hit');
        }
        it.state = 'skewered';
        it.doneAt = t;
        it.err = Math.abs(t - it.at);
        stabHit = it;
        skewered.push(it);
        fx.sfx('pop');
        fx.burst(STAB_X, ITEM_Y, PAL.yellow, 10);
        return;
      }
      // 방금 꽂은 과일의 창 안에서 한 번 더 누른 건 봐준다(두 번 눌림)
      if (items.some((x) => x.state === 'skewered' && Math.abs(t - x.at) <= W)) return;
      fail(t, '헛찔렀다!', 'hit');
    };

    game.update = (t) => {
      if (game.done) return;
      for (const it of items) {
        if (it.state !== 'come' || t <= it.at + W) continue;
        it.state = 'gone';
        it.doneAt = t;
        if (!isPepper(it, t)) return fail(t, '놓쳤다!');
        fx.sfx('blip'); // 고추를 잘 보냈다
      }
      if (items.every((x) => x.state !== 'come')) {
        const err = skewered.reduce((a, x) => a + x.err, 0) / skewered.length;
        fx.sfx('ding');
        fx.confetti(150, 300, 18);
        game.finish(true, -err, err < 40 ? '완벽한 꼬치!' : '꼬치 완성!');
      }
    };

    // 사람처럼: 과일이 오는 걸 보고 도착 순간을 노린다. 고추로 바뀌는 걸 보면 반응 시간 뒤에야 손을 거둔다.
    game.bot = ({ gauss }) => {
      const taps = [];
      for (const it of items) {
        const tap = it.at + gauss(0, 42);
        const stop = it.change + Math.max(120, gauss(245, 50));
        if (it.change === Infinity || stop > tap) taps.push(tap);
      }
      return (t) => taps.some((a) => t >= a && t < a + 60);
    };

    // ---------- 그리기 ----------
    const itemX = (it, t) => STAB_X + (it.at - t) * vel;

    function drawFruit(g, kind, x, y, r, rot = 0) {
      if (kind === 'pepper') return drawPepper(g, x, y, r, rot);
      const im = pic(`skewer/${kind}`);
      const asp = im ? Math.sqrt(im.naturalWidth / im.naturalHeight) : 1; // 그림 비율 그대로(넓이는 같게)
      if (drawPic(g, `skewer/${kind}`, x, y, r * 2.2 * asp, (r * 2.2) / asp, { rot })) return;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      if (kind === 'tangerine') {
        circle(g, 0, 0, r, PAL.orange, 4);
        ellipse(g, 4, -r + 2, 7, 4, PAL.green, 3, 0.4);
        circle(g, -r * 0.35, -r * 0.35, r * 0.18, 'rgba(255,255,255,0.6)', 0);
      } else if (kind === 'grape') {
        circle(g, 0, 0, r, PAL.purple, 4);
        circle(g, -r * 0.35, -r * 0.35, r * 0.2, 'rgba(255,255,255,0.55)', 0);
        line(g, 0, -r, 3, -r - 6, 4, PAL.brown);
      } else {
        box(g, -r, -r, r * 2, r * 2, 8, PAL.yellow, 4);
        line(g, -r + 8, -r + 8, r - 8, r - 8, 2, '#e0a92a');
        line(g, r - 8, -r + 8, -r + 8, r - 8, 2, '#e0a92a');
      }
      g.restore();
    }
    function drawPepper(g, x, y, r, rot = 0) {
      if (drawPic(g, 'skewer/pepper', x, y, r * 3.1, r * 2.48, { rot })) return;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      poly(g, [[-r * 1.2, -r * 0.5], [r * 0.9, -r * 0.7], [r * 1.3, 0], [r * 0.4, r * 0.7], [-r * 1.0, r * 0.4]], PAL.red, 4);
      box(g, r * 0.8, -r * 0.6, 14, r * 0.9, 5, PAL.green, 3);
      line(g, -r * 0.6, -r * 0.3, -r * 0.1, -r * 0.1, 3);
      line(g, r * 0.4, -r * 0.3, -r * 0.05, -r * 0.1, 3);
      g.restore();
    }

    // 찌르기: 꼬챙이가 수평으로 쭉 나갔다 돌아온다
    function tipAt(t) {
      if (stabAt === null || t - stabAt >= THRUST * 2) return TIP_REST;
      const u = (t - stabAt) / THRUST;
      const k = u < 1 ? Math.sin((u * Math.PI) / 2) : Math.cos(((u - 1) * Math.PI) / 2);
      return TIP_REST + (TIP_STAB - TIP_REST) * k;
    }
    // hand(쥔 점)가 있으면 꼬챙이 꽁무니가 그 앞발을 지나게 살짝 기울인다(끝·과일 줄 높이 ITEM_Y 는 그대로).
    function drawSkewer(g, t, hand = null) {
      const tip = tipAt(t);
      const y = ITEM_Y;
      const base = hand ? Math.min(tip - 40, hand.x - 14) : tip - STICK;
      // 꼬챙이(도트): 잉크 막대 + 밝은 심 + 계단 끝
      const bx0 = Math.round(base / 2) * 2;
      const tx = Math.round(tip / 2) * 2;
      const slope = hand ? (hand.y - y) / Math.max(1, tip - hand.x) : 0;
      const yAt = (x) => y + slope * (tip - x); // x 에서 꼬챙이 높이
      const col = (x) => Math.round(yAt(x) / 2) * 2;
      g.fillStyle = INK;
      for (let x = bx0; x < tx - 10; x += 2) g.fillRect(x, col(x) - 4, 2, 8);
      g.fillRect(tx - 12, y - 6, 6, 12);
      g.fillRect(tx - 6, y - 4, 4, 8);
      g.fillRect(tx - 2, y - 2, 4, 4);
      g.fillStyle = '#f2d6a2';
      for (let x = bx0 + 2; x < tx - 10; x += 2) g.fillRect(x, col(x) - 2, 2, 4);
      g.fillRect(tx - 10, y - 4, 4, 8);
      g.fillRect(tx - 6, y - 2, 4, 4);
      // 꽂힌 과일은 손 쪽으로 밀려 꼬챙이에 줄줄이 (작게)
      skewered.forEach((it, i) => {
        const fresh = easeBack(span(t - it.doneAt, 0, 240)); // 꼬챙이를 타고 쏙 밀려 들어가 살짝 넘쳤다 제자리
        const x0 = tip - 24 - i * 26;
        const x = x0 + (tip - 8 - x0) * (1 - fresh);
        drawFruit(g, it.kind, x, yAt(x), t - it.doneAt < 90 ? (R + 14) / 2 : 14); // 크기는 두 걸음에 딱(조금씩 줄이면 도트 가장자리가 일렁인다)
      });
      return base;
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'skewer/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#ffd9a8';
        g.fillRect(0, 0, 360, 640);
        // 차양 줄무늬
        for (let i = 0; i < 9; i++) box(g, i * 42 - 6, 64, 42, 70, 0, i % 2 ? PAL.white : PAL.red, 0);
        for (let i = 0; i < 9; i++) circle(g, i * 42 + 15, 134, 21, i % 2 ? PAL.white : PAL.red, 0);
        line(g, 0, 64, 360, 64, 4);
        for (const x of [70, 180, 290]) {
          line(g, x, 160, x, 186, 3);
          ellipse(g, x, 206, 18, 22, PAL.orange, 4);
        }
        box(g, -10, COUNTER, 380, 200, 0, PAL.wood);
        box(g, -10, COUNTER, 380, 18, 0, PAL.woodDark);
      }

      // 장면 맞춤: 탁자 위의 것(벨트·바구니·과일·나·꼬챙이)을 한 덩어리로 이 배경의 탁자 윗면에 올린다(그리기 전용 — 과일과 꼬챙이가 같이 움직여 판정과 무관)
      g.save();
      g.translate(0, scene.dy('ground'));
      // 벨트 (다리 + 고무 띠)
      for (const x of [BELT_L + 22, 340]) pxFrame(g, x - 6, BELT_Y + 12, 12, COUNTER - BELT_Y - 10, { color: 'stone' });
      pxFrame(g, BELT_L, BELT_Y, 380 - BELT_L, 16, { color: { face: PAL.dark, light: '#5d5a6e', shade: '#2c2a38' } });
      // 고무 띠 무늬(움직이는 사선): 도트 층
      pixelLayer(g, (p) => {
        p.save();
        p.beginPath();
        p.rect(BELT_L + 4, BELT_Y + 2, 380 - BELT_L - 8, 12);
        p.clip();
        for (let x = BELT_L + 16 - ((t * vel) % 24); x < 370; x += 24) line(p, x, BELT_Y + 4, x - 6, BELT_Y + 12, 2, '#6b6880');
        p.restore();
      }, { box: { x: BELT_L, y: BELT_Y, w: 360 - BELT_L, h: 16 } });
      pxDisc(g, BELT_L + 8, BELT_Y + 8, 6, PAL.stone);
      // 버리는 바구니 (벨트 끝 아래)
      shadow(g, BELT_L - 6, COUNTER - 2, 34);
      pxFrame(g, BELT_L - 36, COUNTER - 30, 60, 30, { color: 'wood' });
      g.fillStyle = PAL.woodDark;
      g.fillRect(BELT_L - 30, COUNTER - 18, 48, 2);

      // 과일들
      for (const it of items) {
        if (it.state === 'skewered') continue;
        const pep = isPepper(it, t);
        const kind = pep ? 'pepper' : it.kind;
        if (it.state === 'stabbed') {
          // 고추를 찔렀다: 꼬챙이 끝에서 부르르
          drawFruit(g, kind, STAB_X + Math.sin(t / 25) * 3, ITEM_Y, R);
          continue;
        }
        let x = itemX(it, t);
        let y = ITEM_Y;
        let rot = 0;
        if (x > 400) continue;
        if (x < BELT_L - R * 0.2) {
          // 벨트 끝에서 바구니로 떨어진다
          const fall = (BELT_L - R * 0.2 - x) / vel;
          y = ITEM_Y + Math.min(COUNTER - 34 - ITEM_Y, 0.0012 * fall * fall * speed * speed + fall * 0.05 * speed);
          x = Math.max(BELT_L - 20, x);
          rot = -fall * 0.01;
        }
        drawFruit(g, kind, x, y, R, rot);
        // 바뀌는 순간: 펑 연기 + 느낌표
        const since = t - it.change;
        if (since >= 0 && since < 260) {
          pixelLayer(g, (p) => burst(p, x, y, 30 + since * 0.08, PAL.white, 8, 3), { box: { x: x - 56, y: y - 56, w: 112, h: 112 } });
          drawFruit(g, kind, x, y, R);
          label(g, '!', x + 22, y - 36, 30, PAL.red);
        }
      }

      // 나: 왼쪽에서 꼬챙이를 쥐고 벨트 끝을 노린다
      const mood = game.done ? (game.result.success ? 'happy' : 'ouch') : items.some((x) => x.state === 'come' && t >= x.change && t - x.change < 500) ? 'surprised' : 'focus';
      const lunge = stabAt !== null && t - stabAt < THRUST * 2 ? Math.sin(Math.min(1, (t - stabAt) / (THRUST * 2)) * Math.PI) : 0;
      // 꼬챙이를 쥔 동안 옆모습 grab — 몸이 꼬챙이와 같이 앞으로 나가서 뻗은 손(HAND)이 늘 꼬챙이 위에 있다.
      // 결과가 나오면 앞모습 표정 — 그때는 꼬챙이를 몸 뒤에 그려 얼굴을 가로지르지 않게 한다.
      const mx = ME.x + (tipAt(t) - TIP_REST);
      // 몸 → 꼬챙이(꽁무니가 앞발을 지남) → 쥔 앞발
      // 다 꽂았으면 처음(HELD_MS)엔 꼬챙이를 쥔 채 웃는다 — 그 뒤 앞모습. 실패(어질)는 바로 앞모습.
      const held = !game.done || (game.result.success && react(t) < HELD_MS + 600);
      // 몸짓(팔은 짧은 grab 그대로): 찌를 땐 몸 전체가 쭉 늘어나며 앞으로 숙이고, 돌아와서 출렁. 고추로 바뀌면 움찔. 다 꽂으면 꼬치를 쥔 채 폴짝.
      const sd = stabAt !== null ? t - stabAt : -1;
      const won = game.done && game.result.success;
      const joy = joyHop(won && held ? react(t) - 100 : -1, 12);
      const scare = items.reduce((a, x) => a + (x.state === 'come' ? wobble(t - x.change, 240, 0.1) : 0), 0);
      const sq = -lunge * 0.09 + (sd >= 0 ? wobble(sd - THRUST * 2, 220, 0.11) : 0) + (!game.done && sd < 0 ? (Math.floor(t / 420) % 2 ? 0.02 : 0) : 0) + scare + joy.squash + (game.done && !won ? wobble(react(t), 320, 0.16) : 0);
      const me = { color: PAL.me, mood, look: 1, squash: sq, lean: held ? lunge * 0.16 : 0, pose: held ? (game.done ? 'grabHappy' : 'grab') : undefined };
      const my = ME.y - joy.up;
      if (sd >= THRUST * 2) dustPuff(g, mx, ME.y, sd - THRUST * 2, { n: 2, spread: 18, size: 2, dur: 200 });
      if (joy.land >= 0) dustPuff(g, mx, ME.y, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      if (held) bean(g, mx, my, ME.s, me);
      const base = drawSkewer(g, t, held ? handOf(mx, my, ME.s, me) : null);
      if (held) gripPaw(g, mx, my, ME.s, me);
      if (sd >= 0 && sd < THRUST) speedLines(g, mx + 78, ITEM_Y, sd, { dir: 'right', dur: THRUST, n: 2, len: 22, w: 44 }); // 꼬챙이 위아래로 휙(몸 뒤가 아니라 보이는 자리)
      // 앞모습은 옆모습보다 넓다 — 화면 왼쪽 끝에서 잘리지 않게 한 걸음 안으로 움찔 물러선다
      if (!held) bean(g, mx + 24 * easeOut(span(react(t) - (won ? HELD_MS + 600 : 0), 0, 180)), ME.y, ME.s, me);

      g.restore();

      // 남은 과일 표시 (꼬치 칸)
      for (let i = 0; i < N; i++) {
        const it = items[i];
        const x = 180 - ((N - 1) / 2) * 34 + i * 34;
        const y = 236;
        pxMap(g, SLOT, it.state === 'skewered' ? SLOT_ON : SLOT_OFF, x - 11, y - 12);
      }

      if (failNote && t - failAt < 1500) {
        if (failNote === '앗 매워!') {
          for (let i = 0; i < 3; i++) {
            const k = ((t - failAt) / 600 + i / 3) % 1;
            pxOval(g, ME.x + 10 + i * 10, ME.y - 120 - k * 50, 6, 10, `rgba(255,120,60,${1 - k})`, { ink: null });
          }
        }
        label(g, failNote, 180, 300, 40, failNote === '놓쳤다!' ? PAL.white : PAL.red);
      } else if (game.done && game.result.success) {
        for (let i = 0; i < 3; i++) pxIcon(g, 'star', base + 40 + i * 34, ITEM_Y - 40 - (i % 2) * 14 - (Math.sin(t / 120 + i) > 0 ? 2 : 0), 2);
        label(g, '꼬치 완성!', 180, 300, 40, PAL.yellow);
      } else if (!game.done && t < 900 / speed) {
        label(g, '고추는 참아!', 180, 300, 26, PAL.white);
      }
    };
    return game;
  },
};
