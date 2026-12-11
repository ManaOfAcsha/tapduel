import { connect } from './net.js';
import * as nearby from './nearby.js';
import { mulberry32 } from './rng.js';
import { START_HEARTS } from './games/catalog.js';
import { W, H } from './games/util.js';
import { PAL, bean, sky, setScene, sceneLight, hushLabels, loadPics, sceneKeys, lockPics, unlockPics, loadVersions, spriteSetsInUse, setPixelBase, drawCrisp } from './games/art.js';
import { createFx } from './fx.js';
import * as SFX from './sfx.js';
import { music } from './music.js';
import { CHARS } from './games/chars.js';
import { CHAR_IMG, CHAR_POSES, applySprites, loadPoses, extrasFor } from './charsprites.js';
import { emptyLog, NOOP_FX } from './games/sim.js';
import { UI, nine, nineFace, spr, sprSize, ptext, textW, pxRing, pxLine, pgauge, pbutton } from './pixel.js';

const { unlock } = SFX;
// 설정(음악·효과음·진동) — localStorage에 '0'/'1'. 기본은 모두 켬.
const opts = { music: load('opt.music') !== '0', sfx: load('opt.sfx') !== '0', vibe: load('opt.vibe') !== '0' };
const sfx = (name) => { if (opts.sfx) SFX.sfx(name); };
const vibe = (ms) => { if (opts.vibe) navigator.vibrate?.(ms); };
music.init();
music.setClock((serverMs) => net.toLocal(serverMs));
music.setVolume(undefined, opts.sfx ? 1 : 0); // 스팅어도 효과음 버스라 효과음 끄면 같이 꺼진다
const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const g = canvas.getContext('2d');
const fx = createFx(sfx);
loadVersions(); // 그림 주소 해시(오래 캐시용) — 첫 라운드 전에 받아 둔다

const state = {
  screen: 'home', // home | lobby | game
  you: 0,
  code: null,
  players: [],
  round: null, // 진행 중인 라운드
  over: null, // 매치 결과
  pointers: new Set(), // 지금 화면에 닿아 있는 손가락
  lastPos: undefined, // 마지막으로 닿은 자리 (논리 좌표) — 지시문 중에 눌러 둔 손가락용
  taps: [], // 위치 게임: 누른 자리 표시 { x, y, at }
  notice: null, // 로비에 잠깐 고정해 둘 안내 { text, until }
  quitAsk: null, // 경기 중 "그만할까요?" 확인 창이 떠 있으면 { at }
  outbox: [], // 끊긴 동안 못 보낸 결과·준비 신호 (다시 붙으면 보낸다)
  pendingJoin: null, // 친구 폰에 붙는 중 — 붙으면 보낼 참가 메시지
  relays: 0, // 방장: 초대를 받을 수 있는 중계소 수 (0 = 아직 준비 중이거나 인터넷 없음)
  hostAt: 0, // 방장: 방을 연 시각
  near: false, // 방장(앱): 주변 기기에 방을 알리는 중
};

// ---------- 저장 (사생활 모드 등에선 실패할 수 있음) ----------
function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
// 자리 토큰은 탭마다(sessionStorage): 새로고침·재연결 때 같은 자리로 돌아온다. 다른 탭은 다른 사람.
function loadSeat() {
  try { return JSON.parse(sessionStorage.getItem('seat') ?? 'null'); } catch { return null; }
}
function saveSeat(value) {
  try {
    if (value) sessionStorage.setItem('seat', JSON.stringify(value));
    else sessionStorage.removeItem('seat');
  } catch {}
}
let seat = loadSeat();
// 이 기기에서 본 게임 (처음 보는 게임만 지시문을 길게 — 서버가 두 사람 목록으로 정한다)
let seenGames = new Set();
try { seenGames = new Set(JSON.parse(load('seenGames') ?? '[]')); } catch {}
function markSeen(id) {
  if (seenGames.has(id)) return;
  seenGames.add(id);
  save('seenGames', JSON.stringify([...seenGames]));
}
const hello = () => ({ caps: ['load'], seen: [...seenGames] });

// ---------- 게임 모듈: 필요할 때 하나씩 불러온다 (첫 화면을 막지 않게) ----------
const GAMES = {};
const gameReq = {};
function gameDef(id) {
  gameReq[id] ??= import(`./games/${id}.js`).then((mod) => (GAMES[id] = mod.default)).catch((e) => {
    delete gameReq[id];
    throw e;
  });
  return gameReq[id];
}
// 전체 목록(혼자 연습 게임 고르기)은 고르기 칸을 만질 때 받는다.
let catalogReq = null;
function loadCatalog() {
  catalogReq ??= import('./games/index.js').then(({ LIST }) => {
    for (const def of LIST) {
      GAMES[def.id] ??= def;
      $('soloGame').add(new Option(def.name, def.id));
    }
  }).catch(() => { catalogReq = null; });
  return catalogReq;
}
const idle = (fn, ms = 1200) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: ms }) : setTimeout(fn, ms));

// 글꼴: 픽셀 글꼴 Galmuri11·Galmuri11 Bold(UI·게임 장면 글씨 모두). 판 시작 조건에 넣어 판 중간에 글자 모양이 바뀌지 않게 한다.
const fontReady = Promise.race([
  Promise.all([
    document.fonts?.load('12px "Galmuri11"', '티격태격'),
    document.fonts?.load('12px "Galmuri11B"', '티격태격'),
  ]),
  new Promise((r) => setTimeout(r, 4000)),
]).catch(() => {});
// 홈·로비·게임 오버 배경 그림 (생성 도트 그림, client/art/ui/)
const UI_IMG = Object.fromEntries(['home_bg.webp', 'stage_bg.webp', 'podium.png'].map((f) => [f.split('.')[0], Object.assign(new Image(), { decoding: 'async', src: `art/ui/${f}` })]));
const imgOk = (img) => img?.complete && img.naturalWidth > 0;

// ---------- 네트워크 ----------
function sendOrQueue(msg) {
  if (!net.send(msg)) state.outbox.push(msg);
}
const HOME_BTNS = ['create', 'join', 'solo'];
const setHomeBusy = (busy) => { for (const id of HOME_BTNS) $(id).disabled = busy; };
const JOIN_STEP = { relay: '인터넷 연결을 확인하는 중…', find: '친구 방을 찾는 중…', link: '친구 폰과 연결하는 중…', via: '다른 길로 연결하는 중…', scan: '주변에서 방을 찾는 중…' };
// 방·경기 상태를 비우고 홈으로 (방이 닫혔거나 못 들어갔을 때)
function dropToHome(msg) {
  seat = null;
  saveSeat(null);
  Object.assign(state, { code: null, players: [], round: null, over: null, quitAsk: null, notice: null, outbox: [], pendingJoin: null, relays: 0, near: false });
  music.stop();
  unlockPics();
  setNet(true);
  setHomeBusy(false);
  showHome(msg);
}
const net = connect({
  open({ idle: first } = {}) {
    if (net.p2p) openP2P(first);
    else if (seat) {
      // 끊겼다 다시 붙음(또는 새로고침): 같은 자리로 돌아간다. 답(joined/resumeFail)이 올 때까지 표시 유지.
      net.send({ t: 'resume', code: seat.code, token: seat.token, ...hello() });
    } else {
      setNet(true);
      setHomeBusy(false);
      if (state.screen === 'home' && /연결/.test($('homeMsg').textContent)) setMsg('homeMsg', '');
    }
    // 내 캐릭터 자세는 미리 (첫 판을 빨리 시작). 전체 게임 목록(모듈 50개)은 고르기 칸을 만질 때만 받는다 —
    // 느린 망에서 첫 판 그림과 연결을 다투지 않게.
    idle(() => loadPoses([myChar], { low: true }));
    setTimeout(() => { if (state.screen === 'home' && !seat) idle(loadCatalog); }, 4000);
  },
  close() {
    setNet(false);
    // 끊기면 음악을 멈춘다. 다시 붙어 서버가 go를 다시 보내면 그 판의 절대 시작 시각에 맞춰 루프를 이어 튼다(onGo → musicLoop).
    music.stop();
    if (state.round) state.round.musicOn = false;
  },
  message: onMessage,
  // 서버 없는 연결의 진행 상태 (net.js)
  status(s) {
    if (s.role === 'host') {
      if ('relays' in s) state.relays = s.relays;
      if ('near' in s) state.near = s.near;
      if (state.screen === 'lobby') renderLobby();
      return;
    }
    if (s.step === 'fail') {
      const had = !!seat;
      dropToHome(had ? '방을 만든 친구 폰과 연결이 끊겨 방이 닫혔어요.' : '');
      if (!had) openHelp(s.why, s.diag); // 왜 못 들어갔는지 + 해 볼 것
      return;
    }
    if (!seat && state.screen === 'home') setMsg('homeMsg', JOIN_STEP[s.step]);
    else if (seat && net.hostAway) $('netStatus').textContent = '친구가 다른 앱을 보는 중… 기다려요';
  },
});
if (!net.p2p) setMsg('homeMsg', '서버에 연결하는 중…');
// 서버 없는 연결: 처음(first)엔 붙을 곳이 없으니 홈을 바로 쓴다. 그 뒤의 open은 "친구 폰에 붙었다"(손님).
function openP2P(first) {
  if (first) {
    if (seat?.role === 'guest') {
      // 새로고침한 손님: 방장에게 다시 붙어 같은 자리로
      setNet(false);
      setMsg('homeMsg', '하던 경기로 돌아가는 중…');
      return net.join(seat.code, seat.k, seat.near ? { name: myName() } : null);
    }
    const hadRoom = !!seat;
    if (hadRoom) {
      // 방은 방장 폰 안에 있다 — 방장이 화면을 새로 열면 방도 사라진다
      seat = null;
      saveSeat(null);
    }
    setNet(true);
    setHomeBusy(false);
    setMsg('homeMsg', hadRoom ? '화면을 새로 열어서 방이 닫혔어요. 방을 다시 만들어 주세요.' : $('code').value ? '친구 방 코드가 들어 있어요. [참가]를 누르세요!' : '');
    return;
  }
  if (net.role !== 'guest') return; // 방장: 방 만들기 메시지는 버튼 쪽에서 이어서 보낸다
  if (seat) net.send({ t: 'resume', code: seat.code, token: seat.token, ...hello() });
  else if (state.pendingJoin) {
    net.send(state.pendingJoin);
    state.pendingJoin = null;
  }
}
// 연결 상태 표시: 자리가 있으면(방·경기 중) "재연결 중…", 홈이면 버튼을 끈다.
function setNet(ok) {
  $('netStatus').classList.toggle('hidden', ok || !seat);
  $('netStatus').textContent = '재연결 중…';
  if (!ok && !seat) {
    setHomeBusy(true);
    if (state.screen === 'home') setMsg('homeMsg', net.p2p ? JOIN_STEP.link : '서버에 연결하는 중…');
  }
}

function onMessage(m) {
  switch (m.t) {
    case 'error':
      if (net.p2p && net.role === 'guest' && !seat) {
        // 못 들어갔다(없는 방·꽉 찬 방): 붙은 연결을 정리하고 다시 고를 수 있게
        net.end();
        state.pendingJoin = null;
        setHomeBusy(false);
      }
      return setMsg(state.screen === 'home' ? 'homeMsg' : 'lobbyMsg', m.msg);
    case 'closed': // 방장이 방을 닫았다
      if (!net.p2p) return;
      net.end();
      return dropToHome('친구가 방을 닫았어요.');
    case 'joined': {
      const resumed = !!m.resumed;
      state.code = m.code;
      state.you = m.you;
      seat = { code: m.code, token: m.token, role: net.role ?? undefined, k: net.k ?? undefined, near: net.near || undefined };
      saveSeat(seat);
      setNet(true);
      // 끊긴 동안 못 보낸 결과·준비 신호를 보낸다(서버가 아직 그 판을 기다리고 있으면 반영된다)
      for (const msg of state.outbox.splice(0)) net.send(msg);
      if (resumed) {
        if (m.phase === 'lobby' && !m.bot) {
          state.round = null;
          state.over = null;
          return showLobby();
        }
        if (state.screen !== 'game') showGame();
        return;
      }
      if (m.bot) return showGame(); // 봇 연습은 로비 없이 바로 시작
      // 방장 폰은 주소에 방 코드를 남기지 않는다(새로 열면 방이 사라지므로 자기 방에 참가하려는 화면이 되지 않게)
      if (net.p2p && net.role === 'host') {
        state.hostAt = Date.now();
        history.replaceState(null, '', location.pathname);
        setTimeout(() => { if (state.screen === 'lobby') renderLobby(); }, RELAY_WAIT_MS + 200);
      } else if (!net.near) history.replaceState(null, '', `?room=${m.code}${net.k ? `&k=${net.k}` : ''}`);
      return showLobby();
    }
    case 'replaced': // 같은 자리를 다른 탭(복제한 탭 등)이 이어받았다 — 다시 뺏으러 가지 않는다
    case 'resumeFail':
      if (net.p2p) net.end();
      return dropToHome(m.t === 'replaced' ? '다른 창에서 이 경기를 이어서 하고 있어요.' : '연결이 끊긴 사이에 방이 닫혔어요. 다시 시작해 주세요.');
    case 'players': {
      const prev = state.players;
      state.players = m.players;
      state.you = m.you;
      const me = m.players[m.you]?.char;
      const op = m.players[1 - m.you]?.char;
      if (prev[state.you]?.char !== me || prev[1 - state.you]?.char !== op) applySprites(me, op);
      loadPoses([me, op]); // 나·상대 자세 12장씩을 무엇보다 먼저
      if (m.players.length === 2) state.notice = null;
      return renderLobby();
    }
    case 'left':
      state.round = null;
      state.over = null;
      state.quitAsk = null;
      state.notice = { text: '상대가 나갔어요. 같은 코드로 다시 들어올 수 있어요.', until: Date.now() + 8000 };
      return showLobby();
    case 'round':
      return startRound(m);
    case 'hold':
      if (state.round?.no === m.round && !state.round.confirmed) state.round.held = true;
      return;
    case 'go':
      return onGo(m);
    case 'roundResult':
      return onVerdict(m);
    case 'live':
      if (state.round?.no === m.round) state.round.inst?.onLive?.(m.data);
      return;
    case 'over': {
      if (state.over && state.over.rounds === m.rounds && state.over.winner === m.winner) return; // 재연결로 다시 온 같은 결과
      state.round = null;
      state.quitAsk = null;
      state.over = { ...m, waiting: false, at: performance.now() };
      musicMatchReset();
      if (opts.music) music.fanfare(m.winner === state.you ? 'win' : 'lose');
      else sfx(m.winner === state.you ? 'win' : 'lose');
      if (m.winner === state.you) fx.confetti(W / 2, 200, 60);
      return setQuit(false); // 결과 화면은 캔버스 안의 '다시 하기 / 그만하기' 단추로

    }
  }
}

