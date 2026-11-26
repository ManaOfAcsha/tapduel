// 아주 작은 MQTT 3.1.1 클라이언트 (WebSocket). 두 폰이 처음 서로를 찾을 때 쪽지를 주고받는 데만 쓴다(link.js).
// 구독(QoS 0)·발행(QoS 0)·ping 만 한다. 끊기면 스스로 다시 붙고 구독을 되살린다.
// 여러 공개 중계소에 동시에 붙어 같은 쪽지를 모두에 보낸다 — 하나가 죽어도 된다(받는 쪽이 중복을 거른다).
const enc = new TextEncoder();
const dec = new TextDecoder();
const KEEPALIVE_S = 50;
const RETRY_MS = [1000, 3000, 8000];
const PONG_MS = 8000; // ping에 이만큼 답이 없으면 죽은 연결로 보고 다시 붙는다

const str = (s) => {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};
function packet(header, body) {
  const len = [];
  let n = body.length;
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n) d |= 128;
    len.push(d);
  } while (n);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = header;
  out.set(len, 1);
  out.set(body, 1 + len.length);
  return out;
}

/**
 * 중계소 하나. onMessage(topic, Uint8Array), onState(연결됨?)
 */
function broker(entry, { onMessage, onState }) {
  const { url, user, pass } = typeof entry === 'string' ? { url: entry } : entry;
  let ws = null;
  let pongTimer = null;
  let ready = false;
  let closed = false;
  let tries = 0;
  let retry = null;
  let ping = null;
  let buf = new Uint8Array(0);
  let nextId = 1;
  const topics = new Set();

  const raw = (bytes) => {
    try { ws.send(bytes); } catch {}
  };
  const subscribe = (topic) => raw(packet(0x82, [nextId >> 8, nextId++ & 255, ...str(topic), 0]));

  function parse(sock) {
    // 한 프레임에 여러 묶음이 오거나 한 묶음이 여러 프레임에 걸칠 수 있다
    for (;;) {
      if (buf.length < 2) return;
      let len = 0;
      let mult = 1;
      let i = 1;
      for (;;) {
        if (i >= buf.length) return;
        const d = buf[i++];
        len += (d & 127) * mult;
        mult *= 128;
        if (!(d & 128)) break;
        if (i > 4) return sock.close();
      }
      if (buf.length < i + len) return;
      const type = buf[0] >> 4;
      const body = buf.subarray(i, i + len);
      buf = buf.slice(i + len);
      if (type === 13) {
        clearTimeout(pongTimer);
        pongTimer = null;
      } else if (type === 2) {
        if (body[1] !== 0) return sock.close();
        ready = true;
        tries = 0;
        for (const t of topics) subscribe(t);
        onState(true);
      } else if (type === 3) {
        const tl = (body[0] << 8) | body[1];
        const topic = dec.decode(body.subarray(2, 2 + tl));
        try { onMessage(topic, body.slice(2 + tl)); } catch (e) { console.error('[mqtt] message', e.message); }
      }
    }
  }

  function dial() {
    if (closed) return;
    let sock;
    try {
      sock = new WebSocket(url, 'mqtt');
    } catch {
      return again();
    }
    ws = sock;
    sock.binaryType = 'arraybuffer';
    buf = new Uint8Array(0);
    sock.onopen = () => {
      if (ws !== sock) return;
      const id = `td${Math.random().toString(36).slice(2, 12)}`;
      const auth = user ? [...str(user), ...str(pass ?? '')] : [];
      raw(packet(0x10, [...str('MQTT'), 4, 2 | (user ? 0xc0 : 0), KEEPALIVE_S >> 8, KEEPALIVE_S & 255, ...str(id), ...auth]));
      clearInterval(ping);
      ping = setInterval(probe, (KEEPALIVE_S * 1000) / 2);
    };
    sock.onmessage = (e) => {
      if (ws !== sock || typeof e.data === 'string') return;
      const add = new Uint8Array(e.data);
      const next = new Uint8Array(buf.length + add.length);
      next.set(buf);
      next.set(add, buf.length);
      buf = next;
      parse(sock);
    };
    sock.onclose = () => gone(sock);
    sock.onerror = () => {};
  }
  // 이 소켓은 끝났다 (닫힘 신호가 왔거나, 답이 없어 우리가 버렸다)
  function gone(sock) {
    if (ws !== sock) return;
    ws = null;
    clearInterval(ping);
    clearTimeout(pongTimer);
    pongTimer = null;
    try { sock.close(); } catch {}
    if (ready) {
      ready = false;
      onState(false);
    }
    again();
  }
  // ping을 보내고 답을 기다린다. 망이 바뀌거나 폰이 잠들었다 깨면 소켓이 "열린 척"만 하는 일이 있다 —
  // 그대로 두면 초대를 못 받는데 화면에는 준비된 것처럼 보인다.
  function probe() {
    if (!ws || !ready) return;
    const sock = ws;
    raw(new Uint8Array([0xc0, 0]));
    pongTimer ??= setTimeout(() => {
      pongTimer = null;
      tries = 0;
      gone(sock);
    }, PONG_MS);
  }
  function again() {
    if (closed) return;
    clearTimeout(retry);
    retry = setTimeout(dial, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
  }
  dial();

  return {
    get ready() { return ready; },
    /** 지금 살아 있는지 확인한다(끊겨 있으면 기다리지 않고 바로 다시 붙는다) */
    check() {
      if (closed) return;
      if (ws && ready) return probe();
      if (!ws) {
        tries = 0;
        clearTimeout(retry);
        dial();
      }
    },
    subscribe(topic) {
      topics.add(topic);
      if (ready) subscribe(topic);
    },
    publish(topic, bytes) {
      if (!ready) return false;
      const head = str(topic);
      const body = new Uint8Array(head.length + bytes.length);
      body.set(head);
      body.set(bytes, head.length);
      raw(packet(0x30, body));
      return true;
    },
    close() {
      closed = true;
      clearTimeout(retry);
      clearTimeout(pongTimer);
      clearInterval(ping);
      const sock = ws;
      ws = null;
      ready = false;
      try { sock?.close(); } catch {}
    },
  };
}

/**
 * 여러 중계소 묶음.
 *   onMessage(topic, bytes)  어느 중계소로 왔든 그대로 넘긴다(중복은 받는 쪽이 거른다)
 *   onState(붙어 있는 중계소 수)
 */
export function relays(urls, { onMessage, onState }) {
  const list = urls.map((url) => broker(url, {
    onMessage,
    onState: () => onState?.(list.filter((b) => b.ready).length),
  }));
  return {
    get online() { return list.filter((b) => b.ready).length; },
    subscribe: (topic) => list.forEach((b) => b.subscribe(topic)),
    /** 붙어 있는 모든 중계소에 보낸다. 하나라도 보냈으면 true */
    publish: (topic, bytes) => list.map((b) => b.publish(topic, bytes)).some(Boolean),
    check: () => list.forEach((b) => b.check()),
    close: () => list.forEach((b) => b.close()),
  };
}
