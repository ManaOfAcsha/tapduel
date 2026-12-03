import { makeGame } from './util.js';
import { PAL, INK, bean, box, circle, drawPic, gripPaw, handOf, label, line, pic, shadow, HELD_POSES, burstLabel, doneClock, dustPuff, speedLines, sparkles, joyHop, hop as hopArc, wobble, span, easeOut } from './art.js';

// 생성 그림을 가로 w에 맞춰 비율대로 그린다(없으면 false → 도형 그림).
function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

// 배경 그림의 조리대(세 변형 같은 구도): 나무 상판 윗면 = y 476~497(깊이 22px, x 30~284), 그 아래 498~509 는 상판 앞 마구리, 오른쪽 x 288~ 은 개수대.
// 예전엔 토스터 밑(478)이 상판 "뒤쪽 모서리 선"에 걸려 벽에 붙은 듯 떠 보였고(회장 "조리대 위에 안 올려져 있다"), 폭 196 이라 22px 깊이 상판에 올리기엔 너무 컸다.
// → 밑변을 상판 위(490)에 놓고 크기를 줄여 상판 안에 다 들어오게 + 납작한 접지 그림자. 캐릭터 발도 같은 상판 위(나무 쪽으로 옮겨 개수대를 안 밟는다).
const TOASTER_W = 160;
const TOASTER_H = 120; // 그림 256×192 비율
const TX = 114; // 토스터·빵 x
const COUNTER = 488; // 캐릭터가 서는 줄(상판 윗면 가운데 앞쪽) — 그리기 전용
const TOASTER_Y = COUNTER + 2; // 토스터 밑변(발 넷이 상판 앞쪽에)
const BREAD_W = 84; // 빵 너비 = 높이(그림 256×256). 날 때나 쥐었을 때나 같은 크기
const BREAD_DY = 44; // 빵 길(그리기 전용): 작아진 토스터 슬롯에 맞춰 통째로 내린다(시간 판정과 무관)
const ME_X = 258;
const ME_S = 1.3;

