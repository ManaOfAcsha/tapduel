import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, drawPic, ellipse, label, line, pic, poly, star, pixelLayer, pxDisc, pxIcon, pxMap, pxSign } from './art.js';

// 놀이 매트 위 둥근 철길을 장난감 기차가 일정한 속도로 돈다. 오른쪽은 긴 터널이라 들어가면 안 보인다.
// 터널 위 "역" 표지(종 그림) 밑에 기차 머리가 닿는 순간 탭해서 종을 친다 — 안 보이는 동안 머릿속으로 계속 달리기.
// 판정 폭은 가려진 시간에 비례(±12%, 최소 70ms) — 오래 가려질수록 넉넉하게. 터널에 들어가기 전 탭 = 반칙.
// 속도는 일정(가속 없음). 기차 속도·터널 속 역 위치·출발 지점은 판마다 다르다.
const CX = 168;
const CY = 330;
const R = 130;
const SQ = 0.56; // 비스듬히 내려다본 납작함
const ENTRY = -70; // 터널 입구 각도(도, 화면 기준 시계 방향)
const EXIT = 50; // 터널 출구
const BAND = 50; // 터널 굵기
const FLOOR = 600;
const ME_X = 292;
const ME_S = 1.3;
const CAR_GAP = 15; // 칸 사이 (도)
const NCARS = 3;

const rad = (d) => (d * Math.PI) / 180;
const pos = (deg) => ({ x: CX + R * Math.cos(rad(deg)), y: CY + R * SQ * Math.sin(rad(deg)) });
const heading = (deg) => Math.atan2(R * SQ * Math.cos(rad(deg)), -R * Math.sin(rad(deg)));

function fit(g, key, x, y, w, opts) {
  const img = pic(key);
  return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
}

function arcPath(g, d0, d1) {
  g.beginPath();
  g.ellipse(CX, CY, R, R * SQ, 0, rad(d0), rad(d1));
}

// 화물칸 지붕 대신 속이 보이는 짐칸: 테두리 + 짐 알갱이(밋밋한 색 네모가 장난감 기차로 보이게)
const CARGO = [
  'kkkkkkkkkk',
  'kdhddhdddk',
  'kddhdddhdk',
  'kdhddhdddk',
  'kddddhddhk',
  'kkkkkkkkkk',
];
const CARGO_BLUE = { k: INK, d: '#2f6fb0', h: '#a8d4f5' };
const CARGO_YELLOW = { k: INK, d: '#8a5428', h: '#e8b06a' };

