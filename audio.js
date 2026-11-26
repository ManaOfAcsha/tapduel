// 오디오 공용 바닥 — AudioContext 하나 + 버스 3개. 효과음(sfx.js)과 음악(music.js)이 같이 쓴다.
//
//   destination ← master(음소거) ← musicBus(음악 볼륨) ← duck(효과음 날 때 잠깐 -6dB)
//                               ← sfxBus(효과음 볼륨)
//
// iOS 주의
// - 소리는 사용자 손짓(pointerup/touchend/click) 안에서 unlock()을 불러야 난다.
// - 기본은 무음 스위치를 존중한다(WebAudio 기본 'ambient'). setIgnoreSilentSwitch(true)일 때만
//   navigator.audioSession.type = 'playback'(iOS 17+ Safari, 기능 감지)로 바꾼다.
// - 탭이 숨으면 suspend, 돌아오면 resume. 멈춘 채 안 깨어나면 다음 손짓에서 다시 시도한다.

let ac = null;
let master, musicBus, duckNode, sfxBus;
let vol = { music: 0.35, sfx: 1, muted: false };
const listeners = new Set(); // 컨텍스트가 (다시) 만들어지면 알려 줄 곳(music.js)

const isOffline = (c) => typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext;

function build(ctx) {
  ac = ctx;
  master = ac.createGain();
  musicBus = ac.createGain();
  duckNode = ac.createGain();
  sfxBus = ac.createGain();
  musicBus.connect(duckNode).connect(master);
  sfxBus.connect(master);
  master.connect(ac.destination);
  applyVolumes();
  for (const fn of listeners) try { fn(ac); } catch {}
  return ac;
}

function applyVolumes() {
  if (!ac) return;
  const t = ac.currentTime;
  master.gain.setTargetAtTime(vol.muted ? 0 : 1, t, 0.015);
  musicBus.gain.setTargetAtTime(vol.music, t, 0.015);
  sfxBus.gain.setTargetAtTime(vol.sfx, t, 0.015);
}

/** 공용 AudioContext. 없으면 만든다(손짓 밖에서 만들면 iOS에선 suspended로 남는다 — unlock()이 깨운다). */
export function getContext() {
  if (ac) return ac;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    return build(new AC({ latencyHint: 'interactive' }));
  } catch {
    return null;
  }
}

/** 외부에서 만든 컨텍스트(예: OfflineAudioContext로 렌더 검사)를 공용으로 쓰게 한다. */
export function useContext(ctx) {
  return build(ctx);
}

export const buses = () => (ac ? { ac, master, music: musicBus, sfx: sfxBus } : null);

/** 손짓 이벤트 안에서 부른다. 컨텍스트 생성 + resume + (iOS) 무음 버퍼 한 번 재생. */
export function unlock() {
  const c = getContext();
  if (!c || isOffline(c)) return;
  try {
    if (c.state !== 'running') c.resume?.();
    // 오래된 iOS는 손짓 안에서 실제 소리를 하나 시작해야 풀린다.
    const b = c.createBuffer(1, 1, c.sampleRate);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch {}
}

/** 첫 손짓에서 자동으로 unlock — 홈 첫 탭이 버튼이어도 잡히게 셋 다 건다. 여러 번 불러도 안전. */
let autoBound = false;
export function bindAutoUnlock(target = document) {
  if (autoBound || typeof document === 'undefined') return;
  autoBound = true;
  const h = () => {
    unlock();
    if (ac?.state === 'running') for (const e of EV) target.removeEventListener(e, h, true);
  };
  const EV = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  for (const e of EV) target.addEventListener(e, h, true);
}

/** 효과음이 날 때 음악을 잠깐(약 0.2초) -6dB 낮춘다. */
export function duck(depth = 0.5, holdSec = 0.15) {
  if (!ac || !duckNode) return;
  const t = ac.currentTime;
  const g = duckNode.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.setTargetAtTime(depth, t, 0.01);
  g.setTargetAtTime(1, t + holdSec, 0.08);
}

/** 볼륨 0~1. 어느 하나만 바꾸려면 다른 쪽은 undefined. */
export function setVolume(music, sfx) {
  if (music != null) vol.music = clamp01(music);
  if (sfx != null) vol.sfx = clamp01(sfx);
  applyVolumes();
}
export function getVolume() {
  return { ...vol };
}
export function mute(on = true) {
  vol.muted = !!on;
  applyVolumes();
}

/** true면 iOS 무음 스위치를 켜도 소리가 난다(지원 기기만). 기본 false = 스위치 존중. */
export function setIgnoreSilentSwitch(on) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto';
    return !!navigator.audioSession;
  } catch {
    return false;
  }
}

export function onContext(fn) {
  listeners.add(fn);
  if (ac) fn(ac);
  return () => listeners.delete(fn);
}

// 탭 숨김/복귀
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ac || isOffline(ac)) return;
    if (document.hidden) {
      ac.suspend?.().catch?.(() => {});
    } else {
      const p = ac.resume?.();
      p?.catch?.(() => {});
      // iOS: 앱 전환 뒤 'interrupted'에 갇히는 경우가 있다. 다음 손짓에서 다시 깨운다.
      setTimeout(() => {
        if (ac && ac.state !== 'running') {
          autoBound = false;
          bindAutoUnlock();
        }
      }, 400);
    }
  });
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}