// ---------- 화면 전환 ----------
function setMsg(id, msg) {
  $(id).textContent = msg ?? '';
}
function showPanel(id) {
  $('help').classList.add('hidden');
  $('near').classList.add('hidden');
  for (const p of ['home', 'lobby']) $(p).classList.toggle('hidden', p !== id);
}

// ---------- 안내 창: 같이 하는 방법 / 연결이 안 될 때 해 볼 것 ----------
const HELP = {
  howto: {
    title: '같이 하는 방법',
    items: ['한 명이 [방 만들기]를 눌러요.', '화면에 뜬 QR을 친구가 폰 카메라로 찍어요. 방 코드 4글자를 넣어도 돼요.', '둘 다 [준비]를 누르면 시작!'],
    tip: '두 폰 모두 인터넷(와이파이나 데이터)이 켜져 있으면 돼요. 서로 다른 통신망이어도 괜찮아요.',
  },
  relay: {
    title: '인터넷에 연결되지 않았어요',
    items: ['와이파이나 데이터가 켜져 있는지 확인해 주세요.', '카페나 학교 와이파이가 막고 있을 수도 있어요. 데이터로 바꿔서 해 보세요.'],
    tip: '혼자 하는 [봇과 연습]은 인터넷 없이도 돼요.',
  },
  nohost: {
    title: '방을 찾지 못했어요',
    items: ['방 코드 4글자가 맞는지 확인해 주세요.', '친구 폰에 방 코드가 보이는 화면이 켜져 있어야 해요.', '친구 폰도 와이파이나 데이터가 켜져 있어야 해요.', '둘 다 게임 화면을 새로 열고 방을 다시 만들어 보세요.'],
  },
  nonear: {
    title: '주변에서 방을 찾지 못했어요',
    items: ['친구 폰의 티격태격 앱에 방 코드가 보이는 화면이 켜져 있어야 해요.', '두 폰 모두 블루투스와 와이파이를 켜 주세요. 와이파이는 연결돼 있지 않아도 켜져만 있으면 돼요.', '두 폰을 가까이 두고 다시 해 보세요.'],
    tip: '인터넷이 되면 QR이나 방 코드로도 들어갈 수 있어요.',
  },
  perm: {
    title: '주변 기기 권한이 필요해요',
    items: ['주변 폰을 찾으려면 [주변 기기] 권한을 허용해야 해요.', '거절했다면 폰 설정의 앱 > 티격태격 > 권한에서 켤 수 있어요.'],
    tip: '인터넷이 되면 QR이나 방 코드로도 들어갈 수 있어요.',
  },
  direct: {
    title: '친구가 못 들어오나요?',
    items: ['친구 폰도 인터넷(와이파이나 데이터)이 켜져 있어야 해요.', '이 화면(방 코드가 보이는 화면)을 켜 둔 채로 친구가 QR을 찍어요.', '그래도 안 되면 둘 다 게임 화면을 새로 열고 방을 다시 만들어 보세요.'],
  },
};
function openHelp(kind, diag) {
  const h = HELP[kind] ?? HELP.direct;
  // 안 될 때 원인을 좁히는 짧은 기록(개발자에게 그대로 알려 주면 된다)
  $('helpDiag').textContent = diag ? `진단: ${diag}` : '';
  $('helpDiag').classList.toggle('hidden', !diag);
  $('helpTitle').textContent = h.title;
  $('helpList').replaceChildren(...h.items.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
  $('helpTip').textContent = h.tip ?? '';
  $('helpTip').classList.toggle('hidden', !h.tip);
  for (const p of ['home', 'lobby']) $(p).classList.add('hidden');
  $('help').classList.remove('hidden');
}
function closeHelp() {
  showPanel(state.screen === 'lobby' ? 'lobby' : state.screen === 'home' ? 'home' : null);
}
$('helpClose').onclick = closeHelp;
for (const b of document.querySelectorAll('.howto')) b.onclick = () => openHelp(b.dataset.help || 'howto');

// ---------- 주변 방 찾기 (안드로이드 앱) ----------
// 옆 폰의 앱이 만든 방이 목록으로 뜬다. 누르면 인터넷 없이 그 폰에 바로 붙는다.
let nearScan = null;
function renderNear(rooms) {
  $('nearList').replaceChildren(...rooms.map((r) => {
    const li = document.createElement('li');
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn sky', textContent: `${plainName(r.nick) || '플레이어'} · ${r.code}` });
    b.onclick = () => {
      closeNear();
      joinRoom(r.code, true);
    };
    li.append(b);
    return li;
  }));
  setMsg('nearMsg', rooms.length ? '들어갈 방을 누르세요.' : '주변에서 방을 찾는 중… 친구가 앱에서 [방 만들기]를 눌렀는지 확인해 주세요.');
}
function openNear() {
  for (const p of ['home', 'lobby', 'help']) $(p).classList.add('hidden');
  $('near').classList.remove('hidden');
  renderNear([]);
  nearScan = nearby.scan({
    onRooms: renderNear,
    onError: (e) => setMsg('nearMsg', e === 'perm' ? '주변 기기 권한을 허용해야 찾을 수 있어요.' : '주변 찾기를 시작하지 못했어요. 블루투스와 와이파이를 켜 주세요.'),
  });
}
function closeNear() {
  nearScan?.stop();
  nearScan = null;
  showPanel('home');
}
$('nearClose').onclick = closeNear;
$('nearBtn').onclick = openNear;
$('nearBtn').classList.toggle('hidden', !nearby.available());
// 앱의 뒤로 가기 단추: 열린 창 닫기 → 로비면 처음으로 → 경기 중이면 무시 → 홈이면 앱이 닫힌다(false)
window.__tdBack = () => {
  if (!$('near').classList.contains('hidden')) return closeNear(), true;
  if (!$('help').classList.contains('hidden')) return closeHelp(), true;
  if (state.screen === 'lobby') return quitToHome(), true;
  return state.screen !== 'home';
};

// ---------- 앱 자동 갱신 (안드로이드 앱) ----------
// 앱은 껍데기일 뿐이고 게임 파일은 공개 주소에서 바뀐 것만 받아 스스로 갱신한다(android/ ContentUpdater).
// 다 받으면 __tdUpdate 로 알려 온다 → 방·경기 중이 아닐 때(홈 화면)만 바꿔 끼운다(화면이 한 번 새로 열린다).
let updateReady = false;
function applyUpdateIfIdle() {
  if (!updateReady || state.screen !== 'home' || net.role || state.pendingJoin) return;
  if (!$('near').classList.contains('hidden') || !$('help').classList.contains('hidden')) return;
  updateReady = false;
  try { globalThis.TapDuelNative?.applyUpdate?.(); } catch {}
}
window.__tdUpdate = () => {
  updateReady = true;
  applyUpdateIfIdle();
};
// 앱 껍데기 자체가 새로 나왔다(드문 일): 홈 화면에 받기 링크를 보여 준다. 누르면 폰 브라우저가 새 설치 파일을 받는다.
window.__tdShell = (json) => {
  let info;
  try { info = typeof json === 'string' ? JSON.parse(json) : json; } catch { return; }
  if (!String(info?.apk ?? '').startsWith('https://github.com/ManaOfAcsha/')) return;
  $('shellUpdate').href = info.apk;
  $('shellUpdate').classList.remove('hidden');
};

// ---------- 초대 QR (방장 로비) ----------
const RELAY_WAIT_MS = 8000; // 이만큼 지나도 중계소에 못 붙으면 인터넷이 안 되는 것으로 안내한다
// 앱 안에서는 화면 주소가 앱 내부 주소라, 초대 링크는 공개 주소로 만든다(친구는 브라우저로 연다)
const PUBLIC_URL = 'https://manaofacsha.github.io/tapduel/';
const inviteUrl = () => `${nearby.available() ? PUBLIC_URL : location.origin + location.pathname}?room=${state.code}${net.k ? `&k=${net.k}` : ''}`;
let qrDrawn = null;
async function drawQr(text) {
  if (qrDrawn === text) return;
  qrDrawn = text;
  try {
    const { qrMatrix } = await import('./qr.js');
    if (qrDrawn !== text) return;
    const m = qrMatrix(text);
    const quiet = 3;
    const cell = 3; // 한 칸 = 3 CSS px (도트 UI와 같은 배율)
    const c = $('qr');
    c.width = c.height = m.length + quiet * 2;
    c.style.width = c.style.height = `${c.width * cell}px`;
    const q = c.getContext('2d');
    q.fillStyle = '#fff6e3';
    q.fillRect(0, 0, c.width, c.height);
    q.fillStyle = '#3a1d26';
    m.forEach((row, y) => row.forEach((on, x) => { if (on) q.fillRect(x + quiet, y + quiet, 1, 1); }));
  } catch (e) {
    qrDrawn = null;
    console.error('[qr]', e.message);
  }
}
function setQuit(visible) {
  $('quit').classList.toggle('hidden', !visible);
}
// 방·경기 중에는 화면이 저절로 꺼지지 않게 한다(방장 폰이 꺼지면 두 사람 게임이 다 멈춘다).
let wake = null;
async function keepAwake() {
  if (wake || state.screen === 'home' || document.visibilityState !== 'visible') return;
  try {
    wake = await navigator.wakeLock?.request('screen');
    wake?.addEventListener('release', () => { wake = null; });
  } catch {}
}
document.addEventListener('visibilitychange', keepAwake);
// 첫 화면·대기실 음악. 소리는 첫 손짓 뒤에야 나므로(브라우저 규칙) 손짓 때도 한 번 더 건다.
function titleMusic() {
  if (opts.music && (state.screen === 'home' || state.screen === 'lobby') && !music.titlePlaying) music.playTitle();
}
for (const ev of ['pointerup', 'keyup']) document.addEventListener(ev, () => setTimeout(titleMusic, 60));
// 소리는 손짓 뒤에 "풀리는" 데 시간이 조금 걸린다(위 60ms 안에 안 풀리면 첫 손짓에서는 못 틀었다) → 풀리는 순간 다시 건다.
// 앱은 손짓 없이도 소리가 풀려 있어 켜자마자 울린다.
music.context?.addEventListener?.('statechange', () => { if (music.context.state === 'running') titleMusic(); });
setTimeout(titleMusic, 400);
function showHome(msg) {
  wake?.release().catch(() => {});
  music.stop({ keepTitle: true });
  musicMatchReset();
  state.screen = 'home';
  showPanel('home');
  setQuit(false);
  setMsg('homeMsg', msg);
  titleMusic();
  setTimeout(applyUpdateIfIdle, 1500); // 안내 글을 읽을 틈을 두고
}
function showLobby(msg) {
  music.stop({ keepTitle: true });
  musicMatchReset();
  state.screen = 'lobby';
  keepAwake();
  showPanel('lobby');
  setQuit(true);
  renderLobby();
  if (msg) setMsg('lobbyMsg', msg);
  titleMusic();
}
function showGame() {
  state.screen = 'game';
  keepAwake();
  showPanel(null);
  setQuit(false);
}

function renderLobby() {
  // 방 코드: 글자마다 도트 타일
  const code = state.code ?? '';
  if ($('roomCode').dataset.code !== code) {
    $('roomCode').dataset.code = code;
    $('roomCode').setAttribute('aria-label', code);
    $('roomCode').replaceChildren(...[...code].map((ch) => Object.assign(document.createElement('span'), { textContent: ch })));
  }
  // 참가자 카드: 캐릭터 + 이름 + (나/상대) + 상태 꼬리표
  const tag = (text, cls) => Object.assign(document.createElement('span'), { className: `tag ${cls}`, textContent: text });
  const cards = state.players.map((p, i) => {
    const li = document.createElement('li');
    li.className = i === state.you ? 'me' : '';
    const img = document.createElement('img');
    img.src = `art/chars/${p.char}.png`;
    img.alt = '';
    const nm = Object.assign(document.createElement('span'), { className: 'nm', textContent: plainName(p.name) || '플레이어' });
    if (p.bot) nm.append(Object.assign(document.createElement('img'), { src: 'art/ui/robot.png', alt: '봇', className: 'bot' }));
    li.append(img, nm, tag(i === state.you ? '나' : '상대', i === state.you ? 'p1' : 'p2'));
    if (p.away) li.append(tag('끊김…', 'away'));
    else if (p.ready) li.append(tag('준비 OK', 'ok'));
    return li;
  });
  if (cards.length < 2) cards.push(Object.assign(document.createElement('li'), { className: 'empty', textContent: '친구를 기다리는 중…' }));
  $('playerList').replaceChildren(...cards);
  const me = state.players[state.you];
  const full = state.players.length === 2;
  // 방장이 친구를 기다리는 동안: QR + 방 코드를 나란히
  const inviting = net.p2p && net.role === 'host' && !full && !!state.code;
  $('invite').classList.toggle('qrOn', inviting);
  $('qrBox').classList.toggle('hidden', !inviting);
  $('share').classList.toggle('hidden', net.p2p && !inviting);
  $('share').textContent = inviting ? '링크 보내기' : '초대 링크 보내기';
  $('lobbyHelp').classList.toggle('hidden', !inviting);
  if (inviting) drawQr(inviteUrl());
  $('ready').disabled = !full || !!me?.ready;
  $('ready').textContent = me?.ready ? '상대를 기다리는 중…' : '준비';
  if (state.screen !== 'lobby') return;
  // 방금 상대가 나갔다는 안내는 잠깐 고정 — 바로 뒤에 오는 players가 덮어쓰지 않게
  if (state.notice && Date.now() < state.notice.until) return setMsg('lobbyMsg', state.notice.text);
  state.notice = null;
  const waitMsg = !inviting ? '친구가 들어오길 기다리는 중…'
    : state.near ? (state.relays ? '옆 폰 앱의 [주변 방 찾기]에 떠요. QR로도 들어와요' : '옆 폰 앱의 [주변 방 찾기]에 떠요')
    : state.relays ? '친구가 QR을 찍거나 방 코드를 넣으면 들어와요'
    : Date.now() - state.hostAt < RELAY_WAIT_MS ? '초대를 준비하는 중…'
    : '인터넷에 연결되지 않았어요. 와이파이나 데이터를 켜 주세요.';
  setMsg('lobbyMsg', full ? '둘 다 준비하면 시작해요' : waitMsg);
}

// ---------- 설정 토글(홈·로비) ----------
const OPT_LABEL = { music: '음악', sfx: '효과음', vibe: '진동' };
const OPT_ICON = { music: 'note', sfx: 'speaker', vibe: 'vibe' };
function renderOpts() {
  for (const box of document.querySelectorAll('.opts')) {
    box.replaceChildren(...Object.keys(OPT_LABEL).map((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `opt${opts[k] ? ' on' : ''}`;
      b.setAttribute('aria-pressed', String(opts[k]));
      b.setAttribute('aria-label', `${OPT_LABEL[k]} ${opts[k] ? '켜짐' : '꺼짐'}`);
      const icon = Object.assign(document.createElement('img'), { src: `art/ui/${OPT_ICON[k]}.png`, alt: '' });
      b.append(icon, Object.assign(document.createElement('span'), { textContent: OPT_LABEL[k] }), document.createElement('i'));
      b.onclick = () => setOpt(k, !opts[k]);
      return b;
    }));
  }
}
function setOpt(k, on) {
  opts[k] = on;
  save(`opt.${k}`, on ? '1' : '0');
  if (k === 'music' && !on) music.stop({ all: false });
  if (k === 'music' && on) titleMusic();
  if (k === 'sfx') music.setVolume(undefined, on ? 1 : 0);
  if (k === 'vibe' && on) navigator.vibrate?.(40);
  if (k === 'sfx' && on) sfx('blip');
  renderOpts();
}
renderOpts();

// ---------- 홈/로비 버튼 ----------
const params = new URLSearchParams(location.search);
// 검사 도구(화면 캡처·UI QA)용: ?debug 로 열면 상태를 들여다볼 수 있게 (게임 동작은 그대로)
if (params.has('debug')) window.__tapduel = { state, view: () => view };
$('code').value = (params.get('room') ?? '').toUpperCase();
// 닉네임: 이 브라우저에 저장된 게 있으면 그대로, 없으면 귀여운 무작위 이름(형용사 + 띠 동물)을 뽑아 채우고 저장.
//   고치면 바로 저장(입력·포커스 해제·방 만들기/참가/연습). 🎲 버튼으로 다시 뽑기. 최대 12자(입력칸·HUD 폭).
const NICK_ADJ = ['날쌘', '졸린', '용감한', '배고픈', '수줍은', '씩씩한', '신난', '느긋한', '엉뚱한', '말랑한', '폭신한', '깜찍한', '행복한', '재빠른', '반짝이는', '꼬마'];
const NICK_ANIMAL = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '강아지', '돼지'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function randomNick(not) {
  let n;
  do n = `${pick(NICK_ADJ)} ${pick(NICK_ANIMAL)}`.slice(0, 12);
  while (n === not);
  return n;
}
const savedNick = (load('name') ?? '').trim();
$('name').value = savedNick || randomNick();
if (!savedNick) save('name', $('name').value);
$('name').addEventListener('input', () => save('name', $('name').value.trim()));
$('name').addEventListener('blur', () => myName());
$('reroll').onclick = () => {
  $('name').value = randomNick($('name').value.trim());
  save('name', $('name').value);
  sfx('blip');
};

// 캐릭터 고르기 (처음엔 무작위, 고른 건 기억)
let myChar = load('char');
if (!CHARS.some((c) => c.id === myChar)) myChar = CHARS[Math.floor(Math.random() * CHARS.length)].id;
for (const c of CHARS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = c.name;
  b.dataset.id = c.id;
  b.append(CHAR_IMG[c.id].cloneNode());
  b.onclick = () => pickChar(c.id);
  $('charGrid').append(b);
}
function pickChar(id) {
  myChar = id;
  save('char', id);
  for (const b of $('charGrid').children) b.classList.toggle('on', b.dataset.id === id);
  $('charName').textContent = `· ${CHARS.find((c) => c.id === id).name}`;
}
pickChar(myChar);

function myName() {
  // 비워 두면 새로 뽑아 채운다(빈 이름은 저장하지 않는다 — 다음에 열 때도 이름이 있게)
  if (!$('name').value.trim()) $('name').value = randomNick();
  const name = $('name').value.trim();
  save('name', name);
  return name;
}
// 방 만들기·봇 연습: 서버가 없으면 이 폰이 방장이 된다(방·판정 코드를 받아 이 폰에서 돌린다).
async function hostRoom(msg, invite) {
  if (!net.p2p) return net.send(msg);
  setHomeBusy(true);
  setMsg('homeMsg', invite ? '방을 만드는 중…' : '');
  try {
    await net.host({ invite, name: msg.name });
    net.send(msg);
  } catch (e) {
    console.error('[host]', e);
    net.end();
    setHomeBusy(false);
    setMsg('homeMsg', '게임을 불러오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.');
  }
}
$('create').onclick = () => hostRoom({ t: 'create', name: myName(), char: myChar, ...hello() }, true);
// 방에 들어가기. near = 주변 기기 연결(앱의 [주변 방 찾기]에서 고른 방), 아니면 인터넷으로 방장을 찾는다.
function joinRoom(code, near = false) {
  const msg = { t: 'join', code, name: myName(), char: myChar, ...hello() };
  if (!net.p2p) return net.send(msg);
  // 친구 폰(방장)에 직접 붙는다. 초대 링크로 왔으면 그 방장 표식(k)도 같이.
  state.pendingJoin = msg;
  setHomeBusy(true);
  setMsg('homeMsg', near ? JOIN_STEP.scan : JOIN_STEP.relay);
  if (near) net.join(code, null, { name: msg.name });
  else net.join(code, (params.get('room') ?? '').toUpperCase() === code ? params.get('k') : null);
}
$('join').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return setMsg('homeMsg', '4글자 방 코드를 넣어 주세요');
  joinRoom(code);
};
$('ready').onclick = () => net.send({ t: 'ready' });

