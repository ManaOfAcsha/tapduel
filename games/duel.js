import { makeGame } from './util.js';
import { INK, PAL, bean, box, drawPic, ellipse, ground, gripPaw, handOf, label, pxMap, pxOval, sceneInfo, sky, burstLabel, dustPuff, joyHop, wobble, span, easeIn } from './art.js';

// 마주 선 두 사람. 발은 모래 바닥(배경)의 이 높이.
const FEET = 540;
const S = 1.35;
// 앞모습 자세(놀람·어질·만세)는 옆모습보다 넓다(반폭 ~75px) — 화면 끝에서 잘리지 않을 만큼 안쪽에 세운다.
const ME_X = 74;
const OPP_X = 286;

// 손에 쥔 장난감 물총(손으로 찍은 도트 30×19칸 — art/raw/duel/watergun.py, 나 = 복숭아색 / 상대 = 하늘색).
// 캐릭터 그림과 같은 칸 크기로 그린다: 그림 1px = K 화면 px (bean 의 자세 그림 배율 108·S/180), 한 칸(2px) ≈ 1.6px.
// 돌리지 않는다(작은 도트 그림은 돌리면 칸이 깨진다) — 늘 상대를 겨누고, 쏘면 뒤로 살짝 밀린다.
// (x, y) = 쥔 점(손잡이 가운데). 그 위로 몸통이 얹히고 앞발(gripPaw)이 손잡이를 덮는다. flip 이면 왼쪽을 본다. 총구 끝 좌표를 돌려준다.
const K = (108 * S) / 180;
const GUN = { w: 60, h: 38, grip: [12, 31], muzzle: [60, 19] }; // 그림 px (watergun.py 의 GRIP·MUZZLE × 2)
function waterGun(g, key, x, y, flip) {
  const d = flip ? -1 : 1;
  const cx = x + d * (GUN.w / 2 - GUN.grip[0]) * K;
  const cy = y + (GUN.h / 2 - GUN.grip[1]) * K;
  if (!drawPic(g, `duel/${key}`, cx, cy, GUN.w * K, GUN.h * K, { flip })) {
    g.fillStyle = INK;
    g.fillRect(Math.min(x, x + d * 36), y - 10, 36, 6);
    g.fillRect(x - 3, y - 6, 6, 12);
  }
  return { x: x + d * (GUN.muzzle[0] - GUN.grip[0]) * K, y: y + (GUN.muzzle[1] - GUN.grip[1]) * K };
}

// ---- 물 (전부 U px 칸 도트: 진갈색 1칸 외곽선 + 하늘색 + 흰 반짝) ----
const U = 1.5;
const WATER = { k: INK, c: '#6fd3ff', w: '#ffffff', d: '#3fa9e6' };
const DROP = [
  ['..kkkk..', '.kwwcck.', 'kwwcccck', 'kwccccck', 'kcccccck', 'kcccccdk', '.kccddk.', '..kkkk..'], // 큰 방울(12px)
  ['..kk..', '.kwck.', 'kwccck', 'kcccdk', '.kcdk.', '..kk..'], // 중간(9px)
  ['.kk.', 'kwck', 'kcdk', '.kk.'], // 작은(6px)
];
function drop(g, x, y, size = 1) {
  const m = DROP[size];
  pxMap(g, m, WATER, x - (m[0].length * U) / 2, y - (m.length * U) / 2, U);
}
const FLY = 170; // 물줄기가 상대 얼굴에 닿기까지 ms
// 물줄기: 총구(from) → 상대 얼굴(to)로 방울 6개가 줄지어 살짝 휘어 날아간다 (age = 쏜 뒤 ms)
function stream(g, from, to, age) {
  for (let i = 0; i < 6; i++) {
    const u = (age - i * 26) / FLY;
    if (u < 0 || u > 1) continue;
    drop(g, from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u - 4 * u * (1 - u) * 14, i < 2 ? 0 : i < 5 ? 1 : 2);
  }
}
// 맞은 자리에서 방울이 왕관처럼 튄다 (age = 맞은 뒤 ms, d = 물이 날아온 방향 ±1 — 쏜 쪽으로 더 많이 튄다)
const CROWN = [[-0.2, 0], [-0.75, 1], [-1.3, 0], [-1.9, 1], [-2.5, 2], [0.35, 2]];
function crown(g, x, y, d, age) {
  if (age < 0 || age > 340) return;
  const k = age / 340;
  CROWN.forEach(([a, size], i) => {
    const r = 9 + 30 * k * (0.75 + (i % 3) * 0.15);
    drop(g, x - d * Math.cos(a) * r * 0.9, y + Math.sin(a) * r + 30 * k * k, k > 0.7 ? Math.min(2, size + 1) : size);
  });
}
// 힘없이 쪼르륵: 총구에서 방울 몇 개가 reach 만큼 나가다 바닥(floor)에 떨어진다 — 반칙, 또는 이미 진 뒤에 쏜 물
function dribble(g, from, d, floor, age, reach) {
  for (let i = 0; i < 3; i++) {
    const u = (age - i * 70) / 260;
    if (u < 0 || u > 1) continue;
    drop(g, from.x + d * reach * u, from.y + (floor - from.y) * u * u, i === 0 ? 1 : 2);
  }
}
// 바닥에 고인 물 (k = 0..1 퍼진 정도)
function puddle(g, x, y, k, rx = 30) {
  if (k <= 0) return;
  const r = Math.max(4, rx * Math.min(1, k));
  pxOval(g, x, y, r, 6, WATER.c, { u: U });
  g.fillStyle = WATER.w;
  g.fillRect(Math.round((x - r * 0.5) / U) * U, Math.round((y - 1.5) / U) * U, Math.max(U, Math.round((r * 0.35) / U) * U), U);
}
// 흠뻑: 머리에서 물방울이 똑똑 흘러내린다 (age = 맞은 뒤 ms). 머리 폭 안의 세 줄기가 엇갈려 반복.
const DRIPS = [[-30, -84, 0], [2, -120, 260], [29, -90, 520]];
function drips(g, x, feet, age) {
  for (const [dx, dy, lag] of DRIPS) {
    const a = age - lag;
    if (a < 0) continue;
    const u = (a % 780) / 780;
    if (u < 0.75) drop(g, x + dx, feet + dy + 22 * u * u, u < 0.15 ? 2 : 1);
  }
}

