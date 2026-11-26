import { makeGame, phoneLag } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, label, line, pixelLayer, pxDisc, pxFoot, pxFrame, pxIcon, pxMap } from './art.js';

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
  assets: ['bg'],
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
      pixelLayer(g, (p) => {
        box(p, MIR.x - 18, MIR.y + MIR.h / 2 + 4, 36, 70, 6, PAL.woodDark);
        ellipse(p, MIR.x, MIR.y + MIR.h / 2 + 76, 52, 10, PAL.woodDark);
        box(p, MIR.x - MIR.w / 2 - 14, MIR.y - MIR.h / 2 - 14, MIR.w + 28, MIR.h + 28, 40, '#e9b94a', 5);
        box(p, MIR.x - MIR.w / 2 - 6, MIR.y - MIR.h / 2 - 6, MIR.w + 12, MIR.h + 12, 34, '#f6d77a', 0);
        box(p, MIR.x - MIR.w / 2, MIR.y - MIR.h / 2, MIR.w, MIR.h, 30, '#cfe9f5', 4);
      }, { cache: 'mirror-frame', box: { x: MIR.x - MIR.w / 2 - 20, y: MIR.y - MIR.h / 2 - 20, w: MIR.w + 40, h: MIR.h + 120 } });

      pxMap(g, CREST, CREST_PAL, MIR.x - 17, MIR.y - MIR.h / 2 - 20);
      pxMap(g, CREST.slice().reverse(), CREST_PAL, MIR.x - 17, MIR.y + MIR.h / 2 + 2);

      const mySwing = (at) => at !== undefined && tt - at >= 0 && tt - at < 170;
      const lastMy = taps.filter((a) => a <= tt).pop();
      const myUp = mySwing(lastMy) && !foul;
      const lastShow = show.filter((a) => a <= tt).pop();
      const showUp = tt < CUE && mySwing(lastShow);

      // 거울 속 나 (유리 안에만): 보여 줄 땐 혼자 움직이고, 내 차례엔 나를 따라 한다
      g.save();
      g.beginPath();
      g.rect(MIR.x - MIR.w / 2 + 6, MIR.y - MIR.h / 2 + 6, MIR.w - 12, MIR.h - 12);
      g.clip();
      pixelLayer(g, (p) => ellipse(p, MIR.x, MIR_FLOOR + 30, 140, 40, '#b8dcee', 0), { cache: 'mirror-floor', box: { x: MIR.x - MIR.w / 2, y: MIR_FLOOR - 12, w: MIR.w, h: 84 } });
      let rMood = 'focus';
      if (game.done) rMood = game.result.success ? 'happy' : 'sad';
      else if (tt < CUE) rMood = showUp ? 'happy' : 'focus';
      const rUp = tt < CUE ? showUp : myUp;
      bean(g, MIR.x, MIR_FLOOR, 1.35, { color: PAL.me, mood: rMood, flip: false, look: 1, pose: rUp ? 'reach' : undefined });
      if (showUp) pixelLayer(g, (p) => burst(p, MIR.x, MIR_FLOOR - 170, 18, PAL.yellow), { box: { x: MIR.x - 30, y: MIR_FLOOR - 200, w: 60, h: 60 } });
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

      // 나: 거울 오른쪽 앞, 거울을 본다
      let mood = 'focus';
      if (game.done) mood = game.result.success ? 'happy' : foul ? 'ouch' : 'sad';
      else if (tt < CUE && showUp) mood = 'surprised';
      bean(g, ME_X, FLOOR, ME_S, { color: PAL.me, mood, flip: true, look: -1, pose: myUp ? 'reach' : undefined });
      if (myUp) pixelLayer(g, (p) => burst(p, ME_X, FLOOR - 160, 16, PAL.yellow), { box: { x: ME_X - 28, y: FLOOR - 188, w: 56, h: 56 } });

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
        label(g, head, 180, 110, 26, tt < CUE ? PAL.white : PAL.orange);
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