$('soloGame').addEventListener('pointerdown', () => loadCatalog(), { once: true });
$('soloGame').addEventListener('focus', () => loadCatalog(), { once: true });
$('solo').onclick = () => hostRoom({ t: 'create', name: myName(), char: myChar, bot: true, only: $('soloGame').value || undefined, ...hello() }, false);
// 방·경기에서 나가기 (로비·결과 화면의 '처음으로', 경기 중 일시정지 → '나가기')
function quitToHome() {
  music.stop();
  net.send({ t: 'leave' });
  if (net.p2p) {
    net.end(); // 방장이면 방이 닫히고 친구에게 알린다
    setHomeBusy(false);
  }
  seat = null;
  saveSeat(null);
  Object.assign(state, { code: null, players: [], round: null, over: null, quitAsk: null, notice: null, outbox: [], pendingJoin: null, relays: 0, near: false });
  unlockPics();
  setNet(net.connected);
  history.replaceState(null, '', location.pathname);
  showHome();
}
$('quit').onclick = quitToHome;
$('share').onclick = async () => {
  const url = inviteUrl();
  if (navigator.share) {
    try { await navigator.share({ title: '티격태격', text: `방 코드 ${state.code}`, url }); } catch {}
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    setMsg('lobbyMsg', '링크를 복사했어요');
  } catch {
    setMsg('lobbyMsg', url); // http 접속에선 클립보드가 막혀 있어 주소를 그대로 보여 준다
  }
};

// ---------- 라운드 ----------
// 라운드 공지(round) → 이 판에 필요한 것만 받는다: 게임 모듈 + 그 게임 그림 + 서버가 고른 배경 변형 1장 + 나·상대(+구경꾼) 자세 + 글꼴.
// 다 받을 때까지 지시문 뒤 장면은 그리지 않는다(도형 → 그림 교체가 화면에 안 보이게). 다 받으면 서버에 'loaded'.
// 서버가 'go'로 시작 시각을 확정해야 시작한다(못 받은 폰이 있으면 hold → 준비되면 / 최대 대기 뒤 go).
// 시작 순간 lockPics()로 그림을 고정: 그때까지 못 받은 그림은 그 판 내내 도형으로 남고, 판 중간에 바뀌지 않는다.
const localStart = (startAt) => performance.now() + (net.toLocal(startAt) - Date.now());
const dry = document.createElement('canvas');
dry.width = W;
dry.height = H;

function startRound(m) {
  const cur = state.round;
  if (cur && cur.no === m.round && cur.msg.game === m.game) {
    // 재연결로 같은 라운드 공지가 다시 왔다: 판은 그대로 두고, 준비 신호만 다시 보낸다
    if (cur.ready && !cur.confirmed) sendOrQueue({ t: 'loaded', round: cur.no });
    return;
  }
  unlockPics();
  // 새 매치의 첫 판: 앞 매치의 승패 음악·첫 화면 음악이 아직 울리면 끊는다(다시 하기를 빨리 누르면 겹쳐 들렸다)
  if (m.round === 1 || state.over) music.stop({ keepTitle: true }); // 첫 화면 음악은 막간 징글·게임 루프가 시작되는 순간 끊긴다(자연스럽게 이어짐)
  const round = {
    no: m.round,
    msg: m,
    def: null,
    inst: null,
    preview: null,
    speed: m.speed,
    startAt: m.startAt,
    start: localStart(m.startAt),
    duration: 0,
    introMs: m.introMs ?? Math.max(1000, net.toLocal(m.startAt) - Date.now()),
    first: m.first ?? true, // 둘 중 하나라도 처음 보는 게임이면 입력 방식 그림을 크게·길게
    confirmed: false, // 서버 go를 받았나
    held: false, // 서버가 그림 준비를 기다리는 중
    ready: false, // 이 폰이 그림을 다 받았나
    shown: false, // 지시문 뒤에 게임 장면을 그리기 시작했나(= 그림 고정됨)
    started: false,
    sent: false,
    verdict: null,
    lastTick: null,
    log: null,
  };
  state.round = round;
  state.over = null;
  state.taps = [];
  fx.clear();
  showGame();
  markSeen(m.game);
  musicIntro(round);
  // 배경 변형은 서버가 골라 보낸다(두 폰 같은 그림 — 매니페스트 도착 순서와 무관). 옛 서버면 매니페스트로.
  setScene(m.game, m.variant ?? 0, m.scene ?? null);
  prepareRound(round).catch((e) => console.error('[round] prepare', e));
}

function setupRound(round, def) {
  const m = round.msg;
  round.def = def;
  round.duration = def.ms / m.speed;
  // 판정형 2인 게임: 내 입력 시각을 모아 끝에 서버로 보낸다(판정은 서버가 두 기록으로 한 번).
  round.log = def.duet ? emptyLog() : null;
  round.inst = def.create({
    rng: mulberry32(m.seed),
    speed: m.speed,
    slot: state.you,
    sendLive: (data) => net.send({ t: 'live', round: m.round, data }),
    fx,
  });
  // 지시문 뒤에 깔 "이 게임의 첫 장면". 진짜 게임과 같은 seed로 따로 만든 구경용 사본이라 진짜 판에는 아무 영향이 없다.
  try {
    round.preview = def.create({ rng: mulberry32(m.seed), speed: m.speed, slot: state.you, sendLive() {}, fx: NOOP_FX });
    round.preview.update(0);
  } catch {
    round.preview = null;
  }
}

// 이 판 장면에 나오는 구경꾼 캐릭터: 첫 장면을 안 보이는 캔버스에 한 번 그려 보고 쓰인 캐릭터를 찾는다.
function extrasUsed(round) {
  if (!round.preview) return [];
  const dg = dry.getContext('2d');
  try {
    dg.save();
    round.preview.draw(dg, 0);
    dg.restore();
  } catch {}
  const ids = extrasFor(state.players[state.you]?.char, state.players[1 - state.you]?.char);
  const used = new Set(spriteSetsInUse());
  return ids.filter((id) => used.has(CHAR_POSES[id]));
}

