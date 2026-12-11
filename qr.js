// 초대 QR. 글자(주소)를 QR 칸 배열로 바꾼다 — true = 어두운 칸.
// vendor/qrcode.js = npm qrcode-generator(MIT, Kazuhiko Arase)를 한 파일로 묶은 것 (tools/vendor.mjs로 다시 만든다).
import qrcode from './vendor/qrcode.js';

export function qrMatrix(text) {
  const qr = qrcode(0, 'M'); // 0 = 내용에 맞는 가장 작은 크기, M = 15%까지 가려져도 읽힘
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}
