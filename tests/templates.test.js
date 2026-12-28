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

const FIRST3 = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6';
const SPANISH = FIRST3 + ' b5a4 g8f6';
const spanish = template('spanish', SPANISH);
const exchange = template('exchange', FIRST3 + ' b5c6 d7c6');
const french = template('french', 'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6');

const GAME = SPANISH.replace('g8f6', 'b7b5') + ' a4b3';
const d = leave([spanish, french], GAME);
check('7 полуходов по шаблону, 8-й другой: предлагается только этот шаблон', d.length === 1 && d[0].tpl.id === 'spanish');
check('Место расхождения — после 7 полуходов, это вилка', d[0].ply === 7 && !d[0].extend);

const copy = JSON.parse(JSON.stringify(spanish.root));
const path = T.addLine(copy, d[0].path, play(GAME).moves.slice(d[0].ply));
const fork = path[6].children;
check('Вилка добавлена на 8-м полуходе, главная линия осталась первой', fork.length === 2 && fork[0].san === 'Nf6' && fork[1].san === 'b5');
check('Ходы после вилки тоже записаны', path.length === 9 && path[8].san === 'Bb3');
check('Исходный шаблон не изменён', T.countLines(spanish.root) === 1);
check('После добавления партия снова идёт по шаблону', leave([{ ...spanish, root: copy }], GAME).length === 0);

check('Партия по шаблону — ничего не предлагается', leave([spanish], FIRST3).length === 0);
check('Совпал только первый ход — ничего не предлагается', leave([spanish, french], 'e2e4 c7c5 g1f3 d7d6').length === 0);
check('Совпало 5 полуходов — ещё рано', leave([spanish], 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1').length === 0);
check('Совпало ровно по 3 хода — предлагается', leave([spanish], FIRST3 + ' e1g1')[0].ply === 6);
check('Линия шаблона кончилась — продолжение, а не вилка', leave([spanish], SPANISH + ' e1g1')[0].extend);
check('Три общих хода у двух шаблонов — предлагаются оба', leave([spanish, exchange], FIRST3 + ' e1g1').length === 2);

// Те же 3 хода каждой стороны, но партия началась с Кf3
const mixed = play('g1f3 b8c6 e2e4 e7e5 f1b5 a7a6 e1g1');
const tr = leave([spanish, french], 'g1f3 b8c6 e2e4 e7e5 f1b5 a7a6 e1g1');
check('Другой порядок ходов: шаблон найден', tr.length === 1 && tr[0].tpl.id === 'spanish' && tr[0].ply === 6);
const joined = JSON.parse(JSON.stringify(spanish.root));
const jp = T.addLine(joined, tr[0].path, mixed.moves.slice(tr[0].ply));
check('Вилка встаёт в шаблон в его порядке ходов', joined.children.length === 1 && jp[0].san === 'e4' && jp[5].children.map((n) => n.san).join() === 'Ba4,O-O');

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе тесты пройдены');
process.exit(failed ? 1 : 0);
