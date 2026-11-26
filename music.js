// 배경 음악 — 파일 없이 WebAudio로 만드는 칩튠 시퀀서. 모든 곡은 이 파일 안의 직접 작곡 패턴이다.
//
// 악기 4채널(휴대용 게임기 구성)
//   lead  : 펄스(사각) — 듀티 12.5/25/50%, 긴 음엔 살짝 비브라토
//   harm  : 펄스 50% — 화음을 32분음표로 쪼개 치는 아르페지오(칩튠식 화음)
//   bass  : 삼각파 (폰 스피커에서 들리게 한 옥타브 올려 낸다)
//   drum  : 노이즈 — K 킥, S 스네어, h 닫힌 하이햇, o 열린 하이햇, C 크래시, c 카우벨, p "뿅"
//
// 박자: 템포 = 120 × 속도(4의 배수로 반올림, 최대 180). 25ms마다 깨어나 100ms 앞까지
// AudioContext 시계로 음을 예약한다(타이머로 직접 울리지 않음 → 렌더·입력 부하에도 안 흔들림).
// 두 폰 맞추기: 루프의 첫 박을 "절대 시각"(라운드 시작, Date.now() 기준 ms)에 맞춘다.
//
// 리듬 게임(input === 'rhythm': clap·metronome·offbeat·mirror·highfive)은 소리 자체가 문제라
// 음악을 깔지 않는다 — playLoop('rhythm')은 음악을 멈추고 null을 돌려준다(부르는 쪽 판단도 가능).
//
// 사용 예)  music.init(); music.setClock(net.toLocal);
//           music.playInterlude({ speed, endAtServer: m.startAt, mood: 'up' });
//           music.playLoop(def.input, { speed, atServerTime: m.startAt, game: def.id, countIn: true });
//           music.stinger('success');  music.fanfare('win');  music.stop();

import * as audio from './audio.js';

const LOOKAHEAD = 0.1; // 초 — 이만큼 앞까지 예약
const TICK_MS = 25; // 스케줄러가 깨는 간격
const BASS_SHIFT = 12; // 폰 스피커는 130Hz 아래가 거의 안 나온다
const VOL = { lead: 0.15, harm: 0.055, bass: 0.32, drum: 0.5 };

export const INPUT_TYPES = ['tap', 'hold', 'mash', 'point', 'wait', 'rhythm'];
/** 소리 단서 게임 — 루프를 -12dB로 낮추고 리드(고음)를 쉬게 한다. */
export const QUIET_GAMES = new Set(['elevator', 'tunnel', 'bluff', 'duel']);

/** 120 × 속도 → 4의 배수, 최대 180 */
export function bpmFor(speed = 1) {
  return Math.max(60, Math.min(180, Math.round((120 * (Number(speed) || 1)) / 4) * 4));
}

