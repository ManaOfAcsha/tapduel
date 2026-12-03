// 도트 UI 부품 — 캐릭터(파스텔 + 진갈색 외곽선 + 굵은 픽셀)와 같은 화풍의 창틀·버튼·아이콘·글씨.
// 규칙은 docs/UI_STYLE.md. 한 곳(이 파일)에서 그림을 정의하고 두 군데서 쓴다:
//   · 캔버스(게임 화면): 처음 쓸 때 스프라이트 시트 한 장을 만들어 9-slice/아이콘을 잘라 그린다.
//   · HTML(홈·로비): tools/ui-sprites.mjs 가 같은 정의로 client/art/ui/*.png(3배)를 만든다 → CSS border-image.
// 그림 정의(raster*)는 DOM 없이 돈다(노드 도구에서 PNG로 굽는다). 그리기 함수만 브라우저 캔버스를 쓴다.

// ---------- 팔레트 (캐릭터에서 뽑은 색) ----------
export const UI = {
  ink: '#3a1d26', // 캐릭터 외곽선과 같은 진갈색
  cream: '#fff6e3', creamLight: '#ffffff', creamShade: '#f1dcb9', creamDeep: '#d9b98f',
  peach: '#ffb06a', peachLight: '#ffd6a6', peachShade: '#ec8b4c', peachDeep: '#bf5f35',
  mint: '#8ed9a6', mintLight: '#c9f2d5', mintShade: '#5fb882', mintDeep: '#3f8a5e',
  rose: '#ff8f96', roseLight: '#ffc9cb', roseShade: '#e8636f', roseDeep: '#b3404f',
  lilac: '#b8a2ea', lilacLight: '#ddd1f8', lilacShade: '#8f78cc', lilacDeep: '#6a54a6',
  sky: '#8ccaf2', skyLight: '#cbe8fb', skyShade: '#5ea2d6', skyDeep: '#3f77a8',
  butter: '#ffd95a', butterLight: '#fff0a8', butterShade: '#e8ac38', butterDeep: '#b97c22',
  gray: '#d8cec4', grayLight: '#eee6dd', grayShade: '#b5a89b', grayDeep: '#8c7f74',
  night: '#3b2d4f', nightLight: '#5a4874',
  heart: '#ff6b7d', heartShade: '#d9455e', heartLight: '#ffc2cb', heartEmpty: '#8e7484',
  p1: '#ff9f4a', p2: '#5aa8e8', // 나(1P) 주황 · 상대(2P) 파랑 — 게임 속 PAL.me/opp 와 같은 계열
};

// 글꼴: Galmuri11(본문) · Galmuri11 Bold(제목·숫자). 12px의 정수배(12/24/36/48)가 가장 또렷하다.
export const FONT = '"Galmuri11", system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif';
export const FONT_B = '"Galmuri11B", "Galmuri11", system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif';

// ---------- 그림 정의 ----------
const hex = (c) => {
  if (!c) return [0, 0, 0, 0];
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255, m[2] ? parseInt(m[2], 16) : 255];
};
function blank(w, h) {
  return { w, h, px: new Uint8ClampedArray(w * h * 4) };
}
function put(img, x, y, color) {
  const [r, g, b, a] = hex(color);
  const i = (y * img.w + x) * 4;
  img.px[i] = r; img.px[i + 1] = g; img.px[i + 2] = b; img.px[i + 3] = a;
}

/**
 * 둥근 모서리(2단 계단) 창틀 한 장. depth = 아래 두께(눌리는 버튼), pressed = 두께만큼 내려앉은 모양(전체 크기는 같음).
 * 반환 slice = 9-slice 경계(원본 픽셀). 가운데는 늘려도 같은 색이 되게 만든다.
 */
export function rasterFrame({ w = 12, h = 12, depth = 0, pressed = false, face, light, shade, deep, ink = UI.ink, inset = false }) {
  const H = h + depth;
  const img = blank(w, H);
  const top = pressed ? depth : 0;
  const bot = pressed ? H - 1 : H - 1; // 바닥 줄 (눌려도 바닥은 그대로)
  const faceBot = pressed ? H - 1 : h - 1; // 윗면이 끝나는 줄
  const inShape = (x, y) => {
    if (y < top || y > bot || x < 0 || x >= w) return false;
    const fromTop = y - top;
    const fromBot = bot - y;
    const edge = Math.min(fromTop, fromBot);
    if (edge === 0) return x >= 2 && x <= w - 3;
    if (edge === 1) return x >= 1 && x <= w - 2;
    return true;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < w; x++) {
      if (!inShape(x, y)) continue;
      const outline = !inShape(x - 1, y) || !inShape(x + 1, y) || !inShape(x, y - 1) || !inShape(x, y + 1);
      let c;
      if (outline) c = ink;
      else if (!pressed && depth && y >= faceBot) c = y === faceBot ? ink : deep; // 윗면과 옆면 경계 + 두께
      else if (inset) c = y === top + 1 ? shade : face;
      else if (y === top + 1) c = light;
      else if (y === faceBot - 1 && !(depth && !pressed)) c = shade;
      else if (depth && !pressed && y === faceBot - 1) c = shade;
      else c = face;
      put(img, x, y, c);
    }
  }
  const t = 3 + (pressed ? depth : 0);
  const b = 3 + (pressed ? 0 : depth);
  // face = 윗면(글씨가 놓이는 곳)의 안쪽 여백(원본 픽셀): 외곽선 1칸 + 두께(눌림이면 위, 아니면 아래)
  return { ...img, slice: { l: 3, r: 3, t, b }, face: { l: 1, r: 1, t: t - 2, b: b - 2 } };
}

// 문자 그림(한 글자 = 한 픽셀). 범례는 아래 LEGEND.
const LEGEND = {
  k: UI.ink, w: '#ffffff', c: UI.cream, C: UI.creamShade,
  r: UI.heart, R: UI.heartShade, p: UI.heartLight, e: UI.heartEmpty, E: '#6f5868',
  y: UI.butter, Y: UI.butterShade, u: UI.butterLight,
  g: UI.mint, G: UI.mintShade, m: UI.mintLight,
  o: UI.rose, O: UI.roseShade,
  s: UI.sky, S: UI.skyShade, l: UI.lilac, L: UI.lilacShade, i: UI.lilacLight,
  a: UI.peach, A: UI.peachShade, n: UI.gray, N: UI.grayShade, d: UI.night,
};
export function rasterArt(rows, legend = LEGEND) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const img = blank(w, h);
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (legend[ch]) put(img, x, y, legend[ch]); }));
  return img;
}

