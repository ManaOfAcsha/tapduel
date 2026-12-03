import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pic, pixelLayer, pxDisc, pxFoot, pxFrame, pxIcon, pxMap, scene , wobble, hop, dustPuff, sparkles, burstLabel , easeOut , span , popScale } from './art.js';

// 연습실 큰 거울. 먼저 거울 속 내가 제멋대로 "짝! 짝짝!" 하고 손을 번쩍 든다(3~4번, 간격은 판마다 다름).
// "이제 너!" 뒤에 내가 같은 리듬으로 손을 든다. 언제 시작해도 되고(1.5초 안), 박자판·메트로놈이 없다 —
// 탭 사이 "간격"이 거울 속 나와 같아야 한다(상대 박자라 폰 지연은 손해 없음). 간격 하나 허용 MAXE(하나는 SLOP까지 봐줌),
// 평균 오차 AVG 이하면 성공. 허용은 원래 간격에 비례하되 빠를수록 √속도로만 줄고 ms 바닥이 있다.
// 거울 속 내가 하는 동안 탭 = 반칙. (문제는 seed로 두 폰이 똑같이 만든다 — 상대 화면은 표시만.)
const MIR = { x: 136, y: 300, w: 196, h: 300 }; // 거울 유리 가운데
// 금테 위 장식(보석 박힌 문장): 밋밋한 둥근 테가 진짜 거울로 보이게
const CREST_PAL = { k: INK, y: '#f6d77a', h: '#fff6c8', r: '#e8636f', p: '#ffc9cb' };
const CREST = [
  '.......kkk.......',
  '......kyyyk......',
  '...kkkkyhykkkk...',
  '..kyyykkkkkyyyk..',
  '.kyhykkrrrkkyhyk.',
  'kyyykkrprrrkkyyyk',
  '.kyykkrrrrrkkyyk.',
  '..kkk.krrrk.kkk..',
  '.......kkk.......',
];
// 생성 금테(mirror/frame): 유리 자리가 뚫린 덧그림. FRAME_OPEN = 뚫린 자리(그림 크기 대비 비율, art/raw/mirror/bake.py 가 찍어 준 값).
// 테가 두꺼워서 머리 위 안내 글씨에 닿지 않게 유리 윗변만 14 내린다(거울 속 캐릭터·판정과 무관 — 그림만).
const FRAME_OPEN = { x0: 0.1263, x1: 0.8737, y0: 0.1094, y1: 0.9053 };
const GLASS = { x: MIR.x - MIR.w / 2, y: MIR.y - MIR.h / 2 + 14, w: MIR.w, h: MIR.h - 14 };
const FRAME_W = GLASS.w / (FRAME_OPEN.x1 - FRAME_OPEN.x0);
const FRAME_H = GLASS.h / (FRAME_OPEN.y1 - FRAME_OPEN.y0);
const MIR_FLOOR = MIR.y + MIR.h / 2 - 28; // 거울 속 바닥
const FLOOR = 600;
const ME_X = 290;
const ME_S = 1.4;
const GAPS = [220, 330, 480, 650];
const NOTE_Y = 530; // 발자국 두 줄(위 = 거울 속 나, 아래 = 나)의 가운데
const NOTE_X0 = 36;
const NOTE_W = 160;

function makePattern(rng) {
  for (;;) {
    const n = rng() < 0.5 ? 3 : 4;
    const gaps = [];
    for (let i = 0; i < n - 1; i++) gaps.push(GAPS[Math.floor(rng() * GAPS.length)]);
    if (Math.max(...gaps) / Math.min(...gaps) >= 1.9) return gaps;
  }
}

