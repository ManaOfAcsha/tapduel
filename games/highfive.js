import { makeGame, phoneLag } from './util.js';
import { PAL, bean, burst, circle, drawPic, ellipse, ground, handOf, label, line, pixelLayer, pxDisc, sky, star, burstLabel } from './art.js';
import { duetLedger, judgeInput } from './duetkit.js';

// 하이파이브 (판정형 2인 · 협동). 북이 4번 울린 뒤(하나 둘 셋 넷) 그 박자 그대로 3번 "짝!" — 두 사람이 같이 친다.
//   - 각자: 짝 박자 3번에 정확히 1번씩. 박자마다 창은 박의 ±45%, 폰 지연 몫(LAG)만큼 늦은 쪽으로 밀어 둔다.
//     그 밖의 탭(북 따라 치기·연타·늦은 탭)은 엇박 → 실패.
//   - 같이: 폰마다 소리·터치 지연이 달라(50~150ms) 같은 순간에 쳐도 숫자가 벌어진다 → 각자 "자기 평균 늦음"(OFF_MIN~OFF_MAX)을
//     빼고 비교한다. 그 차가 PAIR 안이면 "짝!". 3번 중 2번 이상 짝이면 둘 다 성공, 아니면 둘 다 실패.
//   - 협동이라 결과는 둘이 같다(점수도 같아서 별은 없다).
// 판정은 서버가 두 폰의 누른 시각(각 폰의 라운드 시작 기준)으로 한 번. 시계 맞추기 오차는 둘에게 똑같이 불리하다.

const FEET = 540;
const S = 1.45;
const X = [118, 242];
const PAIR = 100; // 지연 뺀 두 사람 탭 차 허용 (사람 손 떨림 둘 몫)
const LAG = 60; // 짝 창 가운데를 이만큼 늦춰 잡는다 (폰 지연)
const OFF_MIN = -60; // 자기 평균 늦음으로 빼 주는 범위
const OFF_MAX = 180;

function params(rng, speed) {
  const beat = (460 + rng() * 120) / speed; // 104~130 BPM
  const lead = 400 / speed;
  const at = (k) => lead + k * beat; // k=0..3 북, 4..6 짝
  const early = beat * 0.45 - LAG; // early + late = 0.9박 → 이웃 박 창과 안 겹친다
  const late = beat * 0.45 + LAG;
  return { beat, at, early, late, end: at(6) + late + 250 / speed };
}

/** 한 사람의 탭을 짝 박자(4·5·6)에 배정. hits[j] = 그 박자의 탭 시각, stray = 박자 밖·중복 탭 수, off = 자기 평균 늦음 */
function sortTaps(P, list, upTo = Infinity) {
  const hits = [null, null, null];
  let stray = 0;
  for (const t of list) {
    if (t > upTo || t > P.end) continue;
    let j = -1;
    for (let k = 0; k < 3; k++) {
      const b = P.at(4 + k);
      if (t >= b - P.early && t <= b + P.late) j = k;
    }
    if (j < 0 || hits[j] !== null) stray++;
    else hits[j] = t;
  }
  const d = hits.map((h, j) => (h === null ? null : h - P.at(4 + j))).filter((x) => x !== null);
  const off = d.length ? Math.max(OFF_MIN, Math.min(OFF_MAX, d.reduce((s, x) => s + x, 0) / d.length)) : 0;
  return { hits, stray, off };
}

function score(P, a, b) {
  const gaps = [0, 1, 2].map((j) => (a.hits[j] !== null && b.hits[j] !== null ? Math.abs(a.hits[j] - a.off - (b.hits[j] - b.off)) : null));
  const claps = gaps.filter((x) => x !== null && x <= PAIR).length;
  return { gaps, claps };
}

