import { makeGame } from './util.js';
import { PAL, INK, bean, pic, handOf, gripPaw, charK, drawTool, toolPoint, box, burst, circle, clouds, drawPic, ellipse, ground, label, line, pixelLayer, poly, pxDisc, pxFrame, pxIcon, pxLine, shadow, sky, star, burstLabel, HELD_POSES, swingTool, dustPuff, speedLines, sparkles, hop as hopArc, wobble, hitStop, span, easeIn, easeOut } from './art.js';

// 구멍 세 개에서 하나씩 튀어나온다. 그냥 두더지 → 탭해서 때리기(성공).
// 폭탄 헬멧(⚠) 두더지가 먼저 나올 수 있다 — 그때 때리면 펑. 아무것도 없을 때 휘두르면 헛방.
const HX = [92, 268, 180];
const HY = [392, 392, 500];
const RISE = 110;
// 나: 평소엔 오른쪽 아래에서 망치를 어깨에 메고 대기 → 휘두를 땐 그 구멍 옆으로 뛰어가 내리친다.
const ME_S = 1.3;
const IDLE = { x: 300, y: 592, flip: true };
// 뿅망치: 캐릭터 그림과 같은 칸으로 찍은 장난감 망치(art/src/mole-mallet.py, 15° 마다 한 장). 칸 단위: 쥔 점 → 머리 가운데 L, 머리 가운데 → 때리는 면 FACE.
const MALLET = { key: 'mole/mallet', L: 24, face: 17 };
// 연출 시간표(ms, 탭한 뒤 — 그리기 전용): 폴짝 달려감(망치를 세움) → 내리침 → 쾅! 잠깐 멈춤 → 튕김
const DASH = 90;
const T_HIT = 150; // 망치가 닿는 순간
const STOP = 40; // 맞은 순간 멈춤(잡았을 때만)
const LEAN_HIT = 0.2; // 내리칠 때 몸을 숙이는 정도
const D15 = Math.PI / 12;