// ---------------------------------------------------------------------------
// 악보 (16스텝 = 1마디). 음표: C5, F#4, Bb3 / '-' 앞 음 늘이기 / '.' 쉼.
// harm은 화음 이름(C, Am, G7, F#m, Bdim). drum은 한 글자씩. '|'는 보기용 마디 구분.
// 전부 이 프로젝트용 창작 멜로디(C 기준으로 쓰고 게임마다 조를 옮긴다).
// ---------------------------------------------------------------------------
const SONGS = {
  // 정밀 타이밍 — 가벼운 셔플, 베이스가 3+3+2로 통통 걷고 리드는 짧게 찌른다
  tap: {
    bars: 2, swing: 0.16, duty: 0.25,
    lead: 'E5 . . G5 . . C6 . . . B5 . G5 . . . | A5 . . F5 . . A5 . G5 . . . D5 . . .',
    harm: 'C - - - - - - - Am - - - - - - - | F - - - - - - - G - - - - - - -',
    bass: 'C3 . . C3 . . G2 . A2 . . A2 . . E3 . | F2 . . F2 . . C3 . G2 . . G2 . B2 D3 .',
    drum: 'K.h.S.hK.Kh.S.h. | K.h.S.hK.Kh.S.SS',
  },
  // 꾹 누르기 — 길게 끄는 노래 + 8분음표로 풀어 치는 화음
  hold: {
    bars: 2, duty: 0.5, harmRate: 2,
    lead: 'E5 - - - G5 - - - B5 - - - - - G5 - | A5 - - - - - F5 - G5 - - - - - - -',
    harm: 'C - - - - - - - Em - - - - - - - | F - - - - - - - G - - - - - - -',
    bass: 'C3 - - - - - - - E3 - - - - - - - | F3 - - - - - - - G3 - - - G2 - - -',
    drum: 'K.......S....... | K.......S...h.h.',
  },
  // 연타 — 16비트 드럼, 옥타브로 펌핑하는 베이스, 단조로 달린다
  mash: {
    bars: 2, duty: 0.125,
    lead: 'A5 . A5 . C6 . A5 . E6 - . . D6 . C6 . | B5 . G5 . B5 . D6 . E6 - - - G#5 . B5 .',
    harm: 'Am - - - - - - - F - - - - - - - | G - - - - - - - E - - - - - - -',
    bass: 'A2 A3 A2 A3 A2 A3 A2 A3 F2 F3 F2 F3 F2 F3 F2 F3 | G2 G3 G2 G3 G2 G3 G2 G3 E2 E3 E2 E3 E2 E3 E2 E3',
    drum: 'KhhhShKhKhhhShhh | KhhhShKhKhShSSSS',
  },
  // 위치 — 통통 튀는 16분 아르페지오가 주인공, 퍼즐 푸는 느낌
  point: {
    bars: 2, duty: 0.25, harmRate: 1, harmVol: 1.6,
    lead: '. . E5 . G5 . . C6 . . B5 . D6 . . . | . . C6 . A5 . . E5 . . F5 . A5 . C6 .',
    harm: 'C - - - - - - - G - - - - - - - | Am - - - - - - - F - - - - - - -',
    bass: 'C3 . C4 . . . C3 . G2 . G3 . . . G2 . | A2 . A3 . . . A2 . F2 . F3 . . . G2 .',
    drum: 'K...S..hK.K.S... | K...S..hK.K.S.hh',
  },
  // 기다리기(누르지 마!, 낚시) — 거의 무음: 낮은 한 음 + 심장 박동. 속임수 소리와 안 헷갈리게 조용히
  wait: {
    bars: 2, vol: 0.45,
    bass: 'D3 - - - - - - - - - - - - - - - | D3 - - - - - - - - - - - C3 - - -',
    drum: 'K.K.....K.K..... | K.K.....K.K.....',
  },

  // 막간 징글(2마디) — 이긴 판 뒤(장조)
  'interlude-up': {
    bars: 2, duty: 0.25,
    lead: 'C5 . E5 . G5 . C6 - . . G5 . A5 . B5 . | C6 . . G5 . . E5 . F5 . D5 . C5 - - -',
    harm: 'C - - - - - - - F - - - G - - - | C - - - - - - - G - - - C - - -',
    bass: 'C3 . . . C3 . . . F2 . . . G2 . . . | C3 . . . E3 . . . G2 . . . C3 . . .',
    drum: 'K...S...K...S... | K...S...K.K.S.SS',
  },
  // 막간 징글 — 진 판 뒤(단조지만 처지지 않게, 끝은 딸림화음으로 다음 판을 부른다)
  'interlude-down': {
    bars: 2, duty: 0.25,
    lead: 'A4 . C5 . E5 - . . D5 . C5 . B4 - - - | C5 . A4 . F4 . . . E4 - . G#4 - B4 - .',
    harm: 'Am - - - - - - - G - - - - - - - | F - - - - - - - E - - - - - - -',
    bass: 'A2 . . . A2 . . . G2 . . . G2 . . . | F2 . . . F2 . . . E2 . . . E2 . . .',
    drum: 'K.......S....... | K.......S...S.S.',
  },
  // SPEED UP(1마디) — 반음씩 올라가는 화음 쪼개기 + 커지는 스네어 롤
  speedup: {
    bars: 1, duty: 0.125, crescendo: true,
    lead: 'C5 E5 G5 C#5 F5 G#5 D5 F#5 A5 D#5 G5 A#5 E5 G#5 B5 E6',
    bass: 'C3 . . . C#3 . . . D3 . . . D#3 . E3 .',
    drum: 'S.S.S.S.SSSSSSSS',
  },
  // 지시문 카운트 — 마지막 3박 카우벨, 0에서 크래시(루프 첫 박과 같은 자리)
  countin: { steps: 13, drum: 'c...c...c...C' },

  // 성공/실패 스팅어(반 마디)
  'stinger-success': {
    steps: 8, duty: 0.125,
    lead: 'C6 E6 G6 C7 - - . .',
    drum: '....h.o.',
  },
  'stinger-fail': {
    steps: 8, duty: 0.5,
    lead: 'E5 . D#5 . D5 - - -',
    bass: 'E3 . D#3 . D3 - - -',
    drum: '....K...',
  },

  // 첫 화면·대기실(8마디 루프) — 놀이공원에 들어서는 느낌: 통통 걷는 베이스(3+3+2) 위에 솟았다 내려오는 가락.
  // 게임 루프들(tap·hold·mash…)과 같은 다장조·같은 악기라 판이 시작되면 자연스럽게 이어진다. 조금 느리고(112) 조금 작게.
  title: {
    bars: 8, duty: 0.25, bpm: 112, vol: 0.8, swing: 0.12,
    lead: 'E5 . G5 . C6 . G5 . E5 . G5 . C6 - - - | D6 . C6 . A5 . F5 . A5 - - - G5 - - - | E5 . G5 . C6 . E6 . D6 . C6 . B5 . G5 . | A5 - - - B5 - - - C6 - - - - - . . | F5 . A5 . C6 . A5 . F5 . A5 . D6 - - - | E6 . D6 . C6 . G5 . E5 - - - G5 - - - | A5 . C6 . B5 . D6 . C6 . E6 . D6 . F6 . | E6 - - - D6 - - - C6 - - - - - . .',
    harm: 'C - - - - - - - - - - - - - - - | F - - - - - - - C - - - - - - - | C - - - - - - - G - - - - - - - | F - - - G - - - C - - - - - - - | F - - - - - - - Dm - - - - - - - | C - - - - - - - Am - - - - - - - | F - - - G - - - Am - - - G - - - | F - - - G - - - C - - - - - - -',
    bass: 'C3 . . C3 . . G2 . C3 . . C3 . . E3 . | F2 . . F2 . . C3 . C3 . . C3 . . G2 . | C3 . . C3 . . E3 . G2 . . G2 . . B2 . | F2 . . F2 . . G2 . G2 . C3 . C3 . . . | F2 . . F2 . . A2 . D3 . . D3 . . A2 . | C3 . . C3 . . G2 . A2 . . A2 . . E3 . | F2 . . F2 G2 . . G2 A2 . . A2 G2 . . G2 | F2 . . F2 G2 . . G2 C3 . . G2 C3 . . .',
    drum: 'K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.SS | K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.h. | K.h.S.h.K.S.SSSS',
  },

  // 최종 승리(4마디) — 1-3-5-8로 솟고 드럼 필로 마무리
  'fanfare-win': {
    bars: 4, duty: 0.25, bpm: 132,
    lead: 'C5 . E5 . G5 . C6 - - - - - G5 . C6 . | E6 - - - D6 - C6 - D6 - - - G5 - - - | A5 . B5 . C6 . D6 . E6 - - - F6 - E6 - | G6 - - - E6 - - - C7 - - - - - - -',
    harm: 'C - - - - - - - - - - - G - - - | C - - - - - - - G - - - - - - - | F - - - - - - - C - - - F - - - | C - - - - - - - - - - - - - - -',
    bass: 'C3 . G2 . C3 . G2 . C3 . G2 . G2 . B2 . | C3 . G2 . C3 . E3 . G2 . D3 . G2 . B2 . | F2 . C3 . F2 . A2 . C3 . G2 . F2 . A2 . | C3 - - - G2 - - - C3 - - - - - - -',
    drum: 'K.h.S.h.K.h.S.h. | K.h.S.h.K.h.S.SS | K.h.S.h.K.h.SSSS | K.S.K.S.C.......',
  },
  // 최종 패배(3마디) — 천천히 내려오다 마지막에 귀여운 "뿅"
  'fanfare-lose': {
    bars: 3, duty: 0.5, bpm: 100,
    lead: 'E5 - - - D5 - - - C5 - - - B4 - - - | A4 - - - C5 - - - B4 - - - G4 - - - | C4 - - - - - - - . . . . . . . .',
    harm: 'C - - - - - - - G - - - - - - - | F - - - - - - - G - - - - - - - | C - - - - - - - . . . . . . . .',
    bass: 'C3 - - - - - - - G2 - - - - - - - | F2 - - - - - - - G2 - - - - - - - | C2 - - - - - - - . . . . . . . .',
    drum: 'K.......K....... | K.......K...K.K. | K...........p...',
  },
};

