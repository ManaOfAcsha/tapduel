// 주변 기기 연결 (안드로이드 앱에서만). 인터넷 없이 블루투스·와이파이로 옆 폰을 바로 찾는다.
// 앱 껍데기(android/)가 window.TapDuelNative 를 넣어 준다(구글 Nearby Connections). 브라우저로 열면 없다 → available() = false.
//   우리 → 앱: hostStart(name) hostStop() scanStart() scanStop() connect(id, myName) send(id, text) disconnect(id) stopAll()
//   앱 → 우리: window.__tdNearby('{"e":"found","id":…,"name":…}') — adv/scan/found/lost/open/fail/msg/close/perm
// 돌려주는 "연결"은 link.js와 같은 모양: { send(객체), close(), onmessage, onclose, open, nearby: true }
const native = () => globalThis.TapDuelNative;
export const available = () => !!native();

const TAG = 'TD1'; // 주변에 보이는 이름 = TD1|방 코드|닉네임
export const roomName = (code, nick) => `${TAG}|${code}|${String(nick ?? '').replace(/\|/g, ' ').slice(0, 12)}`;
export function parseRoom(name) {
  const [tag, code, nick] = String(name ?? '').split('|');
  return tag === TAG && /^[A-Z]{4}$/.test(code ?? '') ? { code, nick: nick || '플레이어' } : null;
}

const conns = new Map(); // 상대 id → 연결
const dials = new Map(); // 붙는 중인 상대 id → { resolve, reject, timer }
let ad = null; // 방장: { onPeer, onState }
let scanner = null; // 손님: { rooms: Map(id → { id, code, nick }), onRooms, onError }

function makeConn(id) {
  const conn = { open: true, nearby: true, onmessage: null, onclose: null };
  let dead = false;
  conn.send = (obj) => {
    if (dead) return false;
    try { native().send(id, JSON.stringify(obj)); } catch { return false; }
    return true;
  };
  // gone = 앱이 이미 끊겼다고 알려 왔다(다시 끊으라고 시키지 않는다)
  conn.close = (gone) => {
    if (dead) return;
    dead = true;
    conn.open = false;
    if (conns.get(id) === conn) conns.delete(id);
    if (gone !== true) try { native().disconnect(id); } catch {}
    conn.onclose?.();
  };
  conns.set(id, conn);
  return conn;
}

function onEvent(json) {
  let m;
  try { m = typeof json === 'string' ? JSON.parse(json) : json; } catch { return; }
  switch (m?.e) {
    case 'adv':
      return ad?.onState?.(m.ok === true, m.err);
    case 'perm':
      if (m.ok === false) {
        ad?.onState?.(false, 'perm');
        scanner?.onError?.('perm');
      }
      return;
    case 'scan':
      if (m.ok !== true) scanner?.onError?.(m.err || 'scan');
      return;
    case 'found': {
      const room = parseRoom(m.name);
      if (!scanner || !room) return;
      scanner.rooms.set(m.id, { id: m.id, ...room });
      return scanner.onRooms?.([...scanner.rooms.values()]);
    }
    case 'lost':
      if (scanner?.rooms.delete(m.id)) scanner.onRooms?.([...scanner.rooms.values()]);
      return;
    case 'open': {
      conns.get(m.id)?.close(true); // 같은 상대의 옛 연결이 남아 있었다면 정리
      const d = dials.get(m.id);
      if (d) {
        dials.delete(m.id);
        clearTimeout(d.timer);
        return d.resolve(makeConn(m.id));
      }
      if (ad) return ad.onPeer(makeConn(m.id));
      try { native().disconnect(m.id); } catch {} // 기다리던 연결이 아니다
      return;
    }
    case 'fail': {
      const d = dials.get(m.id);
      if (!d) return;
      dials.delete(m.id);
      clearTimeout(d.timer);
      return d.reject(new Error(m.err || 'fail'));
    }
    case 'msg': {
      let data;
      try { data = JSON.parse(m.d); } catch { return; }
      return conns.get(m.id)?.onmessage?.(data);
    }
    case 'close':
      return conns.get(m.id)?.close(true);
  }
}
if (typeof window !== 'undefined') window.__tdNearby = onEvent;

/** 방장: 주변에 방을 알린다. 손님이 붙으면 onPeer(연결). onState(됐나?, 이유) */
export function advertise(name, { onPeer, onState }) {
  const mine = { onPeer, onState };
  ad = mine;
  native().hostStart(name);
  return {
    stop() {
      if (ad !== mine) return;
      ad = null;
      try { native().hostStop(); } catch {}
    },
  };
}

/** 손님: 주변의 방을 찾는다. 목록이 바뀔 때마다 onRooms([{ id, code, nick }]) */
export function scan({ onRooms, onError }) {
  const mine = { rooms: new Map(), onRooms, onError };
  scanner = mine;
  native().scanStart();
  return {
    get rooms() { return [...mine.rooms.values()]; },
    stop() {
      if (scanner !== mine) return;
      scanner = null;
      try { native().scanStop(); } catch {}
    },
  };
}

/** 손님: 찾은 방(id)에 붙는다 */
export function dial(id, myName, ms = 12000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (!dials.delete(id)) return;
      try { native().disconnect(id); } catch {}
      reject(new Error('timeout'));
    }, ms);
    dials.set(id, { resolve, reject, timer });
    native().connect(id, myName);
  });
}

/** 모두 정리 (방 닫기·나가기) */
export function stopAll() {
  ad = null;
  scanner = null;
  for (const d of dials.values()) clearTimeout(d.timer);
  dials.clear();
  for (const c of [...conns.values()]) c.close();
  try { native()?.stopAll(); } catch {}
}
