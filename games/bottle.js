import { makeGame } from './util.js';
import { PAL, INK, bean, gripPaw, handOf, drawPic, pic, box, burst, circle, ellipse, label, line, star, pixelLayer, pxGauge, pxIcon, pxLine, pxMap, pxOval, burstLabel } from './art.js';


// 병뚜껑 열기: 꽉 낀 잼 병 뚜껑을 연타로 비튼다. 게이지가 100%가 되면 뚜껑이 퐁!
// 손을 쉬면(0.25초 넘게) 뚜껑이 조금씩 도로 잠긴다. 처음 1/4은 특히 뻑뻑하다.
const SLIP = 0.32; // 쉬는 동안 초당 되감기는 양 (게이지 비율)

function mashBot(gauss) {
  const rate = Math.min(10, Math.max(4.5, gauss(7.6, 1.0)));
  const start = Math.max(160, gauss(290, 50));
  let next = start;
  let upAt = -1;
  return (t) => {
    if (t >= next) {
      const sec = (t - start) / 1000;
      const period = 1000 / (rate * (1 - 0.03 * sec));
      upAt = t + Math.max(30, period * 0.45);
      next = t + Math.max(60, period * (1 + gauss(0, 0.12)));
    }
    return t < upAt;
  };
}

// 땀방울(5×7칸)
const DROPLET = ['..k..', '.kak.', '.kak.', 'kaHak', 'kaaak', 'kaaak', '.kkk.'];

