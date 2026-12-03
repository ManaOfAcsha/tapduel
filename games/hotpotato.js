import { makeGame } from './util.js';
import { PAL, bean, charIdOf, drawPic, ellipse, gripPaw, ground, handOf, label, pixelLayer, pxOval, sky, star, burstLabel, dustPuff, speedLines, chips, joyHop, hop as hopArc, wobble, span, easeOut } from './art.js';
import { duetLedger, judgeInput } from './duetkit.js';

// 군고구마 넘기기 (판정형 2인). 뜨거운 고구마를 탭으로 상대에게 던진다.
//   - 받은 직후 잠깐(0.4초)은 손에 붙어 못 던진다(고구마가 분홍으로 반짝). 그때 누르거나, 고구마가 없을 때 누르면
//     헛손질 → 1초 손이 얼얼해 못 던진다(얼얼한 동안 또 누르면 다시 1초). 그래서 마구 누르면 계속 묶인다.
//   - 숨은 타이머(4~6초, seed)가 끝날 때 고구마를 들고 있거나 나한테 날아오는 중이면 패.
//     (처음 든 사람이 끝까지 안 던지면 그 사람이 진다 — 받는 쪽은 할 수 있는 게 없으니 공정하다.)
//   - 날아가는 시간(0.38초)이 보통 인터넷 지연보다 길어서, 상대가 던진 걸 내 화면에 늦지 않게 그릴 수 있다.
//     판정은 서버가 두 폰의 누른 시각(각 폰의 라운드 시작 기준)으로 한 번만 한다.

const FEET = 560;
const S = 1.35;
const X = [78, 282]; // 화면 왼쪽 = 나, 오른쪽 = 상대 (자리 번호와 무관하게)

function params(rng, speed) {
  const starter = rng() < 0.5 ? 0 : 1;
  const end = (4000 + rng() * 2000) / speed;
  return { starter, end, stick: 400 / speed, lock: 1000 / speed, flight: Math.max(250, 380 / speed), maxEnd: 6000 / speed };
}

/** 두 사람 누른 시각으로 upTo 시각까지 고구마를 굴린다 (판정·화면 공용) */
function replay(P, presses, upTo) {
  const ev = [];
  presses.forEach((list, s) => { for (const t of list) if (t <= upTo && t < P.end) ev.push([t, s]); });
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const st = { holder: P.starter, landAt: 0, throwAt: null, lockUntil: [0, 0], fumbleAt: [null, null], throws: 0 };
  for (const [t, s] of ev) {
    if (s === st.holder && t >= st.landAt + P.stick && t >= st.lockUntil[s]) {
      st.holder = 1 - s;
      st.throwAt = t;
      st.landAt = t + P.flight;
      st.throws++;
    } else {
      st.lockUntil[s] = t + P.lock; // 헛손질: 얼얼해서 1초 못 던짐
      st.fumbleAt[s] = t;
    }
  }
  return st;
}