// 토스터에서 빵이 튀어 오른 동안 탭. 꼭대기에 가까울수록 고득점.
export default {
  id: 'toast',
  name: '빵 잡기',
  verb: '잡아라!',
  hint: '빵이 튀어 오르면 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4000,
  assets: ['bg', 'toaster', 'bread'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const popAt = (800 + rng() * 1600) / speed;
    const flight = 900 / speed;
    const peak = popAt + flight / 2;
    let tapAt = null;
    let popped = false;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용)
    // 잡는 몸짓 시간표(ms, 탭 뒤 — 그리기 전용): 웅크림 → 깡충(빵이 손으로 빨려 든다) → 착지 출렁 → 빵을 든 채 폴짝
    const CR = 50;
    const HOP = 260;

    game.press = (t) => {
      if (game.done) return;
      tapAt = t;
      if (t < popAt) return game.finish(false, 0, '너무 빨라!');
      if (t > popAt + flight) return game.finish(false, 0, '놓쳤다!');
      const off = Math.abs(t - peak);
      fx.sfx('ding');
      fx.burst(TX, breadY(t) - 60, PAL.yellow, 16);
      game.finish(true, -off, off < 60 / speed ? '완벽!' : '잡았다!');
    };
    game.update = (t) => {
      if (!popped && t >= popAt) {
        popped = true;
        fx.sfx('jump');
      }
      if (t > popAt + flight) game.finish(false, 0, '놓쳤다!');
    };
    game.bot = ({ gauss }) => {
      const at = peak + gauss(0, 220);
      return (t) => t >= at && t < at + 60;
    };

    function breadY(t) {
      const u = (t - popAt) / flight;
      return 400 + BREAD_DY - (u > 0 && u < 1 ? 4 * u * (1 - u) : 0) * 300;
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'toast/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        // 부엌 벽 + 타일
        g.fillStyle = '#fff1d0';
        g.fillRect(0, 0, 360, 640);
        g.strokeStyle = 'rgba(200,160,100,0.25)';
        g.lineWidth = 2;
        for (let y = 90; y < 470; y += 40) line(g, 0, y, 360, y, 2, 'rgba(200,160,100,0.25)');
        // 창문
        box(g, 40, 110, 110, 90, 10, PAL.sky);
        line(g, 95, 110, 95, 200, 4);
        line(g, 40, 155, 150, 155, 4);
        // 조리대
        box(g, -10, 470, 380, 200, 0, PAL.wood);
        box(g, -10, 470, 380, 22, 0, PAL.woodDark);
      }

      const y = breadY(tapAt ?? t);
      const caught = tapAt !== null && game.result?.success;
      // 잡은 빵은 날아와 앞으로 내민 앞발(grab 자세, handOf 위치)에 쥐어진다
      const d = tapAt === null ? -1 : t - tapAt;
      const land = caught ? d - CR - HOP : -1; // 착지 뒤 흐른 시간
      const joy = joyHop(caught && land >= 300 ? land - 300 : -1, 12);
      const hop = (caught ? hopArc(d - CR, HOP, 26) : d >= 0 ? hopArc(d - CR, 180, 9) : 0) + joy.up; // 헛손질은 작게 움찔
      // 나: 토스터 옆 조리대 위에서 빵을 노린다 → 튀면 깡충 뛰어 잡는다
      const mood = game.done ? (game.result.success ? 'happy' : 'sad') : popped ? 'surprised' : 'focus';
      // 몸 눌림은 살짝만(회장: "잡은 뒤 캐릭터가 찌그러져 보인다") — 웅크림·착지 한순간만 peak 로 조금 더, 나머지는 art.js 한도(±7%) 안
      let squash;
      let lean = 0;
      let peak = -1;
      if (!game.done) squash = popped ? -0.04 * easeOut((t - popAt) / 120) : 0.04 + (Math.floor(t / 420) % 2 ? 0.015 : 0); // 웅크리고 대기(들썩) → 튀면 쭉 올려다본다
      else if (caught) {
        squash = d < CR ? 0.09 * (d / CR) : land < 0 ? -0.05 : wobble(land, 220, 0.09) + joy.squash * 0.6;
        peak = d < CR ? d : land >= 0 ? land : -1;
        lean = land < 0 ? 0.08 * Math.sin(span(d, CR, CR + HOP) * Math.PI) : 0; // 빵 쪽으로 몸을 살짝 던진다
      } else {
        const fall = react(t) - (d >= 0 ? CR + 180 : 0);
        squash = (d >= 0 && d < CR ? 0.08 * (d / CR) : 0) + wobble(fall, 260, 0.09); // 놓침: 털썩
        peak = fall;
      }
      // 잡으면 빵을 쥔 옆모습 웃음(grabHappy): 앞발 자리를 캐릭터마다 재 둔 자세라 빵 모서리가 정확히 앞발 밑에 물린다
      // (앞모습 happy 는 앞발 자리 자료가 없어 빵이 손 옆에 뜬다). 좁아 보이던 것은 자세가 아니라 눌림 15% 탓이었다 → 한도로 해결.
      const meOpts = { color: PAL.me, mood, flip: true, look: -1, squash, lean, peak, pose: caught ? 'grabHappy' : undefined };
      const paw = handOf(ME_X, COUNTER - hop, ME_S, meOpts);
      // 쥔 모습: 빵은 앞발 앞쪽(토스터 쪽)에, 가까운 쪽 가장자리 아래 1/3 을 앞발이 잡는다 — 앞발 끝이 빵 테두리를 덮는다(빵 한가운데에 발이 뜨지 않게)
      const hold = { x: paw.x - (BREAD_W / 2 - 9), y: paw.y + BREAD_W * 0.34 }; // 쥐었을 때 빵 밑변 가운데
      let bx = TX;
      let by = y + (tapAt === null || !caught ? 20 * (popped ? Math.max(0, 1 - ((tapAt ?? t) - popAt) / 70) : 1) : 0); // 튀기 전엔 슬롯에 20px 더 잠겨 있다가 톡 올라온다(그리기 전용)
      let brot = 0;
      const k = caught ? span(d, CR, CR + 200) : 0; // 빵이 손으로 오는 정도
      if (caught) {
        const e = easeOut(k);
        bx = TX + (hold.x - TX) * e;
        by = y + (hold.y - y) * e - Math.sin(k * Math.PI) * 14; // 살짝 떠올랐다 손에 톡
        if (k >= 1 && joy.beat >= 0) brot = joy.up > 3 ? -0.05 : 0; // 폴짝 뛸 때만 빵이 살짝 젖혀진다(두 장 — 조금씩 돌리지 않는다)
      }
      // 빵은 처음부터 끝까지 같은 크기·같은 비율(회장: "잡는 순간 빵이 깨져 보인다" — 예전엔 100 → 66 으로 줄이며 가로·세로를 따로 늘였다).
      // 통 튀는 순간·손에 톡 닿는 순간 120ms 만 살짝(±6%) 출렁인다 — drawPic 의 stretch + peak.
      const pd = popped ? (tapAt ?? t) - popAt : -1;
      const settle = caught ? d - CR - 200 : -1;
      const stretch = caught ? -wobble(settle, 120, 0.06) : pd >= 0 && pd < 120 ? 0.06 * (1 - pd / 120) : 0;
      const drawBread = () => {
        // 쥔 뒤의 기울임은 쥔 점(앞발)을 축으로
        const cx0 = bx, cy0 = by - BREAD_W / 2;
        const co = Math.cos(brot), si = Math.sin(brot);
        const cx = paw.x + (cx0 - paw.x) * co - (cy0 - paw.y) * si;
        const cy = paw.y + (cx0 - paw.x) * si + (cy0 - paw.y) * co;
        if (fit(g, 'toast/bread', brot ? cx : bx, brot ? cy + BREAD_W / 2 : by, BREAD_W, { anchor: 'bottom', rot: brot, stretch, peak: caught ? settle : pd })) return;
        g.save();
        g.translate(bx, by);
        g.scale(BREAD_W / 100, BREAD_W / 100);
        box(g, -46, -98, 92, 98, 30, '#d9954a');
        box(g, -37, -89, 74, 80, 23, '#f6d59a');
        circle(g, -14, -54, 3, '#e3b06a', 0);
        circle(g, 11, -39, 3, '#e3b06a', 0);
        g.restore();
      };
      if (!caught && !pic('toast/toaster')) drawBread();
      if (pd >= 0 && tapAt === null) speedLines(g, TX, y - 6, t - popAt, { dir: 'up', dur: 200, w: 64, len: 20 });
      // 토스터: 빵을 뱉는 순간 통 하고 출렁(120ms · ±6% — 그림 소품 한도)
      const td = popped ? t - popAt : -1;
      const tOpts = { anchor: 'bottom', stretch: -wobble(td, 120, 0.06), peak: td };
      // 접지 그림자: 상판 깊이(22px) 안에 들어가게 납작하게 — 발 넷 바로 아래, 오른쪽 아래로 살짝
      g.save();
      g.translate(TX + 5, TOASTER_Y - 1);
      g.scale(1, 0.3);
      shadow(g, 0, 0, TOASTER_W * 0.56, 0.36);
      g.restore();
      // 토스터 (빵 위에 겹쳐 그려서 슬롯에서 나오는 것처럼)
      const slotY = TOASTER_Y - TOASTER_H + 24; // 슬롯 앞 가장자리(그림 y 76/384)
      g.save();
      if (pic('toast/toaster')) { // 토스터 전체 → 빵 → 슬롯 앞 가장자리 아래쪽 토스터만 다시: 빵이 뒤가 아니라 슬롯 "안에서" 나온다
        fit(g, 'toast/toaster', TX, TOASTER_Y, TOASTER_W, tOpts);
        if (!caught) drawBread();
        g.beginPath();
        g.rect(TX - TOASTER_W, slotY, TOASTER_W * 2, TOASTER_H);
        g.clip();
      }
      if (!fit(g, 'toast/toaster', TX, TOASTER_Y, TOASTER_W, tOpts)) {
        const COUNTER = TOASTER_Y; // (도형 대체 그림)
        box(g, TX - 98, COUNTER - 112, 196, 104, 32, '#dfe4ec');
        box(g, TX - 88, COUNTER - 100, 176, 26, 13, '#c3cad6', 0);
        box(g, TX - 60, COUNTER - 120, 120, 18, 9, INK, 0);
        box(g, TX + 96, COUNTER - 80, 24, 22, 8, PAL.red);
        circle(g, TX - 56, COUNTER - 34, 8, PAL.orange, 3);
        circle(g, TX - 30, COUNTER - 34, 8, '#fffbe8', 3);
      }
      g.restore();
      if (popped) dustPuff(g, TX, TOASTER_Y - TOASTER_H + 18, t - popAt, { n: 4, spread: 44, rise: 18, size: 3, dur: 300 }); // 슬롯에서 김이 폭
      if (land >= 0) dustPuff(g, ME_X, COUNTER, land, { n: 4, spread: 30, size: 3 });
      if (joy.land >= 0) dustPuff(g, ME_X, COUNTER, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });

      bean(g, ME_X, COUNTER - hop, ME_S, meOpts);

      if (caught) {
        drawBread();
        gripPaw(g, ME_X, COUNTER - hop, ME_S, meOpts); // 몸 → 빵 → 쥔 앞발(빵 가장자리 위로)
        // 팡·반짝은 빵 위쪽 바깥(토스터 쪽 모서리)에만 — 쥔 자리와 얼굴을 덮지 않는다
        const top = by - BREAD_W;
        if (d < 360) burstLabel(g, '', bx - BREAD_W / 2 + 8, top - 12, { r: 16, pop: d, fill: PAL.yellow, spikes: 10 });
        if (d >= 360) sparkles(g, bx - 16, top - 22, d - 360, { n: 3, r: 24 }); // 팡이 걷힌 뒤에(겹치면 지저분하다)
      }
    };
    return game;
  },
};
