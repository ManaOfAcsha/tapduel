import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, ground, gripPaw, handOf, label, line, sky, pixelLayer, pxMap, burstLabel, HELD_POSES , wobble, hop, span, easeOut, dustPuff, sparkles, joyHop } from './art.js';

const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });
import { duetLedger, judgeInput } from './duetkit.js';

// 가짜 출발 (판정형 2인). 물총 결투 — 신호 "!"가 뜨면 먼저 쏘는 사람이 이긴다(느린 사람은 물벼락 → 실패).
//   - 신호 전에 짧게 탭하면 "움찔"(가짜 출발): 상대 화면에서 내 캐릭터가 총을 드는 척한다. 움찔은 1번까지 공짜.
//   - 신호 전 탭이 2번째가 되면 반칙 → 실패. 상대 움찔에 속아 눌러도 그게 내 움찔 1번으로 친다.
//   - 신호 뒤 1.4초 안에 못 쏘면 실패. 둘 다 제대로 쏘면 빠른 쪽만 성공. 같으면 둘 다 성공(비김).
// 반응 시간은 각 폰에서 "자기 폰의 신호 시각"부터 재고(신호 시각은 seed로 같다) 서버가 그 숫자끼리 비교한다 —
// 인터넷 지연은 판정에 안 들어간다. 움찔 표시는 지연만큼 늦게 보일 뿐 판정과 무관.

const FEET = 575;
const S = 1.35;
const X = [72, 288];
const FLINCH = 300;

function params(rng, speed) {
  const signalAt = (1300 + rng() * 1700) / speed;
  return { signalAt, limit: signalAt + 1400 / speed };
}

/** 한 사람의 상태: 움찔(신호 전 탭) 목록, 반칙 시각, 쏜 시각 */
function stateOf(P, list, upTo = Infinity) {
  const feints = [];
  let foulAt = null;
  let shotAt = null;
  for (const t of list) {
    if (t > upTo) break;
    if (t < P.signalAt) {
      feints.push(t);
      if (feints.length === 2) foulAt = t;
    } else if (t <= P.limit && shotAt === null) shotAt = t;
  }
  const valid = foulAt === null && shotAt !== null;
  return { feints, foulAt, shotAt, valid, rt: shotAt === null ? null : Math.round(shotAt - P.signalAt) };
}

function outcome(a, b) {
  if (a.valid && b.valid) return a.rt === b.rt ? [true, true] : [a.rt < b.rt, b.rt < a.rt];
  return [a.valid, b.valid];
}

// 움찔 칸 = 경고 카드(8×10칸): 첫 움찔은 노란 카드, 두 번째는 빨간 카드(반칙). 빈 칸은 흐린 카드 자리
const CARD = ['.kkkkkk.', 'kHHHHHak', 'kHaaaaak', 'kaaaaaak', 'kaaaaaak', 'kaaaaaak', 'kaaaaaak', 'kaaaaaSk', 'kaSSSSSk', '.kkkkkk.'];
const CARD_YELLOW = { k: INK, a: '#ffd95a', H: '#fff0a8', S: '#e8ac38' };
const CARD_RED = { k: INK, a: '#ff6b6b', H: '#ffc9cb', S: '#c9404f' };
const CARD_EMPTY = { k: 'rgba(58,29,38,0.45)', a: 'rgba(255,253,247,0.55)', H: 'rgba(255,253,247,0.8)', S: 'rgba(255,253,247,0.35)' };
// 물방울(5×7칸)
const DROPLET = ['..k..', '.kak.', '.kak.', 'kaHak', 'kaaak', 'kaaak', '.kkk.'];

