import { makeGame } from './util.js';
import { PAL, bean, box, burst, drawPic, ellipse, ground, gripPaw, handOf, label, line, pixelLayer, sceneInfo, sky, burstLabel } from './art.js';

// 마주 선 두 사람. 발은 모래 바닥(배경)의 이 높이.
const FEET = 540;
const S = 1.35;
const ME_X = 64;
const OPP_X = 296;

// 손에 쥔 리볼버. ang 0 = 상대를 정조준, +는 총구가 아래(홀스터 쪽). flip이면 왼쪽을 본다.
function revolver(g, x, y, ang, flip) {
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  g.rotate(ang);
  if (!drawPic(g, 'duel/revolver', 16, -6, 46, 31)) {
    line(g, -2, 4, 2, -4, 9);
    line(g, 0, -6, 34, -6, 7);
  }
  g.restore();
  // 총구 위치 (불꽃용)
  const d = flip ? -1 : 1;
  return { x: x + d * Math.cos(ang) * 40 + d * Math.sin(ang) * 8, y: y + Math.sin(ang) * 40 - Math.cos(ang) * 8 };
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
  assets: ['bg', 'revolver'],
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

      const mine = game.done ? (game.result.success ? 'happy' : 'ouch') : 'focus';
      const theirs = oppShot === null ? 'focus' : oppShot < 0 ? 'ouch' : 'happy';
      // 총을 쥔 동안은 옆모습 grab(팔이 총까지 뻗음), 맞거나 반칙하면 앞모습 어질 + 총은 발밑에 떨군다
      const meO = { color: PAL.me, mood: mine, look: 1, pose: mine === 'ouch' ? undefined : 'grab' };
      const opO = { color: PAL.opp, mood: theirs, flip: true, look: 1, pose: theirs === 'ouch' ? undefined : 'grab' };
      bean(g, ME_X, FEET, S, meO);
      bean(g, OPP_X, FEET, S, opO);
      // 총: 신호 전엔 총구를 내리고 있다가, 쏘면 들어 올려 정조준 + 반동
      const aim = (at) => (at === null ? 1.0 : Math.max(0, 1 - (t - at) / 60) * 0.5 - Math.max(0, 1 - Math.abs(t - at - 90) / 90) * 0.35);
      // 손 = 캐릭터 그림에서 잰 앞발(bean 과 같은 옵션). 총을 그린 뒤 gripPaw 로 앞발을 손잡이 위에 덮는다.
      const myHand = handOf(ME_X, FEET, S, meO);
      const oppHand = handOf(OPP_X, FEET, S, opO);
      const myMuzzle = mine === 'ouch' ? revolver(g, ME_X + 34, FEET - 6, 0.1, false) : revolver(g, myHand.x, myHand.y, aim(shotAt), false);
      const oppAt = oppShot === null ? null : signalAt + oppShot;
      const oppMuzzle = theirs === 'ouch'
        ? revolver(g, OPP_X - 34, FEET - 6, 0.1, true)
        : revolver(g, oppHand.x, oppHand.y, oppAt === null || t < oppAt ? 1.0 : aim(oppAt), true);
      if (mine !== 'ouch') gripPaw(g, ME_X, FEET, S, meO);
      if (theirs !== 'ouch') gripPaw(g, OPP_X, FEET, S, opO);
      if (shotAt !== null && t - shotAt < 260) pixelLayer(g, (p) => burst(p, myMuzzle.x + 8, myMuzzle.y, 16, PAL.yellow, 8), { box: { x: myMuzzle.x - 12, y: myMuzzle.y - 20, w: 40, h: 40 } });
      if (oppShot !== null) {
        if (oppAt !== null && t >= oppAt && t - oppAt < 260) pixelLayer(g, (p) => burst(p, oppMuzzle.x - 8, oppMuzzle.y, 16, PAL.yellow, 8), { box: { x: oppMuzzle.x - 28, y: oppMuzzle.y - 20, w: 40, h: 40 } });
        label(g, oppShot < 0 ? '상대 반칙' : `상대 ${oppShot}ms`, OPP_X, 336, 20, PAL.white);
      }
      label(g, '나', ME_X, FEET + 26, 20, PAL.me);
      label(g, '상대', OPP_X, FEET + 26, 20, PAL.opp);
    };
    return game;
  },
};
