// Проверка поиска места, где партия сошла с шаблона, и добавления вилки.
// Запуск: node tests/templates.test.js
const Chess = require('../js/chess.js');
global.window = { Chess };
require('../js/templates.js');
const T = global.window.Templates;

let failed = 0;
const check = (label, cond) => { if (!cond) failed++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}`); };

/** Партия из ходов вида 'e2e4'. */
function play(text) {
  const sq = (s) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);
  const states = [Chess.initialState()];
  const moves = [];
  for (const t of text.split(' ').filter(Boolean)) {
    const s = states[states.length - 1];
    const m = Chess.legalMoves(s, sq(t.slice(0, 2))).find((x) => x.to === sq(t.slice(2)));
    moves.push({ from: m.from, to: m.to, promo: null, san: Chess.toSAN(s, m) });
    states.push(Chess.applyMove(s, m));
  }
  return { states, moves };
}
function template(id, text) {
  const root = { children: [] };
  T.addLine(root, [], play(text).moves);
  return { id, name: id, root };
}
const leave = (tpls, text) => { const g = play(text); return T.departures(T.buildIndex(tpls), g.states, g.moves); };

const SPANISH = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6';
const spanish = template('spanish', SPANISH);
const french = template('french', 'e2e4 e7e6 d2d4');

const d = leave([spanish, french], 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1');
check('5 ходов по шаблону, 6-й другой: предлагается только этот шаблон', d.length === 1 && d[0].tpl.id === 'spanish');
check('Место расхождения — после 5 полуходов, это вилка', d[0].ply === 5 && !d[0].extend);

const copy = JSON.parse(JSON.stringify(spanish.root));
const g = play('e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1');
const path = T.addLine(copy, d[0].path, g.moves.slice(d[0].ply));
const fork = path[4].children;
check('Вилка добавлена на 6-м ходу, главная линия осталась первой', fork.length === 2 && fork[0].san === 'a6' && fork[1].san === 'Nf6');
check('Ходы после вилки тоже записаны', path.length === 7 && path[6].san === 'O-O');
check('Исходный шаблон не изменён', T.countLines(spanish.root) === 1);
check('После добавления партия снова идёт по шаблону', leave([{ ...spanish, root: copy }], 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1').length === 0);

check('Партия по шаблону — ничего не предлагается', leave([spanish], 'e2e4 e7e5 g1f3').length === 0);
check('Совпала только начальная позиция — ничего не предлагается', leave([spanish], 'd2d4 d7d5').length === 0);
check('Линия шаблона кончилась — продолжение, а не вилка', leave([spanish], SPANISH + ' b5a4')[0].extend);
check('Общее начало у двух шаблонов — предлагаются оба', leave([spanish, french], 'e2e4 c7c5').length === 2);
const tr = leave([spanish], 'g1f3 b8c6 e2e4 e7e5 f1b5 g8f6');
check('Перестановка ходов: расхождение найдено, путь берётся из шаблона', tr.length === 1 && tr[0].ply === 5 && tr[0].path[0].san === 'e4');

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе тесты пройдены');
process.exit(failed ? 1 : 0);
