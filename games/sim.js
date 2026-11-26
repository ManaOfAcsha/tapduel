// 게임을 화면 없이 돌리는 시뮬레이터. 서버 봇·자동 검사·개발용 미리보기가 함께 쓴다.
import { mulberry32 } from '../rng.js';

export const NOOP_FX = { burst() {}, confetti() {}, shake() {}, sfx() {} };

/** 정책의 답에서 누를 위치를 꺼낸다 ({x,y}가 아니면 undefined = 위치 없음) */
export function posOf(want) {
  return want && typeof want === 'object' && Number.isFinite(want.x) && Number.isFinite(want.y) ? { x: want.x, y: want.y } : undefined;
}

export function makeGauss(random) {
  return (mean, sd) => {
    const u = 1 - random();
    const v = random();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

/**
 * def(미니게임)를 seed/speed로 만들고 10ms 간격으로 돌린다.
 *   policy(t) → 지금 누르고 있어야 하면 true(또는 { x, y } — 그 자리를 누른다). 없으면 게임의 bot 정책을 쓴다.
 *               위치 게임(def.pointer)의 봇은 { x, y }(360×640 논리 좌표)를 돌려준다. true면 위치 없음(=키보드).
 *   until     이 시각까지만 돌리고 멈춤 (미리보기용). 없으면 끝날 때까지.
 *   random    봇 오차용 난수 (기본 Math.random)
 * 판정형 2인 게임(def.duet)은 simulateDuet으로 넘긴다 — 상대 자리에 seed로 정해진 고스트(봇)가 앉는다.
 */
export function simulate(def, opts = {}) {
  if (def.duet) return simulateDuet(def, opts);
  const { seed = 1, speed = 1, policy, until, random = Math.random, fx = NOOP_FX } = opts;
  let now = 0;
  const lives = [];
  const game = def.create({ rng: mulberry32(seed), speed, sendLive: (data) => lives.push({ at: now, data }), fx });
  const pol = policy ?? game.bot?.({ gauss: makeGauss(random), random }) ?? (() => false);
  const end = def.ms / speed;
  const stop = Math.min(end, until ?? Infinity);
  let held = false;
  let doneAt = null;
  for (let t = 0; t <= stop; t += 10) {
    now = t;
    if (!game.done) {
      const ans = pol(t);
      const want = !!ans;
      if (want && !held) { held = true; game.press(t, posOf(ans)); }
      else if (!want && held) { held = false; game.release(t); }
    }
    if (!game.done) game.update(t);
    if (game.done && doneAt === null) doneAt = t;
    if (doneAt !== null && until === undefined) break;
  }
  if (until === undefined && !game.done) game.finish(false, 0, '시간 끝!');
  return { game, result: game.result, doneAt: doneAt ?? end, lives };
}

// ---------- 판정형 2인 게임 (def.duet) ----------
// 규약: def.judge({ seed, speed, inputs: [log0, log1] }) → [{ success, score, note }, {…}]  (순수·결정적)
//   log = { press: [ms…], release: [ms…] } — 각 폰이 "자기 라운드 시작"부터 잰 시각(오름차순).
// 각 폰의 게임 인스턴스(create({ slot }))는 화면 표시용 예측만 하고, 진짜 결과는 서버가 두 기록으로 한 번 판정한다.

/** 비어 있는 입력 기록 */
export const emptyLog = () => ({ press: [], release: [] });

/** 상대 고스트의 봇 오차 난수 — seed에서만 나오므로 검사기 결과가 늘 같다 */
export function ghostRandom(seed) {
  return mulberry32(((seed >>> 0) ^ 0x5f3759df) + 0x9e37);
}

/**
 * 한 자리(slot)의 플레이어. 정책대로 누르고 떼며, 입력 기록(log)을 남긴다.
 * 서버 봇과 시뮬레이터가 같이 쓴다. step(t)는 10ms 간격으로 부른다.
 */
export function seat(def, { seed, speed, slot, sendLive, policy, random = Math.random, fx = NOOP_FX }) {
  const game = def.create({ rng: mulberry32(seed), speed, slot, sendLive, fx });
  const pol = policy ?? game.bot?.({ gauss: makeGauss(random), random }) ?? (() => false);
  const end = def.ms / speed;
  const s = {
    game,
    log: emptyLog(),
    held: false,
    doneAt: null,
    step(t) {
      if (!game.done) {
        const ans = pol(t);
        const want = !!ans;
        if (want && !s.held) { s.held = true; s.log.press.push(t); game.press(t, posOf(ans)); }
        else if (!want && s.held) { s.held = false; s.log.release.push(t); game.release(t); }
      }
      if (!game.done) game.update(t);
      if (!game.done && t >= end) game.finish(false, 0, '시간 끝!');
      if (game.done && s.doneAt === null) s.doneAt = t;
    },
  };
  return s;
}

/** 판정 결과를 안전한 모양으로 다듬는다 (게임 코드가 이상한 값을 내도 서버가 죽지 않게) */
export function cleanResults(out) {
  return [0, 1].map((i) => {
    const r = Array.isArray(out) ? out[i] : null;
    return {
      success: r?.success === true,
      score: Number.isFinite(r?.score) ? r.score : 0,
      note: typeof r?.note === 'string' ? r.note.slice(0, 40) : '',
    };
  });
}

/** 판정을 안전하게 돌린다. 판정 코드가 예외를 내면 둘 다 실패로 친다. */
export function runJudge(def, { seed, speed, inputs }) {
  try {
    return cleanResults(def.judge({ seed, speed, inputs: [inputs[0] ?? emptyLog(), inputs[1] ?? emptyLog()] }));
  } catch (e) {
    console.error(`[judge] ${def.id}: ${e.message}`);
    return cleanResults(null);
  }
}

/**
 * 판정형 게임 시뮬레이션. 나(slot)는 policy(없으면 봇), 상대는 ghost(없으면 seed로 정해진 봇).
 * 두 인스턴스의 sendLive는 지연 0으로 서로의 onLive에 꽂힌다. 끝나면 judge로 판정한다.
 */
export function simulateDuet(def, { seed = 1, speed = 1, policy, ghost, slot = 0, until, random = Math.random, fx = NOOP_FX } = {}) {
  let now = 0;
  const lives = [];
  const seats = [];
  const other = 1 - slot;
  seats[slot] = seat(def, {
    seed, speed, slot, policy, random, fx,
    sendLive: (data) => { lives.push({ at: now, data }); seats[other]?.game.onLive?.(data); },
  });
  seats[other] = seat(def, {
    seed, speed, slot: other, policy: ghost, random: ghostRandom(seed),
    sendLive: (data) => seats[slot].game.onLive?.(data),
  });
  const end = def.ms / speed;
  const stop = Math.min(end, until ?? Infinity);
  for (let t = 0; t <= stop; t += 10) {
    now = t;
    seats[0].step(t);
    seats[1].step(t);
    if (seats[0].game.done && seats[1].game.done) break;
  }
  const me = seats[slot];
  const both = seats[0].game.done && seats[1].game.done;
  let results = null;
  if (until === undefined || both) {
    results = runJudge(def, { seed, speed, inputs: seats.map((s) => s.log) });
    me.game.onVerdict?.(results[slot], results);
  }
  const doneAt = Math.max(seats[0].doneAt ?? end, seats[1].doneAt ?? end);
  return { game: me.game, result: results ? results[slot] : me.game.result, results, doneAt, lives, inputs: seats.map((s) => s.log) };
}
