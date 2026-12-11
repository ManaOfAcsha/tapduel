// 방·라운드 진행·판정 (연결 방식과 무관한 알맹이).
// 같은 코드가 두 곳에서 돈다: ① 방장 폰의 브라우저(폰끼리 직접 연결) ② Node 서버(server/app.js — 개발·테스트용 WebSocket).
// "연결"은 { send(메시지 객체), kick?() } 만 있으면 된다. 받은 메시지는 handle(연결, 메시지), 끊기면 drop(연결).
import { START_HEARTS, speedFor } from './games/catalog.js';
import { GAMES, LIST } from './games/index.js';
import { CHAR_IDS } from './games/chars.js';
import { variantIndex } from './games/art.js';
import { playBot, duetBot, duetBotInstant } from './bot.js';
import { runJudge } from './games/sim.js';

// 판정형 게임 입력 기록의 한계. 50ms 연타로 7초 ≈ 140번 + 여러 손가락 여유.
const MAX_LOG = 200;
/**
 * 폰이 보낸 입력 기록을 믿을 수 있는 모양으로 다듬는다. 이상하면 버리고, 절대 예외를 내지 않는다.
 * 숫자만, 0~라운드 길이 안, 오름차순, 최대 MAX_LOG개.
 */
export function cleanLog(raw, duration) {
  const one = (arr) => {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const v of arr.slice(0, MAX_LOG)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= duration) out.push(Math.round(v));
    }
    return out.sort((a, b) => a - b);
  };
  return { press: one(raw?.press), release: one(raw?.release) };
}

/**
 * 라운드 공지 → 시작까지 시간(ms). 메이드 인 와리오는 미니게임 사이 막간이 기본 템포(120BPM)에서 약 8박 ≈ 4초이고
 * 지시문은 그 끝에 게임 화면 위로 뜬다. 우리는 판정 화면(gapMs 2초) 뒤에 지시문 화면이 따로 있으므로
 * 지시문 3초(판정 포함 막간 ≈ 5초). 처음 보는 게임(두 사람 중 한 명이라도 이 기기에서 처음)은 입력 방식 그림을 볼 시간 +1.5초.
 * 빨라지는 판은 속도만큼 줄이되 읽을 수 있는 최소는 지킨다.
 */
export const INTRO = { base: 3000, firstExtra: 1500, min: 2200, firstMin: 3500 };
export function introFor({ first, speed = 1 }) {
  const ms = (INTRO.base + (first ? INTRO.firstExtra : 0)) / speed;
  return Math.round(Math.max(first ? INTRO.firstMin : INTRO.min, ms));
}

/**
 * "처음 보는 게임"인가: 사람 중 한 명이라도 그 게임을 본 적이 없으면 처음(긴 지시문). 봇은 다 안다.
 * seen = 폰이 들어올 때 보낸 "이 기기에서 본 게임" 목록 + 이번 매치에서 나온 게임.
 */
export function isFirstFor(players, gameId) {
  return players.some((p) => !p.bot && !p.seen?.has(gameId));
}

// 폰이 보낸 "본 게임" 목록을 믿을 수 있는 모양으로: 아는 게임 id만, 중복 없이.
function cleanSeen(raw) {
  return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && GAMES[id]).slice(0, 500) : []);
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // 헷갈리는 I, O 제외

