import { makeGame } from './util.js';
import { PAL, INK, bean, pic, box, burst, circle, drawPic, ellipse, label, line, pixelLayer, poly, handOf, pxBubble, pxDisc, pxFrame, pxSign, burstLabel, frameFor, scene , wobble, hop, span, easeOut, easeIn, easeBack, dustPuff, sparkles } from './art.js';

// 거대한 빨간 버튼이 온갖 수로 꼬드긴다(흔들기, 가짜 카운트다운, "지금 눌러!" 표지판…).
// 끝까지 안 누르면 성공. 한 번이라도 누르면 경보 + 펑.
// 실기기 테스트 "너무 쉽다, 헷갈리는 게 필요하다" → 판마다 속임수 셋이 seed 순서로 나온다:
//   센 것 셋 중 둘 — 카운트다운(3·2·1 → "뻥이야" 또는 1에서 멈춰 뜸 들이기) / "지금 눌러!" 팻말 / 가짜 끝("잘 참았다!" → "…는 아직이야!")
//   약한 것 둘 중 하나 — 버튼 흔들기 / 버튼이 커지며 조르기
// 진짜로 눌러야 하는 순간은 없다(가만히 있으면 늘 성공) — 진짜 끝은 아래 시간 막대가 다 닳았을 때뿐.
const BX = 180;
const BY = 400;
const ME = { x: 292, y: 592, s: 1.3 }; // 나: 받침대 오른쪽 무대 바닥
const MS = 5000;
const PLEAS = ['눌러 줘~', '딱 한 번만!', '안 누르면 손해~', '심심하지?', '살짝만 콕!'];