export default {
  id: 'mirror',
  name: '거울 흉내',
  verb: '똑같이!',
  hint: '거울 속 나와 같은 간격으로 탭',
  input: 'rhythm', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 7000,
  assets: ['bg', 'frame'],
  format: (score) => `오차 ${Math.round(-score)}ms`,
  create({ rng, speed, fx, sendLive }) {
    const gaps = makePattern(rng).map((x) => x / speed);
    const n = gaps.length + 1;
    const SH0 = 650 / speed;
    const show = [SH0];
    for (const d of gaps) show.push(show[show.length - 1] + d);
    const CUE = show[n - 1] + 600 / speed; // "이제 너!"
    const START_BY = CUE + 1500 / speed; // 첫 탭은 이때까지
    const rs = Math.sqrt(speed); // 원래 간격 d·speed 에 대해 허용 ∝ 1/√속도 = d·√속도
    const MAXE = gaps.map((d) => Math.max(100, 0.32 * d * rs)); // 간격 하나 허용 한계
    const SLOP = MAXE.map((m) => 1.4 * m); // 한 간격은 여기까지 봐준다
    const total = gaps.reduce((a, b) => a + b, 0);
    const AVG = Math.max(60, (0.17 * total * rs) / gaps.length); // 평균 허용
    let sloppy = 0;

    const taps = []; // 내 탭 시각
    const errs = [];
    let failAt = null;
    let foul = false;
    let oppTaps = 0;
    let showSeen = 0;
    let cueSeen = false;
    const game = makeGame();

    const fail = (t, note) => {
      failAt = t;
      fx.shake(5, 200);
      game.finish(false, 0, note);
    };

    game.press = (t) => {
      if (game.done) return;
      if (t < CUE) {
        foul = true;
        taps.push(t);
        return fail(t, '거울 속 내 차례였어!');
      }
      taps.push(t);
      sendLive?.({ c: taps.length });
      fx.sfx('pop');
      const k = taps.length - 1;
      if (k === 0) return;
      const my = t - taps[k - 1];
      const e = my - gaps[k - 1];
      errs.push(Math.abs(e));
      if (Math.abs(e) > SLOP[k - 1]) return fail(t, e < 0 ? '너무 빨랐다!' : '너무 느렸다!');
      if (Math.abs(e) > MAXE[k - 1] && ++sloppy > 1) return fail(t, '리듬이 조금 달라!');
      if (taps.length === n) {
        const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
        if (mean > AVG) return fail(t, '리듬이 조금 달라!');
        fx.sfx('star');
        game.finish(true, -Math.round(mean), mean < 30 ? '거울인 줄!' : '똑같이 했다!');
      }
    };

    game.update = (t) => {
      if (game.done) return;
      while (showSeen < n && t >= show[showSeen]) { showSeen++; fx.sfx('pop'); }
      if (!cueSeen && t >= CUE) { cueSeen = true; fx.sfx('go'); }
      if (!taps.length && t > START_BY) return fail(t, '안 따라 했다!');
      const k = taps.length;
      if (k > 0 && k < n && t > taps[k - 1] + gaps[k - 1] + SLOP[k - 1]) fail(t, '박자를 놓쳤다!');
    };

    game.bot = ({ gauss }) => {
      // 사람처럼: 신호 보고 조금 뒤에 시작, 간격은 길수록 크게 흔들린다(약 11%) + 손 떨림.
      // 리듬은 머릿속 간격(조금 틀리게 기억) + 매 탭 손 떨림. 폰 지연은 모든 탭에 똑같이 붙는다.
      const lag = phoneLag(gauss);
      const plan = [CUE + Math.max(200, gauss(380, 90))];
      for (const d of gaps) plan.push(plan[plan.length - 1] + d * (1 + gauss(0, 0.08)));
      const at = plan.map((a) => a + lag + gauss(0, 35));
      for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 60);
      return (t) => at.some((a) => t >= a && t < a + 40);
    };

    game.onLive = (data) => { oppTaps = data?.c ?? oppTaps; };

    // 리듬 점 위치: 첫 탭 기준 상대 시간
    const nx = (dt) => NOTE_X0 + (dt / total) * NOTE_W;

    game.draw = (g, t) => {
      const tt = failAt ?? t;
      if (!drawPic(g, 'mirror/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        g.fillStyle = '#f7d6e6';
        g.fillRect(0, 0, 360, 640);
        g.fillStyle = '#d9b08a';
        g.fillRect(0, 470, 360, 170);
        line(g, 0, 300, 360, 300, 6, PAL.wood);
      }

      // 거울 받침 + 틀
      // 받침·금테·유리: 둥근 모서리를 도트 층으로(움직이지 않으니 캐시)
      const framed = !!pic('mirror/frame');
      if (framed) {
        // 받침 + 유리(금테 그림이 가장자리를 덮으므로 3px 넉넉히)
        pixelLayer(g, (p) => {
          box(p, MIR.x - 18, MIR.y + MIR.h / 2 + 4, 36, 70, 6, PAL.woodDark);
          ellipse(p, MIR.x, MIR.y + MIR.h / 2 + 76, 52, 10, PAL.woodDark);
          p.fillStyle = '#cfe9f5';
          p.fillRect(GLASS.x - 3, GLASS.y - 3, GLASS.w + 6, GLASS.h + 6);
        }, { cache: 'mirror-stand', box: { x: MIR.x - MIR.w / 2 - 20, y: MIR.y - MIR.h / 2 - 20, w: MIR.w + 40, h: MIR.h + 120 } });
      } else {
      pixelLayer(g, (p) => {
        box(p, MIR.x - 18, MIR.y + MIR.h / 2 + 4, 36, 70, 6, PAL.woodDark);
        ellipse(p, MIR.x, MIR.y + MIR.h / 2 + 76, 52, 10, PAL.woodDark);
        box(p, MIR.x - MIR.w / 2 - 14, MIR.y - MIR.h / 2 - 14, MIR.w + 28, MIR.h + 28, 40, '#e9b94a', 5);
        box(p, MIR.x - MIR.w / 2 - 6, MIR.y - MIR.h / 2 - 6, MIR.w + 12, MIR.h + 12, 34, '#f6d77a', 0);
        box(p, MIR.x - MIR.w / 2, MIR.y - MIR.h / 2, MIR.w, MIR.h, 30, '#cfe9f5', 4);
      }, { cache: 'mirror-frame', box: { x: MIR.x - MIR.w / 2 - 20, y: MIR.y - MIR.h / 2 - 20, w: MIR.w + 40, h: MIR.h + 120 } });

      pxMap(g, CREST, CREST_PAL, MIR.x - 17, MIR.y - MIR.h / 2 - 20);
      pxMap(g, CREST.slice().reverse(), CREST_PAL, MIR.x - 17, MIR.y + MIR.h / 2 + 2);
      }

      const mySwing = (at) => at !== undefined && tt - at >= 0 && tt - at < 170;
      // 흐름(그리기 전용): 한 박자 = 그 순간 두 팔을 들며 폴짝(몸 늘임) → 착지 출렁 + 발밑 먼지. 거울 속 나도 똑같이(흉내). 박자 순간 자체는 그대로다.
      const beat = (at) => {
        const d = at === undefined ? -1 : tt - at;
        if (d < 0) return { d: -1, up: 0, sq: 0 };
        return { d, up: hop(d, 200, 12), sq: d < 200 ? -0.08 * Math.sin((d / 200) * Math.PI) : wobble(d - 200, 200, 0.12) };
      };
      const lastMy = taps.filter((a) => a <= tt).pop();
      // 실패 흐름(그리기 전용): 판 시계(tt)는 실패 순간에 멈추므로 든 팔이 그대로 굳는다 → 진짜 시계로 흐른 시간(failD)으로 푼다.
      //   팔 든 채 멈칫(0.17초) → 깜짝 움찔(뒤로 젖힘) → 어깨가 축. 거울 속 나는 한 박자 늦게 따라 하고 "?" 를 띄운다.
      const failD = game.done && !game.result.success ? t - (failAt ?? t) : -1;
      const flow = (d) => (d < 0 ? { sq: 0, lean: 0, mood: null } : {
        sq: wobble(d - 170, 260, 0.13) + 0.07 * easeOut(span(d, 620, 800)),
        lean: d < 170 ? 0 : -0.1 * Math.sin(span(d, 170, 520) * Math.PI),
        mood: d < 170 ? null : d < 520 ? 'surprised' : 'sad',
      });
      const myUp = mySwing(lastMy) && !foul && !(failD >= 170);
      const lastShow = show.filter((a) => a <= tt).pop();
      const showUp = tt < CUE && mySwing(lastShow);

      // 거울 속 나 (유리 안에만): 보여 줄 땐 혼자 움직이고, 내 차례엔 나를 따라 한다
      g.save();
      g.beginPath();
      if (framed) g.rect(GLASS.x - 2, GLASS.y - 2, GLASS.w + 4, GLASS.h + 4);
      else g.rect(MIR.x - MIR.w / 2 + 6, MIR.y - MIR.h / 2 + 6, MIR.w - 12, MIR.h - 12);
      g.clip();
      pixelLayer(g, (p) => ellipse(p, MIR.x, MIR_FLOOR + 30, 140, 40, '#b8dcee', 0), { cache: 'mirror-floor', box: { x: MIR.x - MIR.w / 2, y: MIR_FLOOR - 12, w: MIR.w, h: 84 } });
      let rMood = 'focus';
      const rf = flow(foul ? -1 : failD - 120);
      if (game.done) rMood = game.result.success ? 'happy' : rf.mood ?? 'sad';
      else if (tt < CUE) rMood = showUp ? 'happy' : 'focus';
      const rUp = tt < CUE ? showUp : mySwing(lastMy) && !foul && !(failD >= 290);
      const rb = beat(tt < CUE ? lastShow : foul ? undefined : lastMy);
      dustPuff(g, MIR.x, MIR_FLOOR + 2, rb.d - 200, { n: 3, size: 3, spread: 22, dur: 300 });
      bean(g, MIR.x, MIR_FLOOR - rb.up, 1.35, { color: PAL.me, mood: rMood, flip: false, look: 1, squash: rb.sq + rf.sq, lean: rf.lean, pose: rUp ? 'reach' : undefined });
      if (!foul && failD >= 660 && failD < 1700) label(g, "?", MIR.x + 58, MIR_FLOOR - 150 - 6 * popScale(failD - 660), 30, PAL.white);
      if (showUp) burstLabel(g, '', MIR.x, MIR_FLOOR - 176, { r: 18, pop: rb.d, fill: PAL.yellow, spikes: 8 });
      if (tt < CUE && rb.d >= 0 && rb.d < 420) sparkles(g, MIR.x - 10, MIR.y - 20, rb.d, { n: 4, r: 96, period: 420 }); // 거울이 반짝
      // 유리 반짝임
      pixelLayer(g, (p) => {
        p.fillStyle = '#fff';
        p.beginPath();
        p.moveTo(MIR.x - 70, MIR.y - MIR.h / 2);
        p.lineTo(MIR.x - 30, MIR.y - MIR.h / 2);
        p.lineTo(MIR.x - 110, MIR.y + 40);
        p.lineTo(MIR.x - 110, MIR.y - 20);
        p.closePath();
        p.fill();
      }, { cache: 'mirror-shine', alpha: 0.28, box: { x: MIR.x - 120, y: MIR.y - MIR.h / 2, w: 100, h: MIR.h / 2 + 50 } });
      g.restore();
      // 금테는 유리·거울 속 캐릭터 위에 덮는다(뚫린 자리 = GLASS)
      if (framed) drawPic(g, 'mirror/frame', GLASS.x - FRAME_OPEN.x0 * FRAME_W, GLASS.y - FRAME_OPEN.y0 * FRAME_H, FRAME_W, FRAME_H, { anchor: 'topleft' });

      // 나: 거울 오른쪽 앞, 거울을 본다
      let mood = 'focus';
      const mf = flow(foul ? -1 : failD);
      if (game.done) mood = game.result.success ? 'happy' : foul ? 'ouch' : mf.mood ?? 'sad';
      else if (tt < CUE && showUp) mood = 'surprised';
      // 그리는 y만 이 배경의 마루 앞 가장자리(scene.json 의 floor 선)에 맞춘다 — 판정과 무관
      g.save();
      g.translate(0, scene.dy('floor'));
      const mb = beat(foul ? undefined : lastMy);
      const cueD = tt - CUE; // "이제 너!" — 준비 들썩
      dustPuff(g, ME_X, FLOOR + 2, mb.d - 200, { n: 3, size: 3, spread: 24, dur: 300 });
      bean(g, ME_X, FLOOR - mb.up - (taps.length ? 0 : hop(cueD, 180, 6)) - hop(failD, 200, 6), ME_S, { color: PAL.me, mood, flip: true, look: -1, squash: mb.sq + mf.sq, lean: mf.lean, pose: myUp ? 'reach' : undefined });
      if (myUp) burstLabel(g, '', ME_X, FLOOR - 168, { r: 16, pop: mb.d, fill: PAL.yellow, spikes: 8 });
      g.restore();

      // 리듬 발자국(회장 피드백: 점 대신 캐릭터 발자국): 왼→오른쪽으로 걸어간 자국, 왼발·오른발 번갈아.
      // 위 줄 = 거울 속 나(반투명 — 거울에 비친 자국), 아래 줄 = 진짜 나(진하게, 찍을 때 "콩"). 둘 다 내 캐릭터 발.
      pxFrame(g, NOTE_X0 - 22, NOTE_Y - 38, NOTE_W + 44, 76, { color: 'cream' });
      const step = (i, x, y, opts) => pxFoot(g, PAL.me, x, y + (i % 2 ? 4 : -4), 24, { rot: Math.PI / 2, flip: i % 2 === 1, ...opts });
      for (let i = 0; i < n; i++) {
        if (tt < show[i]) break;
        step(i, nx(show[i] - SH0), NOTE_Y - 17, { alpha: 0.5, age: tt - show[i] });
      }
      if (taps.length && !foul) {
        taps.forEach((a, i) => {
          if (a > tt) return;
          const x = Math.min(NOTE_X0 + NOTE_W + 4, nx(a - taps[0]));
          step(i, x, NOTE_Y + 17, { age: tt - a });
        });
      }

      if (!game.done) {
        const head = tt < CUE ? '거울 속 나를 봐!' : '이제 너! 똑같이';
        label(g, head, 180, 110 - hop(tt - CUE, 200, 8), 26, tt < CUE ? PAL.white : PAL.orange);
      } else if (foul) {
        label(g, '반칙!', 180, 110, 40, PAL.red);
      } else if (game.result.success) {
        pxIcon(g, 'star', MIR.x + 80, MIR.y - 140, 3);
      }
      if (oppTaps && !game.done) {
        for (let i = 0; i < oppTaps; i++) pxDisc(g, 330 - i * 14, 92, 5, PAL.opp);
      }
    };
    return game;
  },
};