export default {
  id: 'hotpotato',
  name: '군고구마 넘기기',
  verb: '넘겨라!',
  hint: '받고 반짝임이 꺼지면 탭! 마구 누르면 손이 얼얼',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 6500,
  duet: true,
  assets: ['bg', 'potato'],
  judge(input) {
    const { rng, presses } = judgeInput(input);
    const P = params(rng, input.speed);
    const st = replay(P, presses, Infinity);
    const flying = st.landAt > P.end;
    return [0, 1].map((s) => (s === st.holder
      ? { success: false, score: 0, note: flying ? '날아오는 중에 끝!' : '들고 있었다!' }
      : { success: true, score: 0, note: '넘겼다!' }));
  },
  create({ rng, speed, slot = 0, fx, sendLive }) {
    const P = params(rng, speed);
    const L = duetLedger({ slot, sendLive });
    const { me, op } = L;
    const game = makeGame();
    let verdict = null;
    let heard = 0; // 효과음 낸 던지기 수
    const view = (t) => replay(P, L.presses, t);

    game.press = (t) => {
      if (game.done) return;
      L.mine(t);
      const st = view(t);
      if (st.fumbleAt[me] === t) {
        fx.sfx('hit');
        fx.shake(3, 120);
      }
    };
    game.onLive = (d) => { L.live(d); };
    game.onVerdict = (mine) => { verdict = mine; };
    game.update = (t) => {
      L.tick(t);
      const st = view(t);
      if (st.throws > heard) {
        heard = st.throws;
        fx.sfx('whoosh');
      }
      if (t >= P.end && !game.done) {
        fx.sfx('pop');
        fx.shake(8, 250);
        const mine = st.holder === me;
        game.finish(!mine, 0, mine ? '들고 있었다!' : '넘겼다!');
      }
    };
    // 봇: 고구마가 손에 들어오고 반짝임이 꺼지면(또는 얼얼함이 풀리면) 사람 반응 시간 뒤에 던진다. 가끔 서둘러 헛손질.
    game.bot = ({ gauss, random }) => {
      let key = null;
      let at = Infinity;
      return (t) => {
        const st = view(t);
        if (st.holder !== me || t < st.landAt) return false;
        const k = `${st.landAt}|${st.lockUntil[me]}`;
        if (k !== key) {
          key = k;
          const ready = Math.max(st.landAt + P.stick, st.lockUntil[me]);
          at = random() < 0.07 ? st.landAt + P.stick * (0.3 + random() * 0.5) : ready + Math.max(140, gauss(290, 90));
        }
        return t >= at && t < at + 60;
      };
    };

    const posOf = (s) => (s === me ? X[0] : X[1]);
    game.draw = (g, t) => {
      if (!drawPic(g, 'hotpotato/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#c9b8e8', '#f4ecff');
        ground(g, 470, '#f4f8ff', '#dbe6f5');
      }
      const st = view(Math.min(t, P.end));
      const over = t >= P.end;
      const myLose = verdict ? !verdict.success : st.holder === me;
      // 캐릭터 — 한 흐름으로(그리기 전용, 팔은 늘 짧은 grab): 던질 때 몸째 숙이며 폴짝 → 고구마가 포물선 → 받는 쪽은 미리 앞발을 내밀고 살짝 젖힘
      // → 받는 순간 뒤로 밀리며 출렁(발밑 먼지) → 손 안에서 달달. 끝나면 든 쪽은 펑! 어질, 넘긴 쪽은 폴짝폴짝.
      const opts = {}; // 사람별 bean 옵션 — 고구마 쥔 손(handOf·gripPaw)이 같은 자세를 쓴다
      const place = {};
      const rd = over ? t - P.end : -1;
      const inAir = st.throwAt !== null && t < st.landAt;
      for (const s of [me, op]) {
        const flip = s !== me;
        const dir = flip ? -1 : 1;
        const col = s === me ? PAL.me : PAL.opp;
        const holding = st.holder === s && t >= st.landAt;
        const numb = !over && t < st.lockUntil[s];
        const lose = over && (s === me ? myLose : !myLose);
        const thr = st.throwAt !== null && st.holder !== s ? t - st.throwAt : 9999; // 내가 던진 뒤 흐른 시간
        const throwing = !over && thr >= 0 && thr < st.landAt - st.throwAt; // 고구마가 닿을 때까지 뻗은 채
        const incoming = !over && inAir && st.holder === s;
        const c = !over && st.holder === s && st.throws > 0 ? t - st.landAt : -1; // 받은 뒤 흐른 시간
        const tk = thr < 9999 && !over ? (thr < 50 ? thr / 50 : 1 - easeOut(span(thr, 50, 260))) : 0;
        const ck = c >= 0 && c < 260 ? 1 - easeOut(c / 260) : 0;
        const fum = st.fumbleAt[s] !== null ? t - st.fumbleAt[s] : -1;
        const joy = joyHop(over && !lose ? rd - 150 : -1, 14);
        let mood = 'focus';
        let pose = charIdOf(col) === 'snake' ? undefined : 'side'; // 기다릴 땐 마주 본 옆모습(뱀은 옆모습이 기는 그림이라 앞모습)
        if (over) { mood = lose ? 'ouch' : 'happy'; pose = undefined; }
        else if (numb) { mood = 'ouch'; pose = undefined; }
        else if (holding) { mood = 'surprised'; pose = 'grab'; }
        else if (incoming) { mood = 'surprised'; pose = 'grab'; }
        else if (throwing) pose = 'grab';
        const squash = (holding && !over ? Math.sin(t / 45) * 0.03 : 0) + (c >= 0 ? wobble(c, 260, 0.14) : 0) - 0.08 * tk + (numb && fum >= 0 ? wobble(fum, 300, 0.14) : 0) + joy.squash + (lose ? wobble(rd, 320, 0.18) : 0);
        const lean = pose === 'grab' ? 0.22 * tk - 0.14 * ck - (incoming ? 0.05 : 0) : 0;
        const x = posOf(s) + dir * Math.round(6 * tk - 5 * ck);
        const y = FEET - (thr < 9999 && !over ? hopArc(thr, 200, 5) : 0) - joy.up;
        opts[s] = { color: col, mood, flip, look: flip ? -1 : 1, pose, squash, lean };
        place[s] = { x, y };
        if (c >= 0) dustPuff(g, x - dir * 14, FEET, c, { n: 3, spread: 20, size: 3, dir: -dir });
        if (thr < 9999 && !over) dustPuff(g, x - dir * 10, FEET, thr - 200, { n: 2, spread: 14, size: 2, dur: 160 });
        if (joy.land >= 0) dustPuff(g, x, FEET, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
        bean(g, x, y, S, opts[s]);
        if (numb) {
          const h = handOf(x, y, S, opts[s]);
          pxOval(g, h.x, h.y, 16, 12, 'rgba(180,225,255,0.85)');
          label(g, '얼얼', posOf(s), FEET - 170, 18, '#9fd8ff');
        }
        label(g, s === me ? '나' : '상대', posOf(s), FEET + 30, 20, s === me ? PAL.me : PAL.opp);
      }
      // 고구마 위치: 날아가는 중이면 포물선, 아니면 든 사람 손
      const to = st.holder;
      const hand = (s) => handOf(place[s].x, place[s].y, S, opts[s]);
      let held = false;
      let px;
      let py;
      let rot = 0;
      if (st.throwAt !== null && t < st.landAt) {
        const k = (t - st.throwAt) / (st.landAt - st.throwAt);
        const a = hand(1 - to);
        const b = hand(to);
        px = a.x + (b.x - a.x) * k;
        py = a.y + (b.y - a.y) * k - Math.sin(Math.PI * k) * 130;
        rot = k * 6;
        speedLines(g, px, py, t - st.throwAt, { dir: b.x > a.x ? 'right' : 'left', dur: 160, w: 30, len: 16 }); // 휙
      } else {
        const h = hand(to);
        held = opts[to].pose === 'grab';
        // 쥔 동안: 고구마 아래 뒤쪽이 앞발 안에(앞발을 위에 다시 찍는다), 뜨거워 손 안에서 달달 떤다
        const dir = opts[to].flip ? -1 : 1;
        px = h.x + (held ? dir * 10 : 0) + (over ? 0 : Math.sin(t / 30) * 2);
        py = h.y - (held ? 12 : 8) - (!over && st.throws > 0 ? hopArc(t - st.landAt, 160, 7) : 0); // 받는 순간 손 안에서 한 번 통
      }
      const sticky = !over && t >= st.landAt && t < st.landAt + P.stick;
      if (sticky) pxOval(g, px, py, 34, 28, 'rgba(255,143,171,0.55)', { ink: null });
      // 김: 시간이 갈수록 진해진다(최대 길이 기준이라 끝나는 때를 알려 주진 않는다)
      const heat = Math.min(1, t / P.maxEnd);
      for (let i = 0; i < 3; i++) {
        const k = ((t / 600 + i / 3) % 1);
        g.globalAlpha = (1 - k) * (0.35 + 0.5 * heat);
        pxOval(g, px - 10 + i * 10 + Math.sin(t / 200 + i) * 4, py - 30 - k * 40, 6 + k * 6, 5 + k * 5, PAL.white, { ink: null });
      }
      g.globalAlpha = 1;
      if (!drawPic(g, 'hotpotato/potato', px, py, 52, 48, { rot })) {
        ellipse(g, px, py, 24, 16, '#b0476b', 3, rot);
        ellipse(g, px + 8, py - 3, 9, 7, PAL.yellow, 0, rot);
      }
      if (held) gripPaw(g, place[to].x, place[to].y, S, opts[to]); // 몸 → 고구마 → 쥔 앞발
      if (sticky) label(g, '찰싹!', posOf(to), FEET - 178, 20, PAL.pink);
      if (over) {
        // 펑! — 몽글 팡이 통 튀어나왔다 사라지고 부스러기가 튄다(계속 얼굴을 가리지 않게)
        if (rd < 420) burstLabel(g, '', px, py + 12, { r: rd < 320 ? 30 : 22, pop: rd, fill: PAL.yellow, spikes: 12 });
        chips(g, px, py, rd, { n: 6, power: 70, fall: 60, color: '#ffd95a', w: 8, h: 6 });
        label(g, '끝!', 180, 200, 56, PAL.white);
        label(g, myLose ? '내 손에 있었다…' : '넘겼다!', 180, 260, 28, myLose ? PAL.red : PAL.green);
        if (!myLose) pixelLayer(g, (p) => star(p, 180, 310, 18), { box: { x: 158, y: 288, w: 44, h: 44 } });
      } else {
        label(g, st.holder === me ? '앗 뜨거! 넘겨!' : '받을 준비…', 180, 200, 28, st.holder === me ? PAL.orange : PAL.white);
      }
    };
    return game;
  },
};