async function prepareRound(round) {
  const m = round.msg;
  const me = state.players[state.you]?.char;
  const op = state.players[1 - state.you]?.char;
  const poses = loadPoses([me, op]);
  let def = GAMES[m.game];
  for (let i = 0; !def && i < 3; i++) {
    try { def = await gameDef(m.game); } catch { await new Promise((r) => setTimeout(r, 400)); }
  }
  if (state.round !== round || !def) return;
  setupRound(round, def);
  musicLoop(round); // go가 그림보다 먼저 왔으면(최대 대기 뒤 강제 시작) 여기서 루프를 건다
  const thumbs = [me, op].filter(Boolean).map((id) => CHAR_IMG[id]?.decode?.().catch(() => {}));
  // 이 게임이 쓰는 선택 자세(def.poses — 도구를 쥔 채 웃는 얼굴 등)도 나·상대·구경꾼 것만 지금 받는다(판 중간에 그림이 바뀌지 않게)
  const extra = def.poses ?? [];
  await Promise.all([loadPics(sceneKeys(def, m.scene?.name ?? 'bg')), poses, loadPoses([me, op, ...extrasUsed(round)], { extra }), fontReady, ...thumbs]);
  if (state.round !== round) return;
  round.ready = true;
  showScene(round);
  sendOrQueue({ t: 'loaded', round: round.no });
  // 다음 판(서버가 미리 알려 준 것) 그림을 낮은 우선순위로 미리 받는다
  const next = m.next;
  if (next?.game) {
    gameDef(next.game).then((nd) => {
      if (nd.poses?.length) loadPoses([me, op], { low: true, extra: nd.poses });
      return loadPics(sceneKeys(nd, next.bg ?? 'bg'), { low: true });
    }).catch(() => {});
  }
}

// 이제부터 이 판 장면을 그린다: 지금 준비된 그림으로 고정(늦게 온 그림이 판 중간에 끼어들지 않게).
function showScene(round) {
  if (round.shown) return;
  round.shown = true;
  lockPics();
}

function onGo(m) {
  const round = state.round;
  if (round?.no !== m.round) return;
  round.startAt = m.startAt;
  round.start = localStart(m.startAt);
  round.confirmed = true;
  round.held = false;
  musicLoop(round);
}

// ---------- 음악 (client/music.js) ----------
// 지시문: SPEED UP(빨라진 판) → 막간 징글(앞 판 결과에 따라 장조/단조). 징글은 "예정" 시작 시각에 끝나게 거꾸로 맞추고,
// 지시문이 짧으면 앞 마디를 건너뛴다. 게임 루프와 카운트는 서버 go가 확정한 시각(두 폰 같은 절대 시각)에 첫 박을 둔다.
let prevSpeed = null;
let lastMood = 'up';
function musicMatchReset() {
  prevSpeed = null;
  lastMood = 'up';
}
function musicIntro(round) {
  const m = round.msg;
  const speedUp = prevSpeed != null && m.speed > prevSpeed + 1e-6;
  prevSpeed = m.speed;
  if (!opts.music) return;
  const now = Date.now();
  const start = net.toLocal(m.startAt);
  if (start - now < 600) return; // 재연결로 늦게 받은 공지 등 — 징글 없이 go만 기다린다
  const beatMs = 60000 / music.bpmFor(m.speed);
  let from = now + 60;
  if (speedUp) {
    music.playSpeedUp({ speed: m.speed, startAt: from });
    from += 4 * beatMs;
  }
  round.jingle = !!music.playInterlude({ speed: m.speed, mood: lastMood, endAt: start, notBefore: from });
}
function musicLoop(round) {
  if (!opts.music || round.musicOn || !round.confirmed || !round.def || round.sent || round.verdict || state.round !== round) return;
  round.musicOn = true;
  // 예정 시각 그대로 시작하고 징글이 그 시각에 끝나면 카운트는 생략(징글 끝 = 첫 박). 미뤄졌거나 징글이 없었으면 남은 박만큼 카운트.
  const countIn = round.startAt !== round.msg.startAt || !round.jingle;
  round.musicLoop = music.playLoop(round.def.input, { speed: round.speed, startAt: net.toLocal(round.startAt), game: round.def.id, countIn });
}
// 결과 스팅어: 루프의 다음 8분음표 박에 맞춰 울리고 그 박에서 루프를 끊는다. 음악이 꺼져 있으면 예전 효과음.
function resultSound(ok) {
  if (opts.music) music.stinger(ok ? 'success' : 'fail', { endLoop: true, speed: state.round?.speed });
  else sfx(ok ? 'success' : 'fail');
}
// 시계를 다시 맞춘 뒤(화면이 다시 보일 때) 시작 시각을 다시 계산한다.
function retime() {
  const round = state.round;
  if (round && !round.started) round.start = localStart(round.startAt);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return releaseAll();
  unlock();
  setTimeout(retime, 900);
});

// 시작 시각이 지났고 서버가 확정했으면 게임을 켠다. 지시문이 떠 있는 동안 이미 누르고 있었다면 시작과 동시에 누른 것으로 친다.
function tick(round, t) {
  if (t < 0 || !round.confirmed || !round.inst) return;
  const inst = round.inst;
  if (!round.started) {
    round.started = true;
    showScene(round); // 그림을 다 못 받았어도 여기서 고정 — 이 판은 끝까지 이 모습으로
    if (!round.musicLoop) sfx('go'); // 루프가 돌면 첫 박 크래시/징글 끝이 시작 신호
    if (state.pointers.size && !state.quitAsk) pressAt(round, 0, state.lastPos);
  }
  if (!inst.done) {
    inst.update(t);
    if (!inst.done && t >= round.duration) inst.finish(false, 0, '시간 끝!');
  }
  if (inst.done && !round.sent) {
    round.sent = true;
    if (round.log) return void sendOrQueue({ t: 'inputs', round: round.no, ...round.log }); // 성공/실패는 서버 판정 뒤에
    sendOrQueue({ t: 'result', round: round.no, ...inst.result });
    resultSound(inst.result.success);
    if (!inst.result.success) {
      fx.shake(8);
      vibe(120);
    }
  }
}

function onVerdict(m) {
  m.hearts.forEach((h, i) => { if (state.players[i]) state.players[i].hearts = h; });
  m.stars.forEach((s, i) => { if (state.players[i]) state.players[i].stars = s; });
  const round = state.round;
  if (round?.no !== m.round || round.verdict || !round.inst) return;
  round.verdict = { ...m, at: performance.now() };
  if (round.log) {
    const mine = m.results[state.you];
    round.inst.onVerdict?.(mine, m.results);
    resultSound(mine.success);
    if (!mine.success) {
      fx.shake(8);
      vibe(120);
    }
  } else music.stop({ all: false }); // 혹시 아직 돌고 있으면(시간 초과 판정 등) 판정에서 끊는다
  lastMood = verdictOf(m) === 'lose' ? 'down' : 'up';
  const outcome = verdictOf(m);
  if (outcome === 'win') {
    fx.confetti(W / 2, 300, 40);
    if (m.starTo === state.you) setTimeout(() => sfx('star'), 250);
  }
}

// 이번 판 내 입장: win | lose | draw
function verdictOf(v) {
  const me = state.you;
  const op = 1 - me;
  const mine = v.results[me].success;
  const theirs = v.results[op].success;
  if (mine && !theirs) return 'win';
  if (!mine && theirs) return 'lose';
  if (v.starTo === me) return 'win';
  if (v.starTo === op) return 'lose';
  return 'draw';
}

// ---------- 입력: 화면 어디든 버튼 하나 (여러 손가락 연타 가능) ----------
function roundTime(round) {
  return performance.now() - round.start;
}
// 누름/뗌을 게임에 전하고, 판정형이면 기록도 남긴다. 판정형은 서버 판정과 같은 값이 되게 ms 정수로 맞춘다.
// pos = 누른 자리(360×640 논리 좌표). 키보드면 없음. 위치를 안 쓰는 게임은 무시한다.
function pressAt(round, t, pos) {
  if (!round.inst || round.inst.done) return;
  if (round.log) round.log.press.push((t = Math.round(t)));
  if (round.def.pointer && pos) state.taps.push({ ...pos, at: performance.now() });
  round.inst.press(t, pos);
}
// 화면 좌표(clientX/Y) → 논리 좌표. 캔버스가 실제로 놓인 자리(getBoundingClientRect) + 그 안의 논리 화면 위치·배율(view)로
// 거꾸로 계산하므로 visualViewport 오프셋·안전 영역·레터박스 띠가 모두 반영된다. 띠를 누르면 논리 화면 밖 좌표가 된다.
// 키보드 이벤트처럼 좌표가 없으면 undefined.
function toLogical(e) {
  if (!Number.isFinite(e?.clientX) || !Number.isFinite(e?.clientY)) return undefined;
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return undefined;
  return { x: (e.clientX - r.left - view.ox) / view.s, y: (e.clientY - r.top - view.oy) / view.s };
}
function releaseAt(round, t) {
  if (!round.inst || round.inst.done) return;
  if (round.log) round.log.release.push((t = Math.round(t)));
  round.inst.release(t);
}
function onDown(e) {
  unlock();
  if (state.screen !== 'game') return;
  e.preventDefault?.();
  const id = e.pointerId ?? 'key';
  if (state.pointers.has(id)) return;
  state.pointers.add(id);
  const pos = toLogical(e);
  // 경기 중 나가기: 확인 창이 떠 있으면 그 단추만 받는다(게임에는 안 넘긴다)
  if (state.quitAsk) {
    const hit = quitHit(pos);
    if (hit === 'quit') quitToHome();
    else if (hit === 'stay' || e.code === 'Escape') state.quitAsk = null;
    return;
  }
  if (pauseHit(e)) {
    state.quitAsk = { at: performance.now() };
    return;
  }
  state.lastPos = pos;
  if (state.over) {
    // 결과 화면: 1.5초 뒤에 켜지는 두 단추만 받는다(마지막 판에서 연타하던 손가락이 실수로 '다시 하기'를 누르지 않게)
    const hit = e.code === 'Space' ? 'again' : overHit(pos);
    if (!hit || !overReady()) return;
    state.over.pressed = { k: hit, at: performance.now() };
    if (hit === 'stop') return void setTimeout(quitToHome, 90);
    if (!state.over.waiting) {
      state.over.waiting = true;
      sfx('blip');
      sendOrQueue({ t: 'ready' });
    }
    return;
  }
  const round = state.round;
  if (!round) return;
  const t = roundTime(round);
  if (t < 0) return;
  if (!round.started) tick(round, t);
  if (round.started) pressAt(round, t, pos);
}
function onUp(e) {
  const id = e?.pointerId ?? 'key';
  if (!state.pointers.delete(id) || state.pointers.size) return;
  const round = state.round;
  if (round?.started) releaseAt(round, roundTime(round));
}
function releaseAll() {
  if (!state.pointers.size) return;
  state.pointers.clear();
  const round = state.round;
  if (round?.started) releaseAt(round, roundTime(round));
}
canvas.addEventListener('pointerdown', onDown);
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onUp);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) onDown(e);
  else if (e.code === 'Escape' && state.screen === 'game' && state.round) state.quitAsk = state.quitAsk ? null : { at: performance.now() };
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') onUp(e); });
window.addEventListener('blur', releaseAll);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// 소리 잠금 해제: iOS는 pointerdown이 아니라 pointerup·touchend·click 안에서만 풀린다 → 손짓마다 시도(이미 켜졌으면 아무 일 없음).
SFX.bindAutoUnlock?.();
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlock, { capture: true, passive: true });

// ---------- 그리기 ----------
// 화면 위 UI는 모두 도트 부품(client/pixel.js)으로: 9-slice 창틀·버튼, 픽셀 아이콘, Galmuri 글씨(8방향 외곽선). 규칙 docs/UI_STYLE.md.
const CREAM = '#fffdf7';

// 하트 깨짐 연출: 하트가 줄어든 순간을 기억해 두고 HUD에서 0.7초 동안 금 → 두 쪽으로 갈라져 떨어진다.
const HUD_FX = { hearts: [], breaks: [] };
function trackHearts() {
  const now = performance.now();
  state.players.forEach((p, i) => {
    const h = p?.hearts ?? START_HEARTS;
    const prev = HUD_FX.hearts[i];
    if (prev != null && h < prev) for (let k = h; k < prev; k++) HUD_FX.breaks.push({ i, slot: k, at: now });
    HUD_FX.hearts[i] = h;
  });
  HUD_FX.breaks = HUD_FX.breaks.filter((b) => now - b.at < 800);
}
function drawBreakingHeart(x, y, t) {
  // t 0..1 — 처음 0.25는 금 간 하트가 떨리고, 그 뒤 두 쪽이 갈라져 떨어지며 사라진다
  if (t < 0.25) {
    spr(g, 'heartCrack', x + Math.round(Math.sin(t * 90) * 1.5), y, 2);
    return;
  }
  const k = (t - 0.25) / 0.75;
  const { w, h } = sprSize('heart', 2);
  for (const side of [-1, 1]) {
    g.save();
    g.globalAlpha = 1 - k;
    g.beginPath();
    g.rect(side < 0 ? x - w / 2 : x, y - h / 2, w / 2, h);
    g.translate(side * (2 + k * 8), k * k * 22);
    g.clip();
    spr(g, 'heartCrack', x, y, 2);
    g.restore();
  }
}

