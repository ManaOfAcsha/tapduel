import { makeGame } from './util.js';
import { PAL, INK, bean, box, burst, circle, drawPic, ellipse, ground, label, line, pixelLayer, pxDisc, pxFrame, pxIcon, pxLine, pxTag, sky, frameFor , wobble, hop, popScale, dustPuff, sparkles, burstLabel } from './art.js';
import { duetLedger, judgeInput } from './duetkit.js';

// 눈치 게임 (판정형 2인). 등불이 1번부터 하나씩 켜진다. 탭하면 지금 켜진 번호를 가져간다(한 번만).
//   - 번호가 높은 사람이 이긴다. 같은 번호면 비김(둘 다 성공, 별 없음).
//   - 두 사람이 0.2초 안에 같이 누르면 둘 다 꽝 — "눈치 실패".
//   - 등불은 숨은 때(4~6번 사이, seed)에 바람에 다 꺼진다. 꺼지기 전에 못 가져가면 꽝. 꺼지기 직전엔 등불이 흔들린다(단서).
//   - 첫 등불이 켜지기 전에 누르면 꽝(연타·꾹 막기).
// 상대가 몇 번을 가져갔는지 실시간으로 보인다 → 기다리면 더 높은 번호를 노릴 수 있지만, 바람과 겹침이 무섭다.
// 판정은 서버가 두 폰의 누른 시각(각 폰의 라운드 시작 기준)으로 한 번만 한다. 0.2초 창은 시계 맞추기 오차보다 넉넉하다.

const N = 6;
const FEET = 570;
const S = 1.4;
const X = [96, 264]; // 화면 왼쪽 = 나
const COLLIDE = 200;

function params(rng, speed) {
  const t0 = 500 / speed;
  const step = 650 / speed;
  const burn = t0 + step * (3 + rng() * 3); // 4·5·6번 등불이 켜져 있는 동안 어딘가
  return { t0, step, burn, warn: 600 / speed };
}
const litAt = (P, n) => P.t0 + (n - 1) * P.step;
const numberAt = (P, t) => (t < P.t0 ? 0 : Math.min(N, Math.floor((t - P.t0) / P.step) + 1));

/** 한 사람의 가져가기: 첫 누름. 없거나 꺼진 뒤면 null. 첫 등불 전이면 n=0(꽝). */
function claimOf(P, list) {
  const at = list[0];
  if (at === undefined || at >= P.burn) return null;
  return { at, n: numberAt(P, at) };
}

/** 두 사람 결과 (판정·화면 공용). 아직 모르는 쪽은 claim이 null. */
function outcome(P, claims) {
  const v = claims.map((c) => c?.n ?? 0);
  const clash = claims[0] && claims[1] && v[0] > 0 && v[1] > 0 && Math.abs(claims[0].at - claims[1].at) <= COLLIDE;
  if (clash) return { clash, v: [0, 0] };
  return { clash: false, v };
}

