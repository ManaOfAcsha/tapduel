// 서비스 워커: 한 번 받은 게임 파일을 폰에 저장해 둔다 → 다음부터 바로 열리고, 인터넷이 없어도 봇 연습이 된다.
//   그림·글꼴(주소에 ?v=내용해시)  저장본 먼저. 내용이 바뀌면 주소가 바뀌므로 낡을 일이 없다.
//   나머지(화면·코드)              인터넷 먼저 → 항상 최신. 인터넷이 안 되면(요청 실패·서버 오류) 저장본.
// 코드를 저장본 먼저로 하지 않는 이유: 고친 게임이 폰에 옛 모습으로 남는 일을 만들지 않기 위해서.
// "느리면 저장본"도 하지 않는다 — 파일마다 따로 판단하면 새 파일과 옛 파일이 섞여 화면이 깨질 수 있다.
const CACHE = 'tapduel-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const keyOf = (url) => url.origin + url.pathname; // 코드·화면은 ?room= 같은 꼬리 없이 저장

// ignoreSearch: 해시 없이 부른 그림(art/chars/x.png)도 미리 받아 둔 해시 붙은 저장본(…?v=해시)을 쓴다
// (해시 없는 주소로는 저장하지 않는다 — 내용이 바뀌어도 주소가 같아 옛 그림이 남기 때문)
async function cacheFirst(req, ignoreSearch = false) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && !ignoreSearch) cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  const key = keyOf(url);
  try {
    const res = await fetch(req);
    if (res.ok) {
      cache.put(key, res.clone()).catch(() => {});
      return res;
    }
    return (await cache.match(key)) ?? res; // 서버 오류(5xx 등): 저장본이 있으면 그걸로
  } catch (e) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw e;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has('v')) return e.respondWith(cacheFirst(req));
  // 그림·글꼴을 해시 없이 부르는 곳(홈 화면 캐릭터·CSS의 UI 그림): 저장본 먼저 — 옛 저장본은 precache()가 지운다
  if (/\/(art|fonts)\/[^?]*\.(png|webp|woff2|jpg)$/.test(url.pathname)) return e.respondWith(cacheFirst(req, true));
  e.respondWith(networkFirst(req, url));
});

// 화면이 한가할 때 부르면: 게임 코드·UI 그림·캐릭터를 미리 받아 두고(precache.json — 공개용 묶음에만 있다),
// 내용이 바뀌어 더는 안 쓰는 옛 그림을 지운다. 게임별 그림은 그 게임을 할 때 저장된다.
async function precache() {
  const cache = await caches.open(CACHE);
  const get = async (name) => {
    const res = await fetch(name, { cache: 'no-cache' });
    return res.ok ? res.json() : null;
  };
  const list = await get('precache.json').catch(() => null);
  if (Array.isArray(list)) {
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (path) => {
        try {
          const url = new URL(path, self.registration.scope);
          const key = url.searchParams.has('v') ? url.href : keyOf(url);
          if (await cache.match(key)) return;
          const res = await fetch(url.href);
          if (res.ok) await cache.put(key, res);
        } catch {}
      }));
    }
  }
  const versions = await get('asset-versions.json').catch(() => null);
  if (versions) {
    const scope = new URL(self.registration.scope).pathname;
    for (const req of await cache.keys()) {
      const url = new URL(req.url);
      const v = url.searchParams.get('v');
      if (v && versions[url.pathname.slice(scope.length)] !== v) await cache.delete(req);
    }
  }
}
self.addEventListener('message', (e) => {
  if (e.data?.t === 'precache') e.waitUntil(precache().catch(() => {}));
});
