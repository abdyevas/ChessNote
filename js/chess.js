/*
 * Шахматный движок правил: генерация ходов, шах, мат, пат, ничьи.
 * Доска — массив из 64 клеток, индекс = ряд * 8 + столбец,
 * ряд 0 — это 8-я горизонталь (сверху, сторона чёрных).
 * Фигура — строка из цвета и типа: 'wp', 'bk', 'wq' и т.д.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const opp = (color) => (color === 'w' ? 'b' : 'w');
  const squareName = (i) => FILES[i & 7] + (8 - (i >> 3));

  function fromFEN(fen) {
    const [placement, turn = 'w', castling = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    const board = Array(64).fill(null);
    let i = 0;
    for (const ch of placement) {
      if (ch === '/') continue;
      if (/\d/.test(ch)) { i += Number(ch); continue; }
      board[i++] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase();
    }
    return {
      board,
      turn,
      castle: { wK: castling.includes('K'), wQ: castling.includes('Q'), bK: castling.includes('k'), bQ: castling.includes('q') },
      ep: ep === '-' ? -1 : (8 - Number(ep[1])) * 8 + FILES.indexOf(ep[0]),
      half: Number(half) || 0,
      full: Number(full) || 1,
    };
  }

  const initialState = () => fromFEN(START_FEN);

  const kingSquare = (board, color) => board.indexOf(color + 'k');

  /** Атакована ли клетка target фигурами цвета by. */
  function isAttacked(board, target, by) {
    const r = target >> 3, c = target & 7;
    const pr = by === 'w' ? r + 1 : r - 1; // откуда бьёт пешка
    for (const dc of [-1, 1]) {
      if (onBoard(pr, c + dc) && board[pr * 8 + c + dc] === by + 'p') return true;
    }
    for (const [dr, dc] of KNIGHT) {
      if (onBoard(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === by + 'n') return true;
    }
    for (const [dr, dc] of KING) {
      if (onBoard(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === by + 'k') return true;
    }
    const ray = (dirs, a, b) => {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (onBoard(rr, cc)) {
          const p = board[rr * 8 + cc];
          if (p) { if (p === by + a || p === by + b) return true; break; }
          rr += dr; cc += dc;
        }
      }
      return false;
    };
    return ray(ORTH, 'r', 'q') || ray(DIAG, 'b', 'q');
  }

  function inCheck(state, color = state.turn) {
    return isAttacked(state.board, kingSquare(state.board, color), opp(color));
  }

  /** Ходы фигуры без проверки, остаётся ли свой король под шахом. */
  function pseudoMoves(state, from) {
    const b = state.board, p = b[from];
    if (!p) return [];
    const color = p[0], type = p[1], r = from >> 3, c = from & 7;
    const out = [];
    const add = (to, extra) => out.push(Object.assign({ from, to, piece: p, captured: b[to] }, extra));

    const steps = (dirs) => {
      for (const [dr, dc] of dirs) {
        const rr = r + dr, cc = c + dc;
        if (!onBoard(rr, cc)) continue;
        const t = b[rr * 8 + cc];
        if (!t || t[0] !== color) add(rr * 8 + cc);
      }
    };
    const slides = (dirs) => {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (onBoard(rr, cc)) {
          const t = b[rr * 8 + cc];
          if (!t) add(rr * 8 + cc);
          else { if (t[0] !== color) add(rr * 8 + cc); break; }
          rr += dr; cc += dc;
        }
      }
    };

    switch (type) {
      case 'p': {
        const d = color === 'w' ? -1 : 1, startRow = color === 'w' ? 6 : 1, lastRow = color === 'w' ? 0 : 7;
        const push = (to, extra) => {
          if ((to >> 3) === lastRow) for (const promo of ['q', 'r', 'b', 'n']) add(to, Object.assign({ promo }, extra));
          else add(to, extra);
        };
        const r1 = r + d;
        if (onBoard(r1, c) && !b[r1 * 8 + c]) {
          push(r1 * 8 + c);
          const r2 = r + 2 * d;
          if (r === startRow && !b[r2 * 8 + c]) add(r2 * 8 + c, { double: true });
        }
        for (const dc of [-1, 1]) {
          const cc = c + dc;
          if (!onBoard(r1, cc)) continue;
          const to = r1 * 8 + cc;
          if (b[to] && b[to][0] !== color) push(to);
          else if (to === state.ep && !b[to]) add(to, { ep: true, captured: opp(color) + 'p' });
        }
        break;
      }
      case 'n': steps(KNIGHT); break;
      case 'b': slides(DIAG); break;
      case 'r': slides(ORTH); break;
      case 'q': slides(ORTH); slides(DIAG); break;
      case 'k': {
        steps(KING);
        const home = color === 'w' ? 60 : 4, enemy = opp(color);
        if (from === home && !isAttacked(b, home, enemy)) {
          if (state.castle[color + 'K'] && !b[home + 1] && !b[home + 2] && b[home + 3] === color + 'r'
            && !isAttacked(b, home + 1, enemy) && !isAttacked(b, home + 2, enemy)) add(home + 2, { castle: 'K' });
          if (state.castle[color + 'Q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === color + 'r'
            && !isAttacked(b, home - 1, enemy) && !isAttacked(b, home - 2, enemy)) add(home - 2, { castle: 'Q' });
        }
        break;
      }
    }
    return out;
  }

  /** Новое состояние после хода (исходное не меняется). */
  function applyMove(state, m) {
    const b = state.board.slice();
    const color = m.piece[0];
    b[m.to] = m.promo ? color + m.promo : m.piece;
    b[m.from] = null;
    if (m.ep) b[(m.from >> 3) * 8 + (m.to & 7)] = null;
    if (m.castle === 'K') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
    if (m.castle === 'Q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }

    const castle = Object.assign({}, state.castle);
    if (m.piece[1] === 'k') castle[color + 'K'] = castle[color + 'Q'] = false;
    for (const sq of [m.from, m.to]) {
      if (sq === 63) castle.wK = false;
      if (sq === 56) castle.wQ = false;
      if (sq === 7) castle.bK = false;
      if (sq === 0) castle.bQ = false;
    }
    return {
      board: b,
      turn: opp(color),
      castle,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: m.piece[1] === 'p' || m.captured ? 0 : state.half + 1,
      full: state.full + (color === 'b' ? 1 : 0),
    };
  }

  /** Легальные ходы фигуры с клетки from (только для стороны, чей ход). */
  function legalMoves(state, from) {
    const p = state.board[from];
    if (!p || p[0] !== state.turn) return [];
    return pseudoMoves(state, from).filter((m) => !inCheck(applyMove(state, m), p[0]));
  }

  function allLegalMoves(state) {
    const out = [];
    for (let i = 0; i < 64; i++) {
      const p = state.board[i];
      if (p && p[0] === state.turn) out.push(...legalMoves(state, i));
    }
    return out;
  }

  /** Запись хода в стандартной алгебраической нотации (SAN). */
  function toSAN(state, m) {
    let san;
    if (m.castle) {
      san = m.castle === 'K' ? 'O-O' : 'O-O-O';
    } else if (m.piece[1] === 'p') {
      san = (m.captured ? FILES[m.from & 7] + 'x' : '') + squareName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    } else {
      const others = allLegalMoves(state).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      let dis = '';
      if (others.length) {
        const sameFile = others.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = others.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) dis = FILES[m.from & 7];
        else if (!sameRank) dis = String(8 - (m.from >> 3));
        else dis = squareName(m.from);
      }
      san = m.piece[1].toUpperCase() + dis + (m.captured ? 'x' : '') + squareName(m.to);
    }
    const after = applyMove(state, m);
    if (inCheck(after)) san += allLegalMoves(after).length ? '+' : '#';
    return san;
  }

  /** Ключ позиции для правила троекратного повторения. */
  function positionKey(state) {
    const b = state.board;
    let ep = '-';
    if (state.ep >= 0) {
      // взятие на проходе учитывается, только если оно реально возможно
      const pawnRow = (state.ep >> 3) + (state.turn === 'w' ? 1 : -1);
      const c = state.ep & 7;
      for (const dc of [-1, 1]) {
        if (onBoard(pawnRow, c + dc) && b[pawnRow * 8 + c + dc] === state.turn + 'p') ep = squareName(state.ep);
      }
    }
    const cs = state.castle;
    return b.map((p) => p || '.').join('') + state.turn
      + (cs.wK ? 'K' : '') + (cs.wQ ? 'Q' : '') + (cs.bK ? 'k' : '') + (cs.bQ ? 'q' : '') + ep;
  }

  function insufficientMaterial(board) {
    const pieces = [];
    board.forEach((p, i) => { if (p && p[1] !== 'k') pieces.push([p, i]); });
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0][0][1] === 'b' || pieces[0][0][1] === 'n')) return true;
    if (pieces.every(([p]) => p[1] === 'b')) {
      const squareColors = new Set(pieces.map(([, i]) => ((i >> 3) + (i & 7)) % 2));
      if (squareColors.size === 1) return true; // только слоны одного цвета полей
    }
    return false;
  }

  /**
   * Состояние партии. keys — ключи всех позиций партии (для повторений).
   * Возвращает { over, check, result, winner, reason }.
   */
  function gameStatus(state, keys = []) {
    const check = inCheck(state);
    const hasMoves = allLegalMoves(state).length > 0;
    if (!hasMoves) {
      if (check) return { over: true, check, reason: 'checkmate', winner: opp(state.turn), result: state.turn === 'w' ? '0-1' : '1-0' };
      return { over: true, check, reason: 'stalemate', result: '½-½' };
    }
    if (insufficientMaterial(state.board)) return { over: true, check, reason: 'insufficient', result: '½-½' };
    if (keys.length) {
      const last = keys[keys.length - 1];
      if (keys.filter((k) => k === last).length >= 3) return { over: true, check, reason: 'repetition', result: '½-½' };
    }
    if (state.half >= 100) return { over: true, check, reason: 'fifty', result: '½-½' };
    return { over: false, check };
  }

  function perft(state, depth) {
    if (depth === 0) return 1;
    const moves = allLegalMoves(state);
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) n += perft(applyMove(state, m), depth - 1);
    return n;
  }

  const Chess = {
    FILES, START_FEN, squareName, opp, fromFEN, initialState, kingSquare, isAttacked, inCheck,
    legalMoves, allLegalMoves, applyMove, toSAN, positionKey, insufficientMaterial, gameStatus, perft,
  };

  root.Chess = Chess;
  if (typeof module !== 'undefined' && module.exports) module.exports = Chess;
})(typeof window !== 'undefined' ? window : globalThis);
