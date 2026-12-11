import { makeGame } from './util.js';
import { PAL, INK, bean, handOf, gripPaw, box, burst, circle, drawPic, ellipse, label, line, pic, poly, shadow, star, pixelLayer, pxFrame, pxIcon, pxMap, pxOval, HELD_POSES, HELD_MS, doneClock, heldFace, burstLabel, dustPuff, chips, sparkles, joyHop, hop as hopArc, wobble, hitStop, shakeAt, span, easeIn, easeOut, easeInOut } from './art.js';

// 터지는 별꽃(벡터 burst)을 도트 층으로
const pxBurst = (g, x, y, r, c, n) => pixelLayer(g, (p) => burst(p, x, y, r, c, n), { box: { x: x - r - 8, y: y - r - 8, w: 2 * r + 16, h: 2 * r + 16 } });

// 컨베이어 위로 소시지가 지나간다. 가운데 점선이 칼 밑에 왔을 때 탭 → 딱 반으로 자르기.
// 점수 = 두 조각 크기 차이(작을수록 좋음).
const KNIFE_X = 180;
const LEN = 200; // 소시지 길이
const HALF = LEN / 2;
const TOL = 10; // 반반 판정 허용 오차(px) = 길이의 5%
const SY = 404; // 소시지 중심 높이
const SH = 58; // 소시지 두께
// 잘린 단면: 밋밋한 분홍 타원 대신 손으로 찍은 도트(껍질 테 → 속살 → 흰 비계 점)
const CUT_PAL = { k: INK, r: '#d9605c', p: '#ffab9e', w: '#fff0e4', h: '#ffc9bd' };
const CUT = (() => {
  const RX = 4;
  const RY = (SH / 2 - 2) / 2; // 칸 수(한 칸 2px)
  const norm = (i, j) => ((i + 0.5 - RX) / RX) ** 2 + ((j + 0.5 - RY) / RY) ** 2;
  const inside = (i, j) => norm(i, j) <= 1;
  const fat = new Set(['3,5', '4,9', '2,12', '4,15', '3,19', '5,21', '2,7', '5,13']);
  const rows = [];
  for (let j = 0; j < RY * 2; j++) {
    let row = '';
    for (let i = 0; i < RX * 2; i++) {
      if (!inside(i, j)) row += '.';
      else if (!inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1)) row += 'k';
      else if (norm(i, j) > 0.5) row += 'r';
      else row += fat.has(`${i},${j}`) ? 'w' : i === 2 && j > 8 && j < 12 ? 'h' : 'p';
    }
    rows.push(row);
  }
  return rows;
})();
const BELT = 436; // 벨트 윗면
const DROP = 80; // 칼이 내려오는 시간(연출)
const STOP = 40; // 썰리는 순간 잠깐 멈춤(연출)
// 나: 컨베이어 뒤 발판(나무 상자) 위에 서서 칼 줄 손잡이를 당기는 기계 담당
const ME_X = 306;
const ME_Y = SY - SH / 2 - 4; // 발판 윗면 = 소시지 윗면 바로 위
const ME_S = 1.3;