const ART = {
  heart: [
    '.kkk.kkk.',
    'kpprkrrrk',
    'kprrrrrrk',
    'krrrrrrRk',
    '.krrrrRk.',
    '..krrRk..',
    '...kRk...',
    '....k....',
  ],
  heartEmpty: [
    '.kkk.kkk.',
    'keeekeeek',
    'keEEEEEek',
    'keEEEEEek',
    '.keEEEek.',
    '..keEek..',
    '...kek...',
    '....k....',
  ],
  heartCrack: [
    '.kkk.kkk.',
    'kpprkrrrk',
    'kprrkrrrk',
    'krrrrkrRk',
    '.krrkrRk.',
    '..krrkk..',
    '...kRk...',
    '....k....',
  ],
  star: [
    '.....k.....',
    '....kuk....',
    '....kyk....',
    'kkkkkuykkkk',
    'kuuyyyyyyYk',
    '.kyyyyyyYk.',
    '..kyyyyyk..',
    '..kyyYyyYk.',
    '.kyyk.kyYk.',
    '.kkk...kkk.',
  ],
  starEmpty: [
    '.....k.....',
    '....kNk....',
    '....kNk....',
    'kkkkkNNkkkk',
    'kNNNNNNNNNk',
    '.kNNNNNNNk.',
    '..kNNNNNk..',
    '..kNNNNNNk.',
    '.kNNk.kNNk.',
    '.kkk...kkk.',
  ],
  hand: [ // 하이파이브 손바닥(게임 속 '✋' 대신)
    '...k.k.k.k.',
    '..kakakakak',
    '..kakakakak',
    '..kakakakak',
    '.kkaaaaaaak',
    'kakaaaaaaak',
    'kaaaaaaaaak',
    '.kaaaaaaaAk',
    '.kaaaaaaaAk',
    '..kaaaaaAk.',
    '...kkkkkk..',
  ],
  check: [
    '.......kk',
    '......kgk',
    '.kk..kgGk',
    'kgmkkgGk.',
    'kGggggk..',
    '.kGggk...',
    '..kGk....',
    '...k.....',
  ],
  cross: [
    'kk....kk',
    'kok..kok',
    '.kokkok.',
    '..kook..',
    '..kooOk.',
    '.kokkOk.',
    'kok..kOk',
    'kk....kk',
  ],
  robot: [
    '.....k.....',
    '....kyk....',
    '.....k.....',
    '.kkkkkkkkk.',
    'kssssssssSk',
    'ksdwssdwsSk',
    'ksddssddsSk',
    'kssssssssSk',
    'kSskkkkkSSk',
    '.kkkkkkkkk.',
  ],
  pause: [
    'kkk.kkk',
    'kck.kck',
    'kck.kck',
    'kck.kck',
    'kck.kck',
    'kck.kck',
    'kkk.kkk',
  ],
  note: [
    '...kkkkk',
    '...kcccC',
    '...kkkkk',
    '...k...k',
    '...k...k',
    '.kkk.kkk',
    'kcck.kck',
    'kcCk.kCk',
    '.kk...k.',
  ],
  speaker: [
    '....k...',
    '...kk..k',
    'kkkck.k.',
    'kccck..k',
    'kccck..k',
    'kkkck.k.',
    '...kk..k',
    '....k...',
  ],
  vibe: [
    '..kkkkk..',
    '..kcccC..',
    'k.kcccC.k',
    '.kkcccCk.',
    'k.kcccC.k',
    '.kkcccCk.',
    '..kcCcC..',
    '..kkkkk..',
  ],
  dice: [
    '.kkkkkkk.',
    'kccccccCk',
    'kckccckCk',
    'kccccccCk',
    'kccckccCk',
    'kccccccCk',
    'kckccckCk',
    'kCCCCCCCk',
    '.kkkkkkk.',
  ],
  mute: [
    'k......k',
    '.k....k.',
    '..k..k..',
    '...kk...',
    '...kk...',
    '..k..k..',
    '.k....k.',
    'k......k',
  ],
  crown: [
    'k....k....k',
    'kk..kyk..kk',
    'kyk.kyk.kyk',
    'kyykyuykyyk',
    'kyyyyyyyyyk',
    'kyoyyyyyoyk',
    'kYYYYYYYYYk',
    'kkkkkkkkkkk',
  ],
  arrowDown: [
    'kkkkkkk',
    'kcccccC',
    '.kcccC.',
    '..kcC..',
    '...k...',
  ],
  lampOn: [
    '.kkk.',
    'kmggk',
    'kgggk',
    'kgGGk',
    '.kkk.',
  ],
  lampOff: [
    '.kkk.',
    'kNNNk',
    'kNNNk',
    'kNNNk',
    '.kkk.',
  ],
  // 시계: 9×8 타원 — 예전 그림은 가운데 줄만 10칸이라 오른쪽 외곽선이 한 칸 떨어져 "ı" 처럼 보였다
  clock: [
    '..kkkkk..',
    '.kccccCk.',
    'kccckccCk',
    'kccckccCk',
    'kccckkkCk',
    'kccccccCk',
    '.kCCCCCk.',
    '..kkkkk..',
  ],
  // 물음표 동전(안내 열기 글씨 단추 앞에 붙는다 — HTML .link)
  help: [
    '..kkkkk..',
    '.kuyyyyk.',
    'kuykkkyyk',
    'kyyyykyyk',
    'kyyykyyyk',
    'kyyyyyyyk',
    'kyyykyyYk',
    '.kyYYYYk.',
    '..kkkkk..',
  ],
  // 아케이드 빨간 단추(지시문 시범): 위에서 본 버튼 — 보통/눌림
  padUp: [
    '....kkkkkkkk....',
    '..kkppprrrrrkk..',
    '.kpprrrrrrrrrRk.',
    'kprrrrrrrrrrrrRk',
    'kRrrrrrrrrrrrRRk',
    'kkRRrrrrrrrRRRkk',
    'kOkkRRRRRRRRkkOk',
    'kOOOkkkkkkkkOOOk',
    '.kOOOOOOOOOOOOk.',
    '..kkkkkkkkkkkk..',
  ],
  padDown: [
    '................',
    '................',
    '....kkkkkkkk....',
    '..kkrrrrrrrrkk..',
    '.kRrrrrrrrrrrRk.',
    'kRRRrrrrrrrrRRRk',
    'kOkkRRRRRRRRkkOk',
    'kOOOkkkkkkkkOOOk',
    '.kOOOOOOOOOOOOk.',
    '..kkkkkkkkkkkk..',
  ],
};