export default {
  id: 'mole',
  name: '두더지 잡기',
  verb: '때려라!',
  hint: '폭탄 두더지는 참고, 진짜만 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5500,
  assets: ['bg', 'hole', 'mole', 'bombmole', 'mallet'],
  poses: [...HELD_POSES], // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `반응 ${Math.round(-score)}ms`,
  create({ rng, speed, fx }) {
    const rise = RISE / speed;
    const decoyStay = 600 / speed;
    const realStay = 900 / speed;
    const pops = [];
    let at = (600 + rng() * 700) / speed;
    let hole = Math.floor(rng() * 3);
    const decoys = Math.floor(rng() * 3); // 0~2마리
    for (let i = 0; i <= decoys; i++) {
      const real = i === decoys;
      pops.push({ hole, at, real, dur: rise * 2 + (real ? realStay : decoyStay) });
      at += rise * 2 + decoyStay + (150 + rng() * 350) / speed;
      hole = (hole + 1 + Math.floor(rng() * 2)) % 3;
    }
    const realPop = pops[pops.length - 1];
    const hitEnd = realPop.at + rise + realStay; // 내려가기 시작하면 끝

    let swing = null; // { t, hole }
    let doneAt = null;
    let outcome = null; // 'hit' | 'bomb' | 'whiff' | 'miss'
    let outHole = 0;
    const game = makeGame();

    const visible = (t) => pops.find((p) => t >= p.at && t < p.at + p.dur) ?? null;
    const end = (t, ok, kind, h, score, note) => {
      doneAt = t;
      outcome = kind;
      outHole = h;
      game.finish(ok, score, note);
    };

    game.press = (t) => {
      if (game.done) return;
      const p = visible(t);
      const h = p ? p.hole : 1;
      swing = { t, hole: h };
      fx.sfx('whoosh'); // 폴짝 — 맞는 소리·조각·흔들림은 망치가 닿는 순간(T_HIT 뒤)에 그리기 쪽에서 한 번(impact)
      if (!p) return end(t, false, 'whiff', h, 0, '헛방!');
      if (!p.real) return end(t, false, 'bomb', h, 0, '폭탄이었다!');
      if (t >= hitEnd) {
        late = true;
        return end(t, false, 'whiff', h, 0, '늦었다!');
      }
      const ms = Math.round(t - realPop.at);
      end(t, true, 'hit', h, -ms, ms < 300 ? '번개 망치!' : '쾅!');
    };
    // 망치가 닿는 순간의 소리·조각·흔들림(그리기에서 한 번만 — 판정과 무관). 한참 지난 장면을 그릴 땐(맞춤 도구·검사) 내지 않는다.
    let late = false;
    let impacted = false;
    function impact(d) {
      if (impacted || d < T_HIT) return;
      impacted = true;
      if (d > T_HIT + 300) return;
      const h = outHole;
      if (outcome === 'hit') {
        fx.sfx('chop');
        fx.shake(5, 140);
        fx.burst(HX[h], HY[h] - 50, PAL.yellow, 18);
      } else if (outcome === 'bomb') {
        fx.sfx('pop');
        fx.shake(12, 300);
        fx.burst(HX[h], HY[h] - 60, PAL.orange, 26, 1.6);
      } else {
        fx.sfx('hit');
        if (!late) fx.burst(HX[h], HY[h], PAL.dirt, 10);
      }
    }
    game.update = (t) => {
      if (game.done) return;
      if (t >= hitEnd) end(t, false, 'miss', realPop.hole, 0, '놓쳤다!');
    };
    // 사람처럼: 두더지가 보이면 반응해서 친다. 폭탄 두더지에 가끔(8%) 손이 먼저 나간다.
    game.bot = ({ gauss, random }) => {
      let pressAt = realPop.at + Math.max(180, gauss(310, 70));
      for (const p of pops) {
        if (!p.real && random() < 0.08) {
          pressAt = Math.min(pressAt, p.at + Math.max(170, gauss(280, 60)));
        }
      }
      return (t) => t >= pressAt && t < pressAt + 60;
    };

    // 0..1 — 구멍 밖으로 나온 정도
    function riseOf(p, t) {
      const u = t - p.at;
      if (u < 0 || u >= p.dur) return 0;
      if (u < rise) return u / rise;
      if (u > p.dur - rise) return (p.dur - u) / rise;
      return 1;
    }

    function drawMole(g, x, by, r, real, mood, squash = 0, hitAt = -1) {
      // 도트 그림: 아래(구멍 속)부터 솟아오른다. 맞으면 구멍 속으로 쑥 눌려 들어간다 — 그림을 납작하게 찌그러뜨리지 않는다(맞는 한순간 6% 만 stretch).
      const hasPic = !!pic(real ? 'mole/mole' : 'mole/bombmole');
      const pw = hasPic ? (real ? 104 : 94) : 104 * (1 + squash * 0.5);
      const ph = hasPic ? (real ? 85 : 126) : (real ? 86 : 126) * (1 - squash);
      const ptop = by - (real ? 92 : 130) * r + (real ? 86 : 126) * squash;
      if (drawPic(g, real ? 'mole/mole' : 'mole/bombmole', x - pw / 2, ptop, pw, ph, { anchor: 'topleft', stretch: -wobble(hitAt, 120, 0.06), peak: hitAt })) {
        if (mood === 'ouch') {
          const ey = ptop + ph * 0.42;
          pxFrame(g, x - 26, ey - 8, 52, 16, { color: '#8a6650', ink: null, light: false });
          pxLine(g, -19 + x, ey - 6, -9 + x, ey + 4, INK, 2); pxLine(g, -19 + x, ey + 4, -9 + x, ey - 6, INK, 2);
          pxLine(g, 9 + x, ey - 6, 19 + x, ey + 4, INK, 2); pxLine(g, 9 + x, ey + 4, 19 + x, ey - 6, INK, 2);
        }
        return;
      }
      const top = by - 115 * r;
      g.save();
      g.translate(x, top + 60);
      g.scale(1.15 * (1 + squash * 0.5), 1.15 * (1 - squash));
      const fur = real ? '#a0704c' : '#7a6a80';
      ellipse(g, 0, 0, 38, 54, fur, 4);
      ellipse(g, 0, 14, 24, 30, real ? '#e8c39c' : '#b8aac0', 0);
      // 앞발
      ellipse(g, -22, 30, 10, 8, '#f3b0a0', 3);
      ellipse(g, 22, 30, 10, 8, '#f3b0a0', 3);
      // 얼굴
      if (mood === 'ouch') {
        line(g, -18, -26, -8, -16, 4); line(g, -18, -16, -8, -26, 4);
        line(g, 8, -26, 18, -16, 4); line(g, 8, -16, 18, -26, 4);
      } else {
        circle(g, -13, -21, 5, INK, 0);
        circle(g, 13, -21, 5, INK, 0);
        circle(g, -11.5, -23, 1.8, PAL.white, 0);
        circle(g, 14.5, -23, 1.8, PAL.white, 0);
        if (!real) {
          line(g, -22, -34, -7, -28, 4);
          line(g, 22, -34, 7, -28, 4);
        }
      }
      ellipse(g, 0, -8, 9, 7, PAL.pink, 3);
      box(g, -6, -1, 12, 9, 2, PAL.white, 2.5);
      line(g, 0, -1, 0, 8, 2);
      line(g, -14, -8, -32, -12, 2); line(g, -14, -4, -32, -2, 2);
      line(g, 14, -8, 32, -12, 2); line(g, 14, -4, 32, -2, 2);
      if (!real) {
        // 헬멧 + 폭탄
        g.beginPath();
        g.ellipse(0, -36, 40, 26, 0, Math.PI, Math.PI * 2);
        g.closePath();
        g.fillStyle = '#9097a6';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
        box(g, -44, -40, 88, 9, 4, '#6f7686', 3);
        poly(g, [[0, -60], [12, -42], [-12, -42]], PAL.yellow, 3);
        label(g, '!', 0, -47, 14, INK);
        circle(g, 0, -76, 16, '#2b2b38', 4);
        ellipse(g, -5, -81, 4, 6, 'rgba(255,255,255,0.4)', 0, -0.5);
        line(g, 6, -90, 14, -100, 3);
      }
      g.restore();
    }

    // 세모 경고판(도트): 잉크 테두리 + 밝은 왼쪽 빗변 + 그늘 밑변, 가운데 느낌표. hot = 빨갛게 깜빡인 순간.
    // (cx, cy) = 예전 원(반지름 20)의 중심 — 같은 자리·같은 크기로 놓인다.
    function warnSign(g, cx, cy, hot) {
      const u = 2;
      const H = 19; // 세로 칸 수
      const x0 = Math.round(cx / u) * u;
      const top = Math.round(cy / u) * u - 22;
      const hw = (j) => 1 + Math.floor(j * 0.6); // j번째 줄의 반폭(칸)
      const row = (j, w, c) => { g.fillStyle = c; g.fillRect(x0 - w * u, top + j * u, w * 2 * u, u); };
      for (let j = -1; j <= H; j++) row(j, hw(Math.min(H - 1, Math.max(0, j))) + 1, INK);
      const [fill, lite, shade] = hot ? ['#ff6b7d', '#ffc2cb', '#c9415a'] : [PAL.yellow, '#fff3b0', '#e8a630'];
      for (let j = 0; j < H; j++) {
        row(j, hw(j), j >= H - 2 ? shade : fill);
        if (j < H - 2) { g.fillStyle = lite; g.fillRect(x0 - hw(j) * u, top + j * u, u, u); }
      }
      // 느낌표: 막대(2칸×7) + 점(2칸×2)
      g.fillStyle = hot ? '#ffffff' : INK;
      g.fillRect(x0 - u, top + 6 * u, 2 * u, 7 * u);
      g.fillRect(x0 - u, top + 14 * u, 2 * u, 2 * u);
    }

    function drawHole(g, h, cur, t, since, struck) {
      const x = HX[h];
      const y = HY[h];
      const holePic = drawPic(g, 'mole/hole', x, y + 4, 150, 75);
      if (!holePic) {
        ellipse(g, x, y + 10, 64, 30, PAL.dirt, 4);
        ellipse(g, x - 20, y + 16, 10, 4, '#b07a4a', 0);
        ellipse(g, x, y, 46, 15, '#3a2418', 3);
      }
      const p = pops.find((q) => q.hole === h && cur >= q.at && cur < q.at + q.dur);
      let r = p ? riseOf(p, cur) : 0;
      let mood = 'normal';
      let squash = 0;
      let real = p?.real ?? true;
      if (outcome && outHole === h && struck) {
        if (outcome === 'hit') { r = Math.max(0.6, r * 0.85); mood = 'ouch'; squash = Math.max(0.12, 0.34 - since / 900) + wobble(since - 60, 260, 0.06); real = true; }
        if (outcome === 'bomb') r = 0;
        if (outcome === 'miss') { r = Math.max(0, 0.7 - since / 300); real = true; }
      }
      if (r > 0) {
        g.save();
        g.beginPath();
        g.rect(x - 80, 0, 160, y);
        g.clip();
        drawMole(g, x, y + 8, r, real, mood, squash, squash ? since : -1);
        g.restore();
        if (!real && r > 0.6 && !game.done) {
          const fl = 7 + Math.sin(t / 40) * 3;
          const blink = Math.floor(t / 90) % 2;
          if (!holePic) star(g, x + 16, y - 162 + 115 * (1 - r), fl, blink ? PAL.yellow : PAL.orange, 2);
          if (holePic) warnSign(g, x + 52, y - 92, !!blink);
          else {
            circle(g, x + 52, y - 92, 20, blink ? PAL.red : PAL.yellow, 4);
            label(g, '!', x + 52, y - 92, 26, blink ? PAL.white : PAL.red);
          }
        }
      }
      if (holePic) {
        // 앞쪽 테두리만 다시 덮어 두더지가 구멍 속에 있는 것처럼
        g.save();
        g.beginPath();
        g.rect(x - 90, y + 2, 180, 60);
        g.clip();
        drawPic(g, 'mole/hole', x, y + 4, 150, 75);
        g.restore();
        return;
      }
      g.beginPath();
      g.ellipse(x, y, 46, 15, 0, 0, Math.PI);
      g.lineWidth = 6;
      g.strokeStyle = '#b07a4a';
      g.stroke();
    }

    // 내 자리 — 그리기 전용. 탭하면 그 구멍 옆으로 폴짝 달려가(DASH) 내리친다.
    // 구멍 옆(오른쪽 뒤 구멍만 왼쪽 — 화면 밖으로 안 나가게)에 서서, 내리쳤을 때 망치의 때리는 면이 두더지 머리에 닿는 자리.
    // 뒷줄 구멍은 옆 구멍을 덜 밟게 조금 앞(아래)에 서서 45° 올려 친다.
    // 팔은 늘 짧은 grab 그림 그대로(치켜든 팔 그림 strike 는 팔이 grab 의 1.4~2.1배라 안 쓴다) — 몸(폴짝·숙임·출렁)과 망치가 움직인다.
    const hitAng = (h) => (h === 2 ? 0 : -3 * D15);
    const READY = -4 * D15; // 대기: 앞으로 비스듬히 든다(큰 망치 머리가 얼굴을 안 가리게)
    const COCK = -6 * D15; // 내리치기 직전: 곧추세움
    const K = charK(ME_S);
    function spot(h) {
      const flip = h !== 1; // 왼쪽을 본다
      const dir = flip ? 1 : -1; // 구멍에서 내가 서는 쪽
      const face = toolPoint(hitAng(h), 0, 0, K, MALLET.L, MALLET.face, flip); // 쥔 점 → 때리는 면
      const off = handOf(0, 0, ME_S, { color: PAL.me, flip, pose: 'grab', lean: LEAN_HIT }); // 발 → 뻗은 앞발(숙인 채)
      return { x: HX[h] + dir * 20 - face.x - off.x, y: HY[h] - 36 - face.y - off.y, flip };
    }
    // d = 탭 뒤 흐른 시간(잡았으면 멈춤 STOP 을 뺀 시간) → 몸 { x, y, flip, up 뜬 높이, lean, squash } + 망치 각 ang
    function act(t, d) {
      if (!swing) { // 대기: 숨 쉬듯 들썩이며 망치를 까딱
        const b = Math.floor(t / 420) % 2;
        return { ...IDLE, up: 0, lean: 0, squash: b ? 0.02 : 0, ang: READY + (b ? D15 : 0) };
      }
      const to = spot(swing.hole);
      const hit = hitAng(swing.hole);
      const k = easeOut(d / DASH);
      const pos = { x: IDLE.x + (to.x - IDLE.x) * k, y: IDLE.y + (to.y - IDLE.y) * k, flip: to.flip };
      if (d < T_HIT) {
        const w = easeIn(span(d, DASH - 10, T_HIT)); // 내리침
        return { ...pos, up: hopArc(d, DASH + 20, 16), lean: 0.12 * k + (LEAN_HIT - 0.12) * w, squash: d < DASH ? -0.06 : 0, ang: READY + (COCK - READY) * span(d, 0, 60) + (hit - COCK) * w };
      }
      const e = d - T_HIT;
      // 닿은 뒤: 통 튕겼다(−20°) 내려앉고, 몸은 출렁. 0.4초 뒤 다시 든다.
      const bounce = -Math.sin(span(e, 0, 160) * Math.PI) * 1.4 * D15;
      const back = easeOut(span(e, 380, 520));
      return { ...pos, up: 0, lean: LEAN_HIT * (1 - span(e, 60, 300)), squash: wobble(e, 260, 0.1), ang: hit + bounce + (READY - hit) * back };
    }

    function drawOutcome(g, t, since) {
      const x = HX[outHole];
      const y = HY[outHole];
      if (outcome === 'hit') {
        // 팡은 두더지 머리 위·내가 선 반대쪽으로 비켜서 — 납작해진 두더지와 망치가 가려지지 않게
        if (since < 320) burstLabel(g, '쾅!', x - (outHole !== 1 ? 1 : -1) * 36, y - 104, { size: 30, minSize: 24, color: PAL.red, spikes: 10, minR: 44, maxR: 52, pop: since }); // 몽글 팡이 통 튀어나온다
        for (let i = 0; i < 3; i++) {
          const a = t / 180 + (i * Math.PI * 2) / 3;
          pxIcon(g, 'star', x + Math.cos(a) * 34, y - 82 + Math.sin(a) * 9, 2);
        }
        if (since > 300) label(g, '잡았다!', x, y - 120, 28, PAL.yellow);
      } else if (outcome === 'bomb') {
        const k = Math.min(1, since / 150);
        g.globalAlpha = 0.7;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1;
          pxDisc(g, x + Math.cos(a) * 50 * k, y - 60 - since * 0.04 + Math.sin(a) * 34 * k, 20 + i * 3, '#464050', { ink: null });
        }
        g.globalAlpha = 1;
        // 커지는 폭발: 글씨는 노란 골짜기가 글씨를 담을 만큼 커진 뒤에 나온다
        burstLabel(g, '펑!', x, y - 50, { r: 22 + 30 * k, size: 30, minSize: 22, spikes: 9, back: (p) => burst(p, x, y - 50, 26 + 44 * k, PAL.orange, 12) }); // 옆에 선 캐릭터 얼굴에 닿지 않는 크기
      } else if (outcome === 'whiff') {
        pixelLayer(g, (p) => burst(p, x, y + 4, 28, PAL.sand, 8), { box: { x: x - 36, y: y - 32, w: 72, h: 72 } });
        label(g, '헛방!', x, y - 100, 30, PAL.white);
      } else if (outcome === 'miss') {
        label(g, '메롱~', x, y - 90, 28, PAL.white);
      }
    }

    game.draw = (g, t) => {
      if (!drawPic(g, 'mole/bg', 0, 0, 360, 640, { anchor: 'topleft' })) {
      sky(g, '#8fd3ff', '#d9f3ff');
      clouds(g, t, 110);
      for (let x = 6; x < 360; x += 34) box(g, x, 236, 16, 52, 6, PAL.cream, 3);
      line(g, 0, 254, 360, 254, 4);
      ground(g, 280, PAL.grass, PAL.grassDark);
      for (let i = 0; i < 10; i++) {
        const x = (i * 53 + 24) % 360;
        const y = 310 + ((i * 83) % 270);
        line(g, x, y, x - 4, y - 10, 3, PAL.grassDark);
        line(g, x, y, x + 4, y - 10, 3, PAL.grassDark);
      }
      }

      const cur = doneAt !== null ? doneAt : t;
      // 시계: d = 탭 뒤 흐른 시간, dd = 맞는 순간 STOP 만큼 멈춘 시간(잡았을 때만), since = 망치가 닿은 뒤(안 휘둘렀으면 끝난 뒤) 흐른 시간
      const d = swing ? t - swing.t : -1;
      const dd = outcome === 'hit' ? hitStop(d, T_HIT, STOP) : d;
      const struck = !swing || d >= T_HIT;
      const since = doneAt === null ? 0 : swing ? Math.max(0, d - T_HIT) : t - doneAt;
      if (swing) impact(d);
      // 뒤 구멍 → (뒤 결과) → 앞 구멍 순으로 겹쳐 그린다
      for (const h of [0, 1, 2]) {
        drawHole(g, h, cur, t, since, struck);
      }

      if (outcome === 'hit' && struck) drawOutcome(g, t, since); // 쾅! 팡은 캐릭터·망치 뒤에(내리친 망치가 가려지지 않게)
      // 나 + 망치: 늘 옆모습 grab(짧은 팔). 잡으면 망치를 쥔 채 웃으며 폴짝폴짝, 실패하면 앞모습 어질(망치는 떨어뜨림).
      const a = act(t, dd);
      const ok = game.done && game.result.success;
      const ouch = game.done && !ok && struck;
      const mood = ok ? 'happy' : ouch ? 'ouch' : 'focus';
      const joy = ok && d >= T_HIT + STOP + 520 ? d - T_HIT - STOP - 520 : -1;
      const jd = joy >= 0 ? joy % 520 : -1;
      const jUp = jd >= 0 ? hopArc(jd - 60, 300, 14) : 0;
      const jSq = jd < 0 ? 0 : jd < 60 ? 0.1 * (jd / 60) : jd < 360 ? -0.05 : wobble(jd - 360, 160, 0.1);
      const pose = ouch ? undefined : ok && struck ? 'grabHappy' : 'grab';
      const y = a.y - a.up - jUp;
      const opts = { color: PAL.me, mood, flip: a.flip, look: a.flip ? -1 : 1, squash: a.squash + jSq, lean: ouch ? 0 : a.lean, pose, cover: 26 };
      // 발밑 먼지: 달려 나갈 때(뒤로) · 내리칠 때 · 기쁨 폴짝 착지. 달리는 동안 뒤쪽에 속도선.
      if (swing) {
        dustPuff(g, IDLE.x, IDLE.y, d, { n: 3, dir: a.flip ? 1 : -1, spread: 24, size: 3 });
        if (d < DASH + 30) speedLines(g, a.x + (a.flip ? 1 : -1) * 34, y - 60, d, { dir: a.flip ? 'left' : 'right', dur: DASH + 30, w: 50, len: 18 });
        if (!ouch) dustPuff(g, a.x, a.y, d - T_HIT, { n: 4, spread: 26, size: 3 });
      }
      if (jd >= 360) dustPuff(g, a.x, a.y, jd - 360, { n: 2, spread: 16, size: 2, dur: 160 });
      if (ouch) drawTool(g, MALLET.key, 0, a.x + (a.flip ? -1 : 1) * 58, a.y - 16, K, { flip: a.flip }); // 놓친 망치 — 발 앞 땅바닥에(몸 뒤, 먼저 그림)
      bean(g, a.x, y, ME_S, opts);
      if (!ouch) {
        // 몸 → 망치(자루가 쥔 점을 지남, 내리칠 땐 머리 쪽에 초승달 잔상) → 쥔 앞발
        const hand = handOf(a.x, y, ME_S, opts);
        const ang = joy >= 0 ? READY + Math.round(Math.sin((joy / 520) * 2 * Math.PI)) * D15 : a.ang;
        const stopped = outcome === 'hit' && d >= T_HIT && d < T_HIT + STOP;
        const from = stopped ? COCK : swing && d >= DASH && d < T_HIT + 30 ? act(t, dd - 50).ang : null;
        swingTool(g, MALLET.key, hand, K, ang, { flip: a.flip, from, L: MALLET.L + 4, thick: 16 });
        gripPaw(g, a.x, y, ME_S, opts);
        if (joy >= 0) {
          const head = toolPoint(ang, hand.x, hand.y, K, MALLET.L, 0, a.flip);
          sparkles(g, head.x, head.y, joy, { n: 4, r: 40 });
        }
      }
      if (outcome === 'bomb' && struck) {
        g.globalAlpha = 0.6;
        pxDisc(g, a.x - 10, a.y - 120, 7, '#3c323c', { ink: null });
        pxDisc(g, a.x + 14, a.y - 132, 6, '#3c323c', { ink: null });
        g.globalAlpha = 1;
      }
      if (outcome && outcome !== 'hit' && struck) drawOutcome(g, t, since);
    };
    return game;
  },
};
