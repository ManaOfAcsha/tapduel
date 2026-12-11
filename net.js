// 연결 + 시계 맞추기 + 자동 재연결.
//
// 기본(배포): 서버가 없다. 방을 만든 폰이 "방장"이 되어 방·판정(hub.js)을 자기 브라우저에서 돌리고,
//   다른 폰은 방장 폰에 직접 붙는다(link.js — WebRTC). 봇 연습은 혼자 방장이 된다(인터넷 불필요).
// 개발·검사(?server 또는 ?uiqa): 예전처럼 Node 서버(server/app.js)에 WebSocket으로 붙는다.
//
// 라운드 시작 시각은 방장(또는 서버) 시계로 오므로 내 시계와의 차이(offset)를 잰다.
// 끊기면(화면 꺼짐·앱 전환·망 전환) 다시 붙고, 반쯤 죽은 연결은 ping에 답이 없으면 직접 끊고 다시 붙는다.
import { dialHost, hostLink, FIND_MS } from './link.js';
import * as nearby from './nearby.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // 헷갈리는 I, O 제외
const RESUME_MS = 45000; // 끊긴 손님이 방장을 다시 찾는 최대 시간 (방장 쪽 자리 유예 SEAT_GRACE_MS 안)
const SEAT_GRACE_MS = 50000;
const PEER_DEAD_MS = 15000; // 방장: 손님에게서 이만큼 아무것도 안 오면 끊긴 것으로 본다
const AWAY_MS = 5 * 60000; // 방장이 "잠깐 다른 앱"이라고 알리고 사라졌으면 손님은 이만큼 기다려 준다
const HOST_LOAD_MS = 15000; // 방장 되기: 방·판정 코드를 받는 최대 시간
const FORCE_RELAY = new URLSearchParams(location.search).has('relay'); // 검사용: 직접 연결을 건너뛰고 예비 길만 쓴다
const MAX_PEERS = 4; // 방장: 동시에 붙어 있는 손님 연결 한도(자리는 2개 — 나머지는 "방이 꽉 찼어요"를 듣고 나간다)

export function connect(handlers) {
  const params = new URLSearchParams(location.search);
  return params.has('server') || params.has('uiqa') ? connectWs(handlers) : connectP2P(handlers);
}

/**
 * 서버 없는 연결.
 *   open({ reconnected, idle })  방장에게 붙었다(손님) / 방을 열었다(방장) — 이제 send가 된다. idle = 처음 홈 화면
 *   close()                손님: 방장과 끊겼다(다시 붙는 중)
 *   message(m)             방장(hub)이 보낸 메시지
 *   status(s)              안내용 진행 상태:
 *     { role:'guest', step:'relay'|'find'|'link'|'via', resume }            붙는 중 (via = 직접이 안 돼 예비 길로)
 *     { role:'guest', step:'fail', why:'relay'|'nohost', resume, diag }     못 붙음 (연결은 정리된 뒤)
 *     { role:'host', relays: n }   초대를 받을 수 있는 중계소 수(0 = 아직/인터넷 없음)
 *     { role:'host', near: 됐나, err }   (앱) 주변 기기에 방을 알리기 시작했는지
 */