// HUD (논리 360×60): 양끝 = 캐릭터 얼굴 액자 + 이름 + 하트·별 / 가운데 = 라운드 배지 + 일시정지 단추
function drawHud() {
  trackHearts();
  drawSide(state.players[state.you], state.you, 'left');
  drawSide(state.players[1 - state.you], 1 - state.you, 'right');
  if (state.round) {
    const no = `${state.round.no}`;
    const bw = Math.max(40, textW(g, no, 24, true) + 20);
    nine(g, 'badge', W / 2 - bw / 2, 2, bw, 28);
    ptext(g, no, W / 2, 15, { size: 24, bold: true, color: CREAM, outline: UI.ink, px: 2, shadow: false });
    // 일시정지(나가기) 단추 — 누르면 화면 안에 "그만할까요?" 확인 창
    const down = state.quitAsk ? 'pressed' : 'normal';
    pbutton(g, 'cream', PAUSE.x - PAUSE.w / 2, PAUSE.y - 11, PAUSE.w, 26, '', { state: down });
    spr(g, 'pause', PAUSE.x, PAUSE.y + (down === 'pressed' ? 4 : 0) - 1, 2);
  }
}
// HUD 좌표(논리 360 폭, HUD 띠 위쪽 기준)의 일시정지 단추. 손가락이 닿기 쉽게 누르는 범위는 더 넓게.
const PAUSE = { x: W / 2, y: 44, w: 34, h: 22 };
function pauseHit(e) {
  if (!state.round || state.over || !Number.isFinite(e?.clientX)) return false;
  const r = canvas.getBoundingClientRect();
  const hx = (e.clientX - r.left - view.hox) / view.hs;
  const hy = (e.clientY - r.top - view.hudY) / view.hs;
  return Math.abs(hx - PAUSE.x) < 30 && hy > 26 && hy < 64;
}
// 경기 중 나가기 확인 창 (화면 안, 브라우저 대화상자 아님). 판은 그대로 흘러간다(상대와 같은 시계).
const QUIT_BTN = { stay: { x: 52, y: 352, w: 124, h: 52 }, quit: { x: 184, y: 352, w: 124, h: 52 } };
function quitHit(pos) {
  if (!pos) return null;
  for (const [k, b] of Object.entries(QUIT_BTN)) if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return k;
  return null;
}
function drawQuitAsk() {
  const k = Math.min(1, (performance.now() - state.quitAsk.at) / 160);
  g.fillStyle = `rgba(36,22,40,${0.55 * k})`;
  g.fillRect(0, 0, W, H);
  const pop = 0.85 + 0.15 * popEase(k);
  g.save();
  g.translate(W / 2, 330);
  g.scale(pop, pop);
  g.translate(-W / 2, -330);
  nine(g, 'panel', 36, 236, W - 72, 186);
  spr(g, 'pause', W / 2, 262, 2);
  ptext(g, '그만할까요?', W / 2, 290, { size: 24, bold: true, color: UI.ink });
  const bot = state.players.some((p) => p.bot);
  ptext(g, bot ? '연습을 끝내고 처음 화면으로' : '나가면 상대에게 "나갔어요"로 보여요', W / 2, 324, { size: 12, color: '#7d5a52', maxW: W - 96 });
  const b1 = QUIT_BTN.stay;
  const b2 = QUIT_BTN.quit;
  pbutton(g, 'mint', b1.x, b1.y, b1.w, b1.h, '계속하기', { size: 18 });
  pbutton(g, 'rose', b2.x, b2.y, b2.w, b2.h, '나가기', { size: 18 });
  g.restore();
}
// 이름 속 그림 문자(예: 서버 봇 이름의 로봇 이모지)는 빼고 도트 아이콘으로 대신한다
const plainName = (n) => String(n ?? '').replace(/\p{Extended_Pictographic}️?/gu, '').trim();
// 한 사람 몫(왼쪽 = 나, 오른쪽 = 상대)
function drawSide(p, idx, align) {
  const left = align === 'left';
  const now = performance.now();
  const fx0 = left ? 6 : W - 6 - 42;
  nine(g, left ? 'tag_p1' : 'tag_p2', fx0, 5, 42, 42);
  g.fillStyle = UI.cream;
  g.fillRect(fx0 + 4, 9, 34, 34);
  const face = p && CHAR_IMG[p.char];
  if (imgOk(face)) {
    g.save();
    g.imageSmoothingEnabled = true; // 크게 줄여 그린다 — 점 복사로 줄이면 점이 빠져 깨져 보인다
    g.imageSmoothingQuality = 'high';
    // 머리·윗몸 쪽을 크게 (256 그림의 위쪽 가운데를 잘라 액자 안쪽에 꼭 맞게)
    g.drawImage(face, 32, 8, 192, 192, fx0 + 4, 9, 34, 34);
    g.restore();
  }
  const tx = left ? 54 : W - 54;
  const ta = left ? 'left' : 'right';
  const away = p?.away;
  const botW = p?.bot ? 26 : 0;
  const shown = ptext(g, away ? '연결 끊김…' : plainName(p?.name) || '…', tx + (left ? 0 : -botW), 13, { size: 12, color: away ? UI.roseDeep : UI.ink, align: ta, maxW: 104 - botW });
  if (p?.bot) {
    const nw = textW(g, shown, 12);
    spr(g, 'robot', left ? tx + nw + 13 : tx - 11, 13, 1.5);
  }
  const hearts = p?.hearts ?? 0;
  const dir = left ? 1 : -1;
  for (let i = 0; i < START_HEARTS; i++) {
    const hx = tx + dir * (9 + i * 18);
    const br = HUD_FX.breaks.find((b) => b.i === idx && b.slot === i);
    if (br) {
      spr(g, 'heartEmpty', hx, 33, 2);
      drawBreakingHeart(hx, 33, (now - br.at) / 800);
    } else if (i < hearts) {
      // 마지막 하트는 두근두근
      const beat = hearts === 1 && Math.floor(now / 300) % 2 === 0 ? 2.25 : 2;
      spr(g, 'heart', hx, 33, beat);
    } else spr(g, 'heartEmpty', hx, 33, 2);
  }
  const s = p?.stars ?? 0;
  if (s) {
    const sx = tx + dir * (9 + START_HEARTS * 18 + 4);
    spr(g, 'star', sx, 33, 1.5);
    ptext(g, `${s}`, sx + dir * 11, 34, { size: 12, bold: true, color: UI.ink, align: ta });
  }
}

// 튀어나오는 탄성(0→1, 살짝 넘쳤다 돌아옴)
function popEase(k) {
  k = Math.max(0, Math.min(1, k));
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
}

// ---------- 지시문 (메이드 인 와리오처럼 게임 장면 위에 명령어) ----------
// 입력 방식 그림: 게임 모듈의 input 값. 처음 나온 게임이면 크게, 다시 나오면 작게.
const INPUT_INFO = {
  tap: '때맞춰 한 번 탭!',
  hold: '꾹 누르고 → 떼기!',
  mash: '마구 연타!',
  point: '정답을 콕!',
  wait: '손 떼고 참기!',
  rhythm: '박자 맞춰 탭!',
};

// 조작 시범: 내가 고른 캐릭터가 버튼 위에서 직접 누른다(회장 선택 — 사람 손 그림은 기괴해 보여서 교체).
// (x, y) = 버튼 윗면(발이 닿는 점). 버튼보다 높이 있으면 뛰어오르는 중, 닿으면 힘주며 찌그러진다.
const PRESS_FEET = 6; // 버튼 윗면에서 발까지 살짝 내려 꾹 누른 느낌
function finger(g, x, y, s = 1, { baseY } = {}) {
  const lift = baseY === undefined ? 0 : Math.max(0, baseY - y);
  const pressed = lift < 2;
  bean(g, x, y + PRESS_FEET, 0.8 * s, {
    color: PAL.me,
    mood: pressed ? 'focus' : lift > 10 ? 'happy' : 'focus',
    squash: pressed ? 0.16 : -0.04,
  });
}
// 도트 파문(네모 점으로 찍은 고리)
function ripple(g, x, y, k, color = CREAM) {
  if (!(k >= 0 && k <= 1)) return;
  g.save();
  g.globalAlpha = 1 - k;
  pxRing(g, x, y, 10 + k * 30, color, 3);
  g.restore();
}
// 빨간 아케이드 단추(도트 그림). r이 크면(눌림) 윗면이 내려앉는다.
function pad(g, x, y, r) {
  spr(g, r > 19 ? 'padDown' : 'padUp', x, y + 6, 3);
}
function small(g, s, x, y, size, color = UI.ink) {
  ptext(g, s, x, y, { size: size >= 20 ? 24 : size >= 16 ? 18 : 12, bold: true, color });
}

// 입력 방식 시범 애니메이션. (cx, cy) = 버튼 윗면, now = ms(지시문이 뜬 뒤).
function drawInputDemo(g, type, cx, cy, now) {
  const ease = (k) => 1 - (1 - k) * (1 - k);
  switch (type) {
    case 'hold': {
      // 꾹 누르는 동안 막대가 차오르고, 떼는 순간 초록
      const T = 2200;
      const p = now % T;
      const down = p > 250 && p < 1550;
      const fill = Math.min(1, Math.max(0, (p - 250) / 1300));
      // 게이지와 글씨는 캐릭터 머리 위 (겹치지 않게)
      const done = p >= 1550;
      pgauge(g, cx - 78, cy - 126, 120, 18, fill, done ? UI.mint : UI.peach, done ? UI.mintLight : UI.peachLight);
      if (down) small(g, '꾹…', cx + 72, cy - 117, 18);
      else if (done && p < 2100) small(g, '떼!', cx + 72, cy - 117, 22, UI.mintDeep);
      pad(g, cx, cy, down ? 22 : 16);
      if (down) ripple(g, cx, cy, ((p - 250) % 500) / 500, UI.peach);
      const lift = down ? 0 : p <= 250 ? 18 * (1 - p / 250) : 18 * ease(Math.min(1, (p - 1550) / 250));
      finger(g, cx, cy - lift, 1, { baseY: cy });
      return;
    }
    case 'mash': {
      const T = 150;
      const k = (now % T) / T;
      pad(g, cx, cy, k < 0.5 ? 22 : 16);
      for (let i = 0; i < 3; i++) ripple(g, cx, cy, ((now + i * 130) % 390) / 390, UI.peach);
      for (const d of [-1, 1]) {
        for (let i = 0; i < 3; i++) pxLine(g, cx + d * (36 + i * 3), cy + 24 + i * 10, cx + d * (48 + i * 3), cy + 24 + i * 10, UI.ink, 3);
      }
      small(g, '다다다닥!', cx, cy - 118, 20, UI.peachDeep);
      finger(g, cx, cy - (k < 0.5 ? 0 : 12 * Math.sin((k - 0.5) * Math.PI * 2)), 1, { baseY: cy });
      return;
    }
    case 'point': {
      // 세 칸 중 별(정답) 칸으로 캐릭터가 건너가서 콕
      const T = 1800;
      const cycle = Math.floor(now / T);
      const p = now % T;
      const right = [1, 2, 0][cycle % 3];
      const xs = [cx - 56, cx, cx + 56];
      xs.forEach((x, i) => {
        const hit = i === right && p > 800;
        nine(g, hit ? 'btn_mint_p' : 'btn_cream', x - 22, cy - 22, 44, 48);
        const yy = cy + (hit ? 4 : 0);
        if (i === right) spr(g, 'star', x, yy, 2);
        else ptext(g, '?', x, yy, { size: 24, bold: true, color: UI.grayShade });
      });
      ripple(g, xs[right], cy, (p - 800) / 450, UI.mint);
      const k = ease(Math.min(1, p / 700));
      const fx = cx + (xs[right] - cx) * k;
      finger(g, fx, cy - 24 * (1 - k) - Math.max(0, 16 - (p >= 950 ? Math.min(16, (p - 950) / 25) : 0)) * (p < 950 ? 1 : 0), 0.85, { baseY: cy });
      return;
    }
    case 'wait': {
      // 버튼 옆에 서서 꾹 참는다(땀 + 살짝 흔들림) + 도트 금지 표시
      const bob = Math.sin(now / 160) * 3;
      pad(g, cx + 14, cy, 18);
      bean(g, cx - 54, cy + 16 + bob * 0.3, 0.75, { color: PAL.me, mood: 'focus' });
      pxRing(g, cx + 14, cy + 4, 34, UI.roseShade, 3, 2);
      pxLine(g, cx - 10, cy - 20, cx + 38, cy + 28, UI.roseShade, 3, 2);
      return;
    }
    case 'rhythm': {
      // 박자 불 4개가 차례로 켜지고, 켜질 때마다 탭
      const B = 500;
      const beat = Math.floor(now / B) % 4;
      const p = now % B;
      for (let i = 0; i < 4; i++) spr(g, i === beat ? 'lampOn' : 'lampOff', cx - 54 + i * 36, cy - 118, i === beat ? 4 : 3);
      pad(g, cx, cy, p < 80 ? 22 : 18);
      ripple(g, cx, cy, p / 350, UI.peach);
      if (p < 300) spr(g, 'note', cx + 50 + p / 20, cy - 70 - p / 15, 2);
      finger(g, cx, cy - (p < 80 ? 0 : Math.min(16, (p - 80) / 12)), 1, { baseY: cy });
      return;
    }
    default: {
      // tap: 때를 기다렸다가 한 번 톡
      const T = 1100;
      const p = now % T;
      pad(g, cx, cy, p >= 350 && p < 500 ? 22 : 18);
      ripple(g, cx, cy, (p - 350) / 450, UI.peach);
      const lift = p < 350 ? 22 * (1 - ease(p / 350)) : p < 500 ? 0 : 22 * ease(Math.min(1, (p - 500) / 400));
      if (p >= 350 && p < 700) small(g, '톡!', cx + 56, cy - 70, 22, UI.peachDeep);
      finger(g, cx, cy - lift, 1, { baseY: cy });
    }
  }
}