export default {
  id: 'bluff',
  name: '가짜 출발',
  verb: '속지마!',
  hint: '! 에 먼저 쏴! 움찔은 1번만',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  duet: true,
  assets: ['bg', 'watergun'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `반응 ${Math.round(-score)}ms`,
  judge(input) {
    const { rng, presses } = judgeInput(input);
    const P = params(rng, input.speed);
    const st = presses.map((l) => stateOf(P, l));
    const win = outcome(st[0], st[1]);
    return [0, 1].map((s) => {
      const m = st[s];
      if (win[s]) return { success: true, score: -m.rt, note: win[1 - s] ? '동시!' : '먼저 쐈다!' };
      const note = m.foulAt !== null ? '반칙! 두 번 움찔' : m.shotAt === null ? '못 쐈다' : '느렸다!';
      return { success: false, score: m.rt === null ? 0 : -m.rt, note };
    });
  },
  create({ rng, speed, slot = 0, fx, sendLive }) {
    const P = params(rng, speed);
    const L = duetLedger({ slot, sendLive });
    const { me, op } = L;
    const game = makeGame();
    let verdict = null;
    let signaled = false;
    let oppHeard = 0;
    const view = (t) => [stateOf(P, L.presses[0], t), stateOf(P, L.presses[1], t)];

    game.press = (t) => {
      if (game.done) return;
      const before = stateOf(P, L.presses[me], t);
      if (before.shotAt !== null || before.foulAt !== null) return; // 이미 끝난 사람
      L.mine(t);
      if (t < P.signalAt) {
        fx.sfx(before.feints.length ? 'fail' : 'whoosh');
        if (before.feints.length) fx.shake(6, 200);
      } else {
        fx.sfx('shoot');
        fx.shake(5, 120);
      }
    };
    game.onLive = (d) => { L.live(d); };
    game.onVerdict = (mine) => { verdict = mine; };
    game.update = (t) => {
      L.tick(t);
      if (!signaled && t >= P.signalAt) {
        signaled = true;
        fx.sfx('ding');
      }
      if (L.presses[op].length > oppHeard) {
        oppHeard = L.presses[op].length;
        fx.sfx(L.presses[op][oppHeard - 1] < P.signalAt ? 'whoosh' : 'shoot');
      }
      const st = view(t);
      const doneOf = (x) => x.foulAt !== null || x.shotAt !== null || t > P.limit;
      if (!game.done && doneOf(st[me]) && doneOf(st[op])) {
        const win = outcome(st[0], st[1]);
        game.finish(win[me], st[me].valid ? -st[me].rt : 0, win[me] ? '먼저 쐈다!' : '');
      }
    };
    // 봇: 가끔 한 번 움찔로 속여 보고, 상대가 움찔하면 25%쯤 속아서 따라 움찔한다. 신호 뒤엔 사람 반응 시간으로 쏜다.
    game.bot = ({ gauss, random }) => {
      const feintAt = random() < 0.45 ? (500 + random() * 2100) / speed : Infinity;
      const shot = P.signalAt + (random() < 0.03 ? -Math.abs(gauss(150, 50)) : Math.max(170, gauss(320, 70)));
      const fooled = Array.from({ length: 3 }, () => (random() < 0.25 ? Math.max(160, gauss(260, 50)) : null));
      const pulses = []; // 누를 시각들 (신호가 안 보이는 동안만 움찔)
      return (t) => {
        if (t < P.signalAt && feintAt < P.signalAt && !pulses.includes(feintAt)) pulses.push(feintAt);
        L.presses[op].forEach((p, i) => {
          if (p >= P.signalAt || i >= fooled.length || fooled[i] === null) return;
          const at = L.seen[op][i] + fooled[i];
          if (at < P.signalAt && !pulses.includes(at)) pulses.push(at);
        });
        if (!pulses.includes(shot)) pulses.push(shot);
        return pulses.some((x) => t >= x && t < x + 50);
      };
    };

    game.draw = (g, t) => {
      const st = view(t);
      const signal = t >= P.signalAt;
      if (!drawPic(g, 'bluff/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#7fd6f0', '#d8f5ff');
        ground(g, 480, PAL.grass, PAL.grassDark);
      }
      if (signal) {
        g.fillStyle = 'rgba(255,214,90,0.3)';
        g.fillRect(0, 0, 360, 640);
        burstLabel(g, '!', 180, 250, { size: 96, minSize: 48, color: PAL.red, fill: PAL.white, spikes: 14, minR: 80, maxR: 104 });
      } else {
        label(g, '기다려…', 180, 250, 34, PAL.white);
      }
      const win = outcome(st[0], st[1]);
      const done = game.done;
      for (const s of [me, op]) {
        const x = s === me ? X[0] : X[1];
        const flip = s !== me;
        const m = st[s];
        const other = st[1 - s];
        const lastFeint = m.feints.length ? m.feints[m.feints.length - 1] : null;
        const flinch = lastFeint !== null && t - lastFeint < FLINCH ? 1 - (t - lastFeint) / FLINCH : 0;
        const wet = done ? !(s === me && verdict ? verdict.success : win[s]) : other.valid && other.shotAt !== null && m.shotAt === null && t > other.shotAt + 120;
        let mood = 'focus';
        if (m.foulAt !== null) mood = 'ouch';
        else if (wet) mood = 'sad';
        else if (done && (s === me && verdict ? verdict.success : win[s])) mood = 'happy';
        else if (flinch > 0) mood = 'surprised';
        // 흐름(그리기 전용): 움찔 = 앞으로 훅 숙이며 콩(4px) 뛰었다 출렁 돌아옴 / 쏘기 = 총이 탁 올라오고 반동으로 몸이 뒤로 젖혔다 돌아옴(총구는 위로 튐) /
        //   맞으면 뒤로 움찔 출렁 / 이기면 총을 쥔 채 기쁨 폴짝. 신호 "!" 자체는 손대지 않는다(반응 판정).
        const fd = lastFeint !== null ? t - lastFeint : -1;
        const sd = m.shotAt !== null && t >= m.shotAt ? t - m.shotAt : -1;
        const hitD = other.valid && other.shotAt !== null ? t - other.shotAt - 140 : -1; // 물벼락 맞은 뒤
        const joy = joyHop(mood === 'happy' && sd >= 0 ? sd - 420 : -1, 12);
        let sq = fd >= 0 && fd < 320 ? (fd < 50 ? 0.1 : wobble(fd - 50, 270, 0.12)) : 0;
        let lean = fd >= 0 && fd < 240 ? 0.16 * Math.sin((fd / 240) * Math.PI) : 0;
        if (sd >= 0) { sq = wobble(sd, 260, 0.1) + joy.squash; lean = -0.14 * (1 - easeOut(span(sd, 0, 240))); }
        if (wet && hitD >= 0) sq = wobble(hitD, 280, 0.16);
        const up = hop(fd, 160, 4) + joy.up + (m.foulAt !== null ? hop(t - m.foulAt, 220, 8) : 0);
        const who = { color: s === me ? PAL.me : PAL.opp, mood, flip, look: flip ? -1 : 1, pose: mood === 'ouch' || mood === 'sad' ? undefined : mood === 'happy' ? 'grabHappy' : 'grab', squash: sq, lean };
        const fy = FEET - up;
        if (joy.land >= 0) dustPuff(g, x, FEET + 2, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
        bean(g, x, fy, S, who);
        // 물총: 신호 전엔 아래로, 움찔하면 반쯤 들었다 내림, 쏘면 정조준. 손잡이가 앞발(캐릭터 그림에서 잰 자리) 속 → 앞발을 위에 덮는다
        const h = handOf(x, fy, S, who);
        let ang = 0.9;
        if (sd >= 0) ang = -0.3 * (1 - easeOut(span(sd, 0, 200))); // 반동: 총구가 위로 튀었다 내려온다
        else if (flinch > 0) ang = 0.9 - 0.7 * Math.sin(Math.PI * Math.min(1, flinch * 1.2));
        if (mood !== 'ouch' && mood !== 'sad') {
          g.save();
          g.translate(h.x, h.y);
          if (flip) g.scale(-1, 1);
          g.rotate(ang);
          // 그림의 손잡이(왼쪽 아래) 가운데가 쥔 점(0,0)에 오게
          if (!drawPic(g, 'bluff/watergun', 12, -11, 46, 46)) box(g, -4, -16, 40, 18, 6, PAL.orange, 3);
          g.restore();
          gripPaw(g, x, fy, S, who);
        }
        if (flinch > 0) label(g, '움찔!', x, FEET - 180 - hop(fd, 160, 8), 22, PAL.yellow);
        // 움찔 칸: 1번 공짜(빈 동그라미 → 채움), 2번째는 반칙
        pxMap(g, CARD, m.feints.length >= 1 ? CARD_YELLOW : CARD_EMPTY, x - 20, FEET + 44);
        pxMap(g, CARD, m.feints.length >= 2 ? CARD_RED : CARD_EMPTY, x + 4, FEET + 44);
        if (m.foulAt !== null) label(g, '반칙!', x, FEET - 180, 26, PAL.red);
        else if (m.rt !== null && m.shotAt <= t) label(g, `${m.rt}ms`, x, FEET - 180, 20, PAL.white);
        label(g, s === me ? '나' : '상대', x, FEET + 30, 20, s === me ? PAL.me : PAL.opp);
        // 물줄기
        if (m.valid && t >= m.shotAt && t - m.shotAt < 380) {
          const ox = (s === me ? X[1] : X[0]);
          const k = easeOut(Math.min(1, (t - m.shotAt) / 140));
          const sx = h.x + (flip ? -44 : 44); // 총구
          const sy = h.y - 12;
          const ex = sx + (ox - sx) * k;
          pixelLayer(g, (p) => line(p, sx, sy, ex, FEET - 70, 7, PAL.water), { box: { x: Math.min(sx, ex) - 8, y: Math.min(sy, FEET - 70) - 8, w: Math.abs(ex - sx) + 16, h: Math.abs(FEET - 70 - sy) + 16 } });
          if (k >= 1) pxBurst(g, ox, FEET - 70, Math.round(22 * (t - m.shotAt < 240 ? 0.7 + 0.5 * Math.sin(((t - m.shotAt - 140) / 100) * Math.PI) : 1)), PAL.water, 9); // 물보라가 통 튄다
        }
        if (wet) {
          for (let i = 0; i < 4; i++) pxMap(g, DROPLET, { k: INK, a: PAL.water, H: '#ffffff' }, x - 29 + i * 16, FEET - 127 + ((t / 5 + i * 30) % 60));
        }
      }
      if (done) {
        const ok = verdict ? verdict.success : win[me];
        label(g, ok ? '이겼다!' : '졌다…', 180, 360, 34, ok ? PAL.green : PAL.red);
        if (ok && st[me].shotAt !== null) sparkles(g, 180, 356, t - st[me].shotAt - 300, { n: 4, r: 70 });
      }
    };
    return game;
  },
};