export default {
  id: 'dontpress',
  name: '누르지 마!',
  verb: '참아라!',
  hint: '다 속임수! 끝까지 누르지 않기',
  input: 'wait', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: MS,
  passive: true,
  assets: ['bg', 'button', 'pedestal', 'siren'],
  create({ rng, speed, fx }) {
    const endAt = (MS - 250) / speed;
    const wiggleLen = 700 / speed;
    const growLen = 800 / speed;
    const step = 330 / speed;
    const hangLen = 450 / speed; // 카운트다운 뒤 뜸("뻥이야" / 1에서 멈춤)
    const signLen = 700 / speed;
    const fakeLen = 850 / speed; // 가짜 끝: 앞 550은 "잘 참았다!", 뒤는 "…는 아직이야!"
    const fakeWinLen = 550 / speed;
    const LEN = { wiggle: wiggleLen, grow: growLen, count: step * 3 + hangLen, sign: signLen, fake: fakeLen };
    // 속임수 셋 고르기: 센 것 셋 중 둘 + 약한 것 하나, 순서 섞기 (전부 rng — 두 폰이 같은 순서)
    const strong = ['count', 'sign', 'fake'];
    strong.splice(Math.floor(rng() * strong.length), 1);
    const list = [...strong, rng() < 0.5 ? 'wiggle' : 'grow'];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    const at = {};
    let cursor = (400 + rng() * 300) / speed;
    for (const name of list) {
      at[name] = cursor;
      cursor += LEN[name] + (200 + rng() * 200) / speed;
    }
    const wiggleAt = at.wiggle ?? Infinity;
    const growAt = at.grow ?? Infinity;
    const countAt = at.count ?? Infinity;
    const signAt = at.sign ?? Infinity;
    const fakeAt = at.fake ?? Infinity;
    const countHang = rng() < 0.5; // 카운트다운이 1에서 멈춰 뜸을 들이는 판
    const pleaStart = Math.floor(rng() * PLEAS.length);

    let doneAt = null;
    let pressedAt = null;
    const cues = new Set();
    const game = makeGame();

    game.press = (t) => {
      if (game.done) return;
      pressedAt = t;
      doneAt = t;
      fx.sfx('pop');
      fx.shake(14, 400);
      fx.burst(BX, BY - 40, PAL.red, 30, 1.8);
      fx.burst(BX, BY - 40, PAL.yellow, 20, 1.2);
      game.finish(false, 0, '눌러 버렸다!');
    };
    game.update = (t) => {
      if (game.done) return;
      const cue = (name, at, s) => {
        if (t >= at && !cues.has(name)) {
          cues.add(name);
          fx.sfx(s);
        }
      };
      cue('c3', countAt, 'tick');
      cue('c2', countAt + step, 'tick');
      cue('c1', countAt + step * 2, 'tick');
      cue('sign', signAt, 'blip');
      cue('fake', fakeAt, 'ding');
      cue('grow', growAt, 'blip');
      if (t >= endAt) {
        doneAt = t;
        fx.confetti(180, 200, 24);
        game.finish(true, 0, '잘 참았다!');
      }
    };
    // 대부분 잘 참지만, 가끔 속임수에 홀랑 넘어간다: 가짜 끝 9% · "지금 눌러!" 8% · 카운트다운 끝 5% · 커지는 버튼 2%.
    game.bot = ({ gauss, random }) => {
      let pressAt = Infinity;
      const fall = (p, when) => { if (random() < p) pressAt = Math.min(pressAt, when); };
      fall(0.08, signAt + Math.max(150, gauss(300, 70)));
      fall(0.05, countAt + step * 3 + Math.max(120, gauss(250, 60)));
      fall(0.09, fakeAt + Math.max(180, gauss(330, 80)));
      fall(0.02, growAt + growLen * 0.5 + gauss(0, 80));
      return (t) => t >= pressAt && t < pressAt + 60;
    };

    function bubble(g, s, x, y) {
      const w = frameFor(0, 0, 100, 48, s, 24)[2]; // 글씨에 맞춘 폭(여백 12%↑)
      const tx = x;
      x = Math.min(x, 360 - w / 2 - 8);
      // 도트 말풍선(꼬리는 원래 가리키던 tx 쪽)
      pxBubble(g, x - w / 2, y - 24, w, 48, s, { tail: 'down', at: tx - 4, size: 24, color: '#d6303a' });
    }

    game.draw = (g, t) => {
      const failed = pressedAt !== null;
      const won = game.done && !failed;
      const fk = t - fakeAt;
      const fakeWin = !game.done && fk >= 0 && fk < fakeWinLen; // 가짜 "잘 참았다!"가 떠 있는 동안
      const since = doneAt !== null ? t - doneAt : 0;
      const alarm = failed && Math.floor(since / 150) % 2 === 0;
      // 무대 (도트 배경 + 경보 땐 빨간 덮개)
      const bgPic = drawPic(g, 'dontpress/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (bgPic) {
        if (failed) {
          g.fillStyle = alarm ? 'rgba(230,40,70,0.42)' : 'rgba(200,40,70,0.2)';
          g.fillRect(0, 0, 360, 640);
        }
      } else {
      const grad = g.createLinearGradient(0, 0, 0, 640);
      grad.addColorStop(0, alarm ? '#7a1f35' : '#2d2a55');
      grad.addColorStop(1, alarm ? '#c23a4a' : '#5a4a8a');
      g.fillStyle = grad;
      g.fillRect(0, 0, 360, 640);
      // 스포트라이트
      g.fillStyle = failed ? 'rgba(255,120,120,0.18)' : 'rgba(255,250,200,0.16)';
      g.beginPath();
      g.moveTo(150, 60);
      g.lineTo(210, 60);
      g.lineTo(320, 560);
      g.lineTo(40, 560);
      g.closePath();
      g.fill();
      // 바닥
      g.fillStyle = '#3a3360';
      g.fillRect(0, 540, 360, 100);
      line(g, 0, 540, 360, 540, 4);
      ellipse(g, BX, 548, 130, 22, 'rgba(255,250,200,0.2)', 0);
      }

      // 받침대 (노랑·검정 경고 줄무늬)
      if (!drawPic(g, 'dontpress/pedestal', BX - 79, BY - 10, 158, 150, { anchor: 'topleft' })) {
      box(g, BX - 80, BY, 160, 140, 10, PAL.stone, 4);
      g.save();
      g.beginPath();
      g.rect(BX - 78, BY + 96, 156, 26);
      g.clip();
      g.fillStyle = PAL.yellow;
      g.fillRect(BX - 78, BY + 96, 156, 26);
      for (let i = -2; i < 10; i++) poly(g, [[BX - 78 + i * 26, BY + 122], [BX - 66 + i * 26, BY + 96], [BX - 54 + i * 26, BY + 96], [BX - 66 + i * 26, BY + 122]], INK, 0);
      g.restore();
      line(g, BX - 78, BY + 96, BX + 78, BY + 96, 3);
      line(g, BX - 78, BY + 122, BX + 78, BY + 122, 3);
        label(g, '누르지 마시오', BX, BY + 52, 22, PAL.white);
      } else {
        const plaque = pxFrame(g, ...frameFor(BX - 64, BY + 50, 128, 26, '누르지 마시오', 18), { color: { face: '#3a3360', light: '#544c80', shade: '#2a2448' } });
        label(g, '누르지 마시오', plaque.cx, plaque.cy, 18, PAL.white);
      }

      // 버튼 (얼굴 있음)
      const wigK = Math.min(1, ((t - wiggleAt) / wiggleLen) * 5, (1 - (t - wiggleAt) / wiggleLen) * 5);
      const wig = t >= wiggleAt && t < wiggleAt + wiggleLen && !game.done ? Math.sin(t / 25) * 8 * wigK : 0;
      const nervous = Math.min(1, t / endAt);
      const glow = 0.25 + 0.25 * Math.sin(t / (160 - nervous * 90));
      const down = failed ? Math.min(1, since / 60) : 0;
      if (!game.done) {
        pixelLayer(g, (p) => ellipse(p, BX + wig, BY - 30, 120, 82, '#ff6b6b', 0), { box: { x: BX - 132, y: BY - 116, w: 264, h: 170 }, alpha: glow });
      }
      // 버튼 그림(돔+받침 링): 링 중심이 그림 높이 0.7 지점 → BY+4에 맞춘다. 눌리면 돔이 납작해진다.
      // 커지며 조르기: 1 → 1.3배로 부풀었다가 돌아온다(살짝 벌렁벌렁)
      const gu = (t - growAt) / growLen;
      const growing = gu >= 0 && gu < 1 && !game.done;
      const gk = growing ? 1 + 0.3 * Math.min(1, gu * 5, (1 - gu) * 5) + 0.03 * Math.sin(t / 40) : 1;
      // 흐름(그리기 전용): 흔들기는 스르륵 커졌다 잦아들고 흔들릴 때마다 몸이 말랑하게 찌그러진다 · 꼬드김이 시작될 때마다 버튼이 통(들썩) ·
      //   끝까지 참으면 버튼이 "칫…" 하고 푹 꺼졌다 돌아온다.
      const wu = (t - wiggleAt) / wiggleLen;
      const jelly = wig ? Math.sin(t / 25 + 1.2) * 0.05 * Math.min(1, wu * 5, (1 - wu) * 5) : 0;
      const cueAt = Math.max(...[countAt, countAt + step, countAt + step * 2, signAt, fakeAt, growAt].filter((a) => a <= t), -Infinity);
      const poke = !game.done ? wobble(t - cueAt, 220, 0.06) : won ? wobble(since, 320, 0.12) : 0;
      // 그림 버튼은 가로·세로를 따로 늘이지 않는다(말랑 찌그러짐·32% 눌림은 도트가 깨졌다): 들썩은 한순간(120ms · 6%) stretch 로만.
      // 눌림은 늘이는 대신 뚜껑을 받침 속으로 내린다(drawPic 의 sink): 그림 256×211 에서 뚜껑 = 38~217 열, 57 줄부터 아래 테두리는 받침에 물린 앞 테.
      // 그림의 한 칸 = 6.4px → 누른 순간 2칸, 40ms 뒤 4칸 깊이로 딱딱 내려가 그대로 박혀 있다
      const sink = failed ? Math.round(6.4 * (since < 40 ? 2 : 4)) : 0;
      const hasBtn = !!pic('dontpress/button');
      const BW = 200 * gk * (hasBtn ? 1 : 1 + jelly + poke);
      const BH0 = 165 * gk * (hasBtn ? 1 : 1 - jelly - poke);
      const bh = hasBtn ? BH0 : BH0 * (1 - down * 0.32);
      const btnTop = BY + 4 + 0.3 * 165 - bh;
      const pokeAt = !game.done ? t - cueAt : since; // 눌린 순간·참아 낸 순간에도 한 번 통
      const btnPic = drawPic(g, 'dontpress/button', BX - BW / 2 + wig, btnTop, BW, bh, { anchor: 'topleft', stretch: -wobble(pokeAt, 120, 0.06), peak: pokeAt, grow: true, sink: { x0: 38, x1: 217, lip: 57, by: sink } });
      if (btnPic && failed) {
        const sy = (sink * bh) / 211; // 내려간 만큼 그늘도 같이(뚜껑 위에만)
        pixelLayer(g, (p) => ellipse(p, BX, btnTop + sy + bh * 0.3, 66, bh * 0.24, '#7a0010', 0), { box: { x: BX - 74, y: btnTop + sy - 4, w: 148, h: bh * 0.6 + 8 }, alpha: 0.3 });
      }
      const domeH = 70 - down * 50;
      if (!btnPic) {
      ellipse(g, BX, BY + 4, 104, 30, '#5b6470', 4);
      g.beginPath();
      g.ellipse(BX + wig, BY, 84, domeH, 0, Math.PI, Math.PI * 2);
      g.ellipse(BX + wig, BY, 84, 22, 0, 0, Math.PI);
      g.fillStyle = failed ? '#d93a40' : PAL.red;
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = INK;
      g.stroke();
      ellipse(g, BX - 38 + wig, BY - domeH * 0.6, 18, 10 * (domeH / 70), 'rgba(255,255,255,0.5)', 0, -0.4);
      }
      // 얼굴
      const fy = btnPic ? btnTop + bh * 0.36 : BY - domeH * 0.45;
      // 얼굴은 정확한 위치가 중요해 코드 그대로 두고 도트 층으로 굽는다
      pixelLayer(g, (g) => {
      if (won || fakeWin) {
        line(g, BX - 34, fy - 6, BX - 16, fy, 4);
        line(g, BX + 34, fy - 6, BX + 16, fy, 4);
        g.beginPath();
        g.arc(BX, fy + 22, 10, 1.15 * Math.PI, 1.85 * Math.PI);
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
      } else if (!failed) {
        const blink = Math.floor(t / 1700) % 4 === 3 && (t % 1700) < 140;
        if (blink) {
          line(g, BX - 32 + wig, fy, BX - 16 + wig, fy, 4);
          line(g, BX + 16 + wig, fy, BX + 32 + wig, fy, 4);
        } else {
          circle(g, BX - 24 + wig, fy, 9, PAL.white, 3);
          circle(g, BX + 24 + wig, fy, 9, PAL.white, 3);
          circle(g, BX - 23 + wig, fy + 2, 5, INK, 0);
          circle(g, BX + 25 + wig, fy + 2, 5, INK, 0);
          circle(g, BX - 21 + wig, fy - 1, 2, PAL.white, 0);
          circle(g, BX + 27 + wig, fy - 1, 2, PAL.white, 0);
        }
        g.beginPath();
        g.arc(BX + wig, fy + 12, 10, 0.15 * Math.PI, 0.85 * Math.PI);
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
      }
      }, { box: { x: BX - 50 + wig, y: fy - 22, w: 100, h: 60 } });

      // 꼬드기기 연출
      if (!game.done) {
        const c = t - countAt;
        if (c >= 0 && c < step * 3) {
          const n = 3 - Math.floor(c / step);
          const k = (c % step) / step;
          label(g, String(n), BX, 200 - hop(c % step, 150, 10), 110 - k * 30, PAL.yellow);
        } else if (c >= step * 3 && c < step * 3 + hangLen) {
          if (countHang) {
            // 1에서 멈춰 뜸 들이기: 숫자가 부들부들 + 점이 하나씩 는다
            label(g, '1', BX + Math.sin(t / 22) * 2, 200, 96, PAL.yellow); // 부들부들(±2px — 가운데 맞춤 허용 폭 안)
            label(g, '.'.repeat(1 + Math.min(2, Math.floor(((c - step * 3) / hangLen) * 3))), BX + 62, 226, 34, PAL.white);
          } else label(g, '…는 뻥이야~', BX, 200, 34, PAL.white);
        }
        // 가짜 끝: 진짜 성공 화면과 같은 글씨가 잠깐 떴다가 "…는 아직이야!"
        if (fakeWin) {
          label(g, '잘 참았다!', BX, 200 - hop(fk, 220, 10), 46, PAL.yellow);
          label(g, '칫…', BX + 110, BY - 70, 24, PAL.white);
        } else if (fk >= fakeWinLen && fk < fakeLen) {
          label(g, '…는 아직이야!', BX, 200 - hop(fk - fakeWinLen, 180, 8), 34, PAL.white);
        }
        if (growing) bubble(g, '나 커진다~ 눌러 봐!', 226, 232);
        const sgn = t - signAt;
        if (sgn >= 0 && sgn < signLen) {
          const on = Math.floor(sgn / 110) % 2 === 0;
          const sx = BX + Math.sin(t / 50) * 2; // 살랑(±2px — 가운데 맞춤 허용 폭 안)
          // 매달린 도트 팻말(줄 2개) + 아래 화살표 — 위에서 툭 떨어져 한 번 출렁(0.2초), 끝날 땐 도로 올라간다
          const drop = Math.round((-36 * (1 - easeBack(span(sgn, 0, 200))) - 36 * easeIn(span(sgn, signLen - 100, signLen))) / 2) * 2;
          g.fillStyle = INK;
          g.fillRect(Math.round(sx / 2) * 2 - 72, 90, 4, 44 + drop);
          g.fillRect(Math.round(sx / 2) * 2 + 68, 90, 4, 44 + drop);
          const sf = pxSign(g, ...frameFor(sx - 128, 130 + drop, 256, 82, '지금 눌러!', 42, { depth: 2 }), '', { kind: on ? 'butter' : 'peach' });
          label(g, '지금 눌러!', sf.cx, sf.cy, 42, PAL.red);
          const ay = 222 + drop + (on ? 0 : 10);
          pixelLayer(g, (p) => poly(p, [[sx - 22, ay], [sx + 22, ay], [sx + 22, ay + 26], [sx + 40, ay + 26], [sx, ay + 62], [sx - 40, ay + 26], [sx - 22, ay + 26]], on ? PAL.yellow : PAL.orange, 4), { box: { x: sx - 46, y: ay - 6, w: 92, h: 76 } });
        }
        const inCue = (c >= 0 && c < step * 3 + hangLen) || (sgn >= 0 && sgn < signLen) || (fk >= 0 && fk < fakeLen) || growing;
        if (!inCue && t > 300 / speed) {
          const i = Math.floor(t / (900 / speed));
          bubble(g, PLEAS[(pleaStart + i) % PLEAS.length], 236, 268);
        }
      }

      // 결과
      if (failed) {
        const k = Math.min(1, since / 180);
        // 커지는 폭발: 노란 골짜기가 글씨를 담을 만큼 커진 뒤에 "펑!"(그 전엔 폭발만)
        // 작게, 버튼 바로 위에(예전엔 화면 가운데를 크게 덮었다): 통 튀어나왔다가 살짝 줄어 자리 잡는다
        // 눌려 들어간 뚜껑이 폭발 그림에 다 가려지지 않게 폭발은 뚜껑 윗부분에(아래쪽 뚜껑·앞 테가 보인다)
        burstLabel(g, '펑!', BX, BY - 76, { r: 30 + 34 * k, size: 30, minSize: 22, spikes: 10, back: (p) => burst(p, BX, BY - 76, 44 + 38 * k, PAL.orange, 12) });
        // 경광등
        if (drawPic(g, 'dontpress/siren', BX, 112, 64, 71, { alpha: alarm ? 1 : 0.75 })) {
          if (alarm) {
            pixelLayer(g, (p) => {
              line(p, BX - 44, 96, BX - 74, 76, 6, PAL.yellow);
              line(p, BX + 44, 96, BX + 74, 76, 6, PAL.yellow);
            }, { box: { x: BX - 80, y: 70, w: 160, h: 32 } });
          }
        } else {
        box(g, BX - 26, 98, 52, 20, 6, '#5b6470', 4);
        g.beginPath();
        g.ellipse(BX, 98, 26, 30, 0, Math.PI, Math.PI * 2);
        g.fillStyle = alarm ? '#ff3040' : '#ff9aa0';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
        if (alarm) {
          line(g, BX - 40, 70, BX - 70, 50, 6, PAL.yellow);
          line(g, BX + 40, 70, BX + 70, 50, 6, PAL.yellow);
        }
        }
        label(g, '삐용삐용!', BX, 190, 40, PAL.yellow);
      } else if (won) {
        label(g, '잘 참았다!', BX, 200 - hop(since, 240, 12), 46, PAL.yellow);
        label(g, '칫…', BX + 110, BY - 70, 24, PAL.white);
        sparkles(g, BX, 196, since - 200, { n: 5, r: 110 });
      }

      // 나: 받침대 오른쪽에 서서 버튼 쪽으로 몸이 기울고 손이 근질근질 다가간다
      // 그리는 y만 장면 자료(scene.json 의 ground)만큼 옮긴다 — 무대 바닥 앞 끝에 걸치지 않게. 판정과 무관.
      g.save();
      g.translate(0, scene.dy('ground'));
      const cueOn = (t - signAt >= 0 && t - signAt < signLen) || fakeWin;
      const shake = !game.done ? Math.sin(t / 30) * (1 + nervous * 2) : 0;
      // "지금 눌러!" 때 놀람 표시는 아래에서 머리 위 '!'로 따로 — 앞모습 surprised 의 '!'는 왼쪽 팻말 글씨를 덮는다(SE)
      const mood = failed ? 'ouch' : won ? 'happy' : 'focus';
      // 기울기: 시간이 갈수록, "지금 눌러!" 때 더 끌려간다. 누르고 나면 화들짝 뒤로.
      // 버튼 쪽으로 조금씩 다가간다
      const creep = failed ? -56 : won ? 0 : -nervous * 12 - (cueOn ? 8 : 0);
      const lean = failed ? 0.08 * Math.min(1, since / 120) : won ? 0 : -(0.05 + nervous * 0.08 + (cueOn ? 0.08 : 0)) + Math.sin(t / 30) * 0.01;
      // 손이 근질근질: 유혹이 커지면(후반·"지금 눌러!") 옆모습 grab 으로 두 팔이 버튼 쪽으로 뻗는다.
      // 참아 내면 만세, 눌러 버리면 앞모습 어질.
      const reach = failed ? 1 : won ? 0 : Math.min(1, nervous * 0.7 + (cueOn ? 0.4 : 0));
      const pose = won ? 'cheer' : !failed && reach >= 0.55 ? 'grab' : undefined;
      // 흐름(그리기 전용): 속임수가 시작되는 순간 움찔 폴짝(4px) · 눌러 버리면 화들짝 뛰어 뒤로 물러나 출렁 · 끝까지 참으면 "휴~" 하고 푹 꺼졌다가 폴짝 만세
      const cueT = t - signAt >= 0 && t - signAt < signLen ? t - signAt : fakeWin ? fk : -1;
      const up = failed ? hop(since, 260, 14) : won ? hop(since - 260, 240, 12) : hop(cueT, 160, 4);
      const sq = failed ? (since < 260 ? -0.06 : wobble(since - 260, 240, 0.14)) : won ? (since < 260 ? 0.14 * Math.sin((since / 260) * Math.PI) : since < 500 ? -0.06 : wobble(since - 500, 220, 0.12)) : 0;
      const back = failed ? 6 * easeOut(span(since, 0, 260)) : 0; // 넓은 캐릭터(말·뱀)도 오른쪽 끝에 붙지 않게 조금만 물러난다
      if (failed) dustPuff(g, ME.x + creep + back, ME.y + 2, since - 260, { n: 4, size: 3, spread: 24 });
      if (won) dustPuff(g, ME.x, ME.y + 2, since - 500, { n: 4, size: 3, spread: 24 });
      g.save();
      g.translate(ME.x + creep + shake + back, ME.y - up);
      g.rotate(lean);
      bean(g, 0, 0, ME.s, { color: PAL.me, mood, flip: true, look: -1, squash: sq, pose: won && since < 260 ? undefined : pose });
      g.restore();
      if (cueOn && !game.done) label(g, '!', ME.x + creep + 18, ME.y - 150 * ME.s, 30, PAL.red); // 머리 위(팻말 글씨와 안 겹치게)
      const head = ME.y - 108 * ME.s;
      if (!game.done) {
        // 식은땀
        const dy = (t / 6) % 30;
        const sx = ME.x + 46;
        pixelLayer(g, (g) => {
        g.beginPath();
        g.moveTo(sx, head + 20 + dy);
        g.quadraticCurveTo(sx + 8, head + 36 + dy, sx, head + 40 + dy);
        g.quadraticCurveTo(sx - 8, head + 36 + dy, sx, head + 20 + dy);
        g.fillStyle = '#9fdcff';
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = INK;
        g.stroke();
        }, { box: { x: sx - 12, y: head + 16 + dy, w: 24, h: 30 } });
      }
      if (failed) {
        pxDisc(g, ME.x + 10, head + 10, 7, 'rgba(40,30,40,0.6)', { ink: null });
        pxDisc(g, ME.x + 36, head + 2, 6, 'rgba(40,30,40,0.6)', { ink: null });
        label(g, '앗!', ME.x + 30, head - 14, 26, PAL.white);
      }
      g.restore();
    };
    return game;
  },
};