// 리본(제목 띠): 양 끝 꼬리가 뒤로 접힌 띠. 9-slice(가운데 가로로 늘림). face 색만 바꿔 여러 벌.
function rasterRibbon(face, light, shade, deep) {
  // 위 4줄 고정 · 가운데 1줄만 세로로 늘림 · 아래 5줄 고정(꼬리 홈) / 좌우 6칸 고정
  const rows = [
    '....kkkkkkkkkkkkkkkk....',
    '....kllllllllllllllk....',
    '....kffffffffffffffk....',
    'kkkkkffffffffffffffkkkkk',
    'kdddkffffffffffffffkdddk',
    '.kddkffffffffffffffkddk.',
    '..kdkffffffffffffffkdk..',
    '.kddkffffffffffffffkddk.',
    'kdddkssssssssssssssskddk'.slice(0, 5) + 'ssssssssssssss' + 'kdddk',
    'kkkkkkkkkkkkkkkkkkkkkkkk',
  ];
  const img = rasterArt(rows, { k: UI.ink, l: light, f: face, s: shade, d: deep });
  return { ...img, slice: { l: 6, r: 6, t: 4, b: 5 }, face: { l: 5, r: 5, t: 1, b: 1 } };
}

// ---------- 발자국 (12지신) ----------
// 리듬 게임에서 "내가 친 탭"을 점 대신 내 캐릭터 발자국으로 찍는다(회장 피드백: "각 캐릭터 발자국으로 귀엽게").
// 문자 그림(글자 뜻은 rasterFootRows): '#' 털/굽 · 'p' 분홍 젤리 · 'w'/'h' 반짝 점 · 's' 무늬 · 'x' 잉크. 외곽선(잉크 1칸, 4방향)은 자동.
// 한 가족 규칙(회장 피드백 "더 귀엽게"): 콩 같은 둥근 발가락 · 큰 젤리 발바닥(분홍+반짝 1칸) · 가는 가시·떨어진 점 없음 · 안쪽 11×12칸 안.
// 발가락이 위(앞), 왼발 모양. 오른발은 좌우 뒤집어 그린다(footprint(..., { flip })).
// 색 = 캐릭터 그림에서 뽑은 대표 색(art/chars/<id>.png).
export const FOOT_COLOR = {
  rat: '#b9a6c8', ox: '#c48464', tiger: '#f6a85c', rabbit: '#f4aec4', dragon: '#86d0ac', snake: '#c0a0d8',
  horse: '#e2b07e', sheep: '#e4d4bc', monkey: '#b87862', rooster: '#f4d86c', dog: '#f0c890', pig: '#f6b8bc',
};
// 고른 후보만 여기에(A/B/C 비교·다른 후보: client/preview/footprints-ab.js + footprints.html — preview/ 는 로컬 전용, 커밋 안 됨)
const FOOT = {
  // 쥐: 후보 C (회장 선택 2026-11-22)
  rat: [
    '..##.##..',
    '..##.##..',
    '#.......#',
    '.........',
    '..#####..',
    '.#phpp##.',
    '.#pppp#..',
    '..####...',
  ],
  // 소: 후보 A (회장 선택 2026-11-22)
  ox: [
    '.###.###.',
    '####.####',
    '####.####',
    '####.####',
    '####.####',
    '.###.###.',
    '..##.##..',
  ],
  // 호랑이: 후보 B (회장 선택 2026-11-22)
  tiger: [
    '...##.##...',
    '...##.##...',
    '##.......##',
    '##.......##',
    '...........',
    '...#s#s#...',
    '..##ppp##..',
    '.s#phppp#s.',
    '.#ppppppp#.',
    '..###.###..',
  ],
  // 토끼: 후보 B (회장 선택 2026-11-22)
  rabbit: [
    '...###...',
    '##.###.##',
    '##.....##',
    '.........',
    '..#####..',
    '.##ppp##.',
    '.#phppp#.',
    '.#ppppp#.',
    '.#ppppp#.',
    '.##ppp##.',
    '..#####..',
  ],
  // 용: 후보 C (회장 선택 2026-11-22)
  dragon: [
    'x....x....x',
    '...........',
    '##..###..##',
    '###.###.###',
    '.##.###.##.',
    '.#########.',
    '.##phpp###.',
    '..##ppp##..',
    '...#####...',
  ],
  // 뱀: 후보 B (회장 선택 2026-11-22)
  snake: [
    '....###..',
    '...#w###.',
    '..###....',
    '..##.....',
    '..###....',
    '...####..',
    '.....###.',
    '......##.',
    '.....###.',
    '.#####...',
    '..##.....',
  ],
  // 말: 후보 C (회장 선택 2026-11-22)
  horse: [
    '..#######..',
    '.#w#######.',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '.###...###.',
    '..##...##..',
  ],
  // 양: 후보 A (회장 선택 2026-11-22)
  sheep: [
    '..#...#..',
    '.##...##.',
    '.##...##.',
    '###...###',
    '###...###',
    '###...###',
    '.##...##.',
  ],
  // 원숭이: 후보 B (회장 선택 2026-11-22)
  monkey: [
    '...##.##...',
    '.#.##.##.#.',
    '##.##.##.##',
    '###########',
    '##ppppppp##',
    '#pphppppp##',
    '##ppppppp#.',
    '.##ppppp##.',
    '..#######..',
  ],
  // 닭: 후보 A (회장 선택 2026-11-22)
  rooster: [
    '#...#...#',
    '.#..#..#.',
    '..#.#.#..',
    '...###...',
    '....#....',
    '....#....',
    '....#....',
    '...#.....',
  ],
  // 개: 후보 C (회장 선택 2026-11-22)
  dog: [
    '...##.##...',
    '..###.###..',
    '..###.###..',
    '##.......##',
    '##.......##',
    '...........',
    '...#####...',
    '..##ppp##..',
    '.##phppp##.',
    '.#ppppppp#.',
    '.##ppppp##.',
    '..#######..',
  ],
  // 돼지: 후보 B (회장 선택 2026-11-22)
  pig: [
    '.###...###.',
    '#####.#####',
    '#w###.#w###',
    '#####.#####',
    '.####.####.',
    '..###.###..',
    '...##.##...',
    '....#.#....',
  ],
};
export const FOOT_IDS = Object.keys(FOOT);
const mixHex = (a, b, k) => {
  const A = hex(a);
  const B = hex(b);
  return `#${[0, 1, 2].map((i) => Math.round(A[i] + (B[i] - A[i]) * k).toString(16).padStart(2, '0')).join('')}`;
};
// 젤리(분홍 발바닥) 색 — 12장 공통이라 한 가족으로 보인다
export const FOOT_JELLY = { p: '#ff9db0', h: '#ffe3ea', s: '#ec7d96' };
/**
 * 발자국 한 장 — 문자 그림에 외곽선(4방향 1칸)·밝은 줄·그늘을 붙인다.
 * '#' 털/굽(캐릭터 색, 위 줄 밝게·아래 줄 그늘 자동) · 'w' 반짝 점(흰빛) · 's' 무늬(진한 털색) · 'p' 분홍 젤리 · 'h' 젤리 반짝 점 · 'x' 잉크 점
 */