function connectP2P({ open, close, message, status }) {
  let role = null; // null | 'host' | 'guest'
  let offset = 0;
  let bestRtt = Infinity;
  // 방장
  let hub = null;
  let self = null; // 내 자리의 연결(내 폰 안에서 hub와 주고받는다)
  let invite = null; // hostLink
  let nearAd = null; // (앱) 주변 기기에 방 알리기
  const peers = new Set();
  let peerBeat = null;
  // 손님
  let conn = null;
  let abort = null;
  let pingTimer = null;
  let lastRx = 0;
  let target = null; // { code, k }
  let wasOpen = false;
  let lostAt = 0;
  let retryTimer = null;
  let hostAwayAt = 0; // 방장이 화면을 떠난다고 알린 시각 (0 = 그런 적 없음)
  let viaRelay = FORCE_RELAY; // 이 방장과는 직접 연결이 안 됐다 → 다시 붙을 때는 바로 예비 길로

  const deliver = (m) => {
    if (m.t === 'pong') {
      const rtt = Date.now() - m.c;
      if (rtt < bestRtt) {
        bestRtt = rtt;
        offset = m.s - (m.c + rtt / 2);
      }
      return;
    }
    message(m);
  };
  const copyOf = (m) => JSON.parse(JSON.stringify(m)); // 실제 전송처럼 복사해서 넘긴다(같은 객체를 양쪽이 고치지 않게)

  const net = {
    p2p: true,
    get role() { return role; },
    /** 방 코드 (방장이 정한다) */
    code: null,
    /** 초대 링크에 넣는 방장 표식 */
    k: null,
    /** 손님: 주변 기기 연결로 붙은(붙는) 방인가 */
    get near() { return !!target?.near; },
    /** 손님: 마지막으로 붙을 때 무슨 일이 있었는지(진단용 짧은 기록) */
    diag: null,
    /** 손님: 지금 연결이 예비 길(중계소 경유)인가 */
    get relayed() { return !!conn?.relayed; },
    get connected() {
      return role === 'guest' ? !!conn?.open : true; // 홈·방장은 붙을 서버가 없다
    },
    /** 손님: 방장이 잠깐 다른 앱으로 갔다고 알리고 끊겼다 (돌아오길 기다리는 중) */
    get hostAway() {
      return role === 'guest' && !conn && hostAwayAt > 0;
    },
    send(msg) {
      if (role === 'host') {
        const copy = copyOf(msg);
        const me = self;
        queueMicrotask(() => { if (hub && self === me) hub.handle(me, copy); });
        return true;
      }
      if (role === 'guest') return !!conn?.send(msg);
      return false;
    },
    toLocal(hostTime) {
      return hostTime - offset;
    },
    resync() {
      if (role !== 'guest') return;
      bestRtt = Infinity;
      burst();
    },
    reconnectNow() {
      if (role === 'guest' && !conn && !abort && target) dial();
    },

    /**
     * 방장이 된다. invite=true면 손님을 받는다(2인), false면 혼자(봇 연습 — 인터넷을 안 쓴다).
     * 끝나면 send({ t:'create', ... })를 보내면 된다. name = 주변 기기에 보일 내 닉네임(앱).
     */
    async host({ invite: wantInvite, name }) {
      net.end();
      // 느린 망에서 끝없이 기다리지 않는다(버튼이 꺼진 채 멈춰 보이지 않게)
      const [{ createHub }, variants] = await Promise.race([
        Promise.all([
          import('./hub.js'),
          fetch('art/games/variants.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
        ]),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), HOST_LOAD_MS)),
      ]);
      if (role) throw new Error('busy'); // 기다리는 사이에 다른 걸 시작했다
      const pick = (chars, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => chars[x % chars.length]).join('');
      net.code = pick(CODE_CHARS, 4);
      net.k = pick('abcdefghjkmnpqrstuvwxyz23456789', 6);
      const myHub = createHub({ variants: () => variants, code: net.code, seatGraceMs: SEAT_GRACE_MS });
      hub = myHub;
      const mine = {
        room: null,
        send: (m) => {
          const copy = copyOf(m);
          queueMicrotask(() => { if (self === mine) deliver(copy); });
        },
      };
      self = mine;
      role = 'host';
      offset = 0;
      if (wantInvite) {
        status?.({ role: 'host', relays: 0 });
        // 손님이 붙었다 (직접 연결·중계소 경유·주변 기기 — 어느 길이든 같은 모양의 연결)
        const onPeer = (peer) => {
          if (hub !== myHub || peers.size >= MAX_PEERS) return peer.close();
          const c = { room: null, last: Date.now(), peer, send: (m) => peer.send(m), kick: () => setTimeout(() => peer.close(), 300) };
          peers.add(c);
          peer.onmessage = (m) => {
            c.last = Date.now();
            myHub.handle(c, m);
          };
          peer.onclose = () => {
            peers.delete(c);
            myHub.drop(c);
          };
        };
        // 앱이면 주변 기기에도 방을 알린다(인터넷 없이 옆 폰의 앱이 바로 찾는다)
        if (nearby.available()) {
          nearAd = nearby.advertise(nearby.roomName(net.code, name), {
            onPeer,
            onState: (ok, err) => { if (hub === myHub) status?.({ role: 'host', near: ok, err }); },
          });
        }
        hostLink({
          code: net.code,
          k: net.k,
          onState: (n) => { if (hub === myHub) status?.({ role: 'host', relays: n }); },
          onPeer,
        }).then((l) => {
          if (hub !== myHub) return l.close();
          invite = l;
        }).catch((e) => console.error('[net] invite', e.message));
        // 화면이 꺼진 손님처럼 닫힘 신호 없이 사라진 연결을 찾아 끊는다 → 자리 유예가 시작된다
        peerBeat = setInterval(() => {
          for (const c of peers) if (Date.now() - c.last > PEER_DEAD_MS) c.peer.close();
        }, 3000);
      }
      open?.({ reconnected: false });
    },

    /**
     * 손님: 방 코드의 방장에게 붙는다 (k = 초대 링크의 방장 표식, 없어도 된다).
     * near = { name } 를 주면 인터넷 대신 주변 기기 연결로 그 방을 찾아 붙는다(앱).
     */
    join(code, k, near) {
      net.end();
      role = 'guest';
      net.code = code;
      net.k = k || null;
      target = { code, k: k || null, near: near ? { name: near.name } : null };
      wasOpen = false;
      lostAt = 0;
      dial();
    },

    /** 방을 닫거나(방장) 방에서 나온다(손님). 방장이면 손님에게 방이 닫혔다고 알린다. */
    end() {
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      clearInterval(peerBeat);
      abort?.abort();
      abort = null;
      for (const c of peers) {
        c.peer.onclose = null;
        c.peer.send({ t: 'closed' });
        c.peer.close();
      }
      peers.clear();
      invite?.close();
      invite = null;
      nearAd = null;
      if (nearby.available()) nearby.stopAll();
      hub?.close();
      hub = null;
      self = null;
      if (conn) {
        conn.onclose = null;
        conn.close();
        conn = null;
      }
      target = null;
      viaRelay = FORCE_RELAY;
      hostAwayAt = 0;
      role = null;
      net.code = net.k = null;
      offset = 0;
      bestRtt = Infinity;
    },
  };

  function burst() {
    // 여러 번 재서 왕복이 가장 짧았던 값을 쓴다.
    for (let i = 0; i < 5; i++) setTimeout(() => conn?.send({ t: 'ping', c: Date.now() }), i * 150);
  }

  async function dial() {
    clearTimeout(retryTimer);
    const my = target;
    const ctl = new AbortController();
    abort = ctl;
    let c;
    try {
      const onStep = (step) => status?.({ role: 'guest', step, resume: wasOpen });
      c = my.near
        ? await dialNearby({ code: my.code, name: my.near.name, signal: ctl.signal, onStep })
        : await dialHost({ code: my.code, k: my.k, relayFirst: viaRelay, signal: ctl.signal, onStep });
    } catch (e) {
      if (abort === ctl) abort = null;
      if (e.message === 'abort' || target !== my) return;
      // 처음 들어가는 중이면 한 번에 알려 주고 멈춘다. 하던 경기가 끊긴 거면 RESUME_MS 동안 계속 다시 찾는다.
      if (!wasOpen || Date.now() - lostAt > (hostAwayAt ? AWAY_MS : RESUME_MS)) {
        const resume = wasOpen;
        net.end();
        return status?.({ role: 'guest', step: 'fail', why: e.message, resume, diag: e.diag });
      }
      retryTimer = setTimeout(dial, 500);
      return;
    }
    if (abort === ctl) abort = null;
    if (target !== my) return c.close();
    conn = c;
    viaRelay = FORCE_RELAY || !!c.relayed;
    net.diag = c.diag;
    lastRx = Date.now();
    bestRtt = Infinity;
    hostAwayAt = 0;
    c.onmessage = (m) => {
      if (conn !== c) return;
      lastRx = Date.now();
      if (m.t === 'away') {
        hostAwayAt = Date.now(); // 방장이 다른 앱으로 갔다 — 곧 끊기겠지만 돌아올 것이다
        return;
      }
      if (m.t === 'back') {
        hostAwayAt = 0;
        return;
      }
      deliver(m);
    };
    c.onclose = () => lost(c);
    burst();
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (conn !== c) return;
      if (Date.now() - lastRx > DEAD_MS) return c.close(); // 응답 없는 연결: 직접 끊고 다시 붙는다
      c.send({ t: 'ping', c: Date.now() });
    }, PING_MS);
    const again = wasOpen;
    wasOpen = true;
    open?.({ reconnected: again });
  }

  // 주변 기기로 방 찾아 붙기: 그 방 코드가 주변에 보일 때까지 찾고, 보이면 붙는다.
  // 실패 이유: 'nonear' 주변에 그 방이 없음 · 'perm' 권한을 안 줌 · 'abort'
  function dialNearby({ code, name, signal, onStep }) {
    return new Promise((resolve, reject) => {
      let done = false;
      let dialing = false;
      let sc = null;
      const fin = (err, c) => {
        if (done) return c?.close();
        done = true;
        clearTimeout(timer);
        sc?.stop();
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(new Error(err));
        else resolve(c);
      };
      const onAbort = () => fin('abort');
      if (signal?.aborted) return reject(new Error('abort'));
      signal?.addEventListener('abort', onAbort);
      onStep?.('scan');
      const timer = setTimeout(() => fin('nonear'), FIND_MS);
      sc = nearby.scan({
        onRooms: (rooms) => {
          const room = rooms.find((r) => r.code === code);
          if (!room || dialing || done) return;
          dialing = true;
          onStep?.('link');
          nearby.dial(room.id, name).then((c) => fin(null, c), () => { dialing = false; });
        },
        onError: (e) => fin(e === 'perm' ? 'perm' : 'nonear'),
      });
    });
  }

  function lost(c) {
    if (conn !== c) return;
    conn = null;
    clearInterval(pingTimer);
    lostAt = Date.now();
    close?.();
    dial();
  }

  // 화면이 다시 보이면(앱 전환·화면 켜짐) 연결을 확인하고 시계를 다시 맞춘다.
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState === 'visible';
    if (role === 'host') {
      // 방장이 다른 앱으로 가면(링크 보내기 등) 폰이 이 화면을 멈춘다 — 손님에게 "곧 돌아온다"고 알려 방을 버리지 않게 한다.
      // 돌아오면: 멈춰 있던 동안 못 받은 ping 때문에 멀쩡한 손님을 끊지 않게 시각을 새로 잡고, 중계소 연결을 확인한다.
      for (const c of peers) {
        if (visible) c.last = Date.now();
        c.peer.send({ t: visible ? 'back' : 'away' });
      }
      if (visible) invite?.check();
      return;
    }
    if (!visible || role !== 'guest') return;
    if (conn) {
      lastRx = Math.min(lastRx, Date.now() - DEAD_MS + 3000);
      net.resync();
    } else {
      if (lostAt) lostAt = Date.now(); // 폰이 잠들어 있던 시간은 "못 찾은 시간"으로 치지 않는다
      net.reconnectNow();
    }
  });
  addEventListener('online', () => {
    if (role === 'host') invite?.check();
    else net.reconnectNow();
  });
  // 방장이 창을 닫으면 손님에게 알린다(못 알리면 손님은 RESUME_MS 뒤에 안다)
  addEventListener('pagehide', (e) => {
    if (e.persisted || role !== 'host') return;
    for (const c of peers) c.peer.send({ t: 'closed' });
  });

  queueMicrotask(() => open?.({ reconnected: false, idle: true })); // 붙을 서버가 없다 — 홈 화면을 바로 쓸 수 있다
  return net;
}

