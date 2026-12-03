import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, box, burst, circle, clouds, drawPic, ellipse, ground, label, line, pixelLayer, pxDisc, pxIcon, pxMap, pxOval, scene, sky, burstLabel, HELD_POSES, dustPuff, joyHop, hop as hopArc, wobble, span, easeOut } from './art.js';

// 양쪽 콩이 줄을 돌린다. 줄이 발밑에 올 때 공중에 떠 있도록 탭해서 점프. 3번 연속 넘으면 성공.
// 한 바퀴마다 조금씩 빨라진다. 너무 일찍/늦게 뛰면 걸린다. 점수 = 평균 타이밍 오차(작을수록 좋음).
const GROUND = 520;
const HY = 474; // 줄 잡은 손 높이
// 돌리는 두 친구 (화면 끝에 잘리지 않게 안쪽으로). 줄 끝 = 그 손(handOf) 위치.
const TURN_L = 46;
const TURN_R = 314;
const LX = TURN_L + 36 * 1.05;
const RX = TURN_R - 36 * 1.05;
const DROP_L = TURN_L + 34; // 걸렸을 때 놓친 줄 손잡이가 떨어진 자리(돌리는 친구 발치 앞)
const DROP_R = TURN_R - 34;
const NEED = 3;

// 줄넘기 손잡이(6×14칸): 마디진 손잡이 + 밝은 줄·그늘
const HANDLE = ['.kkkk.', 'kHaaSk', 'kHaaSk', 'kkkkkk', 'kHaaSk', 'kHaaSk', 'kHaaSk', 'kkkkkk', 'kHaaSk', 'kHaaSk', 'kHaaSk', 'kkkkkk', 'kHaaSk', '.kkkk.'];