export function rasterFootRows(rows, base) {
  const iw = Math.max(...rows.map((r) => r.length));
  const ih = rows.length;
  const w = iw + 2;
  const h = ih + 2;
  const at = (x, y) => rows[y - 1]?.[x - 1] ?? '.';
  const fill = (x, y) => '#wsph'.includes(at(x, y));
  const fur = (x, y) => '#ws'.includes(at(x, y));
  const jel = (x, y) => 'ph'.includes(at(x, y));
  const light = mixHex(base, '#ffffff', 0.5);
  const shade = mixHex(base, UI.ink, 0.22);
  const shine = mixHex(base, '#ffffff', 0.85);
  const img = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = at(x, y);
      let c = null;
      if (ch === '#') {
        const up = fur(x, y - 1);
        const dn = fur(x, y + 1);
        c = !up && dn ? light : up && !dn && fur(x, y - 2) ? shade : base;
      } else if (ch === 'w') c = shine;
      else if (ch === 's') c = mixHex(base, UI.ink, 0.45);
      else if (ch === 'h') c = FOOT_JELLY.h;
      else if (ch === 'p') c = jel(x, y - 1) && !jel(x, y + 1) && jel(x, y - 2) ? FOOT_JELLY.s : FOOT_JELLY.p;
      else if (ch === 'x' || fill(x - 1, y) || fill(x + 1, y) || fill(x, y - 1) || fill(x, y + 1)) c = UI.ink;
      if (c) put(img, x, y, c);
    }
  }
  return img;
}
export const rasterFoot = (id, base = FOOT_COLOR[id]) => rasterFootRows(FOOT[id], base);

const F = (o) => rasterFrame({ w: 12, h: 12, ...o });
const KIND = {
  peach: { face: UI.peach, light: UI.peachLight, shade: UI.peachShade, deep: UI.peachDeep },
  mint: { face: UI.mint, light: UI.mintLight, shade: UI.mintShade, deep: UI.mintDeep },
  rose: { face: UI.rose, light: UI.roseLight, shade: UI.roseShade, deep: UI.roseDeep },
  lilac: { face: UI.lilac, light: UI.lilacLight, shade: UI.lilacShade, deep: UI.lilacDeep },
  sky: { face: UI.sky, light: UI.skyLight, shade: UI.skyShade, deep: UI.skyDeep },
  butter: { face: UI.butter, light: UI.butterLight, shade: UI.butterShade, deep: UI.butterDeep },
  cream: { face: UI.cream, light: UI.creamLight, shade: UI.creamShade, deep: UI.creamDeep },
  gray: { face: UI.gray, light: UI.grayLight, shade: UI.grayShade, deep: UI.grayDeep, ink: UI.grayDeep },
};

/** 모든 그림 정의 { 이름: { w, h, px, slice? } } — 시트와 PNG가 같은 것을 쓴다 */
export function rasterAll() {
  const out = {};
  out.panel = F({ ...KIND.cream, depth: 2 });
  out.panelFlat = F({ ...KIND.cream });
  out.panelDark = F({ face: '#3b2d4fd9', light: '#5a4874d9', shade: '#2e2240d9', deep: '#2e2240d9' });
  out.field = F({ ...KIND.cream, inset: true });
  out.gauge = F({ face: '#5a4874', light: '#5a4874', shade: '#3b2d4f', deep: '#3b2d4f', inset: true });
  out.tile = F({ ...KIND.cream, depth: 2 });
  out.tileOn = F({ ...KIND.butter, depth: 2 });
  for (const k of ['peach', 'mint', 'rose', 'lilac', 'sky', 'butter', 'cream']) {
    out[`btn_${k}`] = F({ ...KIND[k], depth: 2 });
    out[`btn_${k}_p`] = F({ ...KIND[k], depth: 2, pressed: true });
  }
  out.btn_off = F({ ...KIND.gray, depth: 2 });
  out.badge = F({ ...KIND.lilac, depth: 1 });
  out.tag_p1 = F({ face: UI.p1, light: UI.peachLight, shade: UI.peachShade, deep: UI.peachDeep });
  out.tag_p2 = F({ face: UI.p2, light: UI.skyLight, shade: UI.skyShade, deep: UI.skyDeep });
  out.tag_rose = F({ ...KIND.rose });
  out.tag_butter = F({ ...KIND.butter });
  out.tag_mint = F({ ...KIND.mint });
  out.ribbon_rose = rasterRibbon(UI.rose, UI.roseLight, UI.roseShade, UI.roseDeep);
  out.ribbon_mint = rasterRibbon(UI.mint, UI.mintLight, UI.mintShade, UI.mintDeep);
  out.ribbon_lilac = rasterRibbon(UI.lilac, UI.lilacLight, UI.lilacShade, UI.lilacDeep);
  out.ribbon_butter = rasterRibbon(UI.butter, UI.butterLight, UI.butterShade, UI.butterDeep);
  out.ribbon_peach = rasterRibbon(UI.peach, UI.peachLight, UI.peachShade, UI.peachDeep);
  for (const [k, rows] of Object.entries(ART)) out[k] = rasterArt(rows);
  for (const id of FOOT_IDS) out[`fp_${id}`] = rasterFoot(id);
  return out;
}

