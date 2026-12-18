/* Интерфейс: доска, ходы мышью (клик или перетаскивание), история, отмена. */
(function () {
  'use strict';

  const C = window.Chess;
  const VS = '︎'; // принудительно текстовое (не эмодзи) начертание
  const FILL = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const LINE = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const COLOR_NAME = { w: 'белых', b: 'чёрных' };
  const WINNER_NAME = { w: 'Белые', b: 'Чёрные' };
  const REASONS = {
    checkmate: 'Мат',
    stalemate: 'Пат — у стороны, чей ход, нет ходов, но и шаха нет',
    insufficient: 'Недостаточно материала для мата',
    repetition: 'Троекратное повторение позиции',
    fifty: 'Правило 50 ходов: 50 ходов без взятий и ходов пешками',
  };

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');

  let states;      // states[0] — начальная позиция, далее после каждого хода
  let history;     // [{ san, move }]
  let status;
  let selected = null;
  let targets = new Map(); // клетка -> список ходов туда (несколько при превращении)
  let flipped = false;
  let autoFlip = false;
  let gameOverDismissed = false;
  let drag = null;

  const cur = () => states[states.length - 1];

  function pieceHTML(p, cls = 'piece') {
    const fill = `<span class="fill">${FILL[p[1]]}${VS}</span>`;
    const line = p[0] === 'w' ? `<span class="line">${LINE[p[1]]}${VS}</span>` : '';
    return `<div class="${cls} ${p[0] === 'w' ? 'white' : 'black'}">${fill}${line}</div>`;
  }

  // ---------- Логика партии ----------

  function newGame() {
    states = [C.initialState()];
    history = [];
    clearSelection();
    gameOverDismissed = false;
    if (autoFlip) flipped = false;
    update();
  }

  function update() {
    status = C.gameStatus(cur(), states.map(C.positionKey));
    render();
  }

  function select(i) {
    selected = i;
    targets = new Map();
    for (const m of C.legalMoves(cur(), i)) {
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

  function commit(m) {
    const san = C.toSAN(cur(), m);
    states.push(C.applyMove(cur(), m));
    history.push({ san, move: m });
    clearSelection();
    hidePromotion();
    if (autoFlip) flipped = cur().turn === 'b';
    gameOverDismissed = false;
    update();
  }

  function undo() {
    if (states.length <= 1) return;
    states.pop();
    history.pop();
    clearSelection();
    hidePromotion();
    gameOverDismissed = false;
    if (autoFlip) flipped = cur().turn === 'b';
    update();
  }

  // ---------- Отрисовка ----------

  function render() {
    renderBoard();
    renderStatus();
    renderMoves();
    renderCaptured();
    renderGameOver();
  }

  function renderBoard() {
    const s = cur();
    const last = history.length ? history[history.length - 1].move : null;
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
    const s = cur();
    const dot = $('turn-dot');
    const text = $('status-text');
    dot.className = 'turn-dot';
    if (status.over) {
      dot.classList.add('over');
      text.textContent = status.reason === 'checkmate'
        ? `Мат! ${WINNER_NAME[status.winner]} победили`
        : status.reason === 'stalemate' ? 'Пат — ничья' : 'Ничья';
    } else {
      dot.classList.add(s.turn);
      text.textContent = `Ход ${COLOR_NAME[s.turn]}`;
    }
    const alert = $('check-alert');
    const showCheck = status.check && !status.over;
    if (showCheck) {
      alert.textContent = `Шах ${s.turn === 'w' ? 'белому' : 'чёрному'} королю!`;
      // перезапуск анимации
      alert.classList.add('hidden'); void alert.offsetWidth;
    }
    alert.classList.toggle('hidden', !showCheck);
    $('btn-undo').disabled = states.length <= 1;
  }

  function sanHTML(san) {
    const fig = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
    return san.replace(/[KQRBN]/g, (ch) => `<span class="fig">${fig[ch]}${VS}</span>`);
  }

  function renderMoves() {
    const el = $('moves');
    if (!history.length) {
      el.innerHTML = '<p class="empty">Партия ещё не началась. Белые ходят первыми.</p>';
      return;
    }
    const rows = [];
    for (let k = 0; k < history.length; k += 2) {
      const w = history[k], b = history[k + 1];
      const cell = (h, idx) => (h ? `<span class="move${idx === history.length - 1 ? ' current' : ''}">${sanHTML(h.san)}</span>` : '<span></span>');
      rows.push(`<div class="move-row"><span class="move-num">${k / 2 + 1}.</span>${cell(w, k)}${cell(b, k + 1)}</div>`);
    }
    if (status.over) rows.push(`<div class="result-row">${status.result}</div>`);
    el.innerHTML = rows.join('');
    el.scrollTop = el.scrollHeight;
  }

  function renderCaptured() {
    // Что взяли белые (чёрные фигуры) и что взяли чёрные (белые фигуры)
    const taken = { w: [], b: [] };
    for (const h of history) {
      if (h.move.captured) taken[h.move.piece[0]].push(h.move.captured);
    }
    const order = 'qrbnp';
    const material = (color) => cur().board.reduce((sum, p) => sum + (p && p[0] === color ? VALUE[p[1]] : 0), 0);
    const diff = material('w') - material('b');
    const line = (color) => {
      const list = taken[color].slice().sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]));
      const adv = color === 'w' ? diff : -diff;
      return list.map((p) => pieceHTML(p, 'mini')).join('') + (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
    };
    // Снизу — сторона, которая находится у нижнего края доски
    const bottom = flipped ? 'b' : 'w';
    $('captured-bottom').innerHTML = line(bottom);
    $('captured-top').innerHTML = line(C.opp(bottom));
  }

  function renderGameOver() {
    const el = $('gameover');
    if (!status.over || gameOverDismissed) { el.classList.add('hidden'); return; }
    $('go-title').textContent = status.reason === 'checkmate'
      ? `${WINNER_NAME[status.winner]} победили!`
      : 'Ничья';
    $('go-reason').textContent = status.reason === 'checkmate'
      ? `Мат ${status.winner === 'w' ? 'чёрному' : 'белому'} королю · ${status.result}`
      : `${REASONS[status.reason]} · ${status.result}`;
    el.classList.remove('hidden');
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
    const s = cur();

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
      ghost.innerHTML = pieceHTML(cur().board[drag.from]);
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
    if (history.length && !status.over && !confirm('Начать новую партию? Текущая будет сброшена.')) return;
    newGame();
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-flip').addEventListener('click', () => { flipped = !flipped; render(); });
  $('auto-flip').addEventListener('change', (e) => {
    autoFlip = e.target.checked;
    flipped = autoFlip ? cur().turn === 'b' : flipped;
    render();
  });
  $('go-new').addEventListener('click', newGame);
  $('go-undo').addEventListener('click', undo);
  $('go-close').addEventListener('click', () => { gameOverDismissed = true; renderGameOver(); });
  $('promo').addEventListener('click', (e) => {
    if (e.target.id === 'promo') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ')) { e.preventDefault(); undo(); }
    if (e.key === 'Escape') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  newGame();
})();
