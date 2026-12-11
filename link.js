// 폰끼리 직접 연결(WebRTC 데이터 채널).
// 처음 서로를 찾을 때만 공개 중계소(MQTT)로 쪽지 세 장을 주고받는다: 손님 "안녕" → 방장 "내 주소" → 손님 "내 주소".
// 그 뒤 게임 신호는 두 폰 사이로만 오간다. 직접 연결이 막힌 경우에만 게임 신호도 중계소를 거친다(예비 길 — relayConn). 쪽지는 방 코드로 만든 열쇠로 암호화한다(중계소를 훑어보는 사람이 주소를 못 읽게).
//
// 돌려주는 "연결": { send(객체), close(), onmessage, onclose, open }
import { relays } from './mqtt.js';

// 공개 중계소. 마지막 것은 443 포트 — 다른 포트를 막는 학교·카페·회사 와이파이에서도 통한다.
export const RELAY_URLS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
];
const ID_RE = /^[a-z0-9]{4,12}$/; // 손님 id·시도 번호 — 주제 이름에 들어가므로 모양을 꼭 확인한다
const MAX_PENDING = 8; // 방장: 동시에 붙는 중인 손님 수 한도(장난으로 연결을 잔뜩 만들지 못하게)
const RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const GATHER_MS = 2500; // 내 주소 후보를 모으는 최대 시간
const HELLO_MS = 1500; // 손님이 "안녕"을 다시 보내는 간격
export const FIND_MS = 12000; // 이만큼 방장 답이 없으면 "방을 못 찾음"
export const LINK_MS = 12000; // 방장: 맺다 만 직접 연결을 치우는 시간
const DIRECT_MS = 4000; // 손님: 방장 답을 받고 이만큼 안에 직접 연결이 안 되면 예비 길(중계소 경유)로 붙는다

const enc = new TextEncoder();
const dec = new TextDecoder();
const rid = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join('');

// ---------- 쪽지 암호화 ----------
// 방 코드(+ 초대 링크의 표식 k)에서 주제 이름과 열쇠를 만든다. https가 아니면(개발용 http) crypto.subtle이 없어 평문으로 보낸다.
// QR·링크로 들어오면 k까지 섞으므로(경우의 수 약 9억 × 33만) 남이 쪽지를 읽거나 끼어들 수 없다.
// 방 코드 4글자만 쳐서 들어오는 길은 코드를 아는(또는 33만 개를 다 훑는) 사람이 쪽지를 읽을 수 있다 — 그 길은 편의용이다.
async function roomKeys(code, k) {
  const subtle = globalThis.crypto?.subtle;
  const id = k ? `${code}:${k}` : code;
  if (!subtle) return { topic: `tapduel/v1/p-${id.replace(':', '-')}`, key: null };
  const hash = async (s) => new Uint8Array(await subtle.digest('SHA-256', enc.encode(s)));
  const t = await hash(`tapduel-room:${id}`);
  const key = await subtle.importKey('raw', await hash(`tapduel-key:${id}`), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic: `tapduel/v1/${Array.from(t.subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join('')}`, key };
}
async function seal(key, obj) {
  const plain = enc.encode(JSON.stringify(obj));
  if (!key) return plain;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return out;
}
async function unseal(key, bytes) {
  try {
    if (!key) return JSON.parse(dec.decode(bytes));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
    return JSON.parse(dec.decode(plain));
  } catch {
    return null; // 남의 쪽지·깨진 쪽지
  }
}

// ---------- 연결 포장 ----------
function wrap(pc, dc) {
  const conn = { open: false, onmessage: null, onclose: null, onopen: null };
  let dead = false;
  const die = () => {
    if (dead) return;
    dead = true;
    conn.open = false;
    try { dc.close(); } catch {}
    setTimeout(() => { try { pc.close(); } catch {} }, 400); // 마지막 메시지가 나갈 시간
    conn.onclose?.();
  };
  conn.send = (obj) => {
    if (dead || dc.readyState !== 'open') return false;
    try { dc.send(JSON.stringify(obj)); } catch { return false; }
    return true;
  };
  conn.close = die;
  dc.onopen = () => {
    if (dead) return;
    conn.open = true;
    conn.onopen?.();
  };
  dc.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    conn.onmessage?.(m);
  };
  dc.onclose = die;
  dc.onerror = () => {};
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') die();
  });
  if (dc.readyState === 'open') queueMicrotask(dc.onopen);
  return conn;
}

