// 12지신 캐릭터 목록 (그림: client/art/chars/<id>.png). 서버·클라이언트가 함께 쓴다.
export const CHARS = [
  { id: 'rat', name: '쥐' },
  { id: 'ox', name: '소' },
  { id: 'tiger', name: '호랑이' },
  { id: 'rabbit', name: '토끼' },
  { id: 'dragon', name: '용' },
  { id: 'snake', name: '뱀' },
  { id: 'horse', name: '말' },
  { id: 'sheep', name: '양' },
  { id: 'monkey', name: '원숭이' },
  { id: 'rooster', name: '닭' },
  { id: 'dog', name: '개' },
  { id: 'pig', name: '돼지' },
];
export const CHAR_IDS = CHARS.map((c) => c.id);