// ---------- 브라우저: 스프라이트 시트 ----------
let SHEET = null;
function sheet() {
  if (SHEET) return SHEET;
  const all = rasterAll();
  const atlas = {};
  const PAD = 2;
  let x = PAD;
  let y = PAD;
  let rowH = 0;
  const MAXW = 256;
  for (const [k, img] of Object.entries(all)) {
    if (x + img.w + PAD > MAXW) { x = PAD; y += rowH + PAD; rowH = 0; }
    atlas[k] = { x, y, w: img.w, h: img.h, slice: img.slice, face: img.face };
    x += img.w + PAD;
    rowH = Math.max(rowH, img.h);
  }
  const c = document.createElement('canvas');
  c.width = MAXW;
  c.height = y + rowH + PAD;
  const cg = c.getContext('2d');
  for (const [k, img] of Object.entries(all)) cg.putImageData(new ImageData(img.px, img.w, img.h), atlas[k].x, atlas[k].y);
  SHEET = { canvas: c, atlas };
  return SHEET;
}
export function spriteSheet() {
  return sheet();
}

let FACES = null;
/**
 * 9-slice 창틀의 윗면(글씨가 놓이는 면) 상자 — 외곽선·두께(눌림이면 위쪽)를 뺀 곳. 글씨를 세로 가운데에 놓을 때 쓴다.
 * 돌려주는 값: { x, y, w, h, cx, cy } (논리 좌표). 모르는 이름이면 상자 그대로.
 */
export function nineFace(name, x, y, w, h, u = 2) {
  FACES ??= Object.fromEntries(Object.entries(rasterAll()).map(([k, v]) => [k, v.face]));
  const f = FACES[name] ?? { l: 0, r: 0, t: 0, b: 0 };
  const fx = x + f.l * u;
  const fy = y + f.t * u;
  const fw = w - (f.l + f.r) * u;
  const fh = h - (f.t + f.b) * u;
  return { x: fx, y: fy, w: fw, h: fh, cx: fx + fw / 2, cy: fy + fh / 2 };
}

/** 9-slice 창틀. (x, y, w, h) 논리 좌표, u = 원본 1픽셀의 논리 크기(기본 2). */
export function nine(g, name, x, y, w, h, u = 2, alpha = 1) {
  const { canvas, atlas } = sheet();
  const a = atlas[name];
  if (!a) return;
  globalThis.__uiqaNine?.(g, name, x, y, w, h, a.face ? nineFace(name, x, y, w, h, u) : null); // 화면 검사기: 글씨 세로 가운데 판정용
  const { l, r, t, b } = a.slice ?? { l: 3, r: 3, t: 3, b: 3 };
  const cw = a.w - l - r;
  const ch = a.h - t - b;
  const L = l * u, R = r * u, T = t * u, B = b * u;
  const mw = Math.max(0, w - L - R);
  const mh = Math.max(0, h - T - B);
  g.save();
  g.imageSmoothingEnabled = false;
  if (alpha !== 1) g.globalAlpha *= alpha;
  const piece = (sx, sy, sw, sh, dx, dy, dw, dh) => { if (sw > 0 && sh > 0 && dw > 0 && dh > 0) g.drawImage(canvas, a.x + sx, a.y + sy, sw, sh, dx, dy, dw, dh); };
  // 살짝 겹쳐 그려 소수 배율에서 이음매가 비지 않게
  const o = 0.02;
  piece(0, 0, l, t, x, y, L + o, T + o);
  piece(l, 0, cw, t, x + L, y, mw + o, T + o);
  piece(l + cw, 0, r, t, x + L + mw, y, R, T + o);
  piece(0, t, l, ch, x, y + T, L + o, mh + o);
  piece(l, t, cw, ch, x + L, y + T, mw + o, mh + o);
  piece(l + cw, t, r, ch, x + L + mw, y + T, R, mh + o);
  piece(0, t + ch, l, b, x, y + T + mh, L + o, B);
  piece(l, t + ch, cw, b, x + L, y + T + mh, mw + o, B);
  piece(l + cw, t + ch, r, b, x + L + mw, y + T + mh, R, B);
  g.restore();
}

/** 아이콘 한 장. anchor: 'center' | 'left' | 'right' | 'bottom' */
export function spr(g, name, x, y, u = 2, { anchor = 'center', alpha = 1, flip = false } = {}) {
  const { canvas, atlas } = sheet();
  const a = atlas[name];
  if (!a) return;
  const w = a.w * u;
  const h = a.h * u;
  let dx = x - w / 2;
  let dy = y - h / 2;
  if (anchor === 'left') dx = x;
  else if (anchor === 'right') dx = x - w;
  else if (anchor === 'bottom') dy = y - h;
  else if (anchor === 'topleft') { dx = x; dy = y; }
  g.save();
  g.imageSmoothingEnabled = false;
  if (alpha !== 1) g.globalAlpha *= alpha;
  if (flip) {
    g.translate(dx + w, dy);
    g.scale(-1, 1);
    g.drawImage(canvas, a.x, a.y, a.w, a.h, 0, 0, w, h);
  } else g.drawImage(canvas, a.x, a.y, a.w, a.h, dx, dy, w, h);
  g.restore();
}
/**
 * 캐릭터 발자국 하나. (x, y) = 가운데, size = 논리 px 기준 크기(12칸 그림 → size 24 = 한 칸 2px).
 * rot = 돌림(라디안, 발가락이 가리키는 쪽: 0 = 위, π/2 = 오른쪽), flip = 오른발(좌우 뒤집기),
 * pressed = 방금 찍힘("콩": 납작하게 퍼짐), squash = 직접 찌그러짐(+ 납작, - 길쭉), scale = 추가 배율.
 */