// 신호(!)가 뜨면 먼저 탭. 신호 전에 누르면 반칙.
// 반응 시간은 각자 폰에서 재므로 인터넷 속도 차이로 불리해지지 않는다.
export default {
  id: 'duel',
  name: '결투',
  verb: '쏴라!',
  hint: '! 가 뜨면 탭 (먼저 누르면 반칙)',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'watergun', 'watergun2'],
  poses: ['grabHappy'],
  format: (score) => `반응 ${Math.round(-score)}ms`,
  create({ rng, speed, sendLive, fx }) {
    const signalAt = (1000 + rng() * 2000) / speed;
    const limit = signalAt + 1500 / speed;
    let shotAt = null;
    let oppShot = null; // 상대 반응 시간(ms). 음수면 반칙.
    let signaled = false;
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      shotAt = t;
      const ms = Math.round(t - signalAt);
      sendLive?.({ shot: ms });
      fx.sfx('shoot');
      fx.shake(6, 150);
      if (ms < 0) return game.finish(false, 0, '반칙!');
      game.finish(true, -ms, `${ms}ms`);
    };
    game.update = (t) => {
      if (!signaled && t >= signalAt) {
        signaled = true;
        fx.sfx('ding');
      }
      if (t > limit) game.finish(false, 0, '늦었다!');
    };
    // 휴대폰 터치 기준 반응 320ms 안팎, 가끔(6%) 못 참고 먼저 쏜다.
    game.bot = ({ gauss, random }) => {
      const at = signalAt + (random() < 0.06 ? -Math.abs(gauss(150, 50)) : Math.max(180, gauss(320, 70)));
      return (t) => t >= at && t < at + 60;
    };
    game.onLive = (data) => {
      if (typeof data?.shot === 'number') oppShot = data.shot;
    };
    game.draw = (g, t) => {
      const foul = shotAt !== null && shotAt < signalAt;
      const signal = t >= signalAt && !foul;
      if (drawPic(g, 'duel/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        // 신호가 뜨면 화면 전체가 번쩍 (평평한 색 한 겹). 낮·노을은 노랗게 덮고,
        // 어두운 변형(밤 — 톤에 mul)은 노랑을 덮으면 남색과 섞여 올리브색이 되므로 창백한 달빛을 screen으로 밝힌다.
        if (signal) {
          g.save();
          if (sceneInfo().tone?.mul) {
            g.globalCompositeOperation = 'screen';
            g.fillStyle = 'rgba(200,215,255,0.32)';
          } else g.fillStyle = 'rgba(255,214,90,0.35)';
          g.fillRect(0, 0, 360, 640);
          g.restore();
        }
      } else {
        sky(g, signal ? '#ffb347' : '#ffcf8a', signal ? '#ffe9a8' : '#fff1d6');
        // 해
        ellipse(g, 180, 360, 90, 90, signal ? '#ffe066' : '#fff0b3', 0);
        // 선인장
        box(g, 36, 380, 22, 100, 11, PAL.green);
        box(g, 18, 410, 18, 40, 9, PAL.green);
        box(g, 316, 400, 20, 80, 10, PAL.green);
        ground(g, 470, PAL.sand, '#e6c486');
      }

      if (signal) {
        burstLabel(g, '!', 180, 250, { size: 96, minSize: 48, color: PAL.red, fill: PAL.white, spikes: 14, minR: 80, maxR: 104 });
      } else {
        label(g, foul ? '반칙!' : '기다려…', 180, 250, 34, PAL.white);
      }

      // 누가 먼저 쐈나(그림만 — 승패 판정은 점수로 따로 한다). 먼저 쏜 쪽의 물줄기가 FLY ms 뒤 상대 얼굴에 닿는다.
      const myMs = shotAt === null ? null : Math.round(shotAt - signalAt);
      const myOk = myMs !== null && myMs >= 0;
      const opOk = oppShot !== null && oppShot >= 0;
      const oppAt = oppShot === null ? null : signalAt + oppShot;
      const meFirst = myOk && (!opOk || myMs <= oppShot);
      const opFirst = opOk && (!myOk || oppShot <= myMs);
      const meHitAt = opFirst ? oppAt + FLY : null;
      const oppHitAt = meFirst ? shotAt + FLY : null;
      // 한 사람의 모습: wet 물벼락(놀람 + 물총 떨굼) · out 반칙·늦음(어질 + 떨굼) · win 이겨서 물총 번쩍 · aim 겨눔
      const stateOf = (at, ms, hitAt, first, late) => {
        if (hitAt !== null && t >= hitAt) return 'wet';
        if (late || (ms !== null && ms < 0 && t - at >= 380)) return 'out';
        if (first && t - at >= 460) return 'win';
        return 'aim';
      };
      const mine = stateOf(shotAt, myMs, meHitAt, meFirst, game.done && !game.result.success && shotAt === null);
      const theirs = stateOf(oppAt, oppShot, oppHitAt, opFirst, false);
      const optsOf = (st, color, flip) => ({ color, flip, look: 1, mood: st === 'wet' ? 'surprised' : st === 'out' ? 'ouch' : st === 'win' ? 'happy' : 'focus', pose: st === 'aim' ? 'grab' : st === 'win' ? 'grabHappy' : undefined });
      // 몸짓(그리기 전용): 겨누는 동안 숨 쉬듯 들썩 · 쏘는 순간 반동으로 젖혀지며 출렁 · 물벼락·반칙은 움찔 · 이기면 물총을 든 채 폴짝폴짝
      // since = 지금 모습이 된 뒤 흐른 시간
      const sinceOf = (st, at, hitAt) => (st === 'wet' ? t - hitAt : st === 'out' ? (at === null ? 400 : t - at - 380) : st === 'win' ? t - at - 460 : at === null ? -1 : t - at);
      const mySince = sinceOf(mine, shotAt, meHitAt);
      const opSince = sinceOf(theirs, oppAt, oppHitAt);
      const joyMe = joyHop(mine === 'win' ? mySince - 60 : -1, 12);
      const joyOp = joyHop(theirs === 'win' ? opSince - 60 : -1, 12);
      const bodyOf = (st, since, joy, ph) => ({
        squash: st === 'aim' ? (since < 0 ? (Math.floor((t + ph) / 420) % 2 ? 0.02 : 0) : wobble(since, 220, 0.1)) : st === 'win' ? joy.squash : wobble(since, 320, 0.16),
        lean: st === 'aim' && since >= 0 && since < 160 ? -0.09 * (1 - since / 160) : 0,
      });
      const meO = { ...optsOf(mine, PAL.me, false), ...bodyOf(mine, mySince, joyMe, 0) };
      const opO = { ...optsOf(theirs, PAL.opp, true), ...bodyOf(theirs, opSince, joyOp, 210) };
      // 쏘는 순간 반동으로 살짝 콩 뛴다(몸·쥔 점·앞발이 같이 움직이게 발 높이를 함께 올린다)
      const hop = (at) => (at === null || t < at ? 0 : Math.round(Math.max(0, 1 - Math.abs(t - at - 90) / 90) * 5));
      const myY = FEET - (mine === 'aim' ? hop(shotAt) : joyMe.up);
      const oppY = FEET - (theirs === 'aim' ? hop(oppAt) : joyOp.up);
      // 발밑에 고인 물(캐릭터보다 먼저): 물벼락 맞은 쪽 발밑 + 쪼르륵 떨어진 자리
      if (meHitAt !== null) puddle(g, ME_X, FEET + 4, (t - meHitAt - 150) / 500);
      if (oppHitAt !== null) puddle(g, OPP_X, FEET + 4, (t - oppHitAt - 150) / 500);
      if (myMs !== null && !meFirst) puddle(g, ME_X + (myOk ? 96 : 66), FEET + 6, (t - shotAt - 240) / 300, 12);
      if (oppAt !== null && !opFirst) puddle(g, OPP_X - (opOk ? 96 : 66), FEET + 6, (t - oppAt - 240) / 300, 12);
      // 물총: 쥐고 겨눌 땐 손(handOf — 캐릭터 그림에서 잰 앞발)에 두고, 그 뒤 gripPaw 로 앞발을 손잡이 위에 덮는다. 쏘면 뒤로 2px 밀렸다 돌아온다.
      // 이기면 만세를 하지 않는다(물총 든 두 팔 만세 = 회장 "기괴") — 물총을 옆에 쥔 채(grabHappy) 폴짝폴짝.
      // 물벼락·반칙이면 발 앞에 떨군다.
      const kick = (at) => (at === null || t < at || t - at > 120 ? 0 : 2);
      const person = (st, key, x, y, o, at, d, since = 999) => {
        bean(g, x, y, S, o);
        if (st !== 'aim' && st !== 'win') { // 떨군 물총: 쥐던 자리에서 발 앞으로 툭 떨어져(180ms) 한 번 통 튄다
          const h0 = handOf(x, FEET, S, { ...o, pose: 'grab', squash: 0, lean: 0 });
          const u = easeIn(span(since, 0, 180));
          const gy = FEET - 3 * K;
          const m = waterGun(g, key, h0.x + (x + d * 50 - h0.x) * u, h0.y + (gy - h0.y) * u - Math.abs(wobble(since - 180, 200, 8)), d < 0);
          dustPuff(g, x + d * 50, FEET + 2, since - 180, { n: 2, spread: 14, size: 2, dur: 200 });
          return m;
        }
        const hand = handOf(x, y, S, o);
        const m = waterGun(g, key, hand.x - d * kick(at), hand.y, d < 0);
        gripPaw(g, x, y, S, o);
        return m;
      };
      const myMuzzle = person(mine, 'watergun', ME_X, myY, meO, shotAt, 1, mySince);
      const oppMuzzle = person(theirs, 'watergun2', OPP_X, oppY, opO, oppAt, -1, opSince);
      // 물: 먼저 쏜 쪽은 물줄기 → 상대 얼굴에서 왕관처럼 튐 → 상대 머리에서 똑똑. 늦게 쏜 물·반칙은 힘없이 쪼르륵 바닥으로.
      const FACE = FEET - 84;
      const water = (st, at, ms, first, hitAt, muzzle, d, foeX, foeHitAt) => {
        if (at === null || t < at) return;
        const age = t - at;
        if (first) {
          const to = { x: foeX - d * 24, y: FACE };
          if (st !== 'wet') stream(g, muzzle, to, age);
          crown(g, to.x, to.y, d, t - hitAt);
          if (age < 300) label(g, '찍!', muzzle.x + d * 10, muzzle.y - 26 - (age / 300) * 6, 18, PAL.white);
        } else if (st !== 'aim') {
          // 물총을 이미 떨궜다
        } else if (ms < 0) {
          if (age < 380) {
            dribble(g, muzzle, d, FEET + 4, age, 14);
            label(g, '쪼륵', muzzle.x + d * 6, muzzle.y - 24, 12, PAL.white);
          }
        } else if (foeHitAt === null || at < foeHitAt) dribble(g, muzzle, d, FEET + 4, age, 44);
      };
      water(mine, shotAt, myMs, meFirst, oppHitAt, myMuzzle, 1, OPP_X, meHitAt);
      water(theirs, oppAt, oppShot, opFirst, meHitAt, oppMuzzle, -1, ME_X, oppHitAt);
      if (meHitAt !== null && t >= meHitAt) drips(g, ME_X, FEET, t - meHitAt);
      if (oppHitAt !== null && t >= oppHitAt) drips(g, OPP_X, FEET, t - oppHitAt);
      if (oppShot !== null) label(g, oppShot < 0 ? '상대 반칙' : `상대 ${oppShot}ms`, OPP_X, 336, 20, PAL.white);
      label(g, '나', ME_X, FEET + 26, 20, PAL.me);
      label(g, '상대', OPP_X, FEET + 26, 20, PAL.opp);
    };
    return game;
  },
};
