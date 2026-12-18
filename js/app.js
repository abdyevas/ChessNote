/*
 * Интерфейс: доска, ходы мышью (клик или перетаскивание), запись партии,
 * просмотр любой позиции и новое продолжение с неё (анализ).
 */
(function () {
  'use strict';

  const C = window.Chess;
  const VS = '︎';
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const COLOR_NAME = { w: 'белых', b: 'чёрных' };
  const WINNER_NAME = { w: 'Белые', b: 'Чёрные' };
  const REASONS = {
    stalemate: 'Пат: нет ходов, но и шаха нет',
    insufficient: 'Недостаточно материала для мата',
    repetition: 'Троекратное повторение позиции',
    fifty: 'Правило 50 ходов без взятий и ходов пешками',
  };

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');

  let states;   // states[0] — начальная позиция, states[k] — после k-го полухода
  let history;  // [{ san, move }], history[k] привёл к states[k + 1]
  let view;     // индекс позиции, которая сейчас показана на доске
  let status;
  let selected = null;
  let targets = new Map();
  let flipped = false;
  let autoFlip = false;
  let drag = null;

  const shown = () => states[view];
  const atEnd = () => view === history.length;

  const pieceHTML = (p, cls = 'piece') => `<div class="${cls}">${window.pieceSVG(p)}</div>`;

  // ---------- Партия ----------

  function newGame() {
    states = [C.initialState()];
    history = [];
    view = 0;
    clearSelection();
    hidePromotion();
    update();
  }

  function update() {
    const keys = states.slice(0, view + 1).map(C.positionKey);
    status = C.gameStatus(shown(), keys);
    if (autoFlip) flipped = shown().turn === 'b';
    render();
  }

  function goTo(v) {
    v = Math.max(0, Math.min(history.length, v));
    if (v === view) return;
    view = v;
    clearSelection();
    hidePromotion();
    update();
  }

  function commit(m) {
    const san = C.toSAN(shown(), m);
    // Ход из середины партии — продолжение после этой позиции заменяется новым
    states.length = view + 1;
    history.length = view;
    states.push(C.applyMove(shown(), m));
    history.push({ san, move: m });
    view = history.length;
    clearSelection();
    hidePromotion();
    update();
  }

  function undo() {
    if (!history.length) return;
    states.pop();
    history.pop();
    view = history.length;
    clearSelection();
    hidePromotion();
    update();
  }

  function select(i) {
    selected = i;
    targets = new Map();
    for (const m of C.legalMoves(shown(), i)) {
      if (!targets.has(m.to)) targets.set(m.to, []);
      targets.get(m.to).push(m);
    }
    renderBoard();
  }

  function clearSelection() {
    selected = null;
    targets = new Map();
  }

  function tryMove(to) {
    const list = targets.get(to);
    if (!list) return;
    if (list.length > 1) showPromotion(list);
    else commit(list[0]);
  }

  // ---------- Отрисовка ----------

  function render() {
    renderBoard();
    renderStatus();
    renderMoves();
    renderCaptured();
    renderNav();
  }

  function renderBoard() {
    const s = shown();
    const last = view > 0 ? history[view - 1].move : null;
    const checkSq = status.check ? C.kingSquare(s.board, s.turn) : -1;
    const html = [];
    for (let v = 0; v < 64; v++) {
      const i = flipped ? 63 - v : v;
      const r = i >> 3, c = i & 7;
      const p = s.board[i];
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (last && (i === last.from || i === last.to)) cls.push('last');
      if (i === selected) cls.push('selected');
      if (i === checkSq) cls.push('check');
      if (targets.has(i)) cls.push(p || targets.get(i)[0].ep ? 'target-capture' : 'target');
      if (!status.over && p && p[0] === s.turn) cls.push('movable');

      let inner = '';
      if (c === (flipped ? 7 : 0)) inner += `<span class="coord rank">${8 - r}</span>`;
      if (r === (flipped ? 0 : 7)) inner += `<span class="coord file">${C.FILES[c]}</span>`;
      if (p) inner += pieceHTML(p);
      html.push(`<div class="${cls.join(' ')}" data-i="${i}">${inner}</div>`);
    }
    boardEl.innerHTML = html.join('');
  }

  function renderStatus() {
    const s = shown();
    const dot = $('turn-dot');
    const box = $('result-box');
    dot.className = 'turn-dot ' + s.turn;
    $('status-text').textContent = `Ход ${COLOR_NAME[s.turn]}`;

    if (status.over) {
      box.classList.remove('hidden');
      box.innerHTML = status.reason === 'checkmate'
        ? `<strong>${WINNER_NAME[status.winner]} победили</strong><span>Мат · ${status.result}</span>`
        : `<strong>Ничья</strong><span>${REASONS[status.reason]} · ${status.result}</span>`;
      $('status-text').textContent = 'Партия окончена';
      dot.className = 'turn-dot over';
    } else {
      box.classList.add('hidden');
    }
    $('btn-undo').disabled = !history.length;
  }

  function sanHTML(san) {
    const fig = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
    return san.replace(/[KQRBN]/g, (ch) => `<span class="fig">${fig[ch]}${VS}</span>`);
  }

  function renderMoves() {
    const el = $('moves');
    if (!history.length) {
      el.innerHTML = '<p class="empty">Партия ещё не началась. Белые ходят первыми.</p>';
    } else {
      const rows = [];
      for (let k = 0; k < history.length; k += 2) {
        const cell = (idx) => {
          const h = history[idx];
          if (!h) return '<span></span>';
          return `<span class="move${idx === view - 1 ? ' current' : ''}${idx >= view ? ' future' : ''}" data-ply="${idx}">${sanHTML(h.san)}</span>`;
        };
        rows.push(`<div class="move-row"><span class="move-num">${k / 2 + 1}.</span>${cell(k)}${cell(k + 1)}</div>`);
      }
      const endStatus = C.gameStatus(states[states.length - 1], states.map(C.positionKey));
      if (endStatus.over) rows.push(`<div class="result-row">${endStatus.result}</div>`);
      el.innerHTML = rows.join('');
      const cur = el.querySelector('.move.current');
      if (atEnd()) el.scrollTop = el.scrollHeight;
      else if (cur) cur.scrollIntoView({ block: 'nearest' });
    }

    const hint = $('view-hint');
    if (!atEnd()) {
      hint.textContent = 'Вы смотрите прошлую позицию. Если сделаете ход, партия продолжится с этого места.';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }

  function renderCaptured() {
    const taken = { w: [], b: [] };
    for (let k = 0; k < view; k++) {
      const m = history[k].move;
      if (m.captured) taken[m.piece[0]].push(m.captured);
    }
    const order = 'qrbnp';
    const material = (color) => shown().board.reduce((sum, p) => sum + (p && p[0] === color ? VALUE[p[1]] : 0), 0);
    const diff = material('w') - material('b');
    const line = (color) => {
      const list = taken[color].slice().sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]));
      const adv = color === 'w' ? diff : -diff;
      return list.map((p) => pieceHTML(p, 'mini')).join('') + (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
    };
    const bottom = flipped ? 'b' : 'w';
    $('captured-bottom').innerHTML = line(bottom);
    $('captured-top').innerHTML = line(C.opp(bottom));
  }

  function renderNav() {
    $('nav-start').disabled = $('nav-prev').disabled = view === 0;
    $('nav-next').disabled = $('nav-end').disabled = atEnd();
  }

  // ---------- Превращение пешки ----------

  function showPromotion(list) {
    const color = list[0].piece[0];
    const box = $('promo-choices');
    box.innerHTML = '';
    for (const promo of ['q', 'r', 'b', 'n']) {
      const m = list.find((x) => x.promo === promo);
      const btn = document.createElement('button');
      btn.innerHTML = pieceHTML(color + promo);
      btn.title = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' }[promo];
      btn.addEventListener('click', () => commit(m));
      box.appendChild(btn);
    }
    $('promo').classList.remove('hidden');
  }

  function hidePromotion() {
    $('promo').classList.add('hidden');
  }

  // ---------- Мышь / касание ----------

  const squareAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const sq = el && el.closest('.sq');
    return sq && boardEl.contains(sq) ? Number(sq.dataset.i) : -1;
  };

  boardEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl) return;
    const i = Number(sqEl.dataset.i);
    const s = shown();

    if (selected !== null && targets.has(i)) { tryMove(i); return; }

    const p = s.board[i];
    if (!status.over && p && p[0] === s.turn) {
      const wasSelected = selected === i;
      select(i);
      drag = { from: i, x: e.clientX, y: e.clientY, started: false, wasSelected, ghost: null };
      e.preventDefault();
    } else {
      clearSelection();
      renderBoard();
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.started = true;
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.innerHTML = pieceHTML(shown().board[drag.from]);
      document.body.appendChild(ghost);
      drag.ghost = ghost;
      const orig = boardEl.querySelector(`.sq[data-i="${drag.from}"] .piece`);
      if (orig) orig.classList.add('dragging');
    }
    drag.ghost.style.left = e.clientX + 'px';
    drag.ghost.style.top = e.clientY + 'px';
  });

  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    if (d.started) {
      const to = squareAt(e.clientX, e.clientY);
      if (to >= 0 && targets.has(to)) tryMove(to);
      else renderBoard();
    } else if (d.wasSelected) {
      clearSelection();
      renderBoard();
    }
  });

  // ---------- Кнопки и клавиши ----------

  $('btn-new').addEventListener('click', () => {
    if (history.length && !confirm('Начать новую партию? Текущая будет сброшена.')) return;
    newGame();
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-flip').addEventListener('click', () => { flipped = !flipped; render(); });
  $('auto-flip').addEventListener('change', (e) => { autoFlip = e.target.checked; update(); });
  $('nav-start').addEventListener('click', () => goTo(0));
  $('nav-prev').addEventListener('click', () => goTo(view - 1));
  $('nav-next').addEventListener('click', () => goTo(view + 1));
  $('nav-end').addEventListener('click', () => goTo(history.length));
  $('moves').addEventListener('click', (e) => {
    const m = e.target.closest('.move');
    if (m) goTo(Number(m.dataset.ply) + 1);
  });
  $('promo').addEventListener('click', (e) => {
    if (e.target.id === 'promo') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(view - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(view + 1); }
    if (e.key === 'Home') { e.preventDefault(); goTo(0); }
    if (e.key === 'End') { e.preventDefault(); goTo(history.length); }
    if (e.key === 'Escape') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  newGame();
})();
