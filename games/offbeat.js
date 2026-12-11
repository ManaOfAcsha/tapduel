import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, holdItem, charK, drawTool, toolPoint, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxDisc, pxFoot, pxFrame, pxIcon, HELD_POSES, HELD_MS, doneClock, heldFace, handOf, gripPaw, swingTool, burstLabel, tapAng, joyHop, wobble, span, dustPuff, sparkles, easeOut, popScale, hop, speedLines, shadow } from './art.js';

// 곰이 큰북을 일정하게 "쿵" 여섯 번 친다. 처음 세 번은 듣기만 하고, 그 뒤 쿵과 쿵 "사이" 세 칸에 작은북을 한 번씩 친다.
// 실기기 테스트 "어떻게 하는지 모르겠다" → 규칙은 그대로(쿵 사이에 탭) 두고 보여 주는 방식을 바꿨다:
//   ① 위 박자 줄에 쿵 여섯 개와 그 사이 "탭" 칸 세 개가 처음부터 다 보인다(칸 너비 = 실제 판정 범위)
//   ② 빨간 바늘이 박자에 맞춰 왼쪽→오른쪽으로 지나간다 — 바늘이 "탭" 칸 안에 있을 때 누르면 된다
//   ③ 그 순간 작은북 위에 "지금!"이 뜬다(속도 1.3부터는 첫 칸만)
//   ④ 시작 칸이 정해져 있다(예전: 사이 0·1 중 아무 데서나 시작 → 어느 칸을 쳐야 하는지 화면에서 알 수 없었다)
// 판정: 각 탭이 두 쿵 사이 정중앙 ±win 안(박의 30%, 빠를수록 √속도로만 좁아짐 — 최대 36%). 세 칸을 차례로 하나씩.
//   폰은 쿵 소리를 50~150ms 늦게 내고 터치도 늦게 들어온다 → 판정 기준(쿵·사이 모두)을 SHIFT만큼 늦춰 잡는다.
// 정박 근처(쿵 ±12%) 탭 = "쿵이랑 겹쳤다". 듣는 동안 탭 = 반칙. 칸을 그냥 지나치면 실패.
const FLOOR = 512; // 공터 땅
const BEAR_X = 100;
const ME_X = 282;
const ME_S = 1.35;
const SNARE = { x: 200, w: 92 }; // 작은북(나 앞, 왼쪽)
// 북채: 캐릭터 그림과 같은 칸으로 찍은 나무 채(art/src/offbeat-stick.py, 15° 마다 한 장). L = 쥔 점 → 채 머리(칸)
const STICK = { key: 'offbeat/stick', L: 27 };
const D15 = Math.PI / 12;
const NEED = 3;
const LEAD = 3; // 듣기만 하는 쿵 수
const DOWN = 0.12; // 정박 ± 이 안이면 "정박을 쳤다"

// 도트 지도: rows(문자열 배열)의 글자마다 pal 색으로 한 칸(u px)씩 칠한다. '.'은 투명. 같은 색이 이어지면 한 번에.
// (게임 파일 안의 작은 도우미 — 여러 게임이 쓰게 되면 art.js 로 옮길 것)
function pxMap(g, rows, pal, x, y, u = 2) {
  const x0 = Math.round(x / u) * u;
  const y0 = Math.round(y / u) * u;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const c = row[i];
      let n = 1;
      while (i + n < row.length && row[i + n] === c) n++;
      if (pal[c]) {
        g.fillStyle = pal[c];
        g.fillRect(x0 + i * u, y0 + j * u, n * u, u);
      }
      i += n;
    }
  });
}
// 박자 줄의 "쿵" 표시: 작은 북(흰 북면 + 색 몸통 + 밝은 줄 둘). 듣기 = 보라 북, 치는 구간 = 갈색 북
const DRUM = [
  '...kkkkkkk...',
  '.kkLLLLLLLkk.',
  'kLLwwwLLLLLLk',
  'kLLLLLLLLLLsk',
  'kkLLLLLLLsskk',
  'krkkkkkkkkkrk',
  'krrRrrrRrrrrk',
  'krrRrrrRrrrrk',
  'krrRrrrRrrrdk',
  'kdrRrrrRrrddk',
  '.kkdddddddkk.',
  '...kkkkkkk...',
];
const DRUM_LISTEN = { k: INK, L: '#fff6e3', w: '#ffffff', s: '#e6cfa8', r: '#a78fe0', R: '#ddd1f8', d: '#7a62bd' };
const DRUM_PLAY = { k: INK, L: '#fff6e3', w: '#ffffff', s: '#e6cfa8', r: '#b9825a', R: '#e6bd96', d: '#8a5a3a' };

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

