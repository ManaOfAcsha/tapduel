// 12지신 그림을 불러 두고, 나/상대 캐릭터를 게임 그리기 도구(art.js)에 연결한다.
// 한 장 그림(art/chars/<id>.png)은 홈·로비·HUD 썸네일 전용, 자세 그림(art/chars/<id>/<자세>.png)은 게임 속 표정·동작용.
// 게임 속에서는 한 장 그림·콩 도형으로 대신 그리지 않는다 — 자세 12장(+ 그 판의 게임이 쓰는 선택 자세)을 판 시작 전에 받아 둔다(main.js의 시작 조건).
import { CHARS } from './games/chars.js';
import { setSprites, loadImage, setGrips, POSE_FALLBACK } from './games/art.js';

export const POSES = ['idle', 'cheer', 'surprised', 'happy', 'sad', 'dizzy', 'effort', 'reach', 'walkA', 'pass', 'walkB', 'grab'];
// 선택 자세: 캐릭터마다 있을 수도 없을 수도 있다(poses.json 에 적힌 것만 받는다). 없으면 art.js 의 POSE_FALLBACK 자세로 그려진다.
// 기본 12장과 달리 "그 판의 게임이 쓰는 것"만 받는다 — 게임 정의의 poses: ['grabHappy', …] (없으면 아무것도 안 받는다).
export const EXTRA_POSES = Object.keys(POSE_FALLBACK);

// 썸네일: 홈 화면 캐릭터 고르기에 바로 보이므로 처음부터 받는다(12장).
// 낮은 우선순위: 라운드 그림(높음)이 먼저 오게 한다(느린 망에서 첫 판이 썸네일 12장 뒤에 줄 서지 않게).
export const CHAR_IMG = Object.fromEntries(CHARS.map((c) => [c.id, Object.assign(new Image(), { fetchPriority: 'low', decoding: 'async', src: `art/chars/${c.id}.png` })]));

// 자세 묶음 { idle, cheer, ... } — 받은 것만 채워진다.
// id 는 숨은 속성(자세 목록 순회에 안 끼게) — art.js 가 캐릭터별 손 위치표(GRIP)를 찾을 때 쓴다.
export const CHAR_POSES = Object.fromEntries(CHARS.map((c) => [c.id, Object.defineProperty({}, 'id', { value: c.id })]));
// 있는 자세 목록 art/chars/poses.json ({ id: [자세...], "@grips": { id: { 자세: [앞발 줄] } } }) — 없는 파일을 요청해 404를 내지 않게.
let manifestReq = null;
const manifest = () => (manifestReq ??= fetch('art/chars/poses.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((have) => {
  setGrips(have['@grips']); // 선택 자세의 앞발 위치(자료) — 그림보다 먼저 들어간다
  return have;
}));

/** 이 캐릭터가 받을 자세 이름: 기본 12장 + extra 에 적힌 선택 자세 중 이 캐릭터에 그림이 있는 것. have = poses.json 내용(없으면 기본만). */
export function posesToLoad(have, id, extra = []) {
  const want = extra === 'all' ? EXTRA_POSES : EXTRA_POSES.filter((p) => extra.includes(p));
  const list = have?.[id];
  if (!Array.isArray(list)) return [...POSES];
  return [...POSES.filter((p) => list.includes(p)), ...want.filter((p) => list.includes(p))];
}
/**
 * 이 캐릭터들의 자세 그림을 받는다(앞에 둔 캐릭터부터). 모두 끝나면(성공/실패) 풀린다.
 * extra: 같이 받을 선택 자세 이름들(게임 정의의 poses) 또는 'all'(개발 도구). 그 캐릭터에 없는 자세는 요청하지 않는다.
 */
export function loadPoses(ids, { low = false, extra = [] } = {}) {
  return manifest().then((have) => Promise.all(ids.filter(Boolean).flatMap((id) => posesToLoad(have, id, extra)
    .map((p) => loadImage(`chars/${id}/${p}`, { low, key: p, map: { get: () => CHAR_POSES[id][p], set: (_, img) => (CHAR_POSES[id][p] = img) } })))));
}
/** 나·상대 다음으로 그려질 구경꾼 캐릭터 순서 (art.js가 색마다 이 순서로 배정한다) */
export function extrasFor(meId, oppId) {
  return CHARS.map((c) => c.id).filter((id) => id !== meId && id !== oppId);
}
export function applySprites(meId, oppId) {
  setSprites({ me: CHAR_POSES[meId], opp: CHAR_POSES[oppId], extras: extrasFor(meId, oppId).map((id) => CHAR_POSES[id]) });
}

// 개발 도구·스크린샷용: 모든 캐릭터 자세를 다 받은 뒤
export const loadAllPoses = () => loadPoses(CHARS.map((c) => c.id), { extra: 'all' });