// 내 주소 후보가 다 모이길 기다린다(후보를 하나씩 따로 보내지 않고 한 장에 담는다 → 쪽지 수가 준다)
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

// 여러 중계소로 같은 쪽지가 두세 번 온다 → 본 쪽지 id를 기억해 거른다(두 묶음을 번갈아 비워 끝없이 커지지 않게)
function deduper() {
  let cur = new Set();
  let old = new Set();
  return (id) => {
    if (typeof id !== 'string' || cur.has(id) || old.has(id)) return true;
    if (cur.size >= 400) {
      old = cur;
      cur = new Set();
    }
    cur.add(id);
    return false;
  };
}

// 직접 연결이 안 될 때의 예비 길: 게임 신호를 중계소로 주고받는 "연결". 모양은 직접 연결과 같다(send/close/onmessage/onclose).
// 같은 와이파이라도 폰 브라우저가 내부 주소를 숨겨서, 또는 통신사 사정으로 직접 연결이 막히는 일이 있다.
// 중계소를 거치면 조금 느리지만(0.1~0.3초) 판정은 각 폰 안에서 잰 시각으로 하므로 승부에는 영향이 없다.
function relayConn(sendObj, sayBye) {
  const conn = { open: true, relayed: true, onmessage: null, onclose: null };
  let dead = false;
  conn.send = (obj) => {
    if (dead) return false;
    sendObj(obj);
    return true;
  };
  // 상대가 닫았으면(quiet) 작별 인사를 다시 보내지 않는다
  conn.close = (quiet) => {
    if (dead) return;
    dead = true;
    conn.open = false;
    if (quiet !== true) sayBye();
    conn.onclose?.();
  };
  return conn;
}

/**
 * 방장: 방 코드로 손님을 기다린다. 손님이 붙으면 onPeer(연결).
 *   k         초대 링크에 넣는 방장 표식 — 링크·QR로 오는 손님과의 쪽지 열쇠에 섞는다
 *   onState   (붙어 있는 중계소 수) — 0이면 아직 초대를 못 받는다
 */