export default {
  id: 'nunchi',
  name: '눈치 게임',
  verb: '지금?!',
  hint: '높은 번호를 가져가! 같이 누르면 꽝',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5200,
  duet: true,
  assets: ['bg', 'lantern'],
  format: (score) => `${score}번 등불`,
  judge(input) {
    const { rng, presses } = judgeInput(input);
    const P = params(rng, input.speed);
    const claims = presses.map((l) => claimOf(P, l));
    const { clash, v } = outcome(P, claims);
    return [0, 1].map((s) => {
      const o = 1 - s;
      const why = clash ? '같이 눌렀다! 꽝' : !claims[s] ? '등불이 꺼졌다' : claims[s].n === 0 ? '너무 일찍!' : '';
      if (v[s] === 0) return { success: false, score: 0, note: why };
      if (v[s] < v[o]) return { success: false, score: v[s], note: `${v[s]} < ${v[o]}` };
      return { success: true, score: v[s], note: v[s] === v[o] ? '비김' : `${v[s]} > ${v[o]}` };
    });
  },
  create({ rng, speed, slot = 0, fx, sendLive }) {
    const P = params(rng, speed);
    const L = duetLedger({ slot, sendLive });
    const { me, op } = L;
    const game = makeGame();
    let verdict = null;
    let lastLit = 0;
    let oppSeen = false;
    const claims = () => L.presses.map((l) => claimOf(P, l));

    game.press = (t) => {
      if (game.done || L.presses[me].length) return; // 한 번만 가져간다
      L.mine(t);
      fx.sfx(t < P.t0 ? 'hit' : 'ding');
    };
    game.onLive = (d) => { L.live(d); };
    game.onVerdict = (mine) => { verdict = mine; };
    game.update = (t) => {
      L.tick(t);
      const n = t < P.burn ? numberAt(P, t) : lastLit;
      if (n > lastLit) {
        lastLit = n;
        fx.sfx('blip');
      }
      const c = claims();
      if (c[op] && !oppSeen) {
        oppSeen = true;
        fx.sfx('tap');
      }
      const settled = c[0] && c[1] && t >= Math.max(c[0].at, c[1].at) + COLLIDE;
      if (!game.done && (t >= P.burn || settled)) {
        if (t >= P.burn) {
          fx.sfx('whoosh');
          fx.shake(4, 200);
        }
        const { clash, v } = outcome(P, c);
        if (clash) fx.shake(8, 250);
        game.finish(v[me] > 0 && v[me] >= v[op], v[me], clash ? '같이 눌렀다! 꽝' : '');
      }
    };
    // 봇: 3~5번 중 하나를 노리고 기다린다. 상대가 가져가면 그다음 번호를 노리고, 등불이 흔들리면 서둘러 가져간다.
    game.bot = ({ gauss, random }) => {
      const r = random();
      const target = r < 0.25 ? 3 : r < 0.7 ? 4 : 5;
      const base = litAt(P, target) + Math.max(120, gauss(320, 140));
      const react = Math.max(170, gauss(300, 80));
      const panic = P.burn - P.warn + Math.max(170, gauss(300, 90));
      return (t) => {
        const mine = L.presses[me][0];
        if (mine !== undefined) return t < mine + 60;
        let at = base;
        const oc = claimOf(P, L.presses[op]);
        if (oc) {
          const seenAt = L.seen[op][0];
          const next = oc.n + 1;
          // 상대보다 한 칸 위 — 6번까지 갔으면 같은 번호(비김)라도
          at = next > N ? seenAt + react : Math.max(seenAt + react, litAt(P, next) + react * 0.7);
        }
        return t >= Math.min(at, panic);
      };
    };

    const LX = (n) => 40 + (n - 1) * 56;
    const LY = 190;
    game.draw = (g, t) => {
      if (!drawPic(g, 'nunchi/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
        sky(g, '#1f1d45', '#3a3470');
        ground(g, 420, '#8a7f74', '#6f655c');
      }
      const out = t >= P.burn;
      const windy = !out && t >= P.burn - P.warn;
      const c = claims();
      const res = outcome(P, c);
      // 그리기 전용 시계: 결과가 난 뒤 흐른 시간(둘 다 가져가고 0.2초 뒤, 아니면 바람에 꺼진 때)
      const doneT = Math.min(P.burn, c[0] && c[1] ? Math.max(c[0].at, c[1].at) + COLLIDE : Infinity);
      const dd = game.done || out ? t - doneT : -1;
      // 줄과 등불
      g.fillStyle = INK;
      g.fillRect(0, LY - 42, 360, 4);
      for (let n = 1; n <= N; n++) {
        const lit = !out && t >= litAt(P, n);
        const sway = windy ? Math.sin(t / 60 + n) * 0.35 : Math.sin(t / 700 + n) * 0.05;
        const x = LX(n) + Math.sin(sway) * 30;
        const y = LY + (1 - Math.cos(sway)) * 30;
        pxLine(g, LX(n), LY - 40, x, y - 24, INK, 1);
        if (lit) {
          g.globalAlpha = 0.35 + 0.1 * Math.sin(t / 90 + n);
          pxDisc(g, x, y, 34, PAL.yellow, { ink: null });
          g.globalAlpha = 1;
        }
        // 켜지는 순간 통 부풀었다 돌아온다(0.16초) · 바람에 꺼지는 순간 살짝 움츠림
        const ld = lit ? t - litAt(P, n) : -1;
        const pk = lit ? 1 + 0.16 * Math.sin(Math.min(1, ld / 160) * Math.PI) : out ? 1 - 0.1 * Math.sin(Math.min(1, (t - P.burn) / 200) * Math.PI) : 1;
        if (!drawPic(g, 'nunchi/lantern', x, y, 46 * pk, 58 * pk, { rot: sway, alpha: lit ? 1 : 0.55 })) {
          ellipse(g, x, y, 22, 26, lit ? '#ff7a6b' : '#7d5f6a', 3);
        }
        label(g, `${n}`, x, y + 2, 22, lit ? PAL.white : '#b8b0c8');
        // 가져간 표시
        for (const s of [me, op]) {
          if (c[s]?.n === n) {
            const dy = s === me ? 46 : 70;
            pxTag(g, x, y + dy - Math.round(hop(t - c[s].at, 180, 8) / 2) * 2, s === me ? '나' : '상대', { kind: s === me ? 'p1' : 'p2' }); // 이름표가 통 붙는다
          }
        }
      }
      // 큰 숫자
      const n = out ? 0 : numberAt(P, t);
      if (out) label(g, '휘잉~ 꺼졌다!', 180, 330, 34, '#cfe8ff');
      else if (n === 0) label(g, '기다려…', 180, 330, 34, PAL.white);
      else label(g, `${n}`, 180, 330, 84 + (windy ? Math.sin(t / 40) * 6 : 0), PAL.yellow);
      if (windy) {
        for (let i = 0; i < 5; i++) {
          const k = (t / 400 + i / 5) % 1;
          g.fillStyle = 'rgba(220,240,255,0.8)';
          g.fillRect(Math.round((330 - k * 420) / 2) * 2, 118 + i * 50, 30, 4);
        }
      }
      // 두 사람
      const done = game.done || out;
      const finalV = res.v;
      for (const s of [me, op]) {
        const x = s === me ? X[0] : X[1];
        const flip = s !== me;
        const cl = c[s];
        let mood = 'focus';
        let pose;
        let look = flip ? -1 : 1;
        // 흐름(그리기 전용): 가져가는 순간 두 팔 들고 폴짝(몸 늘임) → 착지 출렁·먼지 / 바람에 꺼지면 못 가져간 쪽이 화들짝 / 같이 눌러 꽝이면 서로 뒤로 튕김
        const cd = cl ? t - cl.at : -1;
        let up = hop(cd, 220, 12);
        let sq = cd < 0 ? 0 : cd < 220 ? -0.08 * Math.sin((cd / 220) * Math.PI) : wobble(cd - 220, 220, 0.12);
        let kx = 0;
        if (out && !cl) up += hop(t - P.burn, 200, 7);
        if (res.clash && done) { kx = (flip ? 1 : -1) * 10 * Math.sin(Math.min(1, dd / 260) * Math.PI); up += hop(dd, 260, 10); }
        dustPuff(g, x, FEET + 2, cd - 220, { n: 3, size: 3, spread: 22, dur: 300 });
        if (done) {
          const won = s === me && verdict ? verdict.success : finalV[s] > 0 && finalV[s] >= finalV[1 - s];
          mood = res.clash || finalV[s] === 0 ? 'ouch' : won ? 'happy' : 'sad';
        } else if (cl) {
          mood = cl.n === 0 ? 'ouch' : 'happy';
          pose = t - cl.at < 600 ? 'reach' : undefined;
        } else {
          look = Math.sin(t / 300 + s) > 0 ? 1 : -1; // 눈치 보기
          mood = windy ? 'surprised' : 'focus';
        }
        if (cd >= 0 && cd < 220 && !pose) pose = 'reach';
        bean(g, x + kx, FEET - up, S, { color: s === me ? PAL.me : PAL.opp, mood, pose, flip, look, squash: mood === 'focus' ? 0 : sq });
        if (cl) {
          const bu = Math.round(hop(cd - 60, 180, 8) / 2) * 2; // 숫자 쪽지가 통 튀어나온다
          const b = pxFrame(g, ...frameFor(x - 24, FEET - 196 - bu, 48, 40, cl.n ? `${cl.n}` : '꽝', cl.n ? 24 : 18), { color: 'cream' });
          label(g, cl.n ? `${cl.n}` : '꽝', b.cx, b.cy, cl.n ? 24 : 18, s === me ? PAL.me : PAL.opp);
        }
        label(g, s === me ? '나' : '상대', x, FEET + 30, 20, s === me ? PAL.me : PAL.opp);
      }
      if (res.clash && done) {
        burstLabel(g, '', 180, 470, { r: 50, pop: dd, fill: PAL.red, spikes: 12 });
        if (dd >= 50) label(g, '꽝!', 180, 470, 40, PAL.white);
      }
      if (done && verdict?.success && !res.clash) {
        pxIcon(g, 'star', 180, 400 - Math.round(hop(dd, 240, 10) / 2) * 2, 4);
        sparkles(g, 180, 404, dd, { n: 4, r: 40 });
      }
    };
    return game;
  },
};