export default {
  id: 'jumprope',
  name: '줄넘기',
  verb: '넘어라!',
  hint: '줄이 발밑에 올 때 탭해서 점프',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4500,
  assets: ['bg'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `평균 오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const p0 = (950 + rng() * 250) / speed;
    const bottoms = [(1300 + rng() * 300) / speed];
    for (let k = 1; k < NEED; k++) bottoms.push(bottoms[k - 1] + p0 * (1 - 0.08 * k));
    const lastP = bottoms[NEED - 1] - bottoms[NEED - 2];
    const J = 440 / speed; // 체공 시간
    const recover = 80 / speed;
    // 넘는 판정: 줄이 발밑에 올 때 뛴 지 CLR_LO~CLR_HI. 폰은 화면·터치가 늦으니(보통 50~150ms) 늦게 뛴 쪽(=dt 작음)을 더 봐준다.
    const CLR_LO = Math.max(0.02 * J, 0.15 * J - 40);
    const CLR_HI = 0.85 * J;

    let jumpAt = null; // 지금(또는 마지막) 점프 시작
    let checked = 0;
    const clears = []; // { t, err }
    let doneAt = null;
    let tripped = false;
    const game = makeGame();

    // 첫 판정 전에는 줄이 머리 위에서 기다렸다가 반 바퀴만 내려온다 — 발밑을 지나는 것은 판정이 있는 3번뿐.
    // (예전엔 처음부터 돌고 있어서, 시작하자마자 판정 없는 줄이 발밑을 한 번 지나갔다 → 바로 뛰어야 하는 것처럼 보였다)
    const theta = (t) => {
      if (t < bottoms[0]) return -Math.PI * Math.min(1, (bottoms[0] - t) / (p0 / 2));
      for (let k = 0; k < NEED - 1; k++) {
        if (t < bottoms[k + 1]) return 2 * Math.PI * (k + (t - bottoms[k]) / (bottoms[k + 1] - bottoms[k]));
      }
      return 2 * Math.PI * (NEED - 1 + (t - bottoms[NEED - 1]) / lastP);
    };
    const airborne = (t) => jumpAt !== null && t - jumpAt < J;
    const height = (t) => {
      if (jumpAt === null) return 0;
      const u = (t - jumpAt) / J;
      return u > 0 && u < 1 ? 4 * u * (1 - u) * 84 : 0;
    };

    game.press = (t) => {
      if (game.done) return;
      if (jumpAt !== null && t - jumpAt < J + recover) return; // 공중이거나 막 착지
      jumpAt = t;
      fx.sfx('jump');
    };
    game.update = (t) => {
      if (game.done) return;
      while (checked < NEED && t >= bottoms[checked]) {
        const T = bottoms[checked];
        const dt = jumpAt === null ? -1 : T - jumpAt;
        if (dt >= CLR_LO && dt <= CLR_HI) {
          clears.push({ t: T, err: Math.abs(dt - J / 2) });
          checked++;
          fx.sfx('blip');
          if (checked === NEED) {
            doneAt = t;
            const avg = clears.reduce((s, c) => s + c.err, 0) / NEED;
            fx.confetti(180, 300, 22);
            game.finish(true, -avg, avg < 40 ? '리듬 천재!' : '3연속!');
          }
        } else {
          doneAt = t;
          tripped = true;
          fx.sfx('hit');
          fx.shake(8, 220);
          fx.burst(180, GROUND - 10, PAL.white, 14);
          game.finish(false, 0, dt > CLR_HI ? '너무 일찍 뛰었다!' : '걸렸다!');
          return;
        }
      }
    };
    // 줄 리듬을 눈으로 보고 맞춰 뛴다: 매 바퀴 "줄이 발밑에 오는 순간 - 체공 절반"을 노리되 사람 오차를 섞는다.
    game.bot = ({ gauss }) => {
      const lag = phoneLag(gauss);
      const presses = bottoms.map((T) => T - J / 2 + lag + gauss(0, 60));
      return (t) => presses.some((p) => t >= p && t < p + 50);
    };

    // L·R = 돌리는 두 친구의 쥔 앞발(handOf). 줄 손잡이는 그 주먹 안에서 작게 돌고, 줄 호의 밑점(mid)은 예전처럼 HY 기준.
    function rope(g, th, front, L = { x: LX, y: HY }, R = { x: RX, y: HY }) {
      const c = Math.cos(th);
      const off = c >= 0 ? 52 * c : 180 * c;
      const mid = HY + off;
      const lx = L.x + Math.cos(th) * 3;
      const rx = R.x + Math.cos(th) * 3;
      const lly = L.y + Math.sin(th) * 4;
      const rly = R.y + Math.sin(th) * 4;
      const ly = (lly + rly) / 2;
      // 줄의 호는 판정(발밑 통과 순간)과 정확히 맞아야 해서 곡선 그대로 도트 층(2px 계단)으로 굽는다
      pixelLayer(g, (p) => {
        p.beginPath();
        p.moveTo(lx, lly);
        p.quadraticCurveTo(180, 2 * mid - ly, rx, rly);
        p.lineCap = 'round';
        p.lineWidth = front ? 9 : 7;
        p.strokeStyle = INK;
        p.stroke();
        p.lineWidth = front ? 4 : 3;
        p.strokeStyle = front ? PAL.pink : '#c76a86';
        p.stroke();
      }, { box: { x: lx - 10, y: Math.min(ly, mid) - 16, w: rx - lx + 20, h: Math.abs(mid - ly) + 32 } });
      // 손잡이: 도트 막대(쥔 손 안)
      pxMap(g, HANDLE, { k: INK, a: '#8ed9a6', H: '#c9f2d5', S: '#5fb882' }, lx - 6, lly - 14);
      pxMap(g, HANDLE, { k: INK, a: '#b8a2ea', H: '#ddd1f8', S: '#8f78cc' }, rx - 6, rly - 14);
    }

    game.draw = (g, t) => {
      // 도트 배경(놀이터: 나무 두 그루 + 가운데 모래 자리). 없으면 도형 배경.
      if (!drawPic(g, 'jumprope/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
      sky(g, '#9fdcff', '#fff6dc');
      clouds(g, t, 120);
      // 나무
      for (const [x, s] of [[30, 1], [334, 0.85]]) {
        box(g, x - 8 * s, 300, 16 * s, 130, 4, PAL.woodDark, 4);
        circle(g, x, 280, 46 * s, PAL.grassDark, 4);
        circle(g, x - 22 * s, 300, 30 * s, PAL.grassDark, 4);
      }
      ground(g, GROUND, PAL.grass, PAL.grassDark);
      ellipse(g, 180, 574, 160, 26, '#e5c48a', 4);
      }

      const cur = doneAt ?? t;
      const won = game.done && !tripped;
      const th = won ? theta(t) : theta(cur);
      const sinT = Math.sin(th);
      const front = sinT < 0; // 위에서 발밑으로 내려오는 반바퀴는 앞쪽

      // 판정(높이·박자)은 그대로 두고 그리는 y만 장면 자료(scene.json 의 ground)만큼 옮긴다 → 셋 다 그림의 모래 자리 위에 선다
      const sdy = scene.dy('ground');
      g.save();
      g.translate(0, sdy);

      // 돌리는 두 콩
      // 돌리는 동안은 서로 마주 본 옆모습 grab — 앞으로 뻗은 손이 줄 끝(LX/RX, HY)을 쥔다. 걸리면 앞모습 깜짝.
      const turnPose = tripped ? undefined : won ? 'grabHappy' : 'grab'; // 다 넘으면 줄을 쥔 채 웃는다
      // 줄을 돌리는 몸짓(그리기 전용, 팔은 짧은 그대로): 줄이 도는 대로 몸이 앞뒤로 기울고 들썩인다 → 손잡이가 주먹째 원을 그린다. 걸리면 둘 다 깜짝 폴짝.
      const td = tripped ? t - doneAt : -1;
      const startle = tripped ? hopArc(td, 240, 10) : 0;
      const sway = tripped ? 0 : 0.05 * Math.cos(th);
      const pump = tripped ? wobble(td - 240, 220, 0.1) : 0.03 * sinT;
      const TY = GROUND - startle;
      const optL = { color: PAL.green, mood: tripped ? 'surprised' : 'happy', look: 1, pose: turnPose, lean: sway, squash: pump };
      const optR = { color: PAL.purple, mood: tripped ? 'surprised' : 'happy', flip: true, look: 1, pose: turnPose, lean: sway, squash: pump };
      bean(g, TURN_L, TY, 1.05, optL);
      bean(g, TURN_R, TY, 1.05, optR);
      const handL = handOf(TURN_L, TY, 1.05, optL);
      const handR = handOf(TURN_R, TY, 1.05, optR);
      // 줄 손잡이 위에 쥔 앞발을 덮는다(몸 → 줄·손잡이 → 앞발)
      const turnerPaws = () => {
        gripPaw(g, TURN_L, TY, 1.05, optL);
        gripPaw(g, TURN_R, TY, 1.05, optR);
      };
      if (!front && !tripped) {
        rope(g, th, false, handL, handR);
        turnerPaws();
      }

      // 나
      if (tripped) {
        // 걸리는 흐름: 줄에 발이 걸려 통 튀며 옆으로 넘어가(260ms) 털썩 출렁 + 먼지 → 별이 돈다
        const e = easeOut(span(td, 0, 260));
        const h0 = height(doneAt) * (1 - e);
        g.save();
        g.translate(180, GROUND - 8 * e - h0 - hopArc(td, 260, 18));
        g.rotate(-1.4 * e);
        bean(g, 0, 36 * e, 1.15, { color: PAL.me, mood: 'ouch', squash: wobble(td - 260, 260, 0.14) });
        g.restore();
        dustPuff(g, 180, GROUND, td - 260, { n: 5, spread: 44 });
        // 발에 엉킨 줄
        pixelLayer(g, (p) => {
          p.beginPath();
          // 걸리는 순간 돌리던 둘은 깜짝 놀라 줄을 놓쳤다 — 줄 끝(손잡이)은 그 발치 바닥에, 가운데는 내 발에 엉킴
          p.moveTo(DROP_L, GROUND - 4);
          p.quadraticCurveTo(120, GROUND + 6, 150, GROUND - 6);
          p.quadraticCurveTo(170, GROUND - 26, 190, GROUND - 4);
          p.quadraticCurveTo(240, GROUND + 6, DROP_R, GROUND - 4);
          p.lineWidth = 9;
          p.strokeStyle = INK;
          p.stroke();
          p.lineWidth = 4;
          p.strokeStyle = PAL.pink;
          p.stroke();
          // 놓친 손잡이
          box(p, DROP_L - 12, GROUND - 8, 14, 8, 3, PAL.wood, 2);
          box(p, DROP_R - 2, GROUND - 8, 14, 8, 3, PAL.wood, 2);
        }, { cache: 'jumprope-tangle', box: { x: DROP_L - 20, y: GROUND - 40, w: DROP_R - DROP_L + 40, h: 70 } });
        const since = t - doneAt;
        for (let i = 0; i < 3 && td >= 260; i++) {
          const a = since / 180 + (i * Math.PI * 2) / 3;
          pxIcon(g, 'star', 150 + Math.cos(a) * 30, GROUND - 70 + Math.sin(a) * 8, 2);
        }
        label(g, '걸렸다!', 180, 220 - sdy, 48, PAL.white);
      } else {
        // 뛰는 흐름(그리기 전용): 도약(길게 늘어남·발밑 먼지) → 꼭짓점 → 착지(납작 출렁·먼지). 3연속이면 마지막 점프를 끝까지 내려온 뒤 만세로 폴짝폴짝.
        const tj = won ? t : cur;
        const jd = jumpAt !== null ? tj - jumpAt : -1;
        const u = jd >= 0 && jd < J ? jd / J : -1;
        const landD = jd >= J ? jd - J : -1;
        const joy = joyHop(won && landD >= 0 ? landD - 80 : -1, 24);
        const h = height(tj) + joy.up;
        const sq = (u >= 0 ? -0.12 * (1 - span(u, 0, 0.25)) - 0.05 * span(u, 0.8, 1) : landD >= 0 ? wobble(landD, 240, 0.16) : 0) + joy.squash;
        // 공중에선 두 팔 번쩍(reach), 3연속 넘으면 만세(cheer)
        const pose = won && u < 0 ? 'cheer' : h > 6 ? 'reach' : undefined;
        if (jd >= 0) dustPuff(g, 180, GROUND, jd, { n: 3, spread: 22, size: 3 });
        if (landD >= 0) dustPuff(g, 180, GROUND, landD, { n: 4, spread: 30 });
        if (joy.land >= 0) dustPuff(g, 180, GROUND, joy.land, { n: 2, spread: 18, size: 2, dur: 160 });
        bean(g, 180, GROUND - h, 1.15, { color: PAL.me, mood: won ? 'happy' : 'focus', squash: sq, pose });
        if (h > 0) {
          g.globalAlpha = 0.35;
          pxOval(g, 180, GROUND + 2, 30 - h * 0.15, 7, INK, { ink: null });
          g.globalAlpha = 1;
        }
        if (front) {
          rope(g, th, true, handL, handR);
          turnerPaws();
        }
        if (won) {
          burstLabel(g, '3연속!', 180, 220 - sdy, { size: 36, minSize: 24, spikes: 12, minR: 76, maxR: 100 });
        }
      }

      // 줄이 발밑을 지날 때 "휙" 먼지
      const k = Math.floor(th / (2 * Math.PI) + 0.5);
      const near = th - k * 2 * Math.PI;
      if (!tripped && Math.abs(near) < 0.35) {
        g.globalAlpha = 1 - Math.abs(near) / 0.35;
        pxOval(g, 120, GROUND + 6, 16, 5, PAL.white, { ink: null });
        pxOval(g, 240, GROUND + 6, 16, 5, PAL.white, { ink: null });
        g.globalAlpha = 1;
      }
      g.restore();

      // 성공 판정 팝업
      for (const c of clears) {
        const u = (t - c.t) / 400;
        if (u >= 0 && u < 1 && !won) label(g, c.err < 50 ? '완벽!' : '좋아!', 250, 360 - u * 40, 28, PAL.yellow);
      }

      // 카운터
      for (let i = 0; i < NEED; i++) {
        const x = 180 + (i - 1) * 56;
        const ok = i < clears.length;
        pxDisc(g, x, 120, 22, ok ? PAL.yellow : '#fff6e3');
        if (ok) pxIcon(g, 'star', x, 120, 3);
        else label(g, String(i + 1), x, 121, 22, PAL.white);
      }
    };
    return game;
  },
};