export async function hostLink({ code, k, onPeer, onState, urls = RELAY_URLS }) {
  // 손님이 오는 길 두 가지: 초대 링크·QR(코드+k) / 방 코드만 침
  const rooms = await Promise.all([roomKeys(code, k), roomKeys(code)]);
  const pending = new Map(); // 손님 id → { pc, n, room, offer } — 직접 연결을 맺는 중
  const via = new Map(); // 손님 id → { n, conn } — 중계소를 거치는 연결
  const dup = deduper();
  let closed = false;

  const mq = relays(urls, {
    onState,
    onMessage: async (topic, bytes) => {
      const room = rooms.find((r) => topic === `${r.topic}/h`);
      if (!room) return;
      const m = await unseal(room.key, bytes);
      if (closed || !m || !ID_RE.test(m.g) || !ID_RE.test(m.n) || dup(m.id)) return;
      if (m.t === 'hello') hello(m, room).catch((e) => console.error('[link] hello', e.message));
      else if (m.t === 'answer') answer(m).catch((e) => console.error('[link] answer', e.message));
      else if (m.t === 'relay') relayOpen(m, room);
      else if (m.t === 'd' || m.t === 'bye') {
        const v = via.get(m.g);
        if (!v || v.n !== m.n) return;
        if (m.t === 'bye') return v.conn.close(true);
        v.conn.onmessage?.(m.m);
      }
    },
  });
  for (const r of rooms) mq.subscribe(`${r.topic}/h`);
  const tell = async (room, g, obj) => mq.publish(`${room.topic}/g/${g}`, await seal(room.key, { ...obj, id: rid() }));
  const dropPending = (g) => {
    const p = pending.get(g);
    if (!p) return;
    pending.delete(g);
    try { p.pc.close(); } catch {}
  };

  async function hello(m, room) {
    const old = pending.get(m.g);
    if (old && old.n === m.n) {
      // 같은 시도의 재전송: 내 답이 중계소에서 사라졌을 수 있으니 한 번 더 보낸다
      if (old.offer && old.pc.signalingState === 'have-local-offer') await tell(old.room, m.g, old.offer);
      return;
    }
    if (old) dropPending(m.g);
    else if (pending.size >= MAX_PENDING) return;
    if (typeof RTCPeerConnection === 'undefined') return; // 직접 연결을 못 하는 브라우저 — 손님이 곧 예비 길을 청한다
    const pc = new RTCPeerConnection(RTC);
    const entry = { pc, n: m.n, room, offer: null };
    pending.set(m.g, entry);
    const conn = wrap(pc, pc.createDataChannel('td', { ordered: true }));
    conn.onopen = () => {
      if (pending.get(m.g) === entry) pending.delete(m.g);
      if (closed) return conn.close();
      onPeer(conn);
    };
    setTimeout(() => {
      if (pending.get(m.g) === entry) dropPending(m.g); // 끝내 안 붙은 시도
    }, FIND_MS + LINK_MS);
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    if (closed || pending.get(m.g) !== entry) return;
    entry.offer = { t: 'offer', g: m.g, n: m.n, sdp: pc.localDescription.sdp };
    await tell(room, m.g, entry.offer);
  }
  async function answer(m) {
    const entry = pending.get(m.g);
    if (!entry || entry.n !== m.n || entry.pc.signalingState !== 'have-local-offer') return;
    await entry.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
  }
  // 손님이 "직접은 안 되니 중계소로 하자"고 청했다
  function relayOpen(m, room) {
    const ok = () => tell(room, m.g, { t: 'relay-ok', g: m.g, n: m.n });
    const old = via.get(m.g);
    if (old && old.n === m.n) return ok(); // 재전송
    if (old) old.conn.close();
    else if (via.size >= MAX_PENDING) return;
    dropPending(m.g);
    const conn = relayConn(
      (obj) => tell(room, m.g, { t: 'd', g: m.g, n: m.n, m: obj }),
      () => tell(room, m.g, { t: 'bye', g: m.g, n: m.n }),
    );
    const entry = { n: m.n, conn };
    via.set(m.g, entry);
    const wasClose = conn.close;
    conn.close = (quiet) => {
      if (via.get(m.g) === entry) via.delete(m.g);
      wasClose(quiet);
    };
    ok();
    onPeer(conn);
  }

  return {
    get online() { return mq.online; },
    /** 중계소 연결이 살아 있는지 지금 확인한다 (폰이 잠들었다 깼을 때·망이 바뀌었을 때) */
    check: () => mq.check(),
    close() {
      closed = true;
      for (const g of [...pending.keys()]) dropPending(g);
      for (const v of [...via.values()]) v.conn.close();
      setTimeout(() => mq.close(), 300); // 작별 인사가 나갈 시간
    },
  };
}

/**
 * 손님: 방 코드의 방장에게 붙는다. 붙으면 연결을 돌려주고, 안 되면 이유를 던진다.
 * 먼저 직접 연결을 해 보고, DIRECT_MS 안에 안 되면 중계소를 거치는 예비 길로 붙는다(연결.relayed = true).
 *   k           초대 링크로 왔으면 그 방장 표식 — 쪽지 열쇠에 섞인다(같은 코드를 쓰는 다른 방과 안 섞이고, 남이 못 읽는다)
 *   relayFirst  직접 연결을 건너뛰고 바로 예비 길로 (직전에 직접 연결이 안 됐던 상대에게 다시 붙을 때)
 *   onStep      'relay'(중계소 붙는 중) → 'find'(방장 찾는 중) → 'link'(직접 연결 중) → 'via'(예비 길로 연결 중)
 *   signal      AbortSignal — 그만두기
 * 실패 이유(Error.message): 'relay' 인터넷이 안 됨 · 'nohost' 방장이 답이 없음 · 'abort'
 * 실패한 Error와 성공한 연결에는 .diag(무슨 일이 있었는지 짧은 기록)가 붙는다 — 안 될 때 원인을 좁히는 용도.
 */