// 게임마다 조·리드 음색을 바꿔 46개가 다 같은 곡으로 안 들리게 한다(두 폰 같은 결과 — id 해시)
const KEY_SHIFTS = [0, 2, -3, 4, -1, 3, -2, 5];
const DUTIES = [0.125, 0.25, 0.5];
export function voiceFor(gameId = '') {
  let h = 0;
  for (const ch of String(gameId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { key: KEY_SHIFTS[h % KEY_SHIFTS.length], duty: DUTIES[(h >>> 4) % DUTIES.length] };
}

// ---------------------------------------------------------------------------
// 악보 해석
// ---------------------------------------------------------------------------
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteToMidi(tok) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(tok);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const QUAL = { '': [0, 4, 7, 12], m: [0, 3, 7, 12], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], dim: [0, 3, 6, 12] };
export function chordToMidis(tok) {
  const m = /^([A-G])([#b]?)(m7|m|7|dim)?$/.exec(tok);
  if (!m) return null;
  const pc = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const root = 57 + ((pc - 9 + 12) % 12); // A3~G#4 사이에 근음
  return QUAL[m[3] ?? ''].map((i) => root + i);
}
const tokens = (s) => (s ?? '').replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
const drumChars = (s) => [...(s ?? '').replace(/[\s|]/g, '')];

/** 곡 하나를 스텝별 이벤트 목록으로. 칸 수가 안 맞으면 에러(테스트가 잡는다). */
export function compile(name) {
  const song = SONGS[name];
  if (!song) throw new Error(`no song ${name}`);
  if (song._c) return song._c;
  const steps = song.steps ?? song.bars * 16;
  const events = Array.from({ length: steps }, () => []);
  const noteTrack = (ch, str, parse) => {
    if (!str) return;
    const tk = tokens(str);
    if (tk.length !== steps) throw new Error(`${name}.${ch}: ${tk.length} steps, expected ${steps}`);
    for (let i = 0; i < steps; i++) {
      if (tk[i] === '.' || tk[i] === '-') continue;
      const v = parse(tk[i]);
      if (v == null) throw new Error(`${name}.${ch}[${i}]: bad token ${tk[i]}`);
      let len = 1;
      while (i + len < steps && tk[i + len] === '-') len++;
      events[i].push(ch === 'harm' ? { ch, chord: v, len } : { ch, midi: v + (ch === 'bass' ? BASS_SHIFT : 0), len });
    }
  };
  noteTrack('lead', song.lead, noteToMidi);
  noteTrack('bass', song.bass, noteToMidi);
  noteTrack('harm', song.harm, chordToMidis);
  if (song.drum) {
    const d = drumChars(song.drum);
    if (d.length !== steps) throw new Error(`${name}.drum: ${d.length} steps, expected ${steps}`);
    d.forEach((k, i) => {
      if (k === '.') return;
      if (!DRUMS[k]) throw new Error(`${name}.drum[${i}]: bad drum ${k}`);
      events[i].push({ ch: 'drum', kind: k });
    });
  }
  song._c = { name, steps, events, song };
  return song._c;
}
export const SONG_NAMES = Object.keys(SONGS);

// ---------------------------------------------------------------------------
// 악기
// ---------------------------------------------------------------------------
let ac = null;
let noiseBuf = null;
const waves = new Map();
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function pulseWave(duty) {
  if (waves.has(duty)) return waves.get(duty);
  const N = 48;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  for (let n = 1; n < N; n++) re[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  const w = ac.createPeriodicWave(re, im);
  waves.set(duty, w);
  return w;
}

// 칩튠식 "계단 볼륨" 감쇠: 처음 세게 → 몇 단계 내려가 유지 → 끝에서 짧게 닫기(딸깍 방지)
function envelope(g, t, dur, v, steps = [[0.035, 0.78], [0.09, 0.62], [0.2, 0.5]]) {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(v, t + 0.003);
  let last = v;
  for (const [dt, k] of steps) {
    if (dt < dur - 0.02) {
      g.setValueAtTime(v * k, t + dt);
      last = v * k;
    }
  }
  g.setValueAtTime(last, Math.max(t + 0.004, t + dur - 0.012));
  g.linearRampToValueAtTime(0, t + dur);
}

function playPulse(out, t, freq, dur, { duty = 0.25, vol = 0.15, vibrato = true } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.setPeriodicWave(pulseWave(duty));
  o.frequency.setValueAtTime(freq, t);
  envelope(g.gain, t, dur, vol);
  o.connect(g).connect(out);
  if (vibrato && dur > 0.32) {
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(freq * 0.007, t + 0.25);
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
  o.start(t);
  o.stop(t + dur + 0.02);
}

function playArp(out, t, chord, dur, rate, { vol = 0.055 } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.setPeriodicWave(pulseWave(0.5));
  const n = Math.max(1, Math.round(dur / rate));
  for (let i = 0; i < n; i++) o.frequency.setValueAtTime(mtof(chord[i % chord.length]), t + i * rate);
  envelope(g.gain, t, dur, vol, [[0.06, 0.8], [0.25, 0.65]]);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function playTri(out, t, freq, dur, { vol = 0.32 } = {}) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.setValueAtTime(vol, Math.max(t + 0.005, t + dur - 0.015));
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noiseHit(out, t, dur, vol, { type = 'highpass', freq = 6000, q = 0.7 } = {}) {
  noiseBuf ??= makeNoise();
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  // 계단 감쇠(4단)
  g.gain.setValueAtTime(vol, t);
  g.gain.setValueAtTime(vol * 0.6, t + dur * 0.25);
  g.gain.setValueAtTime(vol * 0.35, t + dur * 0.5);
  g.gain.setValueAtTime(vol * 0.15, t + dur * 0.75);
  g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}
function makeNoise() {
  const len = Math.floor(ac.sampleRate * 1);
  const b = ac.createBuffer(1, len, ac.sampleRate);
  const d = b.getChannelData(0);
  // 결정적 의사난수(LFSR 느낌) — 렌더 검사가 매번 같게
  let x = 0x1234567;
  for (let i = 0; i < len; i++) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
  }
  return b;
}

const DRUMS = {
  K(out, t, v) { // 킥: 사인 피치 다운 + 짧은 딸깍
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.09);
    g.gain.setValueAtTime(v * 0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.16);
    noiseHit(out, t, 0.02, v * 0.25, { type: 'lowpass', freq: 2500 });
  },
  S(out, t, v) { // 스네어: 1.5kHz 대역 노이즈 + 짧은 몸통
    noiseHit(out, t, 0.12, v * 0.55, { type: 'bandpass', freq: 1500, q: 0.8 });
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.06);
    g.gain.setValueAtTime(v * 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.08);
  },
  h: (out, t, v) => noiseHit(out, t, 0.03, v * 0.22, { freq: 7500 }),
  o: (out, t, v) => noiseHit(out, t, 0.14, v * 0.2, { freq: 6500 }),
  C: (out, t, v) => noiseHit(out, t, 0.7, v * 0.3, { freq: 4000 }),
  c(out, t, v) { // 카우벨: 사각 두 개(540/800Hz)를 대역 필터로
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    f.type = 'bandpass';
    f.frequency.value = 800;
    f.Q.value = 2;
    g.gain.setValueAtTime(v * 0.35, t);
    g.gain.setValueAtTime(v * 0.2, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    f.connect(g).connect(out);
    for (const hz of [540, 800]) {
      const o = ac.createOscillator();
      o.type = 'square';
      o.frequency.value = hz;
      o.connect(f);
      o.start(t);
      o.stop(t + 0.2);
    }
  },
  p(out, t, v) { // "뿅": 짧게 위로 미끄러지는 펄스
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.setPeriodicWave(pulseWave(0.25));
    o.frequency.setValueAtTime(500, t);
    o.frequency.exponentialRampToValueAtTime(1600, t + 0.09);
    g.gain.setValueAtTime(v * 0.3, t);
    g.gain.setValueAtTime(v * 0.18, t + 0.06);
    g.gain.linearRampToValueAtTime(0, t + 0.12);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.13);
  },
};

// ---------------------------------------------------------------------------
// 시퀀서
// ---------------------------------------------------------------------------
const seqs = new Set(); // 지금 울리거나 예약된 곡들
let loopSeq = null; // 게임 중 루프(하나만)
let timer = null;
let clock = (serverMs) => serverMs; // 서버 시각 → 내 Date.now() 시각 (net.toLocal)
let boost = false; // 연타: 리드 한 옥타브 위

const isOffline = () => typeof OfflineAudioContext !== 'undefined' && ac instanceof OfflineAudioContext;

/** 내 시계(Date.now() ms) → AudioContext 시각(초). 소리가 실제로 스피커에서 나는 시점 기준. */
function ctxTimeOf(epochMs) {
  const perfMs = performance.now() + (epochMs - Date.now());
  try {
    const ts = ac.getOutputTimestamp?.();
    if (ts && ts.performanceTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  } catch {}
  return ac.currentTime + (perfMs - performance.now()) / 1000 - (ac.outputLatency || ac.baseLatency || 0);
}
function epochOf(ctxT) {
  return Date.now() + (ctxT - ac.currentTime) * 1000;
}

/** 시작 시각 옵션 → AudioContext 초. at(컨텍스트 초) > startAt(내 시계 ms) > atServerTime(서버 ms) > 지금 */
function resolveTime(o = {}, fallbackDelay = 0.04) {
  if (o.at != null) return o.at;
  if (o.startAt != null) return ctxTimeOf(o.startAt);
  if (o.atServerTime != null) return ctxTimeOf(clock(o.atServerTime));
  return ac.currentTime + fallbackDelay;
}

function startSeq(name, t0, { bpm = 120, loop = false, bus = 'music', key = 0, duty, quiet = false, gain = 1, fromStep = 0 } = {}) {
  const c = compile(name);
  const b = audio.buses();
  const out = ac.createGain();
  out.gain.value = gain * (c.song.vol ?? 1) * (quiet ? 0.25 : 1);
  out.connect(bus === 'sfx' ? b.sfx : b.music);
  const ch = {};
  for (const k of ['lead', 'harm', 'bass', 'drum']) {
    ch[k] = ac.createGain();
    ch[k].gain.value = VOL[k] * (k === 'harm' ? c.song.harmVol ?? 1 : 1);
    ch[k].connect(out);
  }
  if (quiet) ch.lead.gain.value = 0; // 단서 음역(고음)과 안 겹치게 리드를 쉰다
  const stepDur = 60 / (c.song.bpm ?? bpm) / 4;
  if (c.song.crescendo) {
    ch.drum.gain.setValueAtTime(VOL.drum * 0.35, t0);
    ch.drum.gain.linearRampToValueAtTime(VOL.drum * 1.1, t0 + stepDur * c.steps);
  }
  const s = {
    name, bus, c, loop, t0, stepDur, out, ch, key, duty: duty ?? c.song.duty ?? 0.25,
    anchor: isOffline() ? null : epochOf(t0), // 일시정지 뒤 다시 박 맞출 기준
    endTime: Infinity,
    nextStep: 0,
  };
  s.nextStep = fromStep;
  if (t0 + fromStep * stepDur < ac.currentTime) s.nextStep = Math.ceil((ac.currentTime + 0.01 - t0) / stepDur); // 늦게 들어와도 박자 칸은 맞춘다
  seqs.add(s);
  ensureTimer();
  schedule();
  return s;
}

function stepTime(s, n) {
  const sw = s.c.song.swing && n % 2 === 1 ? s.c.song.swing * s.stepDur : 0;
  return s.t0 + n * s.stepDur + sw;
}

function scheduleSeq(s, until) {
  const { c, stepDur } = s;
  for (;;) {
    const n = s.nextStep;
    if (!s.loop && n >= c.steps) break;
    const t = stepTime(s, n);
    if (t >= until) break;
    if (t >= s.endTime) break;
    s.nextStep++;
    for (const e of c.events[n % c.steps]) {
      const dur = e.len * stepDur;
      if (e.ch === 'drum') DRUMS[e.kind](s.ch.drum, t, 1);
      else if (e.ch === 'lead') {
        const m = e.midi + s.key + (boost && s === loopSeq ? 12 : 0);
        playPulse(s.ch.lead, t, mtof(m), Math.min(dur * 0.92, dur - 0.01), { duty: s.duty });
      } else if (e.ch === 'bass') playTri(s.ch.bass, t, mtof(e.midi + s.key), Math.min(dur * 0.88, dur - 0.01));
      else if (e.ch === 'harm') {
        const rate = (c.song.harmRate ?? 0.5) * stepDur;
        playArp(s.ch.harm, t, e.chord.map((m) => m + s.key), Math.min(dur * 0.95, dur - 0.005), rate);
      }
    }
  }
}

function seqEnd(s) {
  return s.loop ? s.endTime : Math.min(s.endTime, s.t0 + s.c.steps * s.stepDur);
}

function schedule(until = ac.currentTime + LOOKAHEAD) {
  for (const s of seqs) {
    scheduleSeq(s, until);
    const end = seqEnd(s);
    if (end !== Infinity && ac.currentTime > end + 1.5) { // 꼬리까지 다 나간 뒤 정리
      try { s.out.disconnect(); } catch {}
      seqs.delete(s);
      if (loopSeq === s) loopSeq = null;
    }
  }
  if (!seqs.size) stopTimer();
}

function ensureTimer() {
  if (timer || isOffline()) return;
  timer = setInterval(() => {
    if (ac && ac.state === 'running') schedule();
  }, TICK_MS);
}
function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** 이 시각 이후로 곡을 끊는다(짧게 페이드). */
function endSeq(s, at = ac.currentTime) {
  if (s.endTime <= at) return;
  s.endTime = at;
  const g = s.out.gain;
  g.cancelScheduledValues(at);
  g.setValueAtTime(g.value, at);
  g.setTargetAtTime(0, at, 0.015);
  if (loopSeq === s) loopSeq = null;
}

// 일시정지(탭 숨김·iOS 끊김)에서 깨어나면 원래 절대 시각 기준으로 박을 다시 맞춘다
function reanchor() {
  if (!ac || isOffline()) return;
  for (const s of seqs) {
    if (s.anchor == null) continue;
    s.t0 = ctxTimeOf(s.anchor);
    const now = ac.currentTime + 0.02;
    const want = Math.max(0, Math.ceil((now - s.t0) / s.stepDur));
    if (want > s.nextStep || s.t0 + s.nextStep * s.stepDur > now + 1) s.nextStep = want;
  }
}

function bind(ctx) {
  ac = ctx;
  waves.clear();
  noiseBuf = null;
  seqs.clear();
  loopSeq = null;
  try { ac.addEventListener?.('statechange', () => { if (ac.state === 'running') reanchor(); }); } catch {}
}
audio.onContext(bind);

// (검사·디버그용) window.__musicLog 배열이 있으면 API 호출을 시각과 함께 남긴다
function trace(fn, result, args) {
  const log = globalThis.__musicLog;
  if (Array.isArray(log)) {
    const t = ac ? ac.currentTime : null;
    log.push({ fn, args, result, ctxTime: t, epoch: Date.now(), startEpoch: result?.start != null && ac ? Math.round(epochOf(result.start)) : undefined });
  }
  return result;
}

function ready() {
  if (!ac) audio.getContext();
  return !!ac;
}

// ---------------------------------------------------------------------------
// 공개 API
// ---------------------------------------------------------------------------
export const music = {
  INPUT_TYPES, QUIET_GAMES, bpmFor, voiceFor,

  /** 공용 AudioContext 준비. audioCtx를 주면 그걸 쓴다(OfflineAudioContext 렌더 검사용). 첫 손짓 unlock도 건다. */
  init(audioCtx) {
    if (audioCtx) audio.useContext(audioCtx);
    else audio.getContext();
    audio.bindAutoUnlock();
    return ac;
  },
  /** 손짓 이벤트 안에서 부른다(iOS). */
  unlock: () => audio.unlock(),
  /** 서버 시각 → 내 시계 변환 함수(net.toLocal). atServerTime 옵션에 쓰인다. */
  setClock(fn) {
    if (typeof fn === 'function') clock = fn;
  },
  /** 0~1. 음악·효과음 따로. 하나만 바꾸려면 다른 쪽에 undefined. */
  setVolume: (m, s) => audio.setVolume(m, s),
  getVolume: () => audio.getVolume(),
  mute: (on = true) => audio.mute(on),
  /** iOS 무음 스위치 무시(기본 false = 존중). 지원 안 하는 기기면 false 반환. */
  setIgnoreSilentSwitch: (on) => audio.setIgnoreSilentSwitch(on),

  /**
   * 막간 징글(2마디). mood: 'up'(이김·비김) | 'down'(짐).
   * 시작 시각: at | startAt | atServerTime, 또는 끝 시각 endAt(내 시계 ms) | endAtServer(서버 ms)
   * — 끝을 주면 거기서 거꾸로 계산해 징글이 끝나는 순간 = 다음 루프 첫 박.
   * notBefore(내 시계 ms): 이보다 앞 부분은 마디 단위로 건너뛴다(지시문이 짧으면 둘째 마디만). 다 지나면 안 튼다(null).
   */
  playInterlude({ speed = 1, mood = 'up', notBefore, ...o } = {}) {
    if (!ready()) return null;
    const name = mood === 'down' ? 'interlude-down' : 'interlude-up';
    const bpm = bpmFor(speed);
    const len = (compile(name).steps * 60) / bpm / 4;
    let t0;
    if (o.endAt != null) t0 = ctxTimeOf(o.endAt) - len;
    else if (o.endAtServer != null) t0 = ctxTimeOf(clock(o.endAtServer)) - len;
    else t0 = resolveTime(o);
    const barSec = (16 * 60) / bpm / 4;
    let fromStep = 0;
    const nb = Math.max(ac.currentTime + 0.02, notBefore != null ? ctxTimeOf(notBefore) : -Infinity);
    if (nb > t0 + 0.005) {
      const skip = Math.ceil((nb - t0 - 0.005) / barSec);
      if (skip * barSec >= len - 0.01) return trace('playInterlude', null, { mood, speed, skipped: 'no time' });
      fromStep = skip * 16;
    }
    if (loopSeq) endSeq(loopSeq, Math.max(ac.currentTime, t0 + fromStep * (barSec / 16)));
    // 아직 울리는 승패 음악(다시 하기를 빨리 누르면 7초짜리가 남아 있다)은 여기서 끊는다 — 새 판 음악과 겹치지 않게
    for (const q of seqs) if (/^fanfare/.test(q.name)) endSeq(q, ac.currentTime);
    const s = startSeq(name, t0, { bpm, key: o.key ?? 0, fromStep });
    return trace('playInterlude', { bpm, start: t0 + fromStep * (barSec / 16), end: t0 + len, bars: (compile(name).steps - fromStep) / 16, durationMs: len * 1000, seq: s.name }, { mood, speed });
  },

  /** SPEED UP 징글(1마디, 새 속도로). 시작: at | startAt | atServerTime | 지금 */
  playSpeedUp({ speed = 1.2, ...o } = {}) {
    if (!ready()) return null;
    const bpm = bpmFor(speed);
    const t0 = resolveTime(o);
    if (loopSeq) endSeq(loopSeq, Math.max(ac.currentTime, t0));
    startSeq('speedup', t0, { bpm });
    return trace('playSpeedUp', { bpm, start: t0, durationMs: (16 * 60 * 1000) / bpm / 4 }, { speed });
  },

  /**
   * 게임 중 루프. inputType: tap|hold|mash|point|wait (rhythm이면 음악 끄고 null).
   * 첫 박 = startAt(내 시계 ms, net.toLocal(m.startAt)) | atServerTime(서버 ms) | at(컨텍스트 초) | 지금.
   * game: 게임 id → 조·리드 음색 변주, 소리 단서 게임이면 자동으로 조용한 모드.
   * countIn: true면 첫 박 전 3박 카우벨 + 첫 박 크래시(지시문 카운트 대신). 시간이 모자라면 남은 박만.
   * 아직 울리는 막간·SPEED UP 징글은 카운트 시작(없으면 첫 박)에서 끊는다.
   */
  playLoop(inputType, { speed = 1, game, quiet, countIn = false, ...o } = {}) {
    if (!ready()) return null;
    const t0 = resolveTime(o);
    const bpm = bpmFor(speed);
    const cut = Math.max(ac.currentTime, countIn ? t0 - (12 * 60) / bpm / 4 : t0);
    for (const s of seqs) if (/^(interlude|speedup|countin)/.test(s.name)) endSeq(s, cut);
    for (const s of seqs) if (/^fanfare/.test(s.name)) endSeq(s, ac.currentTime);
    if (loopSeq) endSeq(loopSeq, Math.max(ac.currentTime, t0));
    if (!SONGS[inputType] || inputType === 'rhythm' || !INPUT_TYPES.includes(inputType)) return trace('playLoop', null, { inputType, speed, t0 });
    const v = game ? voiceFor(game) : { key: 0, duty: undefined };
    const q = quiet ?? (game ? QUIET_GAMES.has(game) : false);
    loopSeq = startSeq(inputType, t0, { bpm, loop: true, key: o.key ?? v.key, duty: o.duty ?? (inputType === 'hold' ? 0.5 : v.duty), quiet: q });
    if (countIn) {
      const stepDur = 60 / bpm / 4;
      const ct = t0 - 12 * stepDur;
      if (t0 > ac.currentTime + 0.05) startSeq('countin', ct, { bpm }); // 이미 지난 박은 건너뛴다
    }
    return trace('playLoop', { bpm, start: t0, loopMs: (loopSeq.c.steps * 60 * 1000) / bpm / 4 }, { inputType, speed, game, quiet: q, lateBySec: +(ac.currentTime - t0).toFixed(3) });
  },

  /** 연타 게임: 잘하고 있으면 리드를 한 옥타브 올린다(다음 음부터). */
  setBoost(on) {
    boost = !!on;
  },

  /** 성공/실패 스팅어(반 마디). 효과음 버스로 나가며 루프가 돌면 다음 8분음표 박에 맞춘다. endLoop: 그 박에서 루프를 끊는다. */
  stinger(kind = 'success', { speed, endLoop = false } = {}) {
    if (!ready()) return null;
    const name = kind === 'fail' ? 'stinger-fail' : 'stinger-success';
    let t0 = ac.currentTime + 0.01;
    let bpm = speed ? bpmFor(speed) : 120;
    const L = loopSeq;
    if (L && L.endTime === Infinity && L.t0 <= t0) {
      bpm = 60 / L.stepDur / 4;
      const grid = L.stepDur * 2;
      t0 = L.t0 + Math.ceil((t0 - L.t0) / grid) * grid;
    }
    if (endLoop) for (const s of seqs) if (s.bus === 'music') endSeq(s, t0);
    startSeq(name, t0, { bpm, bus: 'sfx', gain: 0.8 });
    audio.duck(0.5, 0.25);
    return trace('stinger', { start: t0 }, { kind, endLoop });
  },

  /** 최종 승리/패배(루프를 끊고 한 번). */
  fanfare(kind = 'win', o = {}) {
    if (!ready()) return null;
    const t0 = resolveTime(o, 0.05);
    for (const s of seqs) endSeq(s, Math.max(ac.currentTime, t0 - 0.01));
    const name = kind === 'lose' ? 'fanfare-lose' : 'fanfare-win';
    const c = compile(name);
    startSeq(name, t0, {});
    return trace('fanfare', { start: t0, durationMs: (c.steps * 60 * 1000) / c.song.bpm / 4 }, { kind });
  },

  /**
   * 첫 화면·대기실 음악(8마디 루프). 이미 울리고 있으면 그대로 둔다(화면을 오가도 끊기지 않게).
   * 판이 시작되면 막간 징글·게임 루프가 알아서 이 곡을 끊는다. 소리가 아직 안 풀렸으면(첫 손짓 전) null — 손짓 뒤 다시 부른다.
   */
  playTitle(o = {}) {
    if (!ready() || (ac.state !== 'running' && !isOffline())) return null;
    if (loopSeq?.name === 'title' && loopSeq.endTime === Infinity) return null;
    const t0 = resolveTime(o, 0.08);
    for (const s of seqs) if (s.bus === 'music') endSeq(s, Math.max(ac.currentTime, t0));
    loopSeq = startSeq('title', t0, { loop: true });
    return trace('playTitle', { start: t0, loopMs: (loopSeq.c.steps * 60 * 1000) / loopSeq.c.song.bpm / 4 }, {});
  },
  get titlePlaying() {
    return loopSeq?.name === 'title' && loopSeq.endTime === Infinity;
  },

  /** 모든 음악 정지(짧은 페이드). 효과음 버스의 스팅어도 끊으려면 { all: true }. keepTitle: 첫 화면 음악은 남긴다. */
  stop({ all = true, keepTitle = false } = {}) {
    if (!ac) return trace('stop', null, { all, noContext: true });
    const title = keepTitle && loopSeq?.name === 'title' ? loopSeq : null;
    for (const s of seqs) if (s !== title && (all || s.bus === 'music')) endSeq(s, ac.currentTime);
    loopSeq = title;
    trace('stop', null, { all, keepTitle });
  },

  get playing() {
    return !!loopSeq;
  },
  get context() {
    return ac;
  },

  /** (검사용) 지금부터 `until`초까지 예약을 한꺼번에 — OfflineAudioContext 렌더에 쓴다. */
  _pump(until) {
    if (ac) schedule(until);
  },
};

export default music;