export function footprint(g, charId, x, y, size = 24, { alpha = 1, rot = 0, pressed = false, flip = false, squash = 0, scale = 1 } = {}) {
  const { canvas, atlas } = sheet();
  const a = atlas[`fp_${charId}`] ?? atlas.fp_dog;
  if (!a) return;
  const u = Math.max(1, Math.round(size / 12));
  const s = pressed && !squash ? 0.25 : squash;
  g.save();
  g.imageSmoothingEnabled = false;
  if (alpha !== 1) g.globalAlpha *= alpha;
  g.translate(Math.round(x), Math.round(y));
  g.scale(scale * (1 + s), scale * (1 - s)); // 찌그러짐은 화면 기준(돌리기 전) — 돌린 발자국도 "콩"은 옆으로 납작
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  const w = a.w * u;
  const h = a.h * u;
  g.drawImage(canvas, a.x, a.y, a.w, a.h, -Math.round(w / 2), -Math.round(h / 2), w, h);
  g.restore();
}
/** 발자국 "콩" 찍힘 움직임(계단식 3단): 찍은 지 age ms → { scale, squash } */
export function footPop(age) {
  if (!(age >= 0) || age >= 210) return { scale: 1, squash: 0 };
  if (age < 70) return { scale: 1.2, squash: 0.2 }; // 콩! 납작하게 퍼짐
  if (age < 140) return { scale: 1.08, squash: -0.08 }; // 통 — 살짝 길쭉하게 튐
  return { scale: 1.04, squash: 0 };
}
export function sprSize(name, u = 2) {
  const a = sheet().atlas[name];
  return a ? { w: a.w * u, h: a.h * u } : { w: 0, h: 0 };
}

// ---------- 픽셀 글씨 ----------
// Galmuri11 은 12px 에서 글꼴 한 칸 = 1px 인 도트 글꼴이다. 그래서 글씨를 "12px 로 정수 좌표에 한 번 찍어(구워) 두고,
// 원하는 크기로 이웃 픽셀 확대(imageSmoothing 끔)" 해서 그린다 → 어떤 크기·기기 배율에서도 번짐 없는 네모 도트.
//   · 외곽선 = 글꼴 한 칸 8방향(둥근 strokeText 없음) + 아래 그림자 한 칸 — 구울 때 픽셀로 직접 칠한다.
//   · 세로 'middle' = 실제 글자 모양(한글 '가'의 잉크 상자) 가운데. 글꼴 em 가운데가 아니다(Galmuri 는 em 가운데가
//     글자 가운데보다 크기의 약 1/10 아래라 리본·버튼 안 글씨가 위로 떠 보였다 — 회장 피드백 "패배… 글자가 위로 치우침").
//   · 구운 글씨는 (글자·색·외곽선·굵기)마다 캐시. 크기는 확대만 하므로 크기가 바뀌어도(튀어나오는 글씨) 다시 굽지 않는다.
//   · 크기는 6의 배수로 맞춘다(글꼴 한 칸 = 0.5px 단위) — 도트 크기가 들쭉날쭉하지 않게. 12 미만은 12.
const BASE = 12;
const FAMILY = { false: '"Galmuri11"', true: '"Galmuri11B"' };
const GLYPHS = new Map();
const GLYPH_MAX = 600;
const NORMALIZE = { '−': '-', '–': '-', ' ': ' ' }; // 글꼴에 없는(굵은 글꼴) 비슷한 글자
let MEASURE = null;
function newCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined' && document.createElement) return Object.assign(document.createElement('canvas'), { width: w, height: h });
  return null;
}
function measurer() {
  if (MEASURE === null) MEASURE = newCanvas(4, 4)?.getContext('2d', { willReadFrequently: true }) ?? false;
  return MEASURE;
}
const REF = { false: null, true: null }; // 굵기별 '가' 잉크 위·아래(글자 기준선에서, 12px 원본 픽셀)
// 글꼴이 늦게 도착하면(대신 그린 글꼴로 구운 것) 캐시를 비운다
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => { GLYPHS.clear(); REF.false = REF.true = null; });
const COLORS = new Map();
function rgba(c) {
  let v = COLORS.get(c);
  if (v) return v;
  const m = measurer();
  m.fillStyle = '#000';
  m.fillStyle = c;
  const s = m.fillStyle;
  let r = 0, gg = 0, b = 0, a = 255;
  const h = /^#([0-9a-f]{6})$/i.exec(s);
  if (h) {
    const n = parseInt(h[1], 16);
    r = n >> 16; gg = (n >> 8) & 255; b = n & 255;
  } else {
    const q = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(s);
    if (q) { r = +q[1]; gg = +q[2]; b = +q[3]; a = q[4] === undefined ? 255 : Math.round(+q[4] * 255); }
  }
  v = [r, gg, b, a];
  COLORS.set(c, v);
  return v;
}
/** 글자 크기 → 실제로 쓰는 크기(6의 배수, 최소 12) */
export const pxSize = (size) => Math.max(BASE, Math.round(size / 6) * 6);

function bake(s, bold, fill, outline, shadow) {
  const key = `${bold ? 1 : 0}|${fill}|${outline ?? ''}|${shadow ?? ''}|${s}`;
  const hit = GLYPHS.get(key);
  if (hit) return hit;
  const m = measurer();
  m.font = `${BASE}px ${FAMILY[bold]}`;
  const mt = m.measureText(s);
  const L = Math.max(0, Math.ceil(mt.actualBoundingBoxLeft || 0));
  const R = Math.max(Math.ceil(mt.width), Math.ceil(mt.actualBoundingBoxRight || 0));
  const A = Math.ceil(mt.fontBoundingBoxAscent || 10) + 1;
  const D = Math.ceil(mt.fontBoundingBoxDescent || 7) + 1;
  const o = outline ? 1 : 0;
  const sh = outline ? (shadow === false ? 0 : 1) : shadow ? 1 : 0;
  const w = L + R + 2 * o + 1;
  const h = A + D + 2 * o + sh;
  const c = newCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.font = m.font;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.fillStyle = '#000';
  const ox = o + L;
  const base = o + A;
  x.fillText(s, ox, base);
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  const mask = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0, n = w * h; i < n; i++) {
    if (d[i * 4 + 3] >= 128) {
      mask[i] = 1;
      const px = i % w;
      const py = (i - px) / w;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
  }
  const at = (px, py) => px >= 0 && py >= 0 && px < w && py < h && mask[py * w + px] === 1;
  const F = rgba(fill);
  const O = outline ? rgba(outline) : null;
  const S = !outline && shadow ? rgba(shadow) : null;
  const dyMax = sh ? 2 : 1;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      let col = null;
      if (mask[i]) col = F;
      else if (O) {
        // 8방향 한 칸 외곽선 + (그림자) 한 칸 더 아래
        for (let dy = -1; dy <= dyMax && !col; dy++) {
          for (let dx = -1; dx <= 1; dx++) if (at(px + dx, py - dy)) { col = O; break; }
        }
      } else if (S && at(px, py - 1)) col = S;
      const j = i * 4;
      if (col) { d[j] = col[0]; d[j + 1] = col[1]; d[j + 2] = col[2]; d[j + 3] = col[3]; } else d[j + 3] = 0;
    }
  }
  x.putImageData(img, 0, 0);
  c.__ptext = true; // 화면 검사기: 이 그림은 "그림"이 아니라 글씨로 센다
  const out = { c, w, h, ox, base, adv: mt.width, ink: x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 }, pad: o, sh };
  if (GLYPHS.size >= GLYPH_MAX) GLYPHS.delete(GLYPHS.keys().next().value);
  GLYPHS.set(key, out);
  return out;
}
function refInk(bold) {
  if (!REF[bold]) {
    const b = bake('가', bold, '#000', null, null);
    REF[bold] = b.ink ? { top: b.ink.y0 - b.base, bot: b.ink.y1 - b.base } : { top: -8, bot: 0 };
  }
  return REF[bold];
}