export async function dialHost({ code, k, relayFirst = false, onStep, signal, urls = RELAY_URLS }) {
  const { topic, key } = await roomKeys(code, k);
  const g = rid(10);
  const n = rid(6);
  const dup = deduper();
  const t0 = Date.now();
  const log = [];
  const note = (s) => log.push(`${s}@${Math.round((Date.now() - t0) / 100) / 10}`);
  let pc = null;
  let helloTimer = null;
  let failTimer = null;
  let directTimer = null;
  let relayTimer = null;
  let via = null; // 예비 길 연결

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, conn) => {
      if (settled) return;
      settled = true;
      clearInterval(helloTimer);
      clearInterval(relayTimer);
      clearTimeout(failTimer);
      clearTimeout(directTimer);
      signal?.removeEventListener('abort', onAbort);
      note(err ?? (conn.relayed ? 'ok-via' : 'ok-direct'));
      const diag = `${k ? 'L' : 'C'} ${log.join(' ')}`;
      if (err) {
        mq.close();
        try { pc?.close(); } catch {}
        reject(Object.assign(new Error(err), { diag }));
      } else {
        if (!conn.relayed) mq.close(); // 직접 붙었으면 중계소는 더 필요 없다
        conn.diag = diag;
        resolve(conn);
      }
    };
    const onAbort = () => finish('abort');
    if (signal?.aborted) return reject(new Error('abort'));
    signal?.addEventListener('abort', onAbort);
    const say = async (obj) => mq.publish(`${topic}/h`, await seal(key, { ...obj, g, n, id: rid() }));

    const mq = relays(urls, {
      onState: (online) => {
        note(`mq${online}`);
        if (online && !helloTimer && !relayTimer && !pc && !settled) (relayFirst ? startRelay : startHello)();
      },
      onMessage: async (_t, bytes) => {
        const m = await unseal(key, bytes);
        if (!m || m.g !== g || m.n !== n || dup(m.id)) return;
        if (via) {
          // 예비 길로 붙은 뒤: 게임 신호
          if (m.t === 'd') via.onmessage?.(m.m);
          else if (m.t === 'bye') via.close(true);
          return;
        }
        if (settled) return;
        if (m.t === 'offer' && !pc && !relayTimer) accept(m).catch((e) => {
          note(`rtc-err:${String(e.message).slice(0, 24)}`);
          startRelay();
        });
        else if (m.t === 'relay-ok') {
          via = relayConn((obj) => say({ t: 'd', m: obj }), () => say({ t: 'bye' }));
          const wasClose = via.close;
          via.close = (quiet) => {
            wasClose(quiet);
            setTimeout(() => mq.close(), 300); // 작별 인사가 나갈 시간
          };
          finish(null, via);
        }
      },
    });
    mq.subscribe(`${topic}/g/${g}`);
    onStep?.('relay');
    failTimer = setTimeout(() => finish(mq.online ? 'nohost' : 'relay'), 8000);

    function startHello() {
      onStep?.('find');
      note('hello');
      clearTimeout(failTimer);
      failTimer = setTimeout(() => finish('nohost'), FIND_MS);
      helloTimer = setInterval(() => say({ t: 'hello' }), HELLO_MS);
      say({ t: 'hello' });
    }

    // 예비 길: 방장에게 "중계소로 하자"고 청한다. 방장이 받아 주면(relay-ok) 붙은 것이다.
    function startRelay() {
      if (settled || relayTimer) return;
      onStep?.('via');
      note('via');
      clearInterval(helloTimer);
      clearTimeout(directTimer);
      clearTimeout(failTimer);
      failTimer = setTimeout(() => finish('nohost'), FIND_MS);
      try { pc?.close(); } catch {}
      relayTimer = setInterval(() => say({ t: 'relay' }), HELLO_MS);
      say({ t: 'relay' });
    }

    async function accept(m) {
      clearInterval(helloTimer);
      clearTimeout(failTimer);
      note('offer');
      onStep?.('link');
      // 직접 연결은 되면 1~2초 안에 된다. 그 안에 안 되면 예비 길로.
      directTimer = setTimeout(startRelay, DIRECT_MS);
      pc = new RTCPeerConnection(RTC);
      pc.ondatachannel = (e) => {
        const conn = wrap(pc, e.channel);
        conn.onopen = () => finish(null, conn);
      };
      pc.addEventListener('iceconnectionstatechange', () => note(`ice-${pc.iceConnectionState}`));
      pc.addEventListener('connectionstatechange', () => {
        if (pc.connectionState === 'failed') startRelay();
      });
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (settled || relayTimer) return;
      // 어떤 주소 후보가 모였나 (host = 같은 와이파이용, srflx = 인터넷 너머용)
      const sdp = pc.localDescription.sdp;
      note(`cand-h${(sdp.match(/ typ host/g) ?? []).length}s${(sdp.match(/ typ srflx/g) ?? []).length}${/\.local /.test(sdp) ? 'm' : ''}`);
      await say({ t: 'answer', sdp });
    }
  });
}