export default {
  id: 'highfive',
  name: '하이파이브',
  verb: '같이!',
  hint: '북 4번 듣고, 같은 박자로 3번 짝!',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  duet: true,
  coop: true,
  assets: ['bg', 'drum'],
  format: (score) => `손 어긋남 ${Math.round(-score)}ms`,
  judge(input) {
    const { rng, presses } = judgeInput(input);
    const P = params(rng, input.speed);
    const taps = presses.map((l) => sortTaps(P, l));
    const ok = taps.map((x) => x.stray === 0 && x.hits.every((h) => h !== null));
    const { gaps, claps } = score(P, taps[0], taps[1]);
    const success = ok[0] && ok[1] && claps >= 2;
    const mean = Math.round(gaps.reduce((s, x) => s + (x ?? 0), 0) / 3);
    return [0, 1].map((s) => {
      let note = `짝 ${claps}/3`;
      if (!ok[s]) note = taps[s].stray ? '엇박이 섞였다' : '3번 다 못 쳤다';
      else if (!ok[1 - s]) note = '친구가 박자를 놓쳤다';
      return { success, score: success ? -mean : 0, note };
    });
  },
  create({ rng, speed, slot = 0, fx, sendLive }) {
    const P = params(rng, speed);
    const L = duetLedger({ slot, sendLive });
    const { me, op } = L;
    const game = makeGame();
    let verdict = null;
    let beatHeard = -1;
    let clapsHeard = 0;
    const view = (t) => {
      const a = sortTaps(P, L.presses[me], t);
      const b = sortTaps(P, L.presses[op], t);
      return { a, b, ...score(P, a, b) };
    };

    game.press = (t) => {
      if (game.done) return;
      L.mine(t);
      fx.sfx('tap');
    };
    game.onLive = (d) => { L.live(d); };
    game.onVerdict = (mine) => { verdict = mine; };
    game.update = (t) => {
      L.tick(t);
      for (let k = beatHeard + 1; k <= 6 && t >= P.at(k); k++) {
        beatHeard = k;
        if (k < 4) fx.sfx('tick');
      }
      const v = view(t);
      if (v.claps > clapsHeard) {
        clapsHeard = v.claps;
        fx.sfx('pop');
        fx.burst(180, FEET - 70, PAL.yellow, 14, 1.2);
      }
      if (t >= P.end && !game.done) {
        const ok = v.a.stray === 0 && v.a.hits.every((h) => h !== null);
        const okB = v.b.stray === 0 && v.b.hits.every((h) => h !== null);
        const note = !ok ? (v.a.stray ? '엇박이 섞였다' : '3번 다 못 쳤다') : !okB ? '친구가 박자를 놓쳤다' : `짝 ${v.claps}/3`;
        game.finish(ok && okB && v.claps >= 2, 0, note);
      }
    };
    // 봇: 북 박자를 듣고 따라 친다(박자보다 살짝 이르게, 사람 정도의 흔들림). 가끔 북을 따라 쳐 버린다.
    game.bot = ({ gauss, random }) => {
      const lag = phoneLag(gauss); // 폰마다 다른 소리·터치 지연 → 두 사람 탭이 지연 차만큼 벌어진다
      const taps = [4, 5, 6].map((k) => P.at(k) + lag + gauss(-15, 45));
      if (random() < 0.04) taps.unshift(P.at(1 + Math.floor(random() * 3)) + lag + gauss(0, 45));
      return (t) => taps.some((x) => t >= x && t < x + 50);
    };

    game.draw = (g, t) => {
      if (!drawPic(g, 'highfive/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, PAL.sky, PAL.skyLight);
        ground(g, 330, PAL.grass, PAL.grassDark);
      }
      const v = view(t);
      // 북: 박자마다 통 튄다
      const k = Math.max(0, Math.min(6, Math.floor((t - P.at(0)) / P.beat)));
      const since = t - P.at(k);
      const bump = t >= P.at(0) && k < 4 ? Math.max(0, 1 - since / 160) : 0;
      if (!drawPic(g, 'highfive/drum', 180, 300 - bump * 10, 110 + bump * 14, 112 - bump * 6, { anchor: 'bottom' })) {
        ellipse(g, 180, 250, 52, 48, PAL.red, 4);
        ellipse(g, 180, 250, 34, 32, PAL.cream, 3);
      }
      const COUNT = ['하나', '둘', '셋', '넷'];
      if (game.done) {
        const ok = verdict ? verdict.success : game.result?.success;
        label(g, ok ? '척척 맞았다!' : '어긋났다…', 180, 120, 32, ok ? PAL.green : PAL.red);
        label(g, verdict?.note || game.note, 180, 162, 22, PAL.white);
      } else if (t < P.at(0)) label(g, '준비…', 180, 140, 34, PAL.white);
      else if (k < 4 && t < P.at(4) - P.early) label(g, COUNT[k], 180, 140, 40 + bump * 12, PAL.white);
      else label(g, '짝!', 180, 140, 44, PAL.yellow);
      // 짝 3칸: 박자 순서대로, 지난 칸은 결과 표시
      for (let j = 0; j < 3; j++) {
        const x = 120 + j * 60;
        const b = P.at(4 + j);
        const now = t >= b - P.early && t <= b + P.late;
        const past = t > b + P.late;
        const hit = v.gaps[j] !== null && v.gaps[j] <= PAIR;
        pxDisc(g, x, 336, now ? 22 : 18, past ? (hit ? PAL.yellow : '#c9c4d6') : now ? PAL.white : 'rgba(255,253,247,0.6)', { light: now || (past && hit) ? '#fff' : null });
        label(g, '✋', x, 337, 18, PAL.white);
        if (past && hit) pixelLayer(g, (p) => star(p, x + 16, 320, 7), { box: { x: x + 6, y: 310, w: 20, h: 20 } });
      }
      // 두 사람: 마주 보고, 친 직후엔 손을 앞으로 쭉
      const pushOf = (s) => {
        let last = null;
        for (const p of L.presses[s]) if (p <= t) last = p;
        return last !== null && t - last < 160 ? 1 - (t - last) / 160 : 0;
      };
      const opts = {}; // 사람별 bean 옵션 — 손바닥 효과가 그 캐릭터 그림의 뻗은 앞발 끝에 붙게
      const hand = (s, x) => {
        const h = handOf(x, FEET, S, opts[s]);
        const dir = opts[s].flip ? -1 : 1;
        return { hx: h.x + dir * 10, hy: h.y, push: pushOf(s), dir };
      };
      for (const s of [me, op]) {
        const x = s === me ? X[0] : X[1];
        const flip = s !== me;
        const push = pushOf(s);
        let mood = 'focus';
        if (game.done) mood = (verdict ? verdict.success : game.result?.success) ? 'happy' : 'sad';
        else if (push > 0) mood = 'happy';
        opts[s] = { color: s === me ? PAL.me : PAL.opp, mood, flip, look: flip ? -1 : 1, pose: game.done ? undefined : push > 0 ? 'grab' : 'side' };
        bean(g, x, FEET, S, opts[s]);
        label(g, s === me ? '나' : '친구', x, FEET + 30, 20, s === me ? PAL.me : PAL.opp);
      }
      for (const s of [me, op]) {
        const x = s === me ? X[0] : X[1];
        const { hx, hy, push, dir } = hand(s, x);
        if (push > 0) {
          // 손바닥은 캐릭터 그림의 뻗은 앞발 그대로(가짜 손 X) — 앞발 끝에 "탁" 번쩍 + 휙 선만
          pixelLayer(g, (p) => {
            burst(p, hx + dir * 4, hy, 6 + push * 8, PAL.white, 8, 2);
            for (const dy of [-8, 0, 8]) line(p, hx - dir * (26 + push * 10), hy + dy, hx - dir * 18, hy + dy, 3, 'rgba(255,253,247,0.8)');
          }, { box: { x: hx - 50, y: hy - 30, w: 100, h: 60 } });
        }
      }
      // 마지막 짝 직후 큰 효과
      for (let j = 0; j < 3; j++) {
        const g1 = v.a.hits[j];
        const g2 = v.b.hits[j];
        if (g1 === null || g2 === null || v.gaps[j] > PAIR) continue;
        const at = Math.max(g1, g2);
        if (t - at < 300) {
          // 커지는 폭발: 골짜기가 글씨를 담을 만큼 커진 뒤에 "짝!"
          burstLabel(g, '짝!', 180, FEET - 128, { r: 24 + (t - at) / 6, size: 24, minSize: 18, spikes: 10 });
        }
      }
    };
    return game;
  },
};