// ---------- 개발·검사용: Node 서버에 WebSocket으로 붙는다 ----------
const PING_MS = 5000; // 이 간격으로 ping (시계 다시 맞추기 겸)
const DEAD_MS = 12000; // 이만큼 아무것도 못 받으면 죽은 연결로 본다
const BACKOFF = [300, 1000, 2000, 4000, 8000];

function connectWs({ open, close, message }) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  let ws = null;
  let offset = 0;
  let bestRtt = Infinity;
  let tries = 0;
  let retryTimer = null;
  let pingTimer = null;
  let lastRx = 0;
  let wasOpen = false;

  const net = {
    p2p: false,
    role: null,
    get connected() {
      return ws?.readyState === 1;
    },
    send(msg) {
      if (ws?.readyState !== 1) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    toLocal(serverTime) {
      return serverTime - offset;
    },
    /** 시계를 다시 잰다 (자다 깨면 기기 시계가 튈 수 있다) */
    resync() {
      bestRtt = Infinity;
      burst();
    },
    /** 끊겨 있으면 기다리지 말고 지금 다시 붙는다 */
    reconnectNow() {
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
      clearTimeout(retryTimer);
      dial();
    },
  };

  function burst() {
    // 여러 번 재서 왕복이 가장 짧았던 값을 쓴다.
    for (let i = 0; i < 5; i++) setTimeout(() => net.send({ t: 'ping', c: Date.now() }), i * 150);
  }

  function dial() {
    clearTimeout(retryTimer);
    let sock;
    try {
      sock = new WebSocket(`${proto}://${location.host}`);
    } catch {
      return schedule();
    }
    ws = sock;
    sock.onopen = () => {
      if (ws !== sock) return;
      tries = 0;
      lastRx = Date.now();
      bestRtt = Infinity;
      burst();
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws !== sock) return;
        if (Date.now() - lastRx > DEAD_MS) {
          // 응답 없는 연결: 직접 끊고 다시 붙는다
          try { sock.close(); } catch {}
          return lost(sock);
        }
        net.send({ t: 'ping', c: Date.now() });
      }, PING_MS);
      const again = wasOpen;
      wasOpen = true;
      open?.({ reconnected: again });
    };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      lastRx = Date.now();
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') {
        const rtt = Date.now() - m.c;
        if (rtt < bestRtt) {
          bestRtt = rtt;
          offset = m.s - (m.c + rtt / 2);
        }
        return;
      }
      message(m);
    };
    sock.onclose = () => lost(sock);
    sock.onerror = () => {};
  }

  function lost(sock) {
    if (ws !== sock) return;
    ws = null;
    clearInterval(pingTimer);
    close?.();
    schedule();
  }

  function schedule() {
    clearTimeout(retryTimer);
    const base = BACKOFF[Math.min(tries, BACKOFF.length - 1)];
    tries++;
    retryTimer = setTimeout(dial, base * (0.8 + Math.random() * 0.4));
  }

  // 화면이 다시 보이면(앱 전환·화면 켜짐) 연결을 확인하고 시계를 다시 맞춘다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (net.connected) {
      // 숨어 있는 동안 죽었을 수 있다 → 바로 ping, 답이 없으면 DEAD_MS 안에 다시 붙는다
      lastRx = Math.min(lastRx, Date.now() - DEAD_MS + 3000);
      net.resync();
    } else net.reconnectNow();
  });
  addEventListener('online', () => net.reconnectNow());
  addEventListener('pageshow', (e) => { if (e.persisted) net.reconnectNow(); });

  dial();
  return net;
}