// 한 줄에 안 들어가면 가운데 가까운 띄어쓰기에서 두 줄로 나누고, 그래도 넘치면 글씨를 줄인다(12까지).
function fitLines(g, text, maxW, size, bold = false) {
  const fits = (lines, sz) => lines.every((l) => textW(g, l, sz, bold) <= maxW);
  let lines = [text];
  if (!fits(lines, size)) {
    const mid = text.length / 2;
    const spaces = [...text].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0);
    if (spaces.length) {
      const cut = spaces.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
      lines = [text.slice(0, cut), text.slice(cut + 1)];
    }
  }
  while (size > 12 && !fits(lines, size)) size -= 6;
  return { lines, size };
}
// 폭에 맞춰 여러 줄로(띄어쓰기 우선, 안 되면 글자 단위). 최대 maxLines, 넘치면 말줄임.
function wrapText(g, text, maxW, size, maxLines = 3) {
  const words = String(text).split(' ');
  const lines = [];
  let cur = '';
  const push = (w) => {
    const next = cur ? `${cur} ${w}` : w;
    if (textW(g, next, size) <= maxW) { cur = next; return; }
    if (cur) lines.push(cur);
    cur = '';
    // 한 낱말이 폭보다 길면 글자 단위로 자른다
    let piece = '';
    for (const ch of w) {
      if (textW(g, piece + ch, size) > maxW) { lines.push(piece); piece = ''; }
      piece += ch;
    }
    cur = piece;
  };
  words.forEach(push);
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

// 아래 띠(게임기 몸체)에 그릴 시간 막대 — 이번 프레임 값. 띠가 없으면 게임 화면 안 맨 아래에 그린다.
let bandTimer = null;
function timeBar(k, warn, { intro = false } = {}) {
  if (view.timerInBand) {
    bandTimer = { k, warn, intro };
    return;
  }
  const y = intro ? H - 30 : H - 24;
  pgauge(g, 12, y, W - 24, 16, k, warn ? UI.rose : intro ? UI.cream : UI.peach, warn ? UI.roseLight : intro ? CREAM : UI.peachLight);
}

// 지시문: 이 게임의 첫 장면을 살짝(약 28%) 어둡게 깔고 그 위에 동사·한 줄 설명·작은 시범 패널. remain = 시작까지 남은 ms.
function drawIntro(round, remain) {
  const now = performance.now();
  const total = round.introMs;
  const el = Math.max(0, total - remain); // 지시문이 뜬 뒤 지난 시간
  const k = Math.min(1, el / 260); // 0→1 등장 애니메이션
  const def = round.def;
  // 서버가 시작을 아직 확정하지 않았다(누군가 그림을 받는 중) → 막을 걷지 않고 기다린다
  const waiting = !round.confirmed && (round.held || remain < 600);

  // 1) 뒤에 이 게임의 첫 장면 — 시작 직전 막을 걷어 바로 그 화면에서 게임이 이어진다.
  //    그림을 다 받기 전에는 장면을 그리지 않는다(도형으로 그렸다가 그림으로 바뀌는 것을 안 보이게).
  let drew = false;
  if (round.preview && round.shown) {
    try {
      sceneLight(true);
      round.preview.draw(g, 0);
      drew = true;
    } catch {}
    sceneLight(false);
  }
  if (!drew) sky(g, '#ffe8a8', '#ffc58a');
  const fade = waiting ? 1 : Math.min(1, remain / 300);
  // 전체 28% + 위·아래만 계단식으로 조금 더(글씨가 읽히게) — 가운데 장면은 잘 보인다
  g.fillStyle = `rgba(36,22,40,${(waiting ? 0.45 : 0.28) * fade})`;
  g.fillRect(0, 0, W, H);
  // 글씨 구역(위쪽 ~ 설명 띠)은 계단식으로 조금 더 — 장면 속 글씨가 동사·설명 뒤로 비치지 않게. 가운데·아래 장면은 그대로 밝게.
  for (let i = 0; i < 4; i++) {
    g.fillStyle = `rgba(36,22,40,${0.12 * fade})`;
    g.fillRect(0, 0, W, 196 + 24 * (3 - i));
    g.fillStyle = `rgba(36,22,40,${0.08 * fade})`;
    g.fillRect(0, H - 40 - 24 * (3 - i), W, 40 + 24 * (3 - i));
  }
  if (!waiting && remain < 300) return; // 마지막 순간은 게임 장면만 (명령어가 걷히며 시작)
  if (!def) {
    ptext(g, `ROUND ${round.no}`, W / 2, 200, { size: 36, bold: true, color: CREAM, outline: UI.ink, px: 3 });
    ptext(g, '준비 중…', W / 2, 252, { size: 18, bold: true, color: UI.butter, outline: UI.ink, px: 2 });
    return;
  }

  // 2) 라운드·게임 이름(작은 배지) + 속도/처음 꼬리표
  g.save();
  g.globalAlpha = k;
  const head = `ROUND ${round.no} · ${def.name}`;
  const hw = Math.min(W - 40, textW(g, head, 12, true) + 28);
  nine(g, 'badge', (W - hw) / 2, 72, hw, 26);
  ptext(g, head, W / 2, 84, { size: 12, bold: true, color: CREAM, outline: UI.lilacDeep, shadow: false, maxW: hw - 20 });
  const tag = round.speed > 1 ? [`SPEED UP ×${round.speed.toFixed(2)}`, 'tag_rose'] : round.first ? ['처음 나온 게임!', 'tag_butter'] : null;
  if (tag) {
    const tw = textW(g, tag[0], 12, true) + 24;
    const wob = round.speed > 1 ? Math.round(Math.sin(now / 90)) : 0;
    nine(g, tag[1], (W - tw) / 2 + wob, 104, tw, 22);
    ptext(g, tag[0], W / 2 + wob, 115, { size: 12, bold: true, color: UI.ink });
  }
  g.restore();

  // 3) 큰 동사 (튀어나오며 커지고 찌그러졌다 돌아온다)
  let vs = 48;
  while (vs > 24 && textW(g, def.verb, vs, true) > W - 40) vs -= 12;
  const pk = Math.min(1, el / 380);
  const sc = 0.3 + 0.7 * popEase(pk);
  const squash = pk < 1 ? Math.sin(pk * Math.PI) * 0.12 : Math.sin(now / 140) * 0.02;
  g.save();
  g.translate(W / 2, 168);
  g.scale(sc * (1 + squash), sc * (1 - squash));
  ptext(g, def.verb, 0, 0, { size: vs, bold: true, color: CREAM, outline: UI.ink, px: vs / 12 });
  g.restore();

  // 4) 한 줄 설명 — 반투명 어두운 띠 하나
  const { lines, size } = fitLines(g, def.hint, W - 64, 18);
  const lh = size + 6;
  const ch = lines.length * lh + 16;
  const cy0 = 206;
  nine(g, 'panelDark', 22, cy0, W - 44, ch);
  const bandCy = nineFace('panelDark', 22, cy0, W - 44, ch).cy;
  lines.forEach((l, i) => ptext(g, l, W / 2, bandCy + (i - (lines.length - 1) / 2) * lh, { size, color: CREAM }));

  // 5) 입력 방식 시범 — 화면 아래 작은 도트 패널(처음 나온 게임이면 조금 크게)
  const type = INPUT_INFO[def.input] ? def.input : def.pointer ? 'point' : def.mash ? 'mash' : def.passive ? 'wait' : 'tap';
  const big = round.first;
  const cardW = big ? 224 : 176;
  const cardH = big ? 190 : 148;
  const cardX = (W - cardW) / 2;
  const cardY = H - 52 - cardH;
  nine(g, 'panel', cardX, cardY, cardW, cardH, 2, 0.94);
  const ds = big ? 0.92 : 0.66;
  const demoY = cardY + cardH - 40 - (big ? 22 : 14);
  g.save();
  g.beginPath();
  g.rect(cardX + 4, cardY + 4, cardW - 8, cardH - 34);
  g.clip(); // 시범 그림이 패널 밖으로 삐져나가지 않게
  g.translate(W / 2, demoY);
  g.scale(ds, ds);
  drawInputDemo(g, type, 0, 0, el);
  g.restore();
  // 패널 아래 칸: 입력 방식 한 줄
  g.fillStyle = UI.creamShade;
  g.fillRect(cardX + 6, cardY + cardH - 32, cardW - 12, 2);
  ptext(g, INPUT_INFO[type], W / 2, cardY + cardH - 18, { size: 12, bold: true, color: UI.ink });

  // 6) 남은 시간: 줄어드는 막대 + 마지막 3초 카운트다운(틱 소리)
  timeBar(Math.max(0, remain / total), false, { intro: true });
  const numY = cardY - 26;
  if (waiting) {
    const dots = '.'.repeat(1 + (Math.floor(now / 400) % 3));
    ptext(g, round.ready ? `상대를 기다리는 중${dots}` : `그림 받는 중${dots}`, W / 2, numY, { size: 18, bold: true, color: CREAM, outline: UI.ink, px: 2 });
    return;
  }
  const sec = Math.ceil(remain / 1000);
  if (sec <= 3) {
    if (round.lastTick !== sec) {
      round.lastTick = sec;
      // 음악이 켜져 있으면 틱 대신 징글/카운트가 박을 센다. 리듬 게임은 음악이 없으니 틱 유지.
      if (!opts.music || round.def?.input === 'rhythm') sfx('tick');
    }
    const frac = (remain % 1000) / 1000; // 1 → 0 (숫자가 바뀐 직후가 1)
    const z = 1 + 0.3 * Math.max(0, (frac - 0.8) / 0.2);
    g.save();
    g.translate(W / 2, numY);
    g.scale(z, z);
    ptext(g, `${sec}`, 0, 0, { size: 36, bold: true, color: UI.butter, outline: UI.ink, px: 3 });
    g.restore();
  }
}

// 내 판이 끝난 직후(판정 전) 위쪽 리본: 성공!/실패 + 이유 한 줄. 판정형은 "판정 중…"
function drawLocalBanner(round) {
  const at = (round.bannerAt ??= performance.now());
  const k = popEase(Math.min(1, (performance.now() - at) / 260));
  const ribbon = (name, text, note) => {
    g.save();
    g.translate(W / 2, 100);
    g.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    g.translate(-W / 2, -100);
    nine(g, name, 46, 74, W - 92, 50);
    ptext(g, text, W / 2, nineFace(name, 46, 74, W - 92, 50).cy, { size: 24, bold: true, color: CREAM, outline: UI.ink, px: 2 });
    g.restore();
    if (note) {
      const nw = Math.min(W - 60, textW(g, note, 12) + 28);
      nine(g, 'panelDark', (W - nw) / 2, 130, nw, 26);
      ptext(g, note, W / 2, 143, { size: 12, color: CREAM, maxW: nw - 20 });
    }
  };
  if (round.log) {
    // 판정형: 두 사람 기록이 서버에 모일 때까지 잠깐 기다린다
    const dots = '.'.repeat(1 + (Math.floor(performance.now() / 300) % 3));
    return ribbon('ribbon_lilac', `판정 중${dots}`);
  }
  const ok = round.inst.result.success;
  ribbon(ok ? 'ribbon_mint' : 'ribbon_rose', ok ? '성공!' : '실패', round.inst.note || '');
}

// 라운드 판정: 위에 결과 리본, 아래 도트 패널 위에 두 캐릭터가 결과 포즈로 서 있고 칸마다 결과·이유·하트/별
// 판정 창의 리본(y 140~196)과 캐릭터(패널 윗면 y 318 위)가 차지하는 높이 — 이 사이의 장면 외침 글씨(18px 이상)는 숨긴다
const VERDICT_HUSH = { y0: 116, y1: 330, min: 18 };
function drawVerdict(round) {
  const v = round.verdict;
  const k = Math.min(1, (performance.now() - v.at) / 220);
  const outcome = verdictOf(v);
  const me = state.you;
  const op = 1 - me;
  const title = outcome === 'win' ? '이번 판 승리!' : outcome === 'lose' ? '이번 판 패배…' : '비김';
  const rib = outcome === 'win' ? 'ribbon_mint' : outcome === 'lose' ? 'ribbon_rose' : 'ribbon_lilac';

  g.fillStyle = `rgba(36,22,40,${0.58 * k})`;
  g.fillRect(0, 0, W, H);
  g.save();
  const baseT = g.getTransform(); // 튀어나오기 배율을 걸기 전 — 작은 글씨는 이 배율로 그린다
  const sc = 0.7 + 0.3 * popEase(k);
  g.translate(W / 2, 330);
  g.scale(sc, sc);
  g.translate(-W / 2, -330);
  nine(g, rib, 36, 140, W - 72, 56);
  ptext(g, title, W / 2, nineFace(rib, 36, 140, W - 72, 56).cy, { size: 24, bold: true, color: CREAM, outline: UI.ink, px: 2 });

  const PY = 318;
  nine(g, 'panel', 18, PY, W - 36, 196);
  // 가운데 점선
  g.fillStyle = UI.creamShade;
  for (let y = PY + 14; y < PY + 176; y += 8) g.fillRect(W / 2 - 1, y, 2, 4);
  const col = (i, cx, who, color, tagName) => {
    const res = v.results[i];
    const p = state.players[i];
    // 캐릭터는 패널 윗면에 선다
    bean(g, cx, PY + 4, 0.62, { color, mood: res.success ? 'happy' : 'sad', pose: res.success ? 'cheer' : undefined, flip: i === op });
    // 이름 꼬리표
    const label = who;
    const tw = textW(g, label, 12, true) + (p?.bot ? 46 : 26);
    nine(g, tagName, cx - tw / 2, PY + 12, tw, 22);
    ptext(g, label, cx - (p?.bot ? 10 : 0), PY + 23, { size: 12, bold: true, color: CREAM, outline: UI.ink, shadow: false });
    if (p?.bot) spr(g, 'robot', cx + tw / 2 - 16, PY + 23, 1.5);
    // 결과
    const okTxt = res.success ? '성공' : '실패';
    spr(g, res.success ? 'check' : 'cross', cx - 26, PY + 54, 2);
    ptext(g, okTxt, cx + 10, PY + 55, { size: 18, bold: true, color: res.success ? UI.mintDeep : UI.roseDeep });
    // 자세한 결과: 점수(성공) 또는 이유(실패 — 항상 보여 준다)
    let detail = res.success ? (round.def.format?.(res.score) ?? '') : (res.note || '');
    if (round.def.duet && res.note) detail = res.success && round.def.format ? `${detail} · ${res.note}` : res.note;
    // 튀어나오는(pop) 동안 패널은 0.7→1배로 커지지만 이 작은 글씨는 크기를 줄이지 않는다(12 미만 금지):
    // 자리만 패널을 따라 옮기고(sc 적용 좌표) 글씨는 원래 크기로 그린다. 긴 메모는 줄바꿈(최대 3줄).
    const lines = wrapText(g, detail, 138, 12, 3);
    g.save();
    g.setTransform(baseT);
    lines.forEach((l, n) => ptext(g, l, W / 2 + (cx - W / 2) * sc, 330 + (PY + 84 + n * 16 - 330) * sc, { size: 12, color: '#6e4d47' }));
    g.restore();
    // 하트 -1 / 별 +1
    if (v.losers.includes(i)) {
      spr(g, 'heartCrack', cx - 12, PY + 160, 2);
      ptext(g, '-1', cx + 12, PY + 161, { size: 18, bold: true, color: UI.roseDeep });
    } else if (v.starTo === i) {
      spr(g, 'star', cx - 12, PY + 160, 2);
      ptext(g, '+1', cx + 14, PY + 161, { size: 18, bold: true, color: UI.butterDeep });
    }
  };
  col(me, 100, '나', PAL.me, 'tag_p1');
  col(op, 260, '상대', PAL.opp, 'tag_p2');
  g.restore();
  nine(g, 'panelDark', 14, PY + 202, W - 28, 28);
  ptext(g, '실패하면 하트 -1 · 둘 다 성공하면 더 잘한 쪽이 별 +1', W / 2, PY + 216, { size: 12, color: CREAM, maxW: W - 48 });
}

// 게임 오버: 무대 그림 위 단상에 승자(만세), 옆에 진 쪽(시무룩). 하트·별·버틴 라운드 + 다시 하기 / 그만하기 (1.5초 뒤 켜짐)
const OVER_BTN = { again: { x: 24, y: 562, w: 152, h: 54 }, stop: { x: 184, y: 562, w: 152, h: 54 } };
const OVER_ARM_MS = 1500;
function overReady() {
  return state.over && performance.now() - state.over.at >= OVER_ARM_MS;
}
function overHit(pos) {
  if (!pos) return null;
  for (const [k, b] of Object.entries(OVER_BTN)) if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return k;
  return null;
}
function drawOver() {
  const o = state.over;
  const now = performance.now();
  const won = o.winner === state.you;
  const draw = o.winner === -1;
  const me = state.you;
  const op = 1 - me;
  if (imgOk(UI_IMG.stage_bg)) {
    drawCrisp(g, UI_IMG.stage_bg, 0, 0, W, H);
  } else sky(g, '#d9ccf5', '#f6e3f0');
  const k = popEase(Math.min(1, (now - o.at) / 400));
  // 제목 리본
  g.save();
  g.translate(W / 2, 108);
  g.scale(0.5 + 0.5 * k, 0.5 + 0.5 * k);
  g.translate(-W / 2, -108);
  // HUD가 게임 위에 겹치는 화면(띠 없음)에서도 왕관이 HUD 아래로 보이게 y 64부터
  const rib = draw ? 'ribbon_mint' : won ? 'ribbon_butter' : 'ribbon_lilac';
  nine(g, rib, 50, 80, W - 100, 60);
  if (won) spr(g, 'crown', W / 2, 76, 3);
  ptext(g, draw ? '무승부' : won ? '승리!' : '패배…', W / 2, nineFace(rib, 50, 80, W - 100, 60).cy, { size: 36, bold: true, color: CREAM, outline: UI.ink, px: 3 });
  g.restore();
  const reason = o.reason === 'stars' ? '하트가 같아서 별 개수로 판정' : o.reason === 'draw' ? '하트도 별도 같아요' : won ? '상대 하트가 먼저 다 떨어졌어요' : '내 하트가 먼저 다 떨어졌어요';
  const rw = Math.min(W - 40, textW(g, reason, 12) + 28);
  nine(g, 'panelDark', (W - rw) / 2, 148, rw, 26);
  ptext(g, reason, W / 2, 161, { size: 12, color: CREAM });

  // 무대: 단상 위 승자(크게, 만세) + 옆에 진 쪽
  const floor = 410;
  const pod = UI_IMG.podium;
  const podW = 104;
  const podH = imgOk(pod) ? (podW * pod.naturalHeight) / pod.naturalWidth : 70;
  const podTop = floor - podH + 8;
  // 기뻐하는 캐릭터 + 머리 옆 별. bean()의 mood 'happy'는 매끈한 벡터 별을 붙여 이 화면의 도트 별(기록 패널·HUD)과 화풍이 달랐다
  // → 만세 자세만 빌리고(mood는 별이 안 붙는 값), 콩콩 뛰기와 별은 여기서 도트 별 아이콘(spr 'star', 2px 격자)으로 그린다.
  const cheerBean = (x, y, s, color, flip = false) => {
    const dy = -Math.round((Math.abs(Math.sin(now / 160)) * 8 * s) / 2) * 2;
    bean(g, x, y + dy, s, { color, mood: 'joy', pose: 'cheer', flip });
    const top = y + dy - 108 * s;
    const tw = Math.floor(now / 330) % 2 ? 2 : 0; // 두 컷 반짝임
    spr(g, 'star', Math.round((x - 48 * s) / 2) * 2, Math.round((top + 16 * s) / 2) * 2 + tw, 2);
    spr(g, 'star', Math.round((x + 48 * s) / 2) * 2, Math.round((top + 6 * s) / 2) * 2 + 2 - tw, 2);
  };
  if (draw) {
    cheerBean(120, floor, 1.0, PAL.me);
    cheerBean(240, floor, 1.0, PAL.opp, true);
  } else {
    const wc = won ? PAL.me : PAL.opp;
    const lc = won ? PAL.opp : PAL.me;
    if (imgOk(pod)) {
      drawCrisp(g, pod, W / 2 - podW / 2, podTop, podW, podH);
    } else nine(g, 'btn_butter', W / 2 - podW / 2, podTop, podW, podH);
    cheerBean(W / 2, podTop + 8, 0.95, wc);
    bean(g, won ? 300 : 60, floor + 2, 0.78, { color: lc, mood: 'sad', flip: won });
  }
  // 이름표(누가 나인지)
  const nameTag = (x, y, mine) => {
    const t = mine ? '나' : '상대';
    const tw = textW(g, t, 12, true) + 22;
    nine(g, mine ? 'tag_p1' : 'tag_p2', x - tw / 2, y, tw, 22);
    ptext(g, t, x, y + 11, { size: 12, bold: true, color: CREAM, outline: UI.ink, shadow: false });
  };
  if (draw) {
    nameTag(120, floor + 6, true);
    nameTag(240, floor + 6, false);
  } else {
    nameTag(W / 2, floor + 6, won);
    nameTag(won ? 300 : 60, floor + 6, !won);
  }
  // 상대가 이미 준비했으면 알려 준다
  if (state.players[op]?.ready && !o.waiting) {
    const t = '상대가 기다려요!';
    const tw = textW(g, t, 12, true) + 26;
    const bob = Math.floor(now / 250) % 2 ? -2 : 0;
    nine(g, 'tag_butter', W / 2 - tw / 2, 182 + bob, tw, 24);
    ptext(g, t, W / 2, 194 + bob, { size: 12, bold: true, color: UI.ink });
  }

  // 기록 패널: 나 / 상대 — 하트·별, 버틴 라운드
  const PY = 444;
  nine(g, 'panel', 18, PY, W - 36, 108);
  const row = (i, y, mine) => {
    nine(g, mine ? 'tag_p1' : 'tag_p2', 30, y - 11, 52, 22);
    ptext(g, mine ? '나' : '상대', 56, y, { size: 12, bold: true, color: CREAM, outline: UI.ink, shadow: false });
    for (let n = 0; n < START_HEARTS; n++) spr(g, n < (o.hearts[i] ?? 0) ? 'heart' : 'heartEmpty', 102 + n * 20, y, 2);
    spr(g, 'star', 196, y, 2);
    ptext(g, `× ${o.stars[i] ?? 0}`, 212, y + 1, { size: 12, bold: true, color: UI.ink, align: 'left' });
  };
  row(me, PY + 22, true);
  row(op, PY + 50, false);
  g.fillStyle = UI.creamShade;
  g.fillRect(30, PY + 66, W - 60, 2);
  spr(g, 'clock', 112, PY + 84, 2);
  ptext(g, `버틴 라운드 ${o.rounds ?? '-'}`, 128, PY + 85, { size: 12, bold: true, color: UI.ink, align: 'left' });

  // 단추: 1.5초 전엔 꺼진 모양(눌러도 안 됨) — 켜지는 순간 살짝 튄다
  const armed = overReady();
  const pr = o.pressed && now - o.pressed.at < 160 ? o.pressed.k : null;
  const a = OVER_BTN.again;
  const b = OVER_BTN.stop;
  const jump = armed ? Math.max(0, 1 - (now - o.at - OVER_ARM_MS) / 200) * -4 : 0;
  if (o.waiting) pbutton(g, 'lilac', a.x, a.y, a.w, a.h, `기다리는 중${'.'.repeat(1 + (Math.floor(now / 400) % 3))}`, { state: 'pressed', size: 12 });
  else pbutton(g, 'mint', a.x, a.y + jump, a.w, a.h, '다시 하기', { state: !armed ? 'off' : pr === 'again' ? 'pressed' : 'normal', size: 18 });
  pbutton(g, 'rose', b.x, b.y + jump, b.w, b.h, '그만하기', { state: !armed ? 'off' : pr === 'stop' ? 'pressed' : 'normal', size: 18 });
  if (!armed) {
    // 켜지기까지 남은 시간: 단추 아래 얇은 막대
    const t = Math.min(1, (now - o.at) / OVER_ARM_MS);
    // 도트 막대: 어두운 홈(1칸 외곽선) 안에 크림 줄이 2px 단위로 차오른다
    const bw = b.x + b.w - a.x - 16;
    g.fillStyle = 'rgba(58,29,38,0.45)';
    g.fillRect(a.x + 8, a.y + a.h + 4, bw, 6);
    g.fillStyle = CREAM;
    g.fillRect(a.x + 10, a.y + a.h + 6, Math.round(((bw - 4) * t) / 2) * 2, 2);
  }
}

// 위치 게임: 손가락이 닿은 자리에 잠깐 퍼지는 도트 고리 (어디를 눌렀는지 바로 보이게)
function drawTaps(now) {
  state.taps = state.taps.filter((p) => now - p.at < 400);
  for (const p of state.taps) {
    const k = (now - p.at) / 400;
    g.save();
    g.globalAlpha = 1 - k;
    pxRing(g, p.x, p.y, 12 + k * 30, UI.ink, 3, 2);
    pxRing(g, p.x, p.y, 12 + k * 30 - 1.5, CREAM, 3);
    g.restore();
  }
}

// ---------- 화면 배치 ----------
// 캔버스는 실제로 보이는 영역(visualViewport) 전체를 덮는다. 그 안에서 논리 화면(360×640, 판정 기준)은
// 비율을 지킨 채 안전 영역(노치·홈 막대 피함) 안에 놓인다. 남는 띠는 "휴대용 게임기 몸체"로 채운다:
// 위 = HUD, 아래 = 시간 막대 + 십자키·버튼 장식, 좌우(가로 화면) = 십자키·버튼. HUD 띠는 화면 폭 전체로 늘린다.
// 길쭉한 화면에서 위에 HUD가 들어갈 만큼 남으면 HUD를 게임 위 띠로 빼서 게임 장면을 가리지 않는다.
const HUD_H = 60;
const view = { vw: W, vh: H, s: 1, ox: 0, oy: 0, hudY: 0, hs: 1, hox: 0, dpr: 1, bands: false, ins: { t: 0, r: 0, b: 0, l: 0 }, timerInBand: false };
const safeProbe = document.createElement('div');
safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
  + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.append(safeProbe);
function safeInsets() {
  const cs = getComputedStyle(safeProbe);
  const n = (v) => parseFloat(v) || 0;
  return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
}

// 게임기 몸체 색 (크림 플라스틱 + 작은 점무늬)
const CONSOLE = { body: '#f7e6c8', dot: '#ecd3ab', edge: '#e3c495', bezel: '#3b2d4f' };
let bodyPattern = null;
function consolePattern() {
  if (bodyPattern) return bodyPattern;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  const cg = c.getContext('2d');
  cg.fillStyle = CONSOLE.body;
  cg.fillRect(0, 0, 8, 8);
  cg.fillStyle = CONSOLE.dot;
  cg.fillRect(0, 0, 2, 2);
  cg.fillRect(4, 4, 2, 2);
  bodyPattern = g.createPattern(c, 'repeat');
  return bodyPattern;
}

// 홈·로비 배경: 놀이공원 도트 그림(화면을 덮게) + 아래쪽에 캐릭터들이 콩콩
const PARADE = CHARS.map((c) => c.id).sort(() => Math.random() - 0.5).slice(0, 4);
function drawHomeBg() {
  const { vw, vh } = view;
  const img = UI_IMG.home_bg;
  g.fillStyle = '#bfe3fb';
  g.fillRect(0, 0, vw, vh);
  if (imgOk(img)) {
    const c = Math.max(vw / img.naturalWidth, vh / img.naturalHeight);
    const w = img.naturalWidth * c;
    const h = img.naturalHeight * c;
    drawCrisp(g, img, (vw - w) / 2, vh - h, w, h); // 바닥(광장)이 화면 아래에 오게
  }
  // 패널 아래 남는 자리에 캐릭터 행진 (로비는 방에 있는 두 사람)
  const panel = $(state.screen === 'lobby' ? 'lobby' : 'home');
  const r = panel.getBoundingClientRect();
  const floor = vh - view.ins.b - 4;
  const free = floor - r.bottom;
  if (free < 56) return;
  const size = Math.min(110, free - 8);
  const ids = state.screen === 'lobby' ? state.players.map((p) => p.char) : [myChar, ...PARADE.filter((id) => id !== myChar).slice(0, 3)];
  const n = ids.length;
  const gap = Math.min(size * 1.1, (vw - 24) / Math.max(1, n));
  const now = performance.now();
  ids.forEach((id, i) => {
    const im = CHAR_IMG[id];
    if (!imgOk(im)) return;
    const x = vw / 2 + (i - (n - 1) / 2) * gap - size / 2;
    const hop = Math.floor((now / 180 + i * 2) % 6) < 2 ? -Math.round(size * 0.06) : 0; // 계단식 콩콩
    drawCrisp(g, im, x, floor - size + hop, size, size);
  });
}

function drawBackdrop() {
  const { vw, vh, s, ox, oy, hudY } = view;
  if (state.screen !== 'game') return drawHomeBg();
  if (!view.bands) return;
  g.fillStyle = consolePattern();
  g.fillRect(0, 0, vw, vh);
  // 화면 테두리(어두운 베젤) — HUD+게임 묶음 둘레
  const top = Math.min(hudY, oy);
  const b = 4 * s;
  g.fillStyle = CONSOLE.bezel;
  g.fillRect(ox - b, top - b, W * s + 2 * b, oy + H * s - top + 2 * b);
  // 베젤 아래 그림자 한 줄
  g.fillStyle = CONSOLE.edge;
  g.fillRect(ox - b, oy + H * s + b, W * s + 2 * b, 2 * s);
}

// 십자키·A/B 버튼 장식(도트). (x, y) = 가운데, u = 도트 한 칸(CSS px)
function drawDpad(x, y, u) {
  const k = (cx, cy, w, h, c) => { g.fillStyle = c; g.fillRect(x + cx * u, y + cy * u, w * u, h * u); };
  k(-3, -9, 6, 18, UI.ink);
  k(-9, -3, 18, 6, UI.ink);
  k(-2, -8, 4, 16, '#5a4874');
  k(-8, -2, 16, 4, '#5a4874');
  k(-2, -8, 4, 1, '#7a6896');
  k(-8, -2, 16, 1, '#7a6896');
  k(-1, -1, 2, 2, '#3b2d4f');
}
function drawAB(x, y, u, pressed) {
  const btn = (cx, cy, face, light, down) => {
    const oy = down ? 1 : 0;
    g.fillStyle = UI.ink;
    g.fillRect(x + (cx - 4) * u, y + (cy - 3 + oy) * u, 8 * u, 7 * u);
    g.fillRect(x + (cx - 3) * u, y + (cy - 4 + oy) * u, 6 * u, 9 * u);
    g.fillStyle = face;
    g.fillRect(x + (cx - 3) * u, y + (cy - 3 + oy) * u, 6 * u, 5 * u);
    g.fillRect(x + (cx - 2) * u, y + (cy - 3 + oy) * u, 4 * u, 6 * u);
    g.fillStyle = light;
    g.fillRect(x + (cx - 2) * u, y + (cy - 2 + oy) * u, 2 * u, 1 * u);
  };
  btn(-6, 3, UI.rose, UI.roseLight, false);
  btn(6, -3, UI.peach, UI.peachLight, pressed);
}

// 아래 띠(게임기 몸체): 시간 막대 + 장식. 좌우 띠(가로 화면): 십자키·버튼.
function drawBands() {
  const { vw, vh, s, ox, oy, ins } = view;
  if (!view.bands) return;
  const pressed = state.pointers.size > 0;
  const top = oy + H * s + 6 * s; // 베젤·그림자 아래
  const bh = (vh - ins.b - top) / s; // 아래 띠 높이(논리)
  if (bh >= 30) {
    g.save();
    g.translate(ox, top);
    g.scale(s, s);
    const cy = bh / 2;
    const big = bh >= 120; // 아주 긴 폰(폴드 커버 등): 장식을 키운다
    if (bandTimer) {
      const { k, warn, intro } = bandTimer;
      spr(g, 'clock', 88, cy, 2);
      pgauge(g, 104, cy - 9, 152, 18, k, warn ? UI.rose : intro ? UI.lilac : UI.peach, warn ? UI.roseLight : intro ? UI.lilacLight : UI.peachLight);
    } else {
      ptext(g, 'TAP DUEL', W / 2, cy, { size: 12, bold: true, color: CONSOLE.edge });
    }
    if (bh >= 40) {
      drawDpad(big ? 44 : 40, cy, big ? 3 : 2);
      drawAB(big ? 312 : 318, cy, big ? 3 : 2, pressed);
    }
    // 스피커 구멍 + 상표
    if (bh >= 76) {
      g.fillStyle = CONSOLE.edge;
      for (let i = 0; i < 5; i++) g.fillRect(W / 2 - 22 + i * 10, cy + 24, 4, 10);
      if (big && bandTimer) ptext(g, 'TAP DUEL', W / 2, cy - 30, { size: 12, bold: true, color: CONSOLE.edge });
    }
    g.restore();
  }
  // 좌우 띠(가로·펼친 폴드): 넉넉하면 십자키(왼쪽)·버튼(오른쪽)
  const side = (ox - 4 * s) / s;
  if (side >= 64) {
    const u = Math.min(6, Math.max(2, (ox - 4 * s) / 40)); // CSS px
    const midY = oy + (H * s) / 2;
    drawDpad((ox - 4 * s) / 2, midY, u);
    drawAB(vw - (vw - ox - W * s - 4 * s) / 2, midY, u, pressed);
  }
}

// HUD 띠: 화면 폭 전체(+ 위쪽 안전 영역까지)를 크림 판으로 채우고, 그 위에 논리 좌표의 HUD를 그린다.
function drawHudBar() {
  const { vw, hs: s, hox: ox, hudY } = view;
  const bottom = hudY + HUD_H * s;
  g.fillStyle = UI.cream;
  g.fillRect(0, 0, vw, bottom);
  g.fillStyle = '#ffffff';
  g.fillRect(0, bottom - HUD_H * s, vw, 2 * s);
  g.fillStyle = UI.creamShade;
  g.fillRect(0, bottom - 6 * s, vw, 2 * s);
  g.fillStyle = UI.ink;
  g.fillRect(0, bottom - 4 * s, vw, 4 * s);
  g.save();
  g.translate(ox, hudY);
  g.scale(s, s);
  drawHud();
  g.restore();
}

let lastFrame = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  const { s, ox, oy, dpr } = view;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackdrop();
  if (state.screen !== 'game') return;
  bandTimer = null;

  // 논리 화면 (360×640). 밖으로 삐져나간 그림은 잘라 낸다 — 모두에게 같은 판.
  g.save();
  g.translate(ox, oy);
  g.scale(s, s);
  setPixelBase(g); // 도트 층(art.js pixelLayer)의 격자 = 놀이판 360×640
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.fillStyle = '#fff8e1';
  g.fillRect(0, 0, W, H);
  g.save();
  fx.applyShake(g);
  const round = state.round;
  if (round) {
    const t = now - round.start;
    tick(round, t);
    if (!round.started && round.verdict && round.inst) {
      // 끊겨 있다가 돌아와 보니 이미 판정이 났다: 첫 장면 위에 판정만
      sceneLight(true);
      hushLabels(VERDICT_HUSH);
      try { round.inst.draw(g, 0); } finally { hushLabels(null); }
      sceneLight(false);
      drawVerdict(round);
    } else if (!round.started) drawIntro(round, Math.max(0, -t));
    else {
      sceneLight(true);
      // 판정 창이 뜬 뒤에는 리본·결과 포즈 캐릭터 뒤에 겹치는 장면 글씨를 그리지 않는다(art.js hushLabels)
      if (round.inst.done && round.verdict) hushLabels(VERDICT_HUSH);
      try { round.inst.draw(g, t); } finally { hushLabels(null); }
      sceneLight(false);
      if (round.def.pointer) drawTaps(now);
      const left = Math.max(0, 1 - t / round.duration);
      if (!round.inst.done) timeBar(left, left < 0.3);
      else if (round.verdict) drawVerdict(round);
      else drawLocalBanner(round);
    }
  } else if (state.over) {
    drawOver();
  }
  fx.draw(g, dt);
  g.restore();
  if (state.quitAsk && state.round) drawQuitAsk();
  else state.quitAsk = null;
  g.restore();

  drawBands();
  drawHudBar();
}