export default {
  id: 'sausage',
  name: '소시지 자르기',
  verb: '잘라라!',
  hint: '점선이 칼 밑에 오면 탭',
  input: 'tap', // 지시문 그림: tap|hold|mash|point|wait|rhythm
  ms: 5000,
  assets: ['bg', 'sausage', 'knife'],
  poses: HELD_POSES, // 결과 순간: 도구를 쥔 채 웃음·울상(선택 자세 — 이 판 시작 전에 받는다)
  format: (score) => `반반 오차 ${(-score).toFixed(1)}%`,
  create({ rng, speed, fx }) {
    const x0 = -130 - rng() * 90; // 소시지 중심 시작 위치(화면 밖)
    const v = ((0.12 + rng() * 0.05) * speed); // px/ms
    const cx = (t) => x0 + v * t;
    const arrive = (KNIFE_X - x0) / v; // 점선이 칼 밑에 오는 시각
    let cutAt = null;
    let off = 0; // 소시지 중심 - 칼 위치 (+ = 오른쪽 조각이 더 김)
    let missed = false; // 칼이 소시지를 아예 못 맞힘
    const game = makeGame();
    const react = doneClock(game); // 결과가 난 뒤 흐른 시간(그리기 전용): 처음 HELD_MS 동안은 도구를 쥔 채 반응

    game.press = (t) => {
      if (game.done) return;
      cutAt = t;
      off = cx(t) - KNIFE_X;
      fx.sfx('chop');
      if (Math.abs(off) >= HALF - 6) {
        missed = true;
        fx.shake(4, 120);
        return game.finish(false, 0, '헛손질!');
      }
      fx.burst(KNIFE_X, SY, '#ff9aa2', 14, 1.1);
      const pct = (Math.abs(off) / LEN) * 100;
      if (Math.abs(off) <= TOL) {
        fx.sfx('ding');
        fx.shake(5, 140);
        game.finish(true, -Math.round(pct * 10) / 10, pct < 1 ? '완벽한 반반!' : '싹둑! 반반!');
      } else {
        game.finish(false, 0, off > 0 ? '오른쪽이 더 커!' : '왼쪽이 더 커!');
      }
    };
    game.update = (t) => {
      if (cx(t) - HALF > KNIFE_X - 6) game.finish(false, 0, '지나갔다!');
    };

    // 사람처럼: 점선이 다가오는 걸 보고 칼 밑에 닿을 순간을 예측해 누른다(가끔 성급하게 먼저 누름).
    game.bot = ({ gauss, random }) => {
      const at = random() < 0.04 ? arrive - Math.abs(gauss(220, 80)) : arrive + gauss(18, 48);
      return (t) => t >= at && t < at + 60;
    };

    function sausageBody(g, x, cutL, cutR) {
      // x = 중심. cutL/cutR: 그 쪽 끝이 잘린 면이면 true
      const l = x - HALF;
      const img = pic('sausage/sausage');
      if (img) {
        // 생성 그림. 잘린 쪽은 바깥에서 clip으로 잘리고, 잘린 면은 drawSausage가 덧그린다.
        const w = LEN + 24;
        drawPic(g, 'sausage/sausage', x, SY, w, (w * img.naturalHeight) / img.naturalWidth);
        return;
      }
      box(g, l, SY - SH / 2, LEN, SH, SH / 2, '#d9574a', 4);
      box(g, l + 18, SY - SH / 2 + 10, LEN - 50, 9, 4, 'rgba(255,255,255,0.45)', 0);
      for (let i = 0; i < 4; i++) {
        const xx = l + 40 + i * 40;
        g.beginPath();
        g.arc(xx, SY + 10, 7, 0.2, Math.PI - 0.2);
        g.lineWidth = 3;
        g.strokeStyle = '#a8352c';
        g.stroke();
      }
      if (!cutL) poly(g, [[l + 2, SY], [l - 12, SY - 9], [l - 12, SY + 9]], '#f0c27a', 3);
      if (!cutR) poly(g, [[l + LEN - 2, SY], [l + LEN + 12, SY - 9], [l + LEN + 12, SY + 9]], '#f0c27a', 3);
    }

    // 도르래: 도트 원 + 축
    function pxDiscStone(g, x, y) {
      pxOval(g, x, y, 10, 10, PAL.stone, { light: '#ffffff' });
      g.fillStyle = INK;
      g.fillRect(Math.round(x / 2) * 2 - 2, Math.round(y / 2) * 2 - 2, 4, 4);
    }

    function drawSausage(g, t) {
      const x = cx(cutAt ?? t);
      if (cutAt === null || missed || t - cutAt < DROP) { // 칼이 닿기 전까지는 통째
        sausageBody(g, x, false, false);
        // 가운데 점선 + 노란 표시(판정 기준선이라 정확해야 함 → 도트 층)
        pixelLayer(g, (p) => {
          p.setLineDash([7, 6]);
          line(p, x, SY - SH / 2 - 14, x, SY + SH / 2 + 4, 4, PAL.white);
          p.setLineDash([]);
          poly(p, [[x - 8, SY - SH / 2 - 22], [x + 8, SY - SH / 2 - 22], [x, SY - SH / 2 - 10]], PAL.yellow, 3);
        }, { box: { x: x - 16, y: SY - SH / 2 - 30, w: 32, h: SH + 40 } });
        return;
      }
      const k = Math.min(1, Math.max(0, (t - cutAt - DROP - STOP) / 220));
      const pop = Math.round(hopArc(t - cutAt - DROP - STOP, 200, 6)); // 썰린 두 쪽이 통 튀며 벌어진다
      const gap = 18 * (1 - (1 - k) * (1 - k));
      for (const s of [-1, 1]) {
        g.save();
        g.translate(s * gap, -pop);
        g.beginPath();
        if (s < 0) g.rect(-50, 0, KNIFE_X + 50, 640);
        else g.rect(KNIFE_X, 0, 460, 640);
        g.clip();
        sausageBody(g, x, s > 0, s < 0);
        g.restore();
        pxMap(g, CUT, CUT_PAL, KNIFE_X + s * gap - 8, SY - (SH / 2 - 2) - pop);
      }
    }

    function knifeDown(t) {
      if (cutAt === null) return Math.sin(t / 160) * 0.015;
      const d = missed ? t - cutAt : hitStop(t - cutAt, DROP, STOP);
      // 점점 빨라지며 쿵 → 살짝 튕김 → 잠깐 머물다 스르륵 올라간다
      if (d < DROP) return easeIn(d / DROP);
      if (d < DROP + 320) return 1 - 0.05 * Math.sin(Math.PI * span(d, DROP, DROP + 120));
      return 1 - 0.85 * easeInOut(span(d, DROP + 320, DROP + 520));
    }
    function drawKnife(g, t) {
      const y = knifeDown(t); // 0 = 들림, 1 = 벨트까지
      const bottom = 296 + (BELT - 296) * y;
      // 레일
      pxFrame(g, KNIFE_X - 70, 150, 14, 300, { color: 'stone', light: false });
      pxFrame(g, KNIFE_X + 56, 150, 14, 300, { color: 'stone', light: false });
      pxFrame(g, KNIFE_X - 82, 138, 164, 24, { color: 'stone', depth: 2 });
      // 칼
      const knife = pic('sausage/knife');
      if (knife) drawPic(g, 'sausage/knife', KNIFE_X, bottom + 4, 116, (116 * knife.naturalHeight) / knife.naturalWidth, { anchor: 'bottom' });
      else {
        box(g, KNIFE_X - 52, bottom - 120, 104, 120, 10, '#dfe6ef', 4);
        box(g, KNIFE_X - 52, bottom - 16, 104, 16, 4, '#f7fbff', 0);
        line(g, KNIFE_X - 50, bottom - 2, KNIFE_X + 50, bottom - 2, 4);
        circle(g, KNIFE_X + 30, bottom - 96, 8, PAL.white, 3);
        box(g, KNIFE_X - 16, bottom - 178, 32, 62, 10, PAL.woodDark, 4);
      }
      // 칼날 바로 아래 기준선
      if (cutAt === null) {
        pixelLayer(g, (p) => {
          p.setLineDash([4, 8]);
          line(p, KNIFE_X, bottom + 6, KNIFE_X, BELT, 2, 'rgb(255,90,95)');
        }, { box: { x: KNIFE_X - 6, y: bottom, w: 12, h: BELT - bottom + 6 }, alpha: 0.7 });
      }
    }

    game.draw = (g, t) => {
      const bg = drawPic(g, 'sausage/bg', 0, 0, 360, 640, { anchor: 'topleft' });
      if (!bg) {
        // 부엌 공장 벽
        g.fillStyle = '#ffe9d1';
        g.fillRect(0, 0, 360, 640);
        for (let y = 80; y < 440; y += 36) {
          for (let x = (y / 36) % 2 ? -24 : 0; x < 360; x += 48) box(g, x + 2, y + 2, 44, 32, 6, '#ffdcb8', 0);
        }
        // 걸린 소시지 줄 (장식)
        line(g, 0, 104, 360, 120, 3, PAL.woodDark);
        for (let i = 0; i < 6; i++) {
          const x = 260 + i * 22;
          box(g, x, 112 + i * 1.6, 14, 44, 7, '#d9574a', 3);
        }
      }
      // 나 (벨트 뒤) — 칼이 내려올 때 손잡이를 끌어당기며 움찔
      const mood = !game.done ? 'focus' : game.result.success ? 'happy' : missed ? 'surprised' : 'sad';
      const pull = knifeDown(t);
      pxFrame(g, ME_X - 58, ME_Y, 124, BELT - ME_Y + 8, { color: 'wood' }); // 발판 (아래는 벨트에 가림)
      g.fillStyle = PAL.woodDark;
      g.fillRect(ME_X - 50, ME_Y + 12, 108, 2);
      // 손잡이를 쥔 동안 옆모습 grab, 결과 직후엔 쥔 채 웃음·울상, 그 뒤(헛손질은 바로) 놓고 앞모습 표정(성공은 만세) — 손잡이는 줄에 매달린 채
      // 한 흐름으로(그리기 전용, 팔은 늘 짧은 grab): 손잡이를 쥐고 살짝 숙여 기다림 → 탭하면 뒤로 확 젖히며 줄을 당겨(눌림) 칼이 쿵 → 출렁이며 제자리 → 쥔 채 폴짝폴짝.
      const cd = cutAt !== null ? t - cutAt : -1;
      const yk = cd < 0 ? 0 : cd < DROP ? easeOut(cd / DROP) : 1 - easeOut(span(cd, DROP + 60, DROP + 360)); // 당김 0 → 1 → 0
      const joy = joyHop(game.done && game.result.success ? cd - DROP - 420 : -1, 12);
      const down = game.done && (missed || react(t) >= HELD_MS);
      const MX = ME_X + Math.round(4 * yk) - (down ? 20 : 0); // 앞모습은 옆모습보다 넓다 — 화면 오른쪽 끝에서 잘리지 않게 자세가 바뀔 때 한 걸음 안으로
      const MY = ME_Y - joy.up;
      const meO = { color: PAL.me, mood, flip: true, look: -1, lean: down ? 0 : 0.05 * (cd < 0 ? 1 : 0) - 0.22 * yk, squash: 0.1 * yk + (cd >= 0 ? wobble(cd - DROP, 260, 0.1) : 0.015 * (1 + Math.sin(t / 160))) + joy.squash, pose: !down ? (game.done ? heldFace(game.result.success) : 'grab') : game.result.success ? 'cheer' : undefined };
      bean(g, MX, MY, ME_S, meO);
      if (cd >= 0) dustPuff(g, MX + 16, ME_Y, cd, { n: 2, spread: 14, size: 2, dur: 200, dir: 1 });
      if (joy.land >= 0) dustPuff(g, MX, ME_Y, joy.land, { n: 2, spread: 16, size: 2, dur: 160 });
      // 컨베이어
      const tt = cutAt ?? t;
      // 컨베이어(띠·바퀴·칼 아래 표시) = 움직이는 기계 → 도트 층 하나
      pixelLayer(g, (g) => {
      box(g, -20, BELT, 400, 40, 16, '#5b6470', 4);
      g.save();
      g.beginPath();
      g.rect(-20, BELT, 400, 40);
      g.clip();
      const shift = (v * tt) % 40;
      for (let x = -40; x < 400; x += 40) line(g, x + shift, BELT + 6, x + shift - 12, BELT + 34, 4, '#7d8696');
      g.restore();
      box(g, -20, BELT, 400, 40, 16, null, 4);
      for (let x = 20; x < 360; x += 64) {
        circle(g, x, BELT + 58, 14, PAL.stone, 4);
        const a = (v * tt) / 14;
        line(g, x - Math.cos(a) * 10, BELT + 58 - Math.sin(a) * 10, x + Math.cos(a) * 10, BELT + 58 + Math.sin(a) * 10, 3);
      }
      if (!bg) box(g, -20, BELT + 80, 400, 200, 0, '#8a7f99', 4);
      // 칼 아래 표시
      poly(g, [[KNIFE_X - 10, BELT + 16], [KNIFE_X + 10, BELT + 16], [KNIFE_X, BELT + 4]], PAL.red, 3);
      }, { box: { x: 0, y: BELT - 4, w: 360, h: bg ? 84 : 290 } });

      shadow(g, cx(tt), BELT + 2, 90, 0.2);
      // 썰리는 순간: 소시지·칼이 2px 달달(80ms)
      const jolt = cutAt !== null && !missed ? shakeAt(t - cutAt - DROP, 80, 2) : { x: 0, y: 0 };
      g.save();
      g.translate(jolt.x, jolt.y);
      drawSausage(g, t);
      drawKnife(g, t);
      g.restore();

      // 칼을 떨어뜨리는 줄: 위 틀 오른쪽 도르래 → 내 손의 손잡이
      // 손 = 캐릭터 그림에서 잰 앞발(당길 때 몸이 찌그러지는 것까지 따라감). 손잡이 막대 가운데가 앞발 속 → 앞발을 위에 덮는다.
      const hand = handOf(MX, MY, ME_S, down ? { ...meO, pose: 'grab', squash: 0 } : meO); // 놓은 뒤엔 놓은 자리(줄에 매달림)
      const hy = hand.y + (down ? pull * 12 : 0);
      const px = KNIFE_X + 90;
      pixelLayer(g, (g) => {
        line(g, KNIFE_X + 76, 150, px, 150, 4, INK);
        line(g, px + 2, 156, hand.x, hy - 18, 3, INK);
      }, { box: { x: KNIFE_X + 70, y: 140, w: Math.max(px, hand.x) - KNIFE_X - 50, h: hy - 140 + 10 } });
      pxDiscStone(g, px, 150);
      pxFrame(g, hand.x - 6, hy - 18, 12, 34, { color: 'rose', light: false }); // 세로 손잡이 — 가로로 뻗은 앞발이 가운데를 감싼다
      gripPaw(g, MX, MY, ME_S, meO);

      if (cutAt !== null && t - cutAt >= DROP) {
        const d = t - cutAt - DROP;
        if (missed) {
          label(g, '헛손질!', 130, 566, 40, PAL.white);
        } else {
          const leftPct = Math.round(((HALF - off) / LEN) * 100);
          const ok = game.result?.success;
          // 칼 양옆(칼 면 밖)에서 작은 몽글 팡 + 튀는 부스러기 — 칼 면은 가리지 않는다
          for (const sd of [-1, 1]) {
            if (d < 220) burstLabel(g, '', KNIFE_X + sd * 66, SY - 8, { r: 14, pop: d, fill: PAL.white, spikes: 8 });
            chips(g, KNIFE_X + sd * 62, SY - 12, d, { n: 3, power: 56, fall: 60, color: '#ff9aa2', w: 8, h: 6, spreadAng: 1.4 });
          }
          if (ok) sparkles(g, KNIFE_X, SY - 70, d - 300, { n: 4, r: 60 });
          label(g, `${leftPct}`, 110, 520, 30, ok ? PAL.yellow : leftPct > 50 ? PAL.red : PAL.white);
          label(g, `${100 - leftPct}`, 250, 520, 30, ok ? PAL.yellow : leftPct < 50 ? PAL.red : PAL.white);
          label(g, ok ? '싹둑! 반반!' : '삐뚤…', 130, 566, 38, ok ? PAL.yellow : PAL.white);
          if (ok) {
            pxIcon(g, 'star', 64, 320, 2);
            pxIcon(g, 'star', 120, 290, 3);
          }
        }
      }
      if (cutAt === null) label(g, '점선이 칼 밑에 오면!', 120, 556, 18, PAL.white);
    };
    return game;
  },
};
