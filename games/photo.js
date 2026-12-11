import { makeGame, text } from './util.js';
import { PAL, INK, bean, box, burst, circle, clouds, drawPic, ellipse, holdItem, label, line, pic, poly, sceneInfo, sky, star, pixelLayer, pxDisc, pxIcon, pxOval, handOf, burstLabel, doneClock, sparkles, joyHop, wobble, span, easeOut, easeBack } from './art.js';

// 카메라 뷰파인더로 덤불 셋을 본다. 덤불이 1~2번 괜히 부스럭거리다가(가짜), 한 번 동물이 고개를 쏙 내민다.
// 고개가 보이는 동안 탭하면 찰칵 성공. 가짜 부스럭이나 빈 덤불에 찍으면 흐린 사진.
const BUSH_X = [72, 180, 288];
const BUSH_Y = 440; // 덤불 밑동
const FRAME = { x: 14, y: 92, w: 332, h: 420 };
// 눈밭 배경(bg3)에서는 눈 얹은 덤불 그림을 쓴다(같은 크기·같은 테두리 — 그리기 전용). 초록 덤불이 흰 눈밭에 혼자 여름이었다.
const bushKey = () => (sceneInfo().name === 'bg3' && pic('photo/bush_snow') ? 'photo/bush_snow' : 'photo/bush');
const PH = { x: 78, y: 606 }; // 사진사(나) 발 위치 — 앞쪽 덤불에 가려 상반신만 보인다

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
// 부스럭거릴 때 튀는 나뭇잎 (넓게 편 것 / 옆으로 선 것)
const LEAF_PAL = { k: INK, g: '#6fbf5a', G: '#b5e58f', d: '#3f8f4a' };
const LEAF_A = ['...kk..', '.kkGgk.', 'kgGGggk', 'kggddk.', '.kkkk..'];
const LEAF_B = ['..kk.', '.kGgk', 'kGgdk', 'kgdk.', '.kk..'];

