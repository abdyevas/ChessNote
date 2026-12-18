// Проверка генератора ходов по эталонным значениям perft.
// Запуск: node tests/perft.test.js
const Chess = require('../js/chess.js');

const cases = [
  ['Начальная позиция', Chess.START_FEN, [20, 400, 8902, 197281]],
  ['Kiwipete (рокировки, взятие на проходе, превращения)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['Позиция 3 (связки, взятие на проходе)', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['Позиция 4 (превращения, шахи)', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['Позиция 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

let failed = 0;
for (const [name, fen, expected] of cases) {
  const state = Chess.fromFEN(fen);
  expected.forEach((want, i) => {
    const got = Chess.perft(state, i + 1);
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}, глубина ${i + 1}: ${got}${ok ? '' : ` (ожидалось ${want})`}`);
  });
}

// Статусы партии
const check = (label, cond) => { if (!cond) failed++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}`); };
check('Детский мат распознаётся', Chess.gameStatus(Chess.fromFEN('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4')).reason === 'checkmate');
check('Пат распознаётся', Chess.gameStatus(Chess.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason === 'stalemate');
check('Король против короля со слоном — ничья', Chess.gameStatus(Chess.fromFEN('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1')).reason === 'insufficient');
check('Шах без мата', (() => { const s = Chess.gameStatus(Chess.fromFEN('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1')); return s.check && !s.over; })());
check('SAN: мат со знаком #', (() => {
  const s = Chess.fromFEN('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  const m = Chess.legalMoves(s, 31).find((x) => x.to === 13);
  return Chess.toSAN(s, m) === 'Qxf7#';
})());

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе тесты пройдены');
process.exit(failed ? 1 : 0);
