// 효과음 — 파일 없이 WebAudio로 합성한다. iOS는 첫 터치 때 unlock()을 불러야 소리가 난다.
// AudioContext·버스는 audio.js 공용(음악 music.js와 같은 컨텍스트). 효과음은 sfxBus로 나가고,
// 날 때마다 음악을 잠깐 낮춘다(덕킹).
import { buses, duck, unlock as unlockCtx, getContext, bindAutoUnlock, onContext } from './audio.js';

let ac = null;
let out = null; // sfxBus

export { getContext, bindAutoUnlock };
export { setVolume, mute, setIgnoreSilentSwitch } from './audio.js';

// 컨텍스트가 (다시) 만들어질 때마다 출력 버스를 따라간다.
onContext(() => ({ ac, sfx: out } = buses()));

export function unlock() {
  unlockCtx();
}

function tone(freq, dur, { type = 'square', vol = 0.07, at = 0, slide = 0 } = {}) {
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.12, at = 0, freq = 1200 } = {}) {
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  src.buffer = buf;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(out);
  src.start(ac.currentTime + at);
}

const arp = (notes, gap = 0.08, type = 'triangle') => notes.forEach((f, i) => tone(f, 0.14, { type, at: i * gap }));

// 미니게임에서 fx.sfx('이름')으로 부를 수 있는 소리 목록
const SOUNDS = {
  tick: () => tone(660, 0.07, { type: 'triangle' }),
  go: () => tone(990, 0.16, { type: 'triangle' }),
  tap: () => tone(520, 0.05, { vol: 0.04 }),
  blip: () => tone(880, 0.05, { type: 'triangle', vol: 0.05 }),
  jump: () => tone(300, 0.18, { type: 'square', slide: 2.5, vol: 0.05 }),
  pop: () => noise(0.25, { vol: 0.25, freq: 900 }),
  hit: () => { noise(0.12, { vol: 0.2, freq: 500 }); tone(160, 0.14, { type: 'sawtooth', slide: 0.5 }); },
  chop: () => { noise(0.08, { vol: 0.25, freq: 2500 }); tone(220, 0.08, { slide: 0.6 }); },
  splash: () => noise(0.4, { vol: 0.2, freq: 700 }),
  whoosh: () => noise(0.25, { vol: 0.12, freq: 2000 }),
  shoot: () => { noise(0.15, { vol: 0.3, freq: 1500 }); tone(120, 0.1, { type: 'sawtooth', slide: 0.5 }); },
  pour: () => noise(0.5, { vol: 0.06, freq: 3000 }),
  ding: () => tone(1320, 0.3, { type: 'sine', vol: 0.08 }),
  success: () => arp([523, 659, 784]),
  fail: () => tone(300, 0.35, { type: 'sawtooth', slide: 0.4, vol: 0.05 }),
  star: () => arp([784, 988, 1175, 1568], 0.06, 'sine'),
  win: () => arp([523, 659, 784, 1047, 784, 1047], 0.11),
  lose: () => arp([392, 349, 311, 262], 0.16, 'sawtooth'),
};

const NO_DUCK = new Set(['tap', 'blip', 'tick']);

export function sfx(name) {
  if (!ac || !SOUNDS[name]) return;
  try {
    SOUNDS[name]();
    if (!NO_DUCK.has(name)) duck(); // 연타·틱 같은 잔소리는 음악을 안 누른다(연타 때 음악이 계속 꺼지는 것 방지)
  } catch {}
}
