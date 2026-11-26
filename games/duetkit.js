// 판정형 2인 게임(def.duet) 공용 도구. 게임이 아니라 도우미라 index.js에 넣지 않는다.
//
// 규약 (sim.js · server/app.js · main.js가 같은 약속을 쓴다)
//   - 게임 모듈: duet: true, judge({ seed, speed, inputs: [log0, log1] }) → [{ success, score, note }, {…}]
//     log = { press: [ms…], release: [ms…] } — 각 폰이 "자기 폰의 라운드 시작"부터 잰 시각.
//   - create({ rng, speed, slot, sendLive, fx }): slot(0|1)이 내 자리. 내 입력은 sendLive({ p: t })로 실시간 전달,
//     상대 것은 onLive로 받아 화면에 반영(표시용 예측). 진짜 결과는 서버 판정 → onVerdict(내결과, 둘결과).
//   - 공정성: 시각을 각 폰 안에서 재고(서버 시계로 맞춘 같은 시작 시각 기준) 서버가 그 숫자들끼리 비교한다.
//     인터넷 지연은 "언제 도착하느냐"만 바꾸고 판정 숫자는 안 바꾼다. 남는 오차는 시계 맞추기 오차(보통 수~수십 ms).
//     상대 행동을 보고 반응해야 하는 게임(고구마 받기)은 날아오는 시간 > 보통 지연으로 잡아 화면이 어긋나지 않게 한다.
import { mulberry32 } from '../rng.js';

const MAX = 200;

/** 입력 기록에서 누른 시각 목록만 안전하게 꺼낸다 (숫자만, 오름차순) */
export function pressesOf(log) {
  const arr = Array.isArray(log?.press) ? log.press : [];
  return arr.filter((v) => typeof v === 'number' && Number.isFinite(v)).slice(0, MAX).sort((a, b) => a - b);
}

/** judge에서 쓰는 두 사람 누른 시각 + 같은 seed의 난수 */
export function judgeInput({ seed, inputs }) {
  return { rng: mulberry32(seed), presses: [pressesOf(inputs?.[0]), pressesOf(inputs?.[1])] };
}

/**
 * 폰 하나의 두 사람 입력 장부. presses[slot] = 그 사람이 누른 시각(게임 시각), seen[slot] = 내 폰이 그걸 안 시각.
 *   tick(t)   매 update에서 부른다 (상대 입력을 "언제 알았는지" 적으려고)
 *   mine(t)   내가 눌렀다 → 기록 + 상대에게 live
 *   live(d)   상대 live → 이상한 값은 버린다. 반영했으면 true
 */
export function duetLedger({ slot, sendLive }) {
  const me = slot === 1 ? 1 : 0;
  const op = 1 - me;
  const presses = [[], []];
  const seen = [[], []];
  let now = 0;
  return {
    me,
    op,
    presses,
    seen,
    get now() { return now; },
    tick(t) { now = t; },
    mine(t) {
      if (presses[me].length >= MAX) return;
      presses[me].push(t);
      seen[me].push(t);
      sendLive?.({ p: t });
    },
    live(data) {
      const p = data?.p;
      if (typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 60000 || presses[op].length >= MAX) return false;
      const list = presses[op];
      let i = list.length;
      while (i > 0 && list[i - 1] > p) i--;
      list.splice(i, 0, p);
      seen[op].splice(i, 0, Math.max(now, p));
      return true;
    },
  };
}