export default {
  id: 'bottle',
  name: '병뚜껑 열기',
  verb: '열어라!',
  hint: '연타로 뚜껑 비틀어 열기',
  input: 'mash', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 4500,
  mash: true,
  assets: ['bg', 'jar', 'lid'],
  format: (score) => `${(score / 1000).toFixed(2)}초 남김`,
  create({ rng, speed, fx }) {
    const end = 4500 / speed;
    // 오늘 병의 뻑뻑함: 초당 7번 안팎으로 끝까지 비틀어야 열린다 (두 사람 같음)
    const need = Math.round((6.0 + rng() * 0.7) * (end - 450) / 1000);
    const jam = ['#e0405a', '#ff9f1c', '#7768ae'][Math.floor(rng() * 3)];
    let prog = 0; // 0..1
    let taps = 0;
    let last = 0;
    let lastTap = -9999;
    let openAt = null;
    const game = makeGame();

    // 처음 25% 구간은 한 번에 덜 돌아간다 (평균 필요 횟수는 need)
    const per = (p) => (p < 0.25 ? 0.7 : 1.1) / need;

    function slip(t) {
      const dt = t - last;
      last = t;
      if (dt > 0 && t - lastTap > 250 / speed && prog > 0) prog = Math.max(0, prog - (SLIP * speed * dt) / 1000);
    }

    game.press = (t) => {
      if (game.done) return;
      slip(t);
      taps++;
      lastTap = t;
      prog += per(prog);
      fx.sfx(taps % 2 ? 'tap' : 'blip');
      if (prog >= 1) {
        prog = 1;
        openAt = t;
        fx.sfx('pop');
        fx.shake(8, 180);
        fx.burst(180, 250, PAL.yellow, 24, 1.6);
        fx.confetti(180, 220, 20);
        const left = Math.max(0, end - t);
        game.finish(true, left, `퐁! ${(left / 1000).toFixed(2)}초 남김`);
      }
    };
    game.update = (t) => {
      if (game.done) return;
      slip(t);
      if (t >= end - 20) game.finish(false, 0, prog > 0.8 ? '거의 열렸는데!' : '꿈쩍도 안 해!');
    };
    game.bot = ({ gauss }) => mashBot(gauss);

    const ME_S = 1.35;
    const ME_FEET = 234; // 몸 아래쪽은 병 뒤에 숨는다 (병 입구 y≈252 아래는 잘라낸다)

    game.draw = (g, t) => {
      const won = game.done && game.result.success;
      const lost = game.done && !game.result.success;
      // 부엌 배경
      if (!drawPic(g, 'bottle/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#d9f0e6';
        g.fillRect(0, 0, 360, 640);
        for (let x = 0; x < 360; x += 45) for (let y = 70; y < 470; y += 45) box(g, x + 2, y + 2, 41, 41, 6, (x / 45 + y / 45) % 2 ? '#c8e8da' : '#e3f5ec', 0);
        // 선반 / 조리대
        box(g, -10, 470, 380, 200, 0, PAL.wood);
        box(g, -10, 470, 380, 20, 0, PAL.woodDark);
        line(g, -10, 470, 370, 470, 4);
      }

      const twisting = !game.done && t - lastTap < 80;
      const shakeX = twisting ? Math.sin(t / 15) * 3 : 0;
      const cx = 180 + shakeX;

      // 나: 조리대 뒤에 서서 병 너머로 몸을 내밀고 뚜껑을 잡는다 (몸 아래쪽은 병에 가려진다).
      // 비틀 때는 힘을 주며 좌우로 흔들리고, 열리면 폴짝 뛴다.
      const mood = won ? 'happy' : lost ? 'sad' : twisting ? 'focus' : prog > 0 ? 'focus' : 'focus';
      const strain = twisting ? Math.sin(t / 30) * 0.05 : 0;
      // 열리면 진짜 만세 자세(cheer). 몸 아래쪽(팔)은 뚜껑·병 뒤에 숨으므로, 쥔 동안은 뚜껑을 그린 뒤
      // 그 캐릭터 그림의 두 앞발(reach 자세 앞발 조각, gripPaw)을 뚜껑 윗면에 얹는다 — 얼굴은 원래 자리 그대로 보인다.
      const gripping = !won && !lost;
      const meOpts = { color: PAL.me, mood, look: 0, squash: twisting ? 0.07 : won ? -0.06 : 0, pose: won ? 'cheer' : undefined };
      const pawOpts = { color: PAL.me, mood: 'focus', squash: meOpts.squash, pose: 'reach' };
      const lidTop = 240 - 40; // 앞발 가운데가 놓일 높이 = 뚜껑 윗면 조금 아래 (뚜껑 가운데 y 240 기준)
      const pawFeet = lidTop - handOf(0, 0, ME_S, pawOpts).y; // 앞발 조각만 이 높이로 (캐릭터마다 잰 앞발 위치)
      const meAt = (gg, feet) => {
        gg.translate(180 + shakeX * 0.6, feet);
        gg.rotate(strain);
      };
      g.save();
      g.beginPath();
      g.rect(0, 0, 360, 252);
      g.clip();
      meAt(g, ME_FEET);
      bean(g, 0, 0, ME_S, meOpts);
      g.restore();

      // 병 몸통 (유리)
      pxOval(g, 180, 476, 92, 16, 'rgba(20,10,40,0.18)', { ink: null });
      if (pic('bottle/jar')) drawPic(g, 'bottle/jar', cx, 478, 230, 230, { anchor: 'bottom' });
      else {
      box(g, cx - 84, 268, 168, 206, 40, 'rgba(230,248,255,0.85)', 5);
      // 잼
      box(g, cx - 76, 320, 152, 146, 34, jam, 0);
      ellipse(g, cx, 322, 74, 10, 'rgba(255,255,255,0.25)', 0);
      circle(g, cx - 30, 380, 9, 'rgba(255,255,255,0.18)', 0);
      circle(g, cx + 24, 420, 12, 'rgba(255,255,255,0.18)', 0);
      // 라벨
      box(g, cx - 60, 360, 120, 64, 12, PAL.cream, 4);
      label(g, '잼', cx, 392, 34, jam);
      // 유리 반짝
      box(g, cx - 70, 290, 14, 120, 7, 'rgba(255,255,255,0.7)', 0);
      // 병 목
      box(g, cx - 66, 248, 132, 30, 10, 'rgba(230,248,255,0.95)', 5);
      }

      // 뚜껑: 진행만큼 돌아간 홈 무늬, 열리면 날아간다
      const fly = openAt !== null ? Math.min(1, (t - openAt) / 450) : 0;
      const lx = cx + fly * 110;
      const ly = 240 + fly * 30 - Math.sin(fly * Math.PI) * 110;
      g.save();
      g.translate(lx, ly);
      g.rotate(fly * 3.4);
      const lidPic = pic('bottle/lid');
      if (lidPic) drawPic(g, 'bottle/lid', 0, -14, 164, 66);
      else {
        box(g, -78, -44, 156, 54, 14, PAL.red, 5);
        box(g, -78, -44, 156, 14, 8, '#ff7f83', 0);
      }
      const turn = prog * 60;
      for (let i = 0; i < 12; i++) {
        const u = (((i * 13 + turn * 13) % 156) + 156) % 156; // 홈이 옆으로 흐른다 = 돌아간다
        const xx = -78 + u;
        const edge = Math.sin((u / 156) * Math.PI); // 가장자리일수록 촘촘해 보이게
        if (edge > 0.15) line(g, xx, -26, xx, 6, 3 * edge + 1, lidPic ? 'rgba(90,40,50,0.4)' : 'rgba(43,35,64,0.55)');
      }
      if (!lidPic) box(g, -78, -44, 156, 54, 14, null, 5);
      g.restore();
      // 몸 → 뚜껑 → 두 앞발(캐릭터 그림의 앞발 조각을 뚜껑 위에 다시 찍음) = 뚜껑을 움켜쥔 모습
      if (gripping) {
        g.save();
        meAt(g, pawFeet);
        gripPaw(g, 0, 0, ME_S, pawOpts);
        gripPaw(g, 0, 0, ME_S, { ...pawOpts, side: 'back' });
        g.restore();
      }

      if (won) {
        burstLabel(g, '퐁!', 286, 190, { size: 36, minSize: 24, spikes: 12, minR: 46, maxR: 66 });
        pxIcon(g, 'star', 64, 200, 3);
        pxIcon(g, 'star', 310, 270, 2);
      }

      // 손: 캐릭터 그림의 앞발이 뚜껑 윗면에 얹혀 있다(따로 그린 팔은 캐릭터 색과 안 맞아 뺐다). 비틀면 비트는 표시만.
      if (!won && twisting) {
        pxLine(g, cx - 116, 206, cx - 108, 186, undefined, 2);
        pxLine(g, cx + 116, 258, cx + 108, 278, undefined, 2);
      }
      // 힘주는 땀
      if (!won && prog > 0.05) {
        const sweat = { k: INK, a: PAL.water, H: '#ffffff' };
        pxMap(g, DROPLET, sweat, 107, 159);
        if (prog > 0.5) pxMap(g, DROPLET, sweat, 245, 153);
      }

      // 게이지
      // (캐릭터 머리가 위쪽에 있어서 게이지는 조리대 앞판에 둔다)
      pxGauge(g, 30, 503, 300, 48, prog, { color: won ? 'mint' : prog < 0.25 ? 'rose' : 'peach' });
      label(g, won ? '열렸다!' : `${Math.floor(prog * 100)}%`, 180, 527, 24, PAL.white);

      if (lost) label(g, '꽉 끼었다…', 180, 580, 30, PAL.white);
      else if (!game.done) {
        if (twisting) {
          label(g, '끼익', 56, 270, 26 + Math.sin(t / 40) * 2, PAL.yellow);
          label(g, '끼익', 306, 214, 22, PAL.yellow);
        }
        label(g, prog < 0.25 ? '뻑뻑해!' : '연타!', 180, 580, 30, PAL.white);
      }
    };
    return game;
  },
};