// 자리 토큰: 끊겼다 다시 붙을 때 같은 자리로 돌아오는 비밀값
function newToken() {
  const b = new Uint8Array(12);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** 이 게임·seed의 배경 변형 { variant: 번호, scene: { name, tone } } — variants = art/games/variants.json 내용 */
export function sceneOf(variants, gameId, seed) {
  const list = variants?.[gameId];
  if (!Array.isArray(list) || !list.length) return { variant: 0, scene: { name: 'bg', tone: null } };
  const i = variantIndex(seed, list.length);
  return { variant: i, scene: { name: list[i]?.name ?? 'bg', tone: list[i]?.tone ?? null } };
}

/**
 * 방/라운드 진행.
 * 미니게임은 각 폰에서 돌고, 서버는 "무슨 게임을 언제 시작할지"와 판정만 맡는다.
 *   introMs   라운드 공지 후 시작까지 (지시문 보여 주는 시간). 숫자를 주면 모든 라운드에 그 값(테스트용),
 *             안 주면 introFor()로 라운드마다 정한다 — 두 사람 중 하나라도 처음 보는 게임이면 길게, 아니면 짧게.
 *   gapMs     판정 후 다음 라운드 공지까지
 *   graceMs   플레이 시간이 끝난 뒤 결과를 더 기다리는 여유
 *   seatGraceMs 연결이 끊긴 사람의 자리를 지켜 주는 시간 (그동안 같은 자리 토큰으로 돌아오면 이어서 한다)
 *   heartbeatMs 반쯤 죽은 연결을 찾는 ping 간격
 *   loadWaitMs  그림을 못 받은 폰을 시작 시각 뒤로 더 기다려 주는 최대 시간
 *   timeoutMs (테스트용) 라운드 시간 초과를 직접 지정
 *   variants  배경 변형 목록을 돌려주는 함수 () => variants.json 내용
 *   code      (방장 폰) 방 코드를 이 값으로 고정
 *   botInstant (테스트용) 봇이 기다리지 않고 바로 결과를 낸다
 *   pool      (테스트용) 출제 후보를 거르는 함수 (def) => boolean
 *
 * 시작 확정(go): 라운드 공지(round)의 startAt은 "예정"이다. 폰은 그 게임 그림·배경·두 캐릭터 자세를 다 받으면 'loaded'를
 * 보낸다(caps에 'load'를 알린 폰만 기다린다). 서버는 예정 시각 GO_CONFIRM_MS 전에 모두 준비됐으면 그 시각 그대로 'go'를,
 * 아니면 'hold'를 보내고 준비될 때까지(최대 loadWaitMs) 기다렸다가 새 시각으로 'go'를 보낸다. 폰은 go를 받아야 시작한다.
 *
 * 판정형 2인 게임(def.duet): 두 폰이 각자 "라운드 시작(서버 시계로 맞춘 startAt)"부터 잰 입력 시각을
 * 끝에 한꺼번에 보내고('inputs'), 서버가 둘 다 모이면 def.judge로 한 번 판정한다. 시각은 각 폰 안에서
 * 재므로 인터넷 지연은 판정에 들어가지 않는다(지연은 기록이 도착하는 때만 늦춘다). 시간 안에 안 온 기록은
 * "입력 없음"으로 친다.
 */
const GO_CONFIRM_MS = 800; // 예정 시각 이만큼 전에 시작을 확정한다
const GO_LEAD_MS = 1200; // 기다렸다가 시작할 때 폰이 go를 받고 시작까지 남겨 두는 시간
export function createHub({
  introMs, gapMs = 2000, graceMs = 2500, seatGraceMs = 20000,
  loadWaitMs = 6000, timeoutMs, botInstant = false, pool: poolFilter, variants = () => ({}), code: fixedCode,
} = {}) {
  const rooms = new Map();
  const sceneFor = (gameId, seed) => sceneOf(variants(), gameId, seed);

  function send(ws, msg) {
    ws?.send(msg); // 봇·연결 끊긴 자리는 ws가 없다. 연결이 닫혀 있으면 연결 쪽에서 버린다
  }
  function broadcast(room, msg) {
    for (const p of room.players) send(p.ws, msg);
  }
  function slotOf(ws) {
    return ws.room ? ws.room.players.findIndex((p) => p.ws === ws) : -1;
  }
  function sendPlayers(room) {
    const players = room.players.map((p) => ({ name: p.name, char: p.char, hearts: p.hearts, stars: p.stars, ready: p.ready, bot: !!p.bot, away: !p.bot && !p.ws }));
    room.players.forEach((p, i) => send(p.ws, { t: 'players', you: i, players }));
  }
  function newCode() {
    if (fixedCode) return fixedCode; // 방장 폰: 방이 하나뿐이고, 코드는 초대를 받을 준비와 함께 미리 정해 둔다
    let code;
    do code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    while (rooms.has(code));
    return code;
  }

  function handle(ws, m) {
    const room = ws.room;
    const slot = slotOf(ws);
    switch (m.t) {
      case 'ping':
        return send(ws, { t: 'pong', c: m.c, s: Date.now() });
      case 'create': {
        if (room || (fixedCode && rooms.size)) return;
        // bot: 혼자 연습(상대가 봇), only: 이 미니게임만 계속 출제
        const created = {
          code: newCode(), players: [], phase: 'lobby', round: 0, results: [], awaiting: false, timer: null, lastGame: null,
          bot: m.bot === true, only: GAMES[m.only] ? m.only : null, botTimers: [],
        };
        rooms.set(created.code, created);
        addPlayer(created, ws, m);
        if (created.bot) {
          created.players.push({ ws: null, bot: true, name: '봇 🤖', char: pickChar(created, null), hearts: START_HEARTS, stars: 0, ready: true, seen: new Set() });
          sendPlayers(created);
          startMatch(created);
        }
        return;
      }
      case 'leave':
        return leave(ws);
      case 'join': {
        if (room) return;
        const target = rooms.get(String(m.code ?? '').trim().toUpperCase());
        if (!target) return send(ws, { t: 'error', msg: '없는 방 코드예요' });
        if (target.players.length >= 2) return send(ws, { t: 'error', msg: '방이 꽉 찼어요' });
        return addPlayer(target, ws, m);
      }
      case 'resume':
        return resume(ws, m);
      case 'ready': {
        if (!room || slot < 0 || room.phase === 'playing') return;
        room.players[slot].ready = true;
        sendPlayers(room);
        if (room.players.length === 2 && room.players.every((p) => p.ready)) startMatch(room);
        return;
      }
      case 'loaded':
        if (room && slot >= 0 && m.round === room.round && room.loaded && !room.went) {
          room.loaded[slot] = true;
          maybeGo(room);
        }
        return;
      case 'result':
        if (room && slot >= 0 && !room.duet) submit(room, slot, m.round, m);
        return;
      case 'inputs':
        if (room?.duet && slot >= 0) submitInputs(room, slot, m.round, m);
        return;
      case 'live': {
        if (!room || slot < 0) return;
        const other = room.players[1 - slot];
        if (other) send(other.ws, { t: 'live', round: m.round, data: m.data });
        if (room.liveBot && m.round === room.round) room.liveBot.onLive(m.data);
        return;
      }
    }
  }

  function submitInputs(room, slot, round, m) {
    if (!room.awaiting || round !== room.round || room.inputs[slot]) return;
    room.inputs[slot] = cleanLog(m, room.duration);
    if (room.inputs[0] && room.inputs[1]) resolveRound(room);
  }

  function submit(room, slot, round, r) {
    if (!room.awaiting || round !== room.round || room.results[slot]) return;
    room.results[slot] = { success: r.success === true, score: Number(r.score) || 0 };
    if (room.results[0] && room.results[1]) resolveRound(room);
  }

  // 고른 캐릭터를 쓰되, 상대와 같으면 남은 것 중 무작위로 바꾼다(둘이 같은 그림이면 헷갈린다).
  function pickChar(room, wanted) {
    const taken = new Set(room.players.map((p) => p.char));
    if (CHAR_IDS.includes(wanted) && !taken.has(wanted)) return wanted;
    const free = CHAR_IDS.filter((id) => !taken.has(id));
    return free[Math.floor(Math.random() * free.length)];
  }

  function addPlayer(room, ws, m) {
    ws.room = room;
    const token = newToken(); // 자리 토큰: 끊겼다 다시 붙을 때 같은 자리로 돌아오는 비밀값
    room.players.push({
      ws, token, name: String(m.name ?? '').trim().slice(0, 12) || '플레이어', char: pickChar(room, m.char),
      hearts: START_HEARTS, stars: 0, ready: false, seen: cleanSeen(m.seen),
      waitsLoad: Array.isArray(m.caps) && m.caps.includes('load'), graceTimer: null,
    });
    send(ws, { t: 'joined', code: room.code, you: room.players.length - 1, bot: room.bot, token });
    sendPlayers(room);
  }

  // 같은 자리 토큰으로 돌아왔다: 같은 자리·같은 하트로 이어서, 지금 상태(라운드/판정/결과)를 다시 보낸다.
  function resume(ws, m) {
    if (ws.room) return;
    const room = rooms.get(String(m.code ?? '').toUpperCase());
    const p = typeof m.token === 'string' && m.token ? room?.players.find((x) => x.token === m.token) : null;
    if (!p) return send(ws, { t: 'resumeFail' });
    if (p.ws && p.ws !== ws) {
      // 아직 살아 있다고 믿던 옛 연결(반쯤 죽은 소켓)은 버린다. 그 close가 자리를 비우지 않게 먼저 떼어 낸다.
      const old = p.ws;
      old.room = null;
      // 복제한 탭처럼 옛 연결이 살아 있으면 "다른 곳에서 이어서 한다"고 알려 자리를 다시 뺏으러 오지 않게 한다
      send(old, { t: 'replaced' });
      try { old.kick?.(); } catch {}
    }
    clearTimeout(p.graceTimer);
    p.graceTimer = null;
    p.ws = ws;
    ws.room = room;
    if (Array.isArray(m.caps)) p.waitsLoad = m.caps.includes('load');
    const you = room.players.indexOf(p);
    send(ws, { t: 'joined', code: room.code, you, bot: room.bot, token: p.token, resumed: true, phase: room.phase });
    sendPlayers(room);
    if (room.phase === 'playing' && room.roundMsg?.round === room.round) {
      if (room.loaded && !room.went) room.loaded[you] = !p.waitsLoad; // 다시 그림 준비를 알려 올 때까지
      send(ws, room.roundMsg);
      if (room.went) send(ws, room.goMsg);
      else if (room.holding) send(ws, { t: 'hold', round: room.round });
      if (!room.awaiting && room.resultMsg?.round === room.round) send(ws, room.resultMsg);
    } else if (room.phase === 'over' && room.overMsg) {
      if (room.overSent) send(ws, room.overMsg); // 아직이면 gapMs 뒤 방송으로 받는다
    }
  }

  function clearBot(room) {
    room.botTimers.forEach(clearTimeout);
    room.botTimers = [];
    clearTimeout(room.botTick);
    room.liveBot = null;
  }
  function clearRoundTimers(room) {
    clearTimeout(room.timer);
    clearTimeout(room.goTimer);
    clearTimeout(room.holdTimer);
    room.timer = room.goTimer = room.holdTimer = null;
    clearBot(room);
  }

  // 판정형 게임의 봇: 사람 폰처럼 실시간으로 둔다(사람의 live를 받아 반응). 끝나면 기록을 낸다.
  function scheduleDuetBot(room, gameId, seed, speed, startAt) {
    const slot = room.players.findIndex((p) => p.bot);
    const human = room.players[1 - slot];
    const round = room.round;
    if (botInstant) {
      const log = duetBotInstant(gameId, { seed, speed, slot });
      room.botTimers.push(setTimeout(() => submitInputs(room, slot, round, log), 0));
      return;
    }
    const bot = duetBot(gameId, { seed, speed, slot, sendLive: (data) => send(human.ws, { t: 'live', round, data }) });
    room.liveBot = bot;
    const tick = () => {
      if (room.round !== round || !room.awaiting) return;
      let done;
      try { done = bot.step(Date.now() - startAt); } catch (e) { console.error('[bot] step', e.message); done = true; }
      if (done) return submitInputs(room, slot, round, bot.log);
      room.botTick = setTimeout(tick, 10);
    };
    room.botTick = setTimeout(tick, Math.max(0, startAt - Date.now()));
  }

  // 봇은 시작이 확정되는 순간 결과를 미리 계산해 두고, 사람이 실제로 누를 법한 시각에 맞춰 보낸다.
  function scheduleBot(room, gameId, seed, speed, startAt) {
    const slot = room.players.findIndex((p) => p.bot);
    const human = room.players[1 - slot];
    const round = room.round;
    const { result, doneAt, lives } = playBot(gameId, seed, speed);
    const at = (ms) => (botInstant ? 0 : Math.max(0, startAt - Date.now() + ms));
    for (const l of lives) room.botTimers.push(setTimeout(() => send(human.ws, { t: 'live', round, data: l.data }), at(l.at)));
    room.botTimers.push(setTimeout(() => submit(room, slot, round, result), at(doneAt)));
  }

  // 소켓이 닫혔다 (화면 꺼짐·앱 전환·망 끊김): 바로 내보내지 않고 seatGraceMs 동안 자리를 지킨다.
  // 그동안 라운드는 그대로 흘러가고, 그 사람 결과가 안 오면 지금처럼 실패로 친다(하트·별은 그대로 유지).
  function drop(ws) {
    const room = ws.room;
    if (!room) return;
    ws.room = null;
    const p = room.players.find((x) => x.ws === ws);
    if (!p) return;
    p.ws = null;
    clearTimeout(p.graceTimer);
    p.graceTimer = setTimeout(() => {
      p.graceTimer = null;
      if (!p.ws && room.players.includes(p)) removePlayer(room, p);
    }, seatGraceMs);
    maybeGo(room); // 끊긴 사람은 그림 준비를 기다리지 않는다
    sendPlayers(room);
  }

  // '처음으로'·'나가기'로 직접 나갔다: 유예 없이 바로.
  function leave(ws) {
    const room = ws.room;
    if (!room) return;
    ws.room = null;
    const p = room.players.find((x) => x.ws === ws);
    if (p) removePlayer(room, p);
  }

  function removePlayer(room, p) {
    clearTimeout(p.graceTimer);
    p.token = null;
    room.players.splice(room.players.indexOf(p), 1);
    if (p.ws) p.ws.room = null;
    clearRoundTimers(room);
    room.awaiting = false;
    if (!room.players.some((x) => !x.bot)) {
      // 사람이 아무도 없으면 방을 닫는다 (남은 사람의 유예 타이머도 정리)
      for (const x of room.players) clearTimeout(x.graceTimer);
      rooms.delete(room.code);
      return;
    }
    // 남은 사람은 같은 방 코드로 다음 상대를 기다린다.
    room.phase = 'lobby';
    room.roundMsg = room.goMsg = room.resultMsg = room.overMsg = null;
    room.players.forEach((x) => { x.ready = false; x.hearts = START_HEARTS; x.stars = 0; });
    broadcast(room, { t: 'left' });
    sendPlayers(room);
  }

  function startMatch(room) {
    clearRoundTimers(room);
    room.phase = 'playing';
    room.round = 0;
    room.nextPick = null;
    room.overMsg = room.resultMsg = null;
    for (const p of room.players) { p.hearts = START_HEARTS; p.stars = 0; p.ready = false; }
    sendPlayers(room); // 다시 하기: 하트·별이 찬 상태를 HUD에 바로 (안 보내면 이전 매치의 0 하트가 남아 보인다)
    nextRound(room);
  }

  // 게임 고르기: 주머니에서 뽑는다 — 모든 게임이 한 번씩 나온 뒤에야 다시 섞는다(46개가 다 돌기 전에는 같은 게임이 안 나온다).
  // 그냥 무작위로 뽑으면 몇 판 안에 같은 게임이 또 나와 "반복된다"는 느낌을 줬다(10판 안에 겹칠 확률이 60%를 넘는다).
  // 같은 입력 방식(연타·꾹 등)이 세 판 연달아 나오는 것도 피한다. 한 게임만 연습할 때는 그 게임만.
  function pickGame(room, notId) {
    const seed = Math.floor(Math.random() * 2 ** 31);
    if (room.only) return { game: room.only, seed };
    const ok = (id) => GAMES[id] && (!poolFilter || poolFilter(GAMES[id]));
    if (!room.bag?.length) {
      room.bag = LIST.map((g) => g.id).filter(ok);
      for (let i = room.bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [room.bag[i], room.bag[j]] = [room.bag[j], room.bag[i]];
      }
    }
    const recent = room.recentInputs ?? [];
    const sameRun = recent.length >= 2 && recent[0] === recent[1] ? recent[0] : null;
    // 뒤에서부터: 직전 게임이 아니고, 같은 입력 방식 3연속이 아닌 첫 게임. 없으면 조건을 하나씩 푼다.
    let at = -1;
    for (let i = room.bag.length - 1; i >= 0 && at < 0; i--) if (room.bag[i] !== notId && GAMES[room.bag[i]].input !== sameRun) at = i;
    for (let i = room.bag.length - 1; i >= 0 && at < 0; i--) if (room.bag[i] !== notId) at = i;
    if (at < 0) at = room.bag.length - 1;
    const [id] = room.bag.splice(at, 1);
    room.recentInputs = [GAMES[id].input, ...recent].slice(0, 2);
    return { game: id, seed };
  }

  function nextRound(room) {
    room.round++;
    room.results = [];
    room.inputs = [];
    room.awaiting = true;
    // 다음 판은 한 판 앞서 정해 두고 미리 알려 준다(폰이 쉬는 동안 그림을 미리 받는다).
    const pick = room.nextPick && GAMES[room.nextPick.game] ? room.nextPick : pickGame(room, room.lastGame); // nextPick은 직전 게임을 빼고 뽑아 둔 것
    const game = GAMES[pick.game];
    const seed = pick.seed;
    room.lastGame = game.id;
    room.nextPick = pickGame(room, game.id);
    const speed = speedFor(room.round);
    // 지시문 길이는 서버가 정해 startAt으로 보낸다 → 두 폰이 같은 순간에 시작한다.
    const first = isFirstFor(room.players, game.id);
    for (const p of room.players) p.seen?.add(game.id);
    const intro = introMs ?? introFor({ first, speed });
    const startAt = Date.now() + intro;
    const { variant, scene } = sceneFor(game.id, seed);
    const next = { game: room.nextPick.game, bg: sceneFor(room.nextPick.game, room.nextPick.seed).scene.name };
    Object.assign(room, {
      duet: !!game.duet, gameId: game.id, seed, speed, duration: game.ms / speed, introMs: intro,
      loaded: room.players.map((p) => !p.ws || !p.waitsLoad), went: false, holding: false,
    });
    room.roundMsg = { t: 'round', round: room.round, game: game.id, seed, speed, startAt, introMs: intro, first, variant, scene, next };
    room.goMsg = null;
    room.resultMsg = null;
    broadcast(room, room.roundMsg);
    // 예정 시각 조금 전에 시작을 확정한다(모두 준비됐으면 예정대로, 아니면 hold → 준비되면 go).
    room.goTimer = setTimeout(() => {
      room.goTimer = null;
      if (room.went || !room.awaiting) return;
      if (allLoaded(room)) return go(room, startAt);
      room.holding = true;
      broadcast(room, { t: 'hold', round: room.round });
      room.holdTimer = setTimeout(() => go(room, Date.now() + GO_LEAD_MS), loadWaitMs);
    }, Math.max(0, startAt - GO_CONFIRM_MS - Date.now()));
  }

  function allLoaded(room) {
    return room.players.every((p, i) => p.bot || !p.ws || !p.waitsLoad || room.loaded?.[i]);
  }
  function maybeGo(room) {
    if (room.phase === 'playing' && room.awaiting && room.holding && !room.went && allLoaded(room)) go(room, Date.now() + GO_LEAD_MS);
  }

  function go(room, startAt) {
    if (room.went || !room.awaiting) return;
    clearTimeout(room.goTimer);
    clearTimeout(room.holdTimer);
    room.went = true;
    room.holding = false;
    room.goMsg = { t: 'go', round: room.round, startAt };
    broadcast(room, room.goMsg);
    if (room.bot) (room.duet ? scheduleDuetBot : scheduleBot)(room, room.gameId, room.seed, room.speed, startAt);
    room.timer = setTimeout(() => resolveRound(room), timeoutMs ?? Math.max(0, startAt - Date.now()) + room.duration + graceMs);
  }

  function resolveRound(room) {
    if (!room.awaiting) return;
    room.awaiting = false;
    clearTimeout(room.timer);
    clearTimeout(room.goTimer);
    clearTimeout(room.holdTimer);
    if (room.duet) clearBot(room); // 실시간 봇이 아직 돌고 있으면 멈춘다
    // 결과를 못 보낸 쪽은 실패로 본다. 판정형은 기록이 안 온 쪽을 "입력 없음"으로 두고 서버가 판정한다.
    // 규칙: 실패하면 하트 -1. 둘 다 성공하면 점수 좋은 쪽이 ⭐ +1 (하트는 그대로).
    const r = room.duet
      ? runJudge(GAMES[room.gameId], { seed: room.seed, speed: room.speed, inputs: [0, 1].map((i) => room.inputs[i] ?? null) })
      : [0, 1].map((i) => room.results[i] ?? { success: false, score: 0 });
    const losers = [0, 1].filter((i) => !r[i].success);
    const starTo = r[0].success && r[1].success && r[0].score !== r[1].score ? (r[0].score > r[1].score ? 0 : 1) : -1;
    for (const i of losers) room.players[i].hearts--;
    if (starTo >= 0) room.players[starTo].stars++;

    const hearts = room.players.map((p) => p.hearts);
    const stars = room.players.map((p) => p.stars);
    room.resultMsg = { t: 'roundResult', round: room.round, results: r, losers, starTo, hearts, stars };
    broadcast(room, room.resultMsg);
    if (hearts.some((h) => h <= 0)) {
      room.phase = 'over';
      for (const p of room.players) if (p.bot) p.ready = true; // 봇은 언제나 다시 할 준비가 돼 있다
      // 하트가 많은 쪽 승리. 같으면(동시에 0) ⭐가 많은 쪽.
      const cmp = hearts[0] - hearts[1] || stars[0] - stars[1];
      const winner = cmp === 0 ? -1 : cmp > 0 ? 0 : 1;
      const reason = hearts[0] !== hearts[1] ? 'hearts' : cmp !== 0 ? 'stars' : 'draw';
      room.overMsg = { t: 'over', winner, reason, rounds: room.round, hearts, stars };
      room.overSent = false;
      room.timer = setTimeout(() => {
        room.timer = null;
        room.overSent = true;
        broadcast(room, room.overMsg);
        sendPlayers(room);
      }, gapMs);
    } else {
      room.timer = setTimeout(() => nextRound(room), gapMs);
    }
  }

  return {
    rooms,
    /** 연결에서 메시지가 왔다. 절대 예외를 내지 않는다. */
    handle(conn, m) {
      try { handle(conn, m); } catch (e) { console.error('[hub] handle', m?.t, e.message); }
    },
    /** 연결이 끊겼다 (자리 유예 시작) */
    drop,
    close() {
      for (const room of rooms.values()) {
        clearRoundTimers(room);
        for (const p of room.players) clearTimeout(p.graceTimer);
      }
      rooms.clear();
    },
  };
}
