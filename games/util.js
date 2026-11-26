// 모든 미니게임이 쓰는 논리 화면 크기와 그리기 도구. (DOM 의존 없음 — 테스트에서 import 가능)
export const W = 360;
export const H = 640;
import { UI, ptext } from '../pixel.js';

/** 외곽선 없는 도트 글씨(Galmuri — weight 700 이상은 Bold). y = 글자 모양의 세로 가운데. 기본 색 = 잉크(진갈색). */
export function text(g, s, x, y, size = 24, color = UI.ink, weight = 800, align = 'center') {
  ptext(g, s, x, y, { size, color: color === '#222' ? UI.ink : color, bold: weight >= 700, align });
}

export function bg(g, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
}

export function roundRect(g, x, y, w, h, r, fill) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/**
 * 미니게임 공통 상태. 각 게임의 create()가 이걸 받아 press/release/update/draw를 채운다.
 *   done   끝났는지 (끝나면 엔진이 result를 서버로 보낸다)
 *   result { success, score } — score는 클수록 좋다 (둘 다 성공하면 score로 승부)
 *   note   결과 화면에 띄울 한마디
 */
export function makeGame() {
  const game = {
    done: false,
    result: null,
    note: '',
    finish(success, score = 0, note = '') {
      if (game.done) return;
      game.done = true;
      game.result = { success, score };
      game.note = note;
    },
    press() {},
    release() {},
    update() {},
    draw() {},
  };
  return game;
}

// ---------- 위치 게임 (def.pointer: "그걸 눌러!") ----------
// 엔진은 press(t, { x, y })로 터치한 자리(360×640 논리 좌표)를 넘긴다. 키보드(스페이스)·옛 검사기는 위치가 없다 → 화면 가운데.
export const CENTER = Object.freeze({ x: W / 2, y: H / 2 });
export const tapPos = (pos) => (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) ? pos : CENTER);

/** 사각 칸 [{ x0, y0, x1, y1 }] 중 pos가 든 칸 번호. 없으면 -1. 겹치면 칸 가운데에 가까운 쪽. */
export function hitRect(pos, rects) {
  const p = tapPos(pos);
  let best = -1;
  let bd = Infinity;
  rects.forEach((r, i) => {
    if (p.x < r.x0 || p.x > r.x1 || p.y < r.y0 || p.y > r.y1) return;
    const d = Math.hypot(p.x - (r.x0 + r.x1) / 2, p.y - (r.y0 + r.y1) / 2);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** 점 [{ x, y }] 중 pos에서 r 안에 있는 가장 가까운 점 번호. 없으면 -1. */
export function hitNearest(pos, pts, r) {
  const p = tapPos(pos);
  let best = -1;
  let bd = r;
  pts.forEach((q, i) => {
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d <= bd) { bd = d; best = i; }
  });
  return best;
}

/** 봇용: 사람 손가락처럼 목표 가운데에서 조금 빗나간 자리 */
export const aimAt = (pt, gauss, sd = 9) => ({ x: pt.x + gauss(0, sd), y: pt.y + gauss(0, sd) });

/** 봇용: 사람 반응 시간(ms) — 고르는 데 걸리는 시간. 너무 빠른 값은 잘라 낸다. */
export const reactMs = (gauss, mean, sd) => Math.max(260, gauss(mean, sd));

/**
 * 봇용: 그 판의 폰 지연(ms) — 소리가 늦게 나고(브라우저 오디오 출력), 터치가 늦게 들어오고, 화면이 늦게 바뀐다.
 * 사람은 "들린·보인 박자"에 맞춰 치므로 게임 시계로는 늘 이만큼 늦게 찍힌다. 기기마다 다르고 한 판 안에서는 거의 일정.
 * 리듬 게임 판정은 이 값이 일정하면 손해가 없어야 한다(간격·자기 평균 기준) — 봇도 이걸 섞어야 사람 난이도가 보인다.
 */
export const phoneLag = (gauss) => Math.min(200, Math.max(10, gauss(80, 30)));