// 보이는 영역에 맞춰 캔버스·논리 화면 배치를 다시 잡는다.
// 모바일 크롬은 주소창·툴바가 창 일부를 덮는다 → "실제로 보이는 영역"(visualViewport)에 맞춘다.
// 단, 확대된 상태(iOS는 user-scalable=no를 무시한다)에선 배치가 확대를 따라다니며 화면이 밀리므로 레이아웃 뷰포트를 쓴다.
function resize() {
  const vv = window.visualViewport;
  const zoomed = vv && Math.abs((vv.scale ?? 1) - 1) > 0.01;
  const useVV = vv && !zoomed;
  const vw = useVV ? vv.width : document.documentElement.clientWidth || innerWidth;
  const vh = useVV ? vv.height : document.documentElement.clientHeight || innerHeight;
  const top = useVV ? vv.offsetTop : 0;
  const left = useVV ? vv.offsetLeft : 0;
  const root = document.documentElement.style;
  root.setProperty('--vvw', `${vw}px`);
  root.setProperty('--vvh', `${vh}px`);
  root.setProperty('--vvt', `${top}px`);
  root.setProperty('--vvl', `${left}px`);

  const ins = safeInsets();
  const aw = Math.max(1, vw - ins.l - ins.r);
  const ah = Math.max(1, vh - ins.t - ins.b);
  let s = Math.min(aw / W, ah / H);
  let ox = ins.l + (aw - W * s) / 2;
  let oy = ins.t + (ah - H * s) / 2;
  let hudY = oy;
  let hs = s; // HUD 배율 (보통은 게임과 같다)
  if (ah - H * s >= HUD_H * s) {
    // 세로로 넉넉하면 HUD를 게임 위로 빼고, HUD+게임 묶음을 위로 붙인다(남는 띠는 아래 한 곳)
    hudY = ins.t;
    oy = ins.t + HUD_H * s;
  } else if (aw > ah && s < 0.85) {
    // 가로 화면: 게임이 작아 HUD 글씨가 깨알만 해진다 → HUD는 따로 크게(논리 1px ≈ 0.9 CSS px) 위에 두고 게임을 그 아래에
    hs = Math.min(1, ah / 440);
    s = Math.min(aw / W, (ah - HUD_H * hs) / H);
    ox = ins.l + (aw - W * s) / 2;
    hudY = ins.t;
    oy = ins.t + HUD_H * hs + (ah - HUD_H * hs - H * s) / 2;
  }
  const hox = ins.l + (aw - W * hs) / 2;
  const dpr = Math.min(3, devicePixelRatio || 1);
  // 아래 띠가 시간 막대를 넣을 만큼(논리 30 이상) 남으면 시간 막대는 띠로 — 게임 장면 아래를 가리지 않는다
  const bottomBand = (vh - ins.b - (oy + H * s + 6 * s)) / s;
  Object.assign(view, { vw, vh, s, ox, oy, hudY, hs, hox, dpr, ins, bands: ox > 0.5 || oy > 0.5 || vh - (oy + H * s) > 0.5, timerInBand: bottomBand >= 30 });
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${vw}px`;
  canvas.style.height = `${vh}px`;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  bodyPattern = null;
  // 재연결 알림은 HUD 아래에 (라운드 배지를 가리지 않게)
  root.setProperty('--hudb', `${hudY + HUD_H * hs + 6}px`);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 300));
window.visualViewport?.addEventListener('resize', resize);
window.visualViewport?.addEventListener('scroll', resize);
resize();
requestAnimationFrame(frame);

// ---------- iOS 사파리: 페이지가 끌리거나 확대되지 않게 ----------
// iOS는 body의 overflow:hidden과 user-scalable=no를 터치 끌기·두 손가락 확대에 대해 무시한다 → 직접 막는다.
// 스크롤이 필요한 패널(홈·로비) 안에서 한 손가락으로 끄는 것만 허용한다.
document.addEventListener('touchmove', (e) => {
  const panel = e.target?.closest?.('.panel');
  if (e.touches.length > 1 || !panel || panel.scrollHeight <= panel.clientHeight) e.preventDefault();
}, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
// 두 번 탭 확대 막기 (입력칸·버튼은 그대로)
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const t = e.timeStamp;
  if (t - lastTouchEnd < 350 && !e.target?.closest?.('input, select, button')) e.preventDefault();
  lastTouchEnd = t;
}, { passive: false });

// ---------- 받은 파일을 폰에 저장(sw.js): 다음부터 바로 열리고, 인터넷 없이도 봇 연습이 된다 ----------
// https에서만 된다. 검사 도구(?debug·?uiqa·?server)로 열 때는 쓰지 않는다(항상 방금 고친 파일을 보도록).
if ('serviceWorker' in navigator && location.protocol === 'https:' && !['debug', 'uiqa', 'server'].some((k) => params.has(k))) {
  navigator.serviceWorker.register('sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => setTimeout(() => reg.active?.postMessage({ t: 'precache' }), 6000))
    .catch(() => {});
}