export default {
  id: 'offbeat',
  name: '엇박 북치기',
  verb: '사이에!',
  hint: '곰이 쿵 치는 사이사이에 탭',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5600,
  assets: ['bg', 'bear', 'bear2', 'snare', 'stick'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const B = (540 + rng() * 160) / speed; // 쿵 간격 540~700ms (예전 480~680 — 조금 느리게)
    const K0 = 450 / speed;
    const KS = K0 + (LEAD - 1) * B; // 마지막 듣기 쿵 = 이 뒤의 사이부터 친다
    const kung = (i) => K0 + i * B;
    const NK = LEAD + NEED; // 쿵 수(6): 듣기 3 + 치는 구간을 닫는 3
    const SHIFT = Math.min(70, 0.18 * B); // 폰 지연 몫: 판정 기준을 이만큼 늦춘다
    const WIN = Math.min(0.36, 0.3 * Math.sqrt(speed)); // 정중앙 ± 허용(박 대비) = 0.3·원래 박/√속도 ms
    const CUE_ALL = speed < 1.3; // "지금!"을 세 칸 모두에 띄울지(빠른 판은 첫 칸만)
    const slotMid = (j) => KS + SHIFT + (j + 0.5) * B; // j번째 "탭" 칸의 한가운데 시각

    const hits = []; // { t, gap, err(ms, 부호 있음) }
    let foulAt = null;
    let badTap = null; // 실패한 탭 { t, why }
    let failAt = null;
    let kungSeen = 0;
    let oppHits = 0;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    const fail = (t, note) => {
      failAt = t;
      fx.shake(5, 200);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < KS + SHIFT - DOWN * B) {
        foulAt = t;
        return fail(t, '처음 세 번은 들어!');
      }
      const ph = (t - KS - SHIFT) / B;
      const gap = Math.floor(ph);
      const frac = ph - gap;
      const err = (frac - 0.5) * B;
      const prev = hits[hits.length - 1];
      if (frac < DOWN || frac > 1 - DOWN) {
        badTap = { t, why: 'down' };
        return fail(t, '쿵이랑 겹쳤다!');
      }
      if (Math.abs(frac - 0.5) > WIN) {
        badTap = { t, why: 'off' };
        return fail(t, frac < 0.5 ? '조금 빨랐다!' : '조금 늦었다!');
      }
      if (prev && gap === prev.gap) {
        badTap = { t, why: 'off' };
        return fail(t, '한 칸에 두 번!');
      }
      if (gap >= NEED) {
        badTap = { t, why: 'off' };
        return fail(t, '너무 늦었다!');
      }
      hits.push({ t, gap, err });
      sendLive?.({ c: hits.length });
      fx.sfx('pop');
      fx.burst(SNARE.x, FLOOR - 70, PAL.yellow, 8, 0.6);
      if (hits.length === NEED) {
        const mean = hits.reduce((a, b) => a + Math.abs(b.err), 0) / NEED;
        fx.sfx('star');
        game.finish(true, -mean, mean < 0.08 * B ? '엇박 장인!' : '사이를 맞췄다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (kungSeen < NK && t >= kung(kungSeen)) {
        kungSeen++;
        fx.sfx('hit');
      }
      // 다음 "탭" 칸을 그냥 지나쳤는지 (칸은 0·1·2 차례로 하나씩)
      if (t > slotMid(hits.length) + WIN * B) fail(t, hits.length ? '한 칸을 놓쳤다!' : '첫 칸을 놓쳤다!');
    };

    game.bot = ({ gauss, random }) => {
      // 사람처럼: 사이 정중앙을 노리되 손이 흔들리고, 가끔 정박으로 끌려간다.
      // 쿵 소리는 폰 지연만큼 늦게 들린다 → 탭이 게임 시계로는 그만큼 늦게 찍힌다.
      const lag = phoneLag(gauss);
      const at = [];
      for (let i = 0; i < NEED; i++) {
        let frac = 0.5;
        if (random() < 0.045 * speed) frac = random() < 0.5 ? 0.08 : 0.92;
        at.push(KS + (i + frac) * B + lag + gauss(-10, 45));
      }
      return (t) => at.some((a) => t >= a && t < a + 50);
    };

    game.onLive = (data) => { oppHits = data.c ?? oppHits; };

    // ---------- 그리기 ----------
    function background(g) {
      if (drawPic(g, 'offbeat/bg', 0, 0, 360, 640, { anchor: 'topleft' })) return;
      const gr = g.createLinearGradient(0, 0, 0, FLOOR);
      gr.addColorStop(0, PAL.sky);
      gr.addColorStop(1, PAL.skyLight);
      g.fillStyle = gr;
      g.fillRect(0, 0, 360, 640);
      for (let x = -20; x < 380; x += 60) circle(g, x, FLOOR - 30, 50, '#8fcf7a', 0);
      line(g, 0, 80, 360, 110, 3);
      for (let x = 10; x < 360; x += 40) circle(g, x, 92 + x / 12 + 8, 9, [PAL.red, PAL.yellow, PAL.blue, PAL.green][(x / 40) % 4 | 0], 2);
      box(g, -10, FLOOR, 380, 140, 0, PAL.dirt, 0);
      box(g, -10, FLOOR, 380, 10, 0, PAL.grassDark, 0);
    }

    function bear(g, hitting) {
      if (fit(g, hitting ? 'offbeat/bear2' : 'offbeat/bear', BEAR_X, FLOOR + 4, 150, { anchor: 'bottom' })) return;
      const y = FLOOR;
      ellipse(g, BEAR_X, y - 4, 44, 9, 'rgba(20,10,40,0.18)', 0);
      ellipse(g, BEAR_X, y - 60, 42, 56, PAL.brown);
      circle(g, BEAR_X, y - 128, 34, PAL.brown);
      circle(g, BEAR_X - 26, y - 156, 11, PAL.brown);
      circle(g, BEAR_X + 26, y - 156, 11, PAL.brown);
      ellipse(g, BEAR_X, y - 120, 15, 11, '#e8c49a', 3);
      circle(g, BEAR_X - 11, y - 134, 3, INK, 0);
      circle(g, BEAR_X + 11, y - 134, 3, INK, 0);
      ellipse(g, BEAR_X, y - 52, 40, 34, PAL.red);
      ellipse(g, BEAR_X, y - 52, 30, 25, PAL.white, 3);
      const mx = BEAR_X + 34;
      const my = hitting ? y - 64 : y - 120;
      line(g, BEAR_X + 30, y - 90, mx, my, 6, PAL.woodDark);
      circle(g, mx, my, 10, PAL.cream, 3);
    }

    function snare(g) {
      if (fit(g, 'offbeat/snare', SNARE.x, FLOOR + 2, SNARE.w, { anchor: 'bottom' })) return;
      line(g, SNARE.x - 26, FLOOR, SNARE.x, FLOOR - 50, 4);
      line(g, SNARE.x + 26, FLOOR, SNARE.x, FLOOR - 50, 4);
      box(g, SNARE.x - 40, FLOOR - 86, 80, 36, 8, PAL.blue);
      ellipse(g, SNARE.x, FLOOR - 86, 40, 10, PAL.white, 3);
    }

    game.draw = (g, t) => {
      background(g);
      const tt = failAt ?? t;
      const lastK = (() => {
        let k = -1;
        for (let i = 0; i < NK; i++) if (kung(i) <= tt) k = i;
        return k;
      })();
      const sinceK = lastK >= 0 ? tt - kung(lastK) : Infinity;
      const boom = sinceK < 130 && !game.done;

      // 실패 흐름(그리기 전용): 채가 삐끗 미끄러져 날아가고, 작은북이 흔들리고, 곰이 "?" 하고 고개를 갸웃한다.
      const fd = game.done && !game.result.success && failAt !== null ? t - failAt : -1;
      const tiltK = fd >= 0 ? easeOut(span(fd, 260, 460)) : 0;
      if (tiltK > 0) {
        g.save();
        g.translate(BEAR_X, FLOOR);
        g.rotate(-0.07 * tiltK);
        g.translate(-BEAR_X, -FLOOR);
        bear(g, false);
        g.restore();
        if (fd > 380) label(g, '?', BEAR_X - 34, FLOOR - 196 - 4 * popScale(fd - 380), 30, PAL.white);
      } else bear(g, boom);
      if (boom) {
        burstLabel(g, '', BEAR_X, FLOOR - 56, { r: 44, pop: sinceK, fill: PAL.yellow }); // 몽글 팡이 통 튀어나온다
        label(g, '쿵!', BEAR_X, FLOOR - 190, 34 + (1 - sinceK / 130) * 8, PAL.white);
      }

      // 나: 작은북 뒤에서 채를 든다 (곰 쪽을 본다)
      if (fd >= 0 && fd < 620) {
        g.save();
        g.translate(SNARE.x, FLOOR);
        g.rotate(wobble(fd - 60, 560, 0.09, 2));
        g.translate(-SNARE.x, -FLOOR);
        snare(g);
        g.restore();
      } else snare(g);
      const lastHit = hits.length ? hits[hits.length - 1].t : null;
      const lastAny = Math.max(lastHit ?? -1e9, badTap?.t ?? -1e9);
      // 채 연출(그리기 전용): 팔은 늘 짧은 grab 그림 그대로(치켜든 팔 그림 strike 는 팔이 grab 의 1.4~2.1배라 안 쓴다) — 채가 쥔 점을 축으로 돈다.
      //   누른 순간 채 머리가 북 가죽에 닿아 있고(박자 게임 — 늦게 닿으면 안 된다) 잔상 한 장, 그 뒤 통 튕겨 올라온다. 몸은 살짝 숙였다 출렁.
      //   기다리는 동안엔 곰의 쿵에 맞춰 몸이 들썩이고 채가 까딱한다.
      const sd = t - lastAny; // 마지막으로 친 뒤 흐른 시간
      const striking = sd < 260;
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : 'sad';
      const endT = failAt ?? (game.done && game.result.success ? lastHit : null); // 끝난 시각(없으면 그리기 시계)
      const since = !game.done ? -1 : endT != null ? Math.max(0, t - endT) : react(t);
      const ok = game.done && game.result.success;
      const held = (!game.done || ok || since < HELD_MS) && !(fd >= 60); // 성공하면 채를 쥔 채 폴짝폴짝(만세 대신), 실패하면 잠시 뒤 채를 내려놓고 시무룩
      const joy = joyHop(ok && since >= 420 ? since - 420 : -1, 12);
      const beat = !game.done && sinceK < 220 ? wobble(sinceK, 220, 0.05) : 0; // 쿵에 맞춰 들썩
      const pose = held ? (game.done ? heldFace(ok) : 'grab') : undefined;
      const slip = fd >= 60; // 채가 손에서 빠져나갔다
      const oops = fd >= 0 ? -0.1 * easeOut(span(fd, 60, 160)) * (1 - span(fd, 420, 620)) : 0; // 움찔 젖힘
      const slump = fd >= 0 ? 0.07 * easeOut(span(fd, 620, 800)) : 0; // 어깨가 축
      if (fd >= 60 && fd < 520) mood = 'surprised';
      const meOpts = { color: PAL.me, mood, flip: true, squash: (fd >= 0 ? wobble(fd, 240, 0.1) + slump : striking ? wobble(sd, 260, 0.09) : beat) + joy.squash, lean: fd >= 0 ? oops : striking ? 0.12 * (1 - span(sd, 40, 220)) : 0, pose, cover: 26 };
      const my = FLOOR - joy.up;
      if (joy.land >= 0) dustPuff(g, ME_X, FLOOR, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      bean(g, ME_X, my, ME_S, meOpts);
      // 북채를 쥔 동안: 몸 → 북채(자루가 쥔 점을 지난다) → 쥔 앞발. 길이가 늘지 않는 진짜 채라 각도만 바뀐다.
      if (slip) {
        // 날아간 채: 쥔 자리에서 빙글 돌며 포물선으로 솟았다가 작은북 앞 바닥에 툭(한 번 통) 떨어져 눕는다
        const K = charK(ME_S);
        const h0 = handOf(ME_X, FLOOR, ME_S, { color: PAL.me, flip: true, pose: 'grab' });
        const u = span(fd, 60, 620);
        const landX = SNARE.x - 6;
        const landY = FLOOR + 30;
        const sxx = h0.x + (landX - h0.x) * u;
        const syy = h0.y + (landY - h0.y) * u * u - 400 * u * (1 - u) - hop(fd - 620, 160, 10);
        const ang = u < 1 ? -5 * D15 - Math.floor((fd - 60) / 45) * 3 * D15 : 0;
        if (u >= 1) shadow(g, landX + 20, landY + 6, 26, 0.18);
        if (!drawTool(g, STICK.key, ang, sxx, syy, K, { flip: true })) {
          const tip = toolPoint(ang, sxx, syy, K, STICK.L, 0, true);
          pixelLayer(g, (p) => { line(p, sxx, syy, tip.x, tip.y, 7, INK); line(p, sxx, syy, tip.x, tip.y, 3, PAL.wood); }, { box: { x: sxx - 80, y: syy - 80, w: 160, h: 160 } });
        }
        if (fd < 240) speedLines(g, h0.x + 10, h0.y - 20, fd - 60, { dir: 'up', n: 2, len: 12, w: 20 });
        dustPuff(g, landX + 20, landY + 4, fd - 620, { n: 3, spread: 14, size: 2, dur: 260 });
      }
      if (held && !slip) {
        const K = charK(ME_S);
        const h = handOf(ME_X, my, ME_S, meOpts);
        const up = -5 * D15 + (!game.done && sinceK < 110 ? D15 : 0); // 든 각(쿵에 맞춰 까딱)
        const hitAng = -Math.asin(Math.max(-0.9, Math.min(0.9, (h.y - (FLOOR - 84)) / (STICK.L * 2 * K)))); // 채 머리가 북 가죽(FLOOR − 84)에 닿는 각
        const ang = joy.beat >= 0 ? -5 * D15 + (joy.land >= 0 ? D15 : 0) : tapAng(sd, up, hitAng);
        if (striking && sd < 180 && lastHit !== null && lastAny === lastHit) burstLabel(g, '', SNARE.x - 8, FLOOR - 98, { r: 20, pop: sd, fill: PAL.mint, spikes: 8 });
        if (!swingTool(g, STICK.key, h, K, ang, { flip: true, from: sd < 50 ? up : null, L: STICK.L, thick: 8 })) {
          const tip = toolPoint(ang, h.x, h.y, K, STICK.L, 0, true);
          pixelLayer(g, (p) => { line(p, h.x, h.y, tip.x, tip.y, 7, INK); line(p, h.x, h.y, tip.x, tip.y, 3, PAL.wood); }, { box: { x: h.x - 80, y: h.y - 80, w: 160, h: 160 } });
        }
        gripPaw(g, ME_X, my, ME_S, meOpts);
        if (joy.beat >= 0) {
          const tip = toolPoint(ang, h.x, h.y, K, STICK.L, 0, true);
          sparkles(g, tip.x, tip.y, since - 420, { n: 3, r: 26 });
        }
      }

      // 위: 박자 줄 — 쿵(북 그림) 여섯 개와 그 사이 "탭" 칸 세 개가 처음부터 보이고, 빨간 바늘이 박자대로 지나간다.
      pxFrame(g, 12, 90, 336, 88, { color: 'cream', depth: 2 });
      const xs = (k) => 40 + k * 56; // 쿵 k의 x
      const RAIL = 114;
      const ROW = 150; // "탭" 칸 줄
      g.fillStyle = '#d9b98f';
      g.fillRect(24, RAIL, 312, 2);
      // "탭" 칸: 너비 = 실제 판정 범위(±WIN), 자리 = 판정 기준(폰 지연 몫 SHIFT 만큼 오른쪽)
      const now = hits.length; // 지금 쳐야 할 칸
      const inSlot = !game.done && now < NEED && Math.abs(tt - slotMid(now)) <= WIN * B;
      for (let j = 0; j < NEED; j++) {
        const cx = Math.round(xs(LEAD - 1 + j + 0.5 + SHIFT / B) / 2) * 2;
        const hw = Math.round((WIN * 56) / 2) * 2;
        const hit = j < hits.length;
        const active = j === now && inSlot;
        g.fillStyle = INK;
        g.fillRect(cx - hw - 2, ROW - 16, hw * 2 + 4, 32);
        g.fillStyle = hit ? PAL.mint : active ? PAL.yellow : j === now && !game.done ? '#fff6e3' : '#e6d7bd';
        g.fillRect(cx - hw, ROW - 14, hw * 2, 28);
        if (!hit) label(g, '탭', cx, ROW, 14, active ? PAL.red : j === now ? PAL.orange : PAL.gray);
        // 칸과 그 위 박자 줄을 잇는 짧은 기둥 — "쿵과 쿵 사이"라는 게 보이게
        g.fillStyle = INK;
        g.fillRect(cx - 1, RAIL + 2, 2, ROW - 16 - RAIL - 2);
      }
      for (let k = 0; k < NK; k++) {
        const on = k <= lastK;
        if (on) pxMap(g, DRUM, k < LEAD ? DRUM_LISTEN : DRUM_PLAY, xs(k) - 13, RAIL - 12);
        else pxDisc(g, xs(k), RAIL, 9, k < LEAD ? '#cfc3ee' : '#e0c3a6', { light: null });
      }
      // 내 탭 = 내 캐릭터 발자국("탭" 칸 줄, 찍을 때 "콩", 왼발·오른발 번갈아)
      hits.forEach((hp, i) => pxFoot(g, PAL.me, xs(LEAD - 1 + (hp.t - KS) / B), ROW, 24, { flip: i % 2 === 1, age: tt - hp.t }));
      if (badTap && badTap.t >= KS) {
        // 틀린 탭 = 빨간 ✕ 도트 아이콘 (그림 없는 검사기에서는 예전 빨간 점)
        const bx = Math.min(336, xs(LEAD - 1 + (badTap.t - KS) / B));
        if (pic('offbeat/snare')) pxIcon(g, 'cross', bx, ROW, 2);
        else pxDisc(g, bx, ROW, 8, PAL.red);
      }
      // 빨간 바늘: 지금 박자 위치 (끝나면 그 자리에 멈춘다)
      {
        const nx = Math.round(Math.max(22, Math.min(338, xs((tt - K0) / B))) / 2) * 2;
        g.fillStyle = INK;
        g.fillRect(nx - 3, 94, 6, 80);
        g.fillStyle = PAL.red;
        g.fillRect(nx - 1, 96, 2, 76);
        g.fillStyle = INK;
        g.fillRect(nx - 7, 92, 14, 8);
        g.fillStyle = PAL.red;
        g.fillRect(nx - 5, 94, 10, 4);
      }
      // "지금!": 바늘이 "탭" 칸 안에 있는 동안 작은북 위에
      if (inSlot && (CUE_ALL || now === 0)) {
        burstLabel(g, '지금!', SNARE.x - 2, FLOOR - 186, { size: 20, minSize: 18, color: PAL.red, spikes: 12 }); // 구름 크기는 글씨에 맞춘다(예전: burst r 34 + label 따로 → 글씨가 꽉 찼다). 구름이 넓어져 곰 귀·내 모자에 안 닿게 36px 위로
      }

      if (!game.done) {
        const head = lastK < LEAD - 1 ? `먼저 듣기! 쿵 ${lastK + 1}/${LEAD}` : `쿵 사이에 탭! ${hits.length}/${NEED}`;
        label(g, head, 180, 212, 26, lastK < LEAD - 1 ? PAL.purple : PAL.orange);
      } else if (foulAt !== null) {
        label(g, '반칙!', 180, 212, 40, PAL.red);
      } else if (!game.result.success && badTap?.why === 'down') {
        label(g, '쿵이랑 겹쳤다!', 180, 212, 28, PAL.red);
      }
      if (oppHits && !game.done) {
        label(g, '상대', 268, 240, 13, PAL.opp);
        for (let i = 0; i < oppHits; i++) pxDisc(g, 292 + i * 12, 240, 6, PAL.opp);
      }
    };
    return game;
  },
};