export default {
  id: 'photo',
  name: '사진 찍기',
  verb: '찍어라!',
  hint: '동물이 고개를 내밀면 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'bush', 'bush_snow', 'critter', 'camera'],
  format: (score) => `반응 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const RUSTLE = 330 / speed; // 부스럭 길이 (진짜 직전도 똑같이)
    const RISE = 130 / speed;
    const SHOW = 620 / speed; // 고개가 나와 있는 전체 시간
    const nFake = rng() < 0.5 ? 1 : 2;
    const events = []; // { at, bush, real }
    let at = (450 + rng() * 600) / speed;
    let bush = Math.floor(rng() * 3);
    for (let i = 0; i < nFake; i++) {
      events.push({ at, bush, real: false });
      at += (650 + rng() * 500) / speed;
      bush = (bush + 1 + Math.floor(rng() * 2)) % 3;
    }
    events.push({ at, bush, real: true }); // 진짜: 부스럭 RUSTLE 뒤에 고개
    const real = events[events.length - 1];
    const popAt = real.at + RUSTLE * 0.7;
    const goneAt = popAt + SHOW;
    // 고개 높이 0..1
    const head = (t) => {
      if (t < popAt || t > goneAt) return 0;
      const u = Math.min(1, (t - popAt) / RISE, (goneAt - t) / RISE);
      return Math.max(0, u);
    };
    const rustleOf = (t, i) => {
      const e = events[i];
      const d = t - e.at;
      return d >= 0 && d < RUSTLE ? 1 - d / RUSTLE : 0;
    };

    let shotAt = null;
    let kind = ''; // 'ok' | 'shake' | 'empty' | 'late'
    let shotBush = 1;
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용)

    game.press = (t) => {
      if (game.done) return;
      shotAt = t;
      fx.sfx('pop');
      const h = head(t);
      if (h > 0.4) {
        kind = 'ok';
        shotBush = real.bush;
        fx.sfx('ding');
        fx.confetti(180, 300, 18);
        return game.finish(true, -Math.round(t - popAt), t - popAt < 380 / speed ? '찰칵! 인생샷!' : '찰칵!');
      }
      fx.shake(4, 140);
      const i = events.findIndex((e, k) => rustleOf(t, k) > 0);
      if (i >= 0 || (t >= real.at && t < popAt + RISE)) {
        kind = 'shake';
        shotBush = i >= 0 ? events[i].bush : real.bush;
        return game.finish(false, 0, t < popAt ? '부스럭에 속았다!' : '너무 빨라!');
      }
      kind = t > goneAt ? 'late' : 'empty';
      shotBush = t > goneAt ? real.bush : 1;
      game.finish(false, 0, t > goneAt ? '쏙 들어갔다!' : '빈 덤불 찰칵…');
    };
    game.update = (t) => {
      if (t > goneAt + 120 / speed) {
        kind = 'late';
        shotBush = real.bush;
        game.finish(false, 0, '놓쳤다!');
      }
    };

    // 사람처럼: 고개가 보이고 나서 반응해 누른다. 가끔 가짜 부스럭에 손이 먼저 나간다.
    game.bot = ({ gauss, random }) => {
      let at = popAt + RISE * 0.5 + Math.max(170, gauss(300, 65));
      for (const e of events) {
        if (!e.real && random() < 0.06) {
          at = e.at + Math.max(150, gauss(260, 60));
          break;
        }
      }
      return (t) => t >= at && t < at + 60;
    };

    // 생성 그림을 가로 w에 맞춰 비율대로 (없으면 false)
    function fit(g, key, x, y, w, opts) {
      const img = pic(key);
      return !!img && drawPic(g, key, x, y, w, (w * img.naturalHeight) / img.naturalWidth, opts);
    }

    function critter(g, x, y, s, mood) {
      // 땅다람쥐 비슷한 동그란 친구. (x, y) = 턱 밑
      if (fit(g, 'photo/critter', x, y + 18, 110 * s, { anchor: 'bottom' })) return;
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      ellipse(g, 0, 10, 30, 30, '#c98d5a', 4); // 목/몸
      circle(g, -26, -58, 13, '#c98d5a', 4);
      circle(g, 26, -58, 13, '#c98d5a', 4);
      circle(g, -26, -58, 6, PAL.pink, 0);
      circle(g, 26, -58, 6, PAL.pink, 0);
      ellipse(g, 0, -32, 40, 36, '#d9a06a', 4);
      ellipse(g, 0, -18, 22, 16, PAL.cream, 0);
      if (mood === 'shy') {
        line(g, -20, -40, -8, -40, 4);
        line(g, 8, -40, 20, -40, 4);
      } else {
        circle(g, -14, -40, 6, INK, 0);
        circle(g, 14, -40, 6, INK, 0);
        circle(g, -12, -42, 2, PAL.white, 0);
        circle(g, 16, -42, 2, PAL.white, 0);
      }
      ellipse(g, 0, -26, 6, 4, INK, 0);
      ellipse(g, -22, -24, 6, 3, 'rgba(255,90,120,0.5)', 0);
      ellipse(g, 22, -24, 6, 3, 'rgba(255,90,120,0.5)', 0);
      // 앞발
      ellipse(g, -16, 22, 9, 7, '#d9a06a', 3);
      ellipse(g, 16, 22, 9, 7, '#d9a06a', 3);
      g.restore();
    }

    function bushShape(g, x, y, s, shake, color = PAL.green) {
      if (fit(g, bushKey(), x + shake, y + 4, 124 * s, { anchor: 'bottom' })) return;
      g.save();
      g.translate(x + shake, y);
      g.scale(s, s);
      const dark = '#2f8f5c';
      circle(g, -40, -30, 34, color, 4);
      circle(g, 40, -30, 34, color, 4);
      circle(g, -16, -56, 36, color, 4);
      circle(g, 20, -54, 34, color, 4);
      box(g, -66, -40, 132, 40, 18, color, 0);
      line(g, -64, 0, 64, 0, 4);
      circle(g, -20, -40, 5, dark, 0);
      circle(g, 18, -28, 5, dark, 0);
      circle(g, 40, -48, 4, dark, 0);
      circle(g, -44, -22, 4, dark, 0);
      g.restore();
    }

    // 장면(덤불 셋 + 동물). 폴라로이드 안에도 다시 그린다.
    function scene(g, t) {
      if (!drawPic(g, 'photo/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#a8e0ff', '#f2fbff');
        clouds(g, t, 150);
        ellipse(g, 60, 350, 120, 70, '#a5db84', 0);
        ellipse(g, 300, 356, 130, 66, '#98d377', 0);
        g.fillStyle = PAL.grass;
        g.fillRect(0, 384, 360, 256);
        for (let i = 0; i < 12; i++) { const gx = 10 + i * 31; line(g, gx, 500 + (i % 3) * 8, gx - 5, 486 + (i % 3) * 8, 3, PAL.grassDark); line(g, gx, 500 + (i % 3) * 8, gx + 5, 488 + (i % 3) * 8, 3, PAL.grassDark); }
      }
      for (let b = 0; b < 3; b++) {
        let r = 0;
        for (let i = 0; i < events.length; i++) if (events[i].bush === b) r = Math.max(r, rustleOf(t, i));
        const x = BUSH_X[b];
        if (b === real.bush) {
          const h = head(t);
          if (h > 0) critter(g, x, BUSH_Y - 34 - h * 60, 1, 'happy');
        }
        bushShape(g, x, BUSH_Y, 0.86, r ? Math.sin(t / 22) * 6 * r : 0);
        if (r) {
          for (let k = 0; k < 3; k++) {
            const lx = x - 30 + k * 30 + Math.sin(t / 50 + k) * 6;
            const ly = BUSH_Y - 100 - (1 - r) * 40 - k * 6;
            // 나뭇잎: 잎맥·그늘이 있는 도트 잎이 팔랑팔랑 뒤집힌다 (그림이 없을 때는 예전 타원 잎)
            if (!pic('photo/bush')) pxOval(g, lx, ly, 7, Math.abs(Math.cos(t / 80 + k)) > 0.5 ? 4 : 6, PAL.green);
            else if (Math.abs(Math.cos(t / 80 + k)) > 0.5) pxMap(g, LEAF_A, LEAF_PAL, lx - 7, ly - 5);
            else pxMap(g, LEAF_B, LEAF_PAL, lx - 5, ly - 5);
          }
        }
      }
    }

    // 손에 든 카메라 (x, y) = 몸통 중심. 렌즈는 위쪽 덤불을 향한다.
    function camera(g, x, y) {
      // 생성 도트 카메라(앞모습, 렌즈가 큼직하게 보인다). 그림이 없으면 아래 도형 카메라
      if (drawPic(g, 'photo/camera', x, y - 3, 60, 46)) return;
      // 기울어진 카메라: 그리는 코드는 그대로, 도트 층으로(놀이판 2px 격자)
      pixelLayer(g, (p) => {
        p.translate(x, y);
        p.rotate(-0.18);
        box(p, -24, -17, 48, 34, 7, PAL.dark, 3);
        box(p, -16, -24, 16, 9, 3, PAL.dark, 3);
        circle(p, 4, 0, 12, '#5b6470', 3);
        circle(p, 4, 0, 7, '#7fb5e8', 2);
        circle(p, 1, -3, 2.5, PAL.white, 0);
        box(p, 12, -22, 8, 6, 2, PAL.red, 2);
      }, { box: { x: x - 36, y: y - 36, w: 72, h: 66 } });
    }

    function viewfinder(g, t) {
      const { x, y, w, h } = FRAME;
      // 바깥 어둡게
      g.fillStyle = 'rgba(30,24,48,0.88)';
      g.fillRect(0, 0, 360, y);
      g.fillRect(0, y + h, 360, 640 - y - h);
      g.fillRect(0, y, x, h);
      g.fillRect(x + w, y, 360 - x - w, h);
      // 모서리 꺾쇠
      const c = 30;
      for (const [cx, cy, sx, sy] of [[x + 10, y + 10, 1, 1], [x + w - 10, y + 10, -1, 1], [x + 10, y + h - 10, 1, -1], [x + w - 10, y + h - 10, -1, -1]]) {
        line(g, cx, cy, cx + c * sx, cy, 5, PAL.white);
        line(g, cx, cy, cx, cy + c * sy, 5, PAL.white);
      }
      // 초점 십자
      line(g, 180 - 14, 330, 180 + 14, 330, 2, 'rgba(255,255,255,0.7)');
      line(g, 180, 330 - 14, 180, 330 + 14, 2, 'rgba(255,255,255,0.7)');
      if (Math.floor(t / 400) % 2 === 0) pxDisc(g, x + 34, y + 30, 7, PAL.red, { ink: null });
      text(g, 'REC', x + 46, y + 31, 18, PAL.white, 800, 'left');
      text(g, '1/1000', x + w - 24, y + 31, 18, PAL.white, 800, 'right');
    }

    function polaroid(g, t) {
      const d = t - shotAt;
      const k = Math.min(1, Math.max(0, (d - 150) / 340));
      if (k <= 0) return;
      const e = easeBack(k); // 쓱 올라와 살짝 넘쳤다 자리 잡는다
      const ok = kind === 'ok';
      g.save();
      const cy0 = 340 + (1 - e) * 260;
      const ang = (ok ? -0.06 : 0.07) * (2 - Math.min(1, e)); // 올라오며 기울기가 잦아든다
      g.translate(180, cy0);
      g.rotate(ang);
      pixelLayer(g, (p) => box(p, -110, -132, 220, 254, 8, PAL.white, 4), { box: { x: 50, y: 180, w: 260, h: 460 } });
      // 사진 안
      g.save();
      g.beginPath();
      g.rect(-96, -118, 192, 180);
      g.clip();
      g.translate(-96, -118);
      g.scale(192 / 230, 192 / 230);
      g.translate(-(BUSH_X[shotBush] - 115), -(BUSH_Y - 190));
      if (ok) {
        scene(g, shotAt);
      } else {
        // 흔들린 사진: 여러 번 겹쳐 그려서 흐릿하게
        for (let i = 0; i < 4; i++) {
          g.save();
          g.globalAlpha = i === 0 ? 1 : 0.35;
          g.translate(i * 9, i * 3);
          scene(g, shotAt);
          g.restore();
        }
        g.fillStyle = 'rgba(230,230,240,0.45)';
        g.fillRect(-1000, -1000, 3000, 3000);
      }
      g.restore();
      pixelLayer(g, (p) => box(p, -96, -118, 192, 180, 2, null, 3), { box: { x: 50, y: 180, w: 260, h: 460 } });
      g.restore();
      // 사진 아래 글씨: 기운 도트 글씨 금지 → 바로 세워 화면 가운데(사진 틀 아래 칸 안)에, 높이만 기운 틀을 따른다
      text(g, ok ? '찰칵! 찍었다 ♥' : kind === 'late' ? '빈 덤불…' : '흔들렸다…', 180, cy0 + Math.cos(ang) * 92, 18, INK, 900);
      if (ok && k >= 1) {
        sparkles(g, 180, 330, d - 490, { n: 5, r: 130 });
        pxIcon(g, 'star', 66, 210, 3);
        pxIcon(g, 'star', 300, 228, 3);
        pxIcon(g, 'star', 290, 460, 2);
      }
    }

    game.draw = (g, t) => {
      scene(g, t);
      viewfinder(g, t);
      // 아래: 앞쪽 덤불 뒤에 숨어 카메라를 든 나 (덤불이 하반신을 가린다)
      const d0 = shotAt === null ? Infinity : t - shotAt;
      const mood = d0 < 260 ? 'surprised' : !game.done ? 'focus' : kind === 'ok' ? 'happy' : 'sad';
      const S = 1.3;
      // 몸짓: 찰칵하는 순간에도 겨눈 자세 그대로 움찔(출렁) → 카메라를 가슴께로 스르륵 내리고 → 잘 찍혔으면 폴짝폴짝
      const SNAP = 260;
      const joy = joyHop(kind === 'ok' ? d0 - SNAP - 240 : -1, 9);
      const kick = (d0 < Infinity ? wobble(d0, 240, 0.13) + wobble(d0 - SNAP, 220, 0.08) : 0) + joy.squash + (game.done && shotAt === null ? wobble(react(t), 320, 0.16) : 0);
      const peek = !game.done ? Math.sin(t / 260) * 2 : -joy.up;
      // 기다리는 동안과 찰칵 직후(SNAP)는 옆모습 grab — 앞으로 뻗은 두 손이 카메라를 쥔다. 그 뒤 앞모습 표정, 카메라는 가슴께로
      const aiming = shotAt === null ? !game.done : d0 < SNAP;
      const me = { color: PAL.me, mood, look: 1, squash: kick, pose: aiming ? 'grab' : undefined };
      bean(g, PH.x, PH.y + peek, S, me);
      // 겨눌 땐 몸 → 카메라(뒤쪽 옆구리가 쥔 점에 오게, 렌즈는 앞으로) → 쥔 앞발
      // 쥔 점은 카메라 왼쪽 아래 몸통(렌즈 옆). 예전(+14, −4)엔 앞발이 렌즈 위에 얹혀 렌즈에 혹이 난 것처럼 보였다
      const CAM_DX = 25, CAM_DY = -9;
      if (aiming) holdItem(g, PH.x, PH.y + peek, S, me, (g, h) => camera(g, h.x + CAM_DX, h.y + CAM_DY));
      else {
        // 결과(앞모습): 카메라는 목에 건 끈에 매달려 가슴 앞에 — 허공에 뜨지 않게. 겨누던 자리에서 가슴께로 스르륵 내려온다(180ms)
        const h0 = handOf(PH.x, PH.y, S, { ...me, pose: 'grab', squash: 0 });
        const e = shotAt === null ? 1 : easeOut(span(d0, SNAP, SNAP + 180));
        const cx = PH.x + 4 + (h0.x + CAM_DX - PH.x - 4) * (1 - e);
        const cy = PH.y - 34 * S + peek + (h0.y + CAM_DY - (PH.y - 34 * S)) * (1 - e) + wobble(d0 - SNAP - 180, 240, 6); // 아랫부분은 앞 덤불에 살짝 가린다. 끈에 매달려 달랑
        if (e >= 1) pixelLayer(g, (p) => {
          line(p, cx - 16, cy - 14, PH.x - 14 * S, PH.y - 64 * S + peek, 3, INK);
          line(p, cx + 14, cy - 16, PH.x + 16 * S, PH.y - 64 * S + peek, 3, INK);
        }, { box: { x: PH.x - 40, y: PH.y - 110, w: 80, h: 90 } });
        camera(g, cx, cy);
      }
      // 앞쪽 덤불: 생성 그림을 낮고 넓게 (없으면 도형)
      // (예전엔 덤불 한 장을 가로로 두 배 늘여 깔았다 → 제 비율 두 장을 나란히)
      if (pic('photo/bush')) { drawPic(g, bushKey(), PH.x - 36, 652, 118, 91.7, { anchor: 'bottom' }); drawPic(g, bushKey(), PH.x + 62, 653, 118, 91.7, { anchor: 'bottom', flip: true }); }
      else bushShape(g, PH.x + 14, 640, 1.6, 0, '#4fa236');
      if (!game.done) label(g, '고개 내밀면 찰칵!', 262, 566, 18, PAL.white);
      else if (shotAt === null) {
        label(g, '놓쳤다…', 262, 566, 24, PAL.white);
        label(g, '쏙!', BUSH_X[real.bush], BUSH_Y - 120, 40, PAL.yellow);
      }

      if (shotAt !== null) {
        const d = t - shotAt;
        // 셔터 플래시
        if (d < 260) {
          g.fillStyle = `rgba(255,255,255,${0.9 * (1 - d / 260)})`;
          g.fillRect(0, 0, 360, 640);
          const bx = PH.x + 44 * 1.3 + 6;
          const by = PH.y - 66 * 1.3 - 14;
          burstLabel(g, '', bx, by, { r: 34, pop: d, fill: PAL.yellow, spikes: 8 });
        }
        polaroid(g, t);
      }
    };
    return game;
  },
};
