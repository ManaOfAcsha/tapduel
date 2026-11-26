// 서버와 클라이언트가 함께 쓰는 규칙 상수. (게임 목록은 games/index.js, 각 게임의 ms가 최대 플레이 시간)
export const START_HEARTS = 4;

// 5라운드마다 15%씩 빨라진다.
export function speedFor(round) {
  return Math.round((1 + 0.15 * Math.floor((round - 1) / 5)) * 100) / 100;
}