/**
 * 도트 글씨. 돌려주는 값 = 실제로 그린 글자(maxW 로 말줄임됐을 수 있음).
 *   size      글자 크기(논리 px). 6의 배수로 맞춰 그린다(12·24·36·48 이 가장 또렷). 최소 12.
 *   color     글자색 · outline 외곽선 색(없으면 외곽선 없음)
 *   shadow    outline 이 있을 때 false 면 아래 그림자 줄 생략 / outline 이 없을 때 색을 주면 한 칸 아래 그림자
 *   bold      Galmuri11 Bold · align 'left'|'center'|'right'
 *   baseline  'middle'(글자 모양의 세로 가운데 = y) | 'top' | 'bottom' | 'alphabetic'
 *   maxW      넘치면 말줄임(…)
 *   px        (예전 인자 — 무시) 외곽선은 언제나 글꼴 한 칸.
 */
export function ptext(g, s, x, y, { size = 12, color = UI.ink, outline = null, shadow = null, bold = false, align = 'center', baseline = 'middle', maxW } = {}) {
  s = String(s).replace(/[−– ]/g, (ch) => NORMALIZE[ch]);
  size = pxSize(size);
  const k = size / BASE;
  const m = measurer();
  if (!m || typeof color !== 'string' || (outline && typeof outline !== 'string')) return vectorText(g, s, x, y, { size, color, outline, shadow, bold, align, baseline, maxW });
  if (maxW) {
    m.font = `${BASE}px ${FAMILY[!!bold]}`;
    if (m.measureText(s).width * k > maxW) {
      let t = s;
      while (t.length > 1 && m.measureText(`${t}…`).width * k > maxW) t = t.slice(0, -1);
      s = `${t}…`;
    }
  }
  if (!s.trim()) return s;
  const b = bake(s, !!bold, color, outline, shadow);
  const ref = refInk(!!bold);
  // 가운데 정렬: 글자 폭(advance) 가운데. 단, 기호·숫자 한 글자는 보이는 모양(잉크) 가운데 — 글꼴 폭에 든 오른쪽 여백 1칸 탓에
  // 큰 한 글자(원판 위 "?", 카운트다운 숫자)가 눈에 띄게 왼쪽으로 쏠린다. 여러 글자는 숫자가 바뀔 때 흔들리지 않게 폭 기준 그대로.
  const one = align === 'center' && b.ink && [...s].length === 1;
  const ax = one ? (b.ink.x0 + b.ink.x1) / 2 - b.ox : align === 'center' ? b.adv / 2 : align === 'right' || align === 'end' ? b.adv : 0;
  const ay = baseline === 'middle' ? (ref.top + ref.bot) / 2 : baseline === 'top' || baseline === 'hanging' ? ref.top : baseline === 'bottom' || baseline === 'ideographic' ? ref.bot : 0;
  let dx = x - (b.ox + ax) * k;
  let dy = y - (b.base + ay) * k;
  // 기기 픽셀에 맞춰 놓는다(돌리지 않은 경우) — 글꼴 칸 경계가 기기 픽셀 경계에 오도록
  const t = g.getTransform?.();
  if (t && !t.b && !t.c && t.a > 0 && t.d > 0) {
    dx = (Math.round(t.a * dx + t.e) - t.e) / t.a;
    dy = (Math.round(t.d * dy + t.f) - t.f) / t.d;
  }
  const prev = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  if (globalThis.__uiqaText && b.ink) {
    const e = b.pad;
    globalThis.__uiqaText(g, {
      str: s, font: `${size}px ${FAMILY[!!bold]}`, size, align, x, y, color, maxW,
      box: { x0: dx + (b.ink.x0 - e) * k, y0: dy + (b.ink.y0 - e) * k, x1: dx + (b.ink.x1 + e) * k, y1: dy + (b.ink.y1 + e + (e ? b.sh : 0)) * k },
      ink: { x0: dx + b.ink.x0 * k, y0: dy + b.ink.y0 * k, x1: dx + b.ink.x1 * k, y1: dy + b.ink.y1 * k },
    });
  }
  g.drawImage(b.c, dx, dy, b.w * k, b.h * k);
  g.imageSmoothingEnabled = prev;
  return s;
}
// 캔버스를 만들 수 없는 곳(노드 검사기의 가짜 캔버스)용: 예전처럼 fillText 를 여러 번
function vectorText(g, s, x, y, { size, color, outline, shadow, bold, align, baseline, maxW }) {
  g.save();
  g.font = `${size}px ${bold ? FONT_B : FONT}`;
  g.textAlign = align;
  g.textBaseline = baseline;
  if (maxW && g.measureText(s).width > maxW) {
    let t = s;
    while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
    s = `${t}…`;
  }
  const d = size / BASE;
  if (outline) {
    g.fillStyle = outline;
    if (shadow !== false) for (const ox of [-d, 0, d]) g.fillText(s, x + ox, y + 2 * d);
    for (const [ox, oy] of [[-d, -d], [0, -d], [d, -d], [-d, 0], [d, 0], [-d, d], [0, d], [d, d]]) g.fillText(s, x + ox, y + oy);
  } else if (shadow) {
    g.fillStyle = shadow;
    g.fillText(s, x, y + d);
  }
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.restore();
  return s;
}
/**
 * 도트 글씨의 보이는 상자(외곽선·그림자 포함, 논리 px) — ptext(s, x, y, {align:'center', baseline:'middle'}) 를 그릴 때
 * (x, y) 기준 상대 좌표 { x0, y0, x1, y1 }. 줄바꿈(\n)은 centerLines 처럼 줄 간격 pxSize(size)+gap 으로 쌓는다.
 * 효과 글씨를 폭발·말풍선에 맞춰 틀 크기를 정할 때 쓴다(art.js burstLabel·pxBubble 자동 크기).
 */
