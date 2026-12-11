// 새 미니게임은 파일을 만들고 여기 한 줄 추가하면 된다. (만드는 법: docs/MINIGAME_GUIDE.md)
// 정밀 타이밍
import toast from './toast.js';
import duel from './duel.js';
import chop from './chop.js';
import archery from './archery.js';
import sausage from './sausage.js';
import photo from './photo.js';
import stopwatch from './stopwatch.js';
// 속임수·이벤트
import mole from './mole.js';
import fishing from './fishing.js';
import pancake from './pancake.js';
import dontpress from './dontpress.js';
import jumprope from './jumprope.js';
// 누르고 떼기
import balloon from './balloon.js';
import pour from './pour.js';
import rocket from './rocket.js';
import traffic from './traffic.js';
import cave from './cave.js';
import stack from './stack.js';
// 연타·액션
import tug from './tug.js';
import bike from './bike.js';
import bottle from './bottle.js';
import hurdle from './hurdle.js';
import juggle from './juggle.js';
// 연구 기반 신규 계열 (docs/RESEARCH_MINIGAMES.md)
import clap from './clap.js';
import stars from './stars.js';
import cups from './cups.js';
import skewer from './skewer.js';
import morse from './morse.js';
import umbrella from './umbrella.js';
import swing from './swing.js';
import honey from './honey.js';
import chicken from './chicken.js';
import metronome from './metronome.js';
import offbeat from './offbeat.js';
import candles from './candles.js';
import elevator from './elevator.js';
import lanterns from './lanterns.js';
import spot from './spot.js';
import oddone from './oddone.js';
import shadow from './shadow.js';
import tunnel from './tunnel.js';
import mirror from './mirror.js';
// 판정형 2인 (두 사람 입력으로 서버가 한 번 판정 — duetkit.js)
import highfive from './highfive.js';
import nunchi from './nunchi.js';
import hotpotato from './hotpotato.js';
import bluff from './bluff.js';

export const LIST = [
  toast, duel, chop, archery, sausage, photo, stopwatch,
  mole, fishing, pancake, dontpress, jumprope,
  balloon, pour, rocket, traffic, cave, stack,
  tug, bike, bottle, hurdle, juggle,
  clap, stars, cups, skewer, morse, umbrella, swing, honey, chicken,
  metronome, offbeat, candles, elevator, lanterns,
  spot, oddone, shadow, tunnel, mirror,
  highfive, nunchi, hotpotato, bluff,
];
export const GAMES = Object.fromEntries(LIST.map((g) => [g.id, g]));