export default {
  id: 'tunnel',
  name: '터널 속 기차',
  verb: '띵!',
  hint: '안 보이는 기차가 역에 닿을 때 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4800,
  assets: ['bg', 'bell'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const w = (105 + rng() * 30) * speed; // 도/초 (일정)
    const occArc = 45 + rng() * 55; // 입구 → 역 (출구 앞에서 끝난다)
    const visArc = 165 + rng() * 40; // 출발 → 입구 (보이는 구간 — 꼬리 칸까지 터널 밖에서 출발)
    const STATION = ENTRY + occArc;
    const START = ENTRY - visArc;
    const noseAt = (t) => START + (w * t) / 1000;
    const Te = (visArc / w) * 1000; // 머리가 터널에 들어가는 시각
    const Ta = ((visArc + occArc) / w) * 1000; // 역 도착
    const occT = Ta - Te;
    const HALF = Math.max(70, 0.12 * occT);
    const LATE = Ta + HALF;

    let pressAt = null;
    let err = 0;
    let foul = false;
    let oppErr = null;
    let entered = false;
    let chug = -1;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      pressAt = t;
      fx.sfx('ding');
      if (t < Te) {
        foul = true;
        fx.shake(5, 200);
        return game.finish(false, 0, '터널에 들어간 뒤에!');
      }
      err = t - Ta;
      sendLive?.({ err: Math.round(err) });
      if (Math.abs(err) <= HALF) {
        const p = pos(STATION);
        fx.burst(p.x, p.y - 30, PAL.yellow, 16);
        game.finish(true, -Math.round(Math.abs(err)), Math.abs(err) < HALF / 3 ? '딱 맞춰 띵!' : '띵! 도착!');
      } else {
        fx.shake(4, 200);
        game.finish(false, 0, err < 0 ? '아직 안 왔어!' : '벌써 지나갔어!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      if (!entered && t >= Te) { entered = true; fx.sfx('whoosh'); }
      const c = Math.floor(t / (260 / speed));
      if (c !== chug && t < Te) { chug = c; fx.sfx('tick'); }
      if (t > LATE) {
        err = t - Ta;
        game.finish(false, 0, '벌써 지나갔어!');
      }
    };

    game.bot = ({ gauss }) => {
      // 사람처럼: 가려진 시간이 길수록 어림이 흐려진다(베버 법칙), 살짝 이르게 치는 버릇.
      const at = Ta + gauss(-10, 0.08 * occT + 32);
      return (t) => t >= at && t < at + 60;
    };

    game.onLive = (data) => { if (typeof data?.err === 'number') oppErr = data.err; };

    function car(g, deg, i, alpha = 1) {
      const p = pos(deg);
      g.save();
      g.globalAlpha = alpha;
      g.translate(p.x, p.y);
      g.rotate(heading(deg));
      if (i === 0) {
        box(g, -16, -11, 32, 22, 6, PAL.red, 3);
        box(g, -14, -8, 12, 16, 3, PAL.dark, 0);
        circle(g, 9, 0, 5, PAL.yellow, 2);
        pxMap(g, ['kk', 'ss', 'ss', 'ss', 'ss', 'kk'], { k: INK, s: '#c93a40' }, 0, -6); // 보일러 띠
      } else {
        box(g, -14, -10, 28, 20, 5, i % 2 ? PAL.blue : PAL.yellow, 3);
        pxMap(g, CARGO, i % 2 ? CARGO_BLUE : CARGO_YELLOW, -10, -6); // 짐칸(위에서 본 화물)
      }
      g.restore();
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'tunnel/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#8fd17a';
        g.fillRect(0, 0, 360, 640);
        g.fillStyle = PAL.wood;
        g.fillRect(0, 560, 360, 80);
      }
      // 역 표지 자리: 터널 위, 기차 머리가 닿을 곳
      const st = pos(STATION);
      const outX = Math.cos(rad(STATION));
      const outY = Math.sin(rad(STATION)) * SQ;
      const sx = st.x + outX * 44;
      const sy = st.y + outY * 44 - 6;
      const nose = noseAt(t);
      // 철길·기차·터널·역 막대 = 정확해야 하는 판 모양 → 도트 층 하나로(2px 격자 계단)
      pixelLayer(g, (g) => {
      // 철길
      g.save();
      g.beginPath();
      g.ellipse(CX, CY, R, R * SQ, 0, 0, Math.PI * 2);
      g.lineWidth = 30;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 24;
      g.strokeStyle = '#c9905a';
      g.stroke();
      g.setLineDash?.([4, 10]);
      g.lineWidth = 22;
      g.strokeStyle = PAL.woodDark;
      g.stroke();
      g.setLineDash?.([]);
      g.lineWidth = 3;
      g.strokeStyle = PAL.stoneDark;
      g.beginPath();
      g.ellipse(CX, CY, R - 7, (R - 7) * SQ, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.ellipse(CX, CY, R + 7, (R + 7) * SQ, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();

      for (let i = NCARS - 1; i >= 0; i--) car(g, nose - i * CAR_GAP, i);

      // 터널 (기차를 덮는다)
      g.save();
      arcPath(g, ENTRY, EXIT);
      g.lineCap = 'butt';
      g.lineWidth = BAND + 8;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = BAND;
      g.strokeStyle = '#7fc06a';
      g.stroke();
      arcPath(g, ENTRY + 4, EXIT - 4);
      g.lineWidth = BAND * 0.45;
      g.strokeStyle = '#9fd884';
      g.stroke();
      g.restore();
      for (const d of [ENTRY, EXIT]) {
        const p = pos(d);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(heading(d) + Math.PI / 2);
        box(g, -BAND / 2 - 4, -7, BAND + 8, 14, 5, PAL.stone, 4);
        g.restore();
      }
      // 터널 위 꽃·풀 장식 (t 기반)
      for (let d = ENTRY + 22; d < EXIT - 10; d += 34) {
        const p = pos(d);
        circle(g, p.x + 6, p.y - 8, 4, d % 2 ? PAL.pink : PAL.white, 2);
      }

      // 역 표지: 터널 위, 기차 머리가 닿을 곳
      g.save();
      g.translate(st.x, st.y);
      g.rotate(heading(STATION) + Math.PI / 2);
      line(g, -BAND / 2, 0, BAND / 2, 0, 8, INK);
      line(g, -BAND / 2 + 2, 0, BAND / 2 - 2, 0, 4, PAL.white);
      g.restore();
      line(g, st.x, st.y, sx, sy, 6, INK);
      line(g, st.x, st.y, sx, sy, 3, PAL.yellow);
      }, { box: { x: 0, y: 170, w: 360, h: 330 } });
      pxDisc(g, st.x, st.y, 7, PAL.red);
      // 팻말이 화면 밖으로 잘리지 않게 놀이판 안으로 붙인다(막대는 그대로 역을 가리킴)
      pxSign(g, Math.max(4, Math.min(356 - 48, sx - 24)), sy - 18, 48, 32, '역', { kind: 'cream', size: 18, color: PAL.red });

      // 끝나면: 누른 순간 진짜 기차 위치를 터널 너머로 비춰 보여 준다
      const showGhost = game.done && !foul;
      if (showGhost) {
        const tg = pressAt ?? LATE;
        const gn = noseAt(tg);
        const gp = pos(gn);
        // 비친 기차(반투명)는 도트 층 alpha 로
        pixelLayer(g, (g) => {
          for (let i = NCARS - 1; i >= 0; i--) car(g, gn - i * CAR_GAP, i);
        }, { box: { x: 0, y: 170, w: 360, h: 330 }, alpha: 0.6 });
        pixelLayer(g, (g) => {
          g.lineWidth = 4;
          g.strokeStyle = game.result.success ? PAL.green : PAL.red;
          g.setLineDash?.([6, 5]);
          g.beginPath();
          g.arc(gp.x, gp.y, 24, 0, Math.PI * 2);
          g.stroke();
        }, { box: { x: gp.x - 32, y: gp.y - 32, w: 64, h: 64 } });
      }

      // 나: 오른쪽 아래, 손종을 든다 → 탭하면 흔든다
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : foul ? 'ouch' : 'sad';
      else if (t >= Te) mood = 'focus';
      // 종을 쥔 동안은 옆모습 grab(뻗은 앞발이 종 손잡이를 쥔다). 결과 땐 앞모습 표정 + 종은 발치에 내려 둔다
      const holding = !game.done;
      const meOpts = { color: PAL.me, mood, flip: true, look: -1, pose: holding ? 'grab' : undefined };
      bean(g, ME_X, FLOOR, ME_S, meOpts);
      const h = holding ? handOf(ME_X, FLOOR, ME_S, meOpts) : { x: ME_X - 44, y: FLOOR - 8 };
      const ring = pressAt !== null ? Math.max(0, 1 - (t - pressAt) / 400) : 0;
      const swing = ring * Math.sin((t - (pressAt ?? 0)) / 40) * 0.6 - 0.25;
      if (!fit(g, 'tunnel/bell', h.x - 4, h.y + 8, 46, { anchor: 'bottom', rot: swing })) {
        g.save();
        g.translate(h.x, h.y);
        g.rotate(swing);
        line(g, 0, 8, 0, -8, 7, PAL.woodDark);
        poly(g, [[-16, -6], [16, -6], [10, -32], [-10, -32]], PAL.yellow, 3);
        circle(g, 0, -4, 4, PAL.orange, 2);
        g.restore();
      }
      if (holding) gripPaw(g, ME_X, FLOOR, ME_S, meOpts); // 몸 → 종 → 쥔 앞발
      if (ring > 0) pixelLayer(g, (g) => burst(g, h.x - 18, h.y - 44, 14 + ring * 10, PAL.yellow), { box: { x: h.x - 50, y: h.y - 78, w: 64, h: 68 } });

      if (!game.done) {
        const head = t < Te ? '기차 속도를 봐!' : '역에 닿으면 띵!';
        label(g, head, 180, 150, 24, PAL.white);
      } else if (foul) {
        label(g, '반칙!', 180, 150, 40, PAL.red);
      } else {
        const ms = Math.round(err);
        label(g, `${ms > 0 ? '+' : ''}${ms}ms`, 180, 150, 30, game.result.success ? PAL.green : PAL.red);
        if (game.result.success) pxIcon(g, 'star', sx + 22, sy - 30, 2);
      }
      if (oppErr !== null && !game.done) label(g, '상대 띵!', 70, 92, 15, PAL.opp);
    };
    return game;
  },
};
