import { GAMES } from './games/index.js';
import { simulate, simulateDuet, seat } from './games/sim.js';

/**
 * 봇 한 판. 사람과 같은 게임 코드를 같은 seed로 돌리고, 게임의 bot 정책(사람 같은 오차가 섞인
 * "지금 누를까?")대로 입력한다. 판정은 게임 규칙 그대로라 반칙·펑·놓침도 실제처럼 나온다.
 * 돌려주는 시각(ms)은 모두 게임 시작 기준.
 */
export function playBot(gameId, seed, speed) {
  const { result, doneAt, lives } = simulate(GAMES[gameId], { seed, speed });
  return { result, doneAt, lives };
}

/**
 * 판정형 게임의 봇 — 미리 다 계산해 둘 수 없다(사람이 던진 고구마를 받아야 던질 수 있다).
 * 사람 폰과 똑같이 게임 인스턴스를 하나 띄우고, 사람의 live 입력을 받아 가며 실시간으로 둔다.
 *   step(t)    라운드 시작 후 t ms까지 10ms 간격으로 따라잡는다. 끝나면 true.
 *   onLive(d)  사람이 보낸 live
 *   log        봇의 입력 기록 { press, release } (판정에 쓴다)
 */
export function duetBot(gameId, { seed, speed, slot, sendLive, random = Math.random }) {
  const def = GAMES[gameId];
  const s = seat(def, { seed, speed, slot, sendLive, random });
  const end = def.ms / speed;
  let next = 0;
  return {
    log: s.log,
    game: s.game,
    onLive: (data) => { try { s.game.onLive?.(data); } catch (e) { console.error('[bot] onLive', e.message); } },
    step(t) {
      while (next <= t && next <= end && !s.game.done) {
        s.step(next);
        next += 10;
      }
      return s.game.done || next > end;
    },
  };
}

/** 테스트용(botInstant): 사람 대신 봇 고스트를 상대로 끝까지 돌려 봇의 기록만 바로 얻는다 */
export function duetBotInstant(gameId, { seed, speed, slot }) {
  return simulateDuet(GAMES[gameId], { seed, speed, slot }).inputs[slot];
}