export function textBox(s, { size = 12, bold = true, outline = true, shadow = null, gap = 4 } = {}) {
  const lines = String(s).split('\n');
  size = pxSize(size);
  const k = size / BASE;
  const lh = size + gap;
  const m = measurer();
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  lines.forEach((raw, i) => {
    const l = raw.replace(/[−– ]/g, (ch) => NORMALIZE[ch]);
    const oy = (i - (lines.length - 1) / 2) * lh;
    let b = null;
    if (m && l.trim()) b = bake(l, !!bold, '#000', outline ? '#000' : null, shadow);
    if (!b || !b.ink) {
      // 측정 캔버스가 없는 곳(노드 검사기): 대략 — 폭 = 글자 수 × 크기, 높이 = 크기
      const w = (m ? 0 : [...l].length * size) / 2 + (outline ? k : 0);
      x0 = Math.min(x0, -w); x1 = Math.max(x1, w);
      y0 = Math.min(y0, oy - size / 2 - k); y1 = Math.max(y1, oy + size / 2 + 2 * k);
      return;
    }
    const ref = refInk(!!bold);
    const one = b.ink && [...l].length === 1;
    const ax = one ? (b.ink.x0 + b.ink.x1) / 2 - b.ox : b.adv / 2;
    const ay = (ref.top + ref.bot) / 2;
    const e = b.pad;
    const dx = -(b.ox + ax) * k;
    const dy = oy - (b.base + ay) * k;
    x0 = Math.min(x0, dx + (b.ink.x0 - e) * k);
    x1 = Math.max(x1, dx + (b.ink.x1 + e) * k);
    y0 = Math.min(y0, dy + (b.ink.y0 - e) * k);
    y1 = Math.max(y1, dy + (b.ink.y1 + e + (e ? b.sh : 0)) * k);
  });
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
/** 도트 글씨 폭(논리 px) — ptext 와 같은 크기 맞춤을 쓴다 */
export function textW(g, s, size = 12, bold = false) {
  size = pxSize(size);
  const m = measurer();
  if (m) {
    m.font = `${BASE}px ${FAMILY[!!bold]}`;
    return m.measureText(String(s)).width * (size / BASE);
  }
  g.save();
  g.font = `${size}px ${bold ? FONT_B : FONT}`;
  const w = g.measureText(String(s)).width;
  g.restore();
  return w;
}

// ---------- 도트 도형 ----------
/** 원 둘레를 u 크기 네모로 찍은 고리 (지시문 파문·금지 표시) */
export function pxRing(g, cx, cy, r, color, u = 2, thick = 1) {
  g.fillStyle = color;
  const seen = new Set();
  for (let t = 0; t < thick; t++) {
    const rr = r - t * u;
    const n = Math.max(12, Math.ceil((2 * Math.PI * rr) / u));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = Math.round((cx + Math.cos(a) * rr) / u);
      const py = Math.round((cy + Math.sin(a) * rr) / u);
      const k = `${px},${py}`;
      if (seen.has(k)) continue;
      seen.add(k);
      g.fillRect(px * u - u / 2, py * u - u / 2, u, u);
    }
  }
}
/** u 크기 네모로 찍은 직선 */
export function pxLine(g, x1, y1, x2, y2, color, u = 2, thick = 1) {
  g.fillStyle = color;
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / u));
  for (let i = 0; i <= n; i++) {
    const x = Math.round((x1 + ((x2 - x1) * i) / n) / u) * u;
    const y = Math.round((y1 + ((y2 - y1) * i) / n) / u) * u;
    g.fillRect(x - (u * thick) / 2, y - (u * thick) / 2, u * thick, u * thick);
  }
}

/** 도트 게이지: 어두운 홈 + 계단 채움(u 단위) + 윗줄 하이라이트. k = 0..1 */
export function pgauge(g, x, y, w, h, k, color = UI.peach, light = UI.peachLight, u = 2) {
  nine(g, 'gauge', x, y, w, h, u);
  const inner = 2 * u;
  const iw = w - inner * 2;
  const fw = Math.round((iw * Math.max(0, Math.min(1, k))) / u) * u;
  if (fw <= 0) return;
  g.fillStyle = color;
  g.fillRect(x + inner, y + inner, fw, h - inner * 2);
  g.fillStyle = light;
  g.fillRect(x + inner, y + inner, fw, u);
  g.fillStyle = 'rgba(58,29,38,0.25)';
  g.fillRect(x + inner, y + h - inner - u, fw, u);
}

/** 도트 버튼(9-slice + 글씨). state: 'normal' | 'pressed' | 'off' */
export function pbutton(g, kind, x, y, w, h, text, { state = 'normal', size = 24, icon, u = 2, color } = {}) {
  const name = state === 'off' ? 'btn_off' : state === 'pressed' ? `btn_${kind}_p` : `btn_${kind}`;
  nine(g, name, x, y, w, h, u);
  const cy = nineFace(name, x, y, w, h, u).cy; // 윗면 가운데(눌리면 두께만큼 내려감)
  const fg = state === 'off' ? UI.grayDeep : color ?? UI.ink;
  if (icon) {
    const iw = sprSize(icon, u).w;
    const tw = textW(g, text, size, true);
    const gap = 6;
    const sx = x + w / 2 - (iw + gap + tw) / 2;
    spr(g, icon, sx + iw / 2, cy, u, { alpha: state === 'off' ? 0.5 : 1 });
    ptext(g, text, sx + iw + gap, cy, { size, bold: true, color: fg, align: 'left' });
  } else ptext(g, text, x + w / 2, cy, { size, bold: true, color: fg });
}
