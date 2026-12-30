/*
 * Интерфейс ChessNote.
 * Два режима:
 *  - игра: обычная партия с просмотром любых позиций и подсказками по шаблонам;
 *  - запись шаблона: ходы складываются в дерево, из любой позиции можно сделать развилку.
 */
(function () {
  'use strict';

  const C = window.Chess;
  const T = window.Templates;
  const VS = '︎';
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };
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
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let mode = 'game';

  // Игра
  let states;   // states[0] — начальная позиция, states[k] — после k-го полухода
  let history;  // [{ san, move }]
  let view;     // какая позиция партии показана

  // Запись шаблона
  let draft = null;     // { id, name, root }
  let path = [];        // узлы от корня до текущего
  let editStates = [];  // позиции вдоль path, editStates[0] — начальная
  let dirty = false;

  // Шаблоны
  let templates = T.load();
  let index = T.buildIndex(templates);

  let status;
  let selected = null;
  let targets = new Map();
  let flipped = false;
  let autoFlip = false;
  let drag = null;
  let hoverMove = null; // ход из подсказки, на который навели мышь

  const isEdit = () => mode === 'edit';
  const shown = () => (isEdit() ? editStates[editStates.length - 1] : states[view]);
  const curPly = () => (isEdit() ? path.length : view);
  const lastMove = () => (isEdit() ? path[path.length - 1] || null : view ? history[view - 1].move : null);
  const atEnd = () => (isEdit() ? !currentNode().children.length : view === history.length);
  const currentNode = () => path[path.length - 1] || draft.root;

  const pieceHTML = (p, cls = 'piece') => `<div class="${cls}">${window.pieceSVG(p)}</div>`;

  function sanHTML(san) {
    const fig = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
    return esc(san).replace(/[KQRBN]/g, (ch) => `<span class="fig">${fig[ch]}${VS}</span>`);
  }

  /** Номер хода перед записью: «3.» для белых, «3…» для чёрных. */
  const moveNum = (ply, force) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : force ? `${(ply + 1) / 2}…` : '');

  // ---------- Партия ----------

  function newGame() {
    states = [C.initialState()];
    history = [];
    view = 0;
    resetUI();
    update();
  }

  function resetUI() {
    clearSelection();
    hidePromotion();
    hoverMove = null;
  }

  function update() {
    const keys = isEdit() ? editStates.map(C.positionKey) : states.slice(0, view + 1).map(C.positionKey);
    status = C.gameStatus(shown(), keys);
    if (autoFlip) flipped = shown().turn === 'b';
    render();
  }

  function commit(m) {
    if (isEdit()) {
      const parent = currentNode();
      let child = parent.children.find((n) => T.sameMove(n, m));
      if (!child) {
        child = { from: m.from, to: m.to, promo: m.promo || null, san: C.toSAN(shown(), m), children: [] };
        parent.children.push(child); // если у узла уже были ходы — это новая развилка
        dirty = true;
      }
      path.push(child);
      editStates.push(C.applyMove(shown(), m));
    } else {
      const next = history[view];
      if (next && T.sameMove(next.move, m)) {
        view++; // тот же ход, что уже был в партии, — просто идём вперёд
      } else {
        const san = C.toSAN(shown(), m);
        states.length = view + 1;
        history.length = view;
        states.push(C.applyMove(shown(), m));
        history.push({ san, move: m });
        view = history.length;
      }
    }
    resetUI();
    update();
  }

  function undo() {
    if (isEdit() || !history.length) return;
    states.pop();
    history.pop();
    view = history.length;
    resetUI();
    update();
  }

  // ---------- Навигация ----------

  function setPath(newPath) {
    path = newPath;
    editStates = [C.initialState()];
    for (const node of path) {
      const s = editStates[editStates.length - 1];
      editStates.push(C.applyMove(s, T.findMove(s, node)));
    }
  }

  function navTo(where) {
    if (isEdit()) {
      if (where === 'start') setPath([]);
      if (where === 'prev' && path.length) { path.pop(); editStates.pop(); }
      if (where === 'next' && currentNode().children.length) setPath(path.concat(currentNode().children[0]));
      if (where === 'end') {
        const p = path.slice();
        let n = currentNode();
        while (n.children.length) { n = n.children[0]; p.push(n); }
        setPath(p);
      }
    } else {
      const v = { start: 0, prev: view - 1, next: view + 1, end: history.length }[where];
      view = Math.max(0, Math.min(history.length, v));
    }
    resetUI();
    update();
  }

  // ---------- Выбор фигуры ----------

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

  // ---------- Шаблоны ----------

  /** За кого играем: сторона, к которой повёрнута доска. При автоповороте не определена (null). */
  const mySide = () => (autoFlip ? null : flipped ? 'b' : 'w');
  /** Подходит ли шаблон текущей стороне. Шаблоны без указанной стороны показываем всегда. */
  const fitsSide = (tpl) => !mySide() || !tpl.side || tpl.side === mySide();
  const sideIndex = () => index.filter(({ tpl }) => fitsSide(tpl));

  const gameMoves = () => history.map((h) => ({ from: h.move.from, to: h.move.to, promo: h.move.promo || null, san: h.san }));

  /** Главная линия шаблона из ходов текущей партии. */
  function rootFromGame() {
    const root = { children: [] };
    T.addLine(root, [], gameMoves());
    return root;
  }

  /** Шаблоны, с которых партия сошла до показанной позиции. */
  function departed() {
    return T.departures(sideIndex(), states, gameMoves()).filter((d) => view > d.ply);
  }

  /** Открывает шаблон в редакторе, уже добавив в него ходы партии с места расхождения. */
  function startFork(d) {
    const moves = gameMoves().slice(d.ply);
    startEditor(d.tpl);
    setPath(T.addLine(draft.root, d.path, moves));
    dirty = true;
    $('edit-banner').textContent = d.extend ? 'Продолжение шаблона' : 'Новая вилка в шаблоне';
    update();
  }

  function startEditor(tpl, fromGame) {
    mode = 'edit';
    draft = tpl
      ? { id: tpl.id, name: tpl.name, root: JSON.parse(JSON.stringify(tpl.root)) }
      : { id: null, name: '', root: fromGame ? rootFromGame() : { children: [] } };
    setPath([]);
    if (fromGame) navTo('end');
    dirty = !!fromGame;
    const input = $('tpl-name');
    input.value = draft.name;
    $('edit-banner').textContent = tpl ? 'Редактирование шаблона' : fromGame ? 'Шаблон из партии' : 'Запись шаблона';
    input.classList.remove('invalid');
    resetUI();
    update();
    if (!tpl) input.focus();
  }

  function exitEditor() {
    mode = 'game';
    draft = null;
    path = [];
    editStates = [];
    resetUI();
    update();
  }

  function saveDraft() {
    const input = $('tpl-name');
    const name = input.value.trim();
    if (!name) {
      input.classList.add('invalid');
      input.focus();
      return;
    }
    if (!draft.root.children.length) {
      alert('В шаблоне пока нет ходов. Сделайте хотя бы один ход на доске.');
      return;
    }
    const now = Date.now();
    if (draft.id) {
      const tpl = templates.find((t) => t.id === draft.id);
      Object.assign(tpl, { name, root: draft.root, updated: now });
    } else {
      // Сторона — по положению доски; при автоповороте оно ничего не значит, сторону выберут вручную
      templates.push({ id: T.newId(), name, side: mySide(), root: draft.root, created: now, updated: now });
    }
    T.save(templates);
    index = T.buildIndex(templates);
    exitEditor();
  }

  function cancelDraft() {
    if (dirty && !confirm('Выйти без сохранения? Записанные ходы пропадут.')) return;
    exitEditor();
  }

  function deleteCurrentMove() {
    if (!path.length) return;
    const node = path[path.length - 1];
    if (node.children.length && !confirm('Удалить этот ход и все продолжения после него?')) return;
    path.pop();
    editStates.pop();
    const parent = currentNode();
    parent.children.splice(parent.children.indexOf(node), 1);
    dirty = true;
    resetUI();
    update();
  }

  /** Ближайшая развилка на пути, где мы идём не по главной линии: { parent, node }. */
  function branchPoint() {
    for (let k = path.length - 1; k >= 0; k--) {
      const parent = k ? path[k - 1] : draft.root;
      if (parent.children.indexOf(path[k]) > 0) return { parent, node: path[k] };
    }
    return null;
  }

  function promoteBranch() {
    const bp = branchPoint();
    if (!bp) return;
    const list = bp.parent.children;
    list.splice(list.indexOf(bp.node), 1);
    list.unshift(bp.node);
    dirty = true;
    update();
  }

  /** Клик по кружку меняет сторону; шаблон без стороны сначала получает ту, за которую сейчас играем. */
  function toggleSide(id) {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    tpl.side = tpl.side ? C.opp(tpl.side) : mySide() || 'w';
    T.save(templates);
    render();
    const btn = $('tpl-list').querySelector(`[data-id="${id}"] .side-btn`);
    if (btn) btn.focus();
  }

  function deleteTemplate(id) {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl || !confirm(`Удалить шаблон «${tpl.name}»?`)) return;
    templates = templates.filter((t) => t.id !== id);
    T.save(templates);
    index = T.buildIndex(templates);
    render();
  }

  // ---------- Отрисовка ----------

  function render() {
    document.body.classList.toggle('editing', isEdit());
    renderBoard();
    renderStatus();
    renderMoves();
    renderCaptured();
    renderNav();
    renderHints();
    renderFork();
    renderTemplates();
  }

  function renderBoard() {
    const s = shown();
    const last = lastMove();
    const checkSq = status.check ? C.kingSquare(s.board, s.turn) : -1;
    const html = [];
    for (let v = 0; v < 64; v++) {
      const i = flipped ? 63 - v : v;
      const r = i >> 3, c = i & 7;
      const p = s.board[i];
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (last && (i === last.from || i === last.to)) cls.push('last');
      if (hoverMove && (i === hoverMove.from || i === hoverMove.to)) cls.push('hint-sq');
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
    $('btn-save-game').disabled = !history.length;
    if (isEdit()) {
      $('tpl-delmove').disabled = !path.length;
      $('tpl-promote').disabled = !branchPoint();
    }
  }

  function renderMoves() {
    if (isEdit()) renderTree();
    else renderGameMoves();
  }

  function renderGameMoves() {
    const el = $('moves');
    el.classList.remove('tree');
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
      scrollMoves(el);
    }
    const hint = $('view-hint');
    hint.textContent = 'Вы смотрите прошлую позицию. Если сделаете другой ход, партия продолжится с этого места.';
    hint.classList.toggle('hidden', atEnd());
  }

  let treeNodes = [];

  function renderTree() {
    const el = $('moves');
    el.classList.add('tree');
    const cur = path[path.length - 1] || null;
    treeNodes = [];
    const tok = (node, ply, force) => {
      treeNodes.push(node);
      const num = moveNum(ply, force);
      return (num ? `<span class="move-num">${num}</span>` : '')
        + `<span class="move${node === cur ? ' current' : ''}" data-node="${treeNodes.length - 1}">${sanHTML(node.san)}</span> `;
    };
    const line = (node, ply, force) => {
      let out = '';
      let n = node;
      while (n.children.length) {
        const [main, ...alts] = n.children;
        out += tok(main, ply, force);
        force = false;
        for (const alt of alts) {
          out += `<div class="var">${tok(alt, ply, true)}${line(alt, ply + 1, false)}</div>`;
          force = true;
        }
        n = main;
        ply++;
      }
      return out;
    };
    if (!draft.root.children.length) {
      el.innerHTML = '<p class="empty">Делайте ходы на доске — они запишутся в шаблон.<br>'
        + 'Чтобы добавить развилку, вернитесь к нужному ходу (кликом по нему или стрелкой ◀) и сыграйте иначе.</p>';
    } else {
      el.innerHTML = `<div class="line">${line(draft.root, 0, false)}</div>`;
      scrollMoves(el);
    }
    const hint = $('view-hint');
    hint.textContent = currentNode().children.length
      ? 'Другой ход из этой позиции добавит развилку.'
      : 'Конец линии: следующий ход продолжит её.';
    hint.classList.remove('hidden');
  }

  function scrollMoves(el) {
    // Прокручиваем только список ходов, а не всю страницу
    const cur = el.querySelector('.move.current');
    if (!cur) { if (!curPly()) el.scrollTop = 0; return; }
    const r = cur.getBoundingClientRect(), box = el.getBoundingClientRect();
    if (r.top < box.top) el.scrollTop -= box.top - r.top + 6;
    else if (r.bottom > box.bottom) el.scrollTop += r.bottom - box.bottom + 6;
  }

  function renderCaptured() {
    // Взятые фигуры = начальный набор минус то, что осталось на доске
    const board = shown().board;
    const left = { w: {}, b: {} };
    for (const p of board) if (p) left[p[0]][p[1]] = (left[p[0]][p[1]] || 0) + 1;
    const takenBy = (color) => {
      const victim = C.opp(color);
      const out = [];
      for (const t of 'qrbnp') {
        for (let k = 0; k < START_COUNT[t] - (left[victim][t] || 0); k++) out.push(victim + t);
      }
      return out;
    };
    const material = (color) => board.reduce((sum, p) => sum + (p && p[0] === color ? VALUE[p[1]] : 0), 0);
    const diff = material('w') - material('b');
    const line = (color) => {
      const adv = color === 'w' ? diff : -diff;
      return takenBy(color).map((p) => pieceHTML(p, 'mini')).join('') + (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
    };
    const bottom = flipped ? 'b' : 'w';
    $('captured-bottom').innerHTML = line(bottom);
    $('captured-top').innerHTML = line(C.opp(bottom));
  }

  function renderNav() {
    const atStart = curPly() === 0;
    $('nav-start').disabled = $('nav-prev').disabled = atStart;
    $('nav-next').disabled = $('nav-end').disabled = atEnd();
  }

  /** Записать линию ходов с номерами, начиная с полухода ply. */
  function lineHTML(nodes, ply) {
    return nodes.map((n, k) => {
      const num = moveNum(ply + k, k === 0);
      return (num ? `<span class="move-num">${num}</span>` : '') + sanHTML(n.san);
    }).join(' ');
  }

  const chipHTML = (node, ply) => {
    const num = moveNum(ply, true);
    return `<button class="chip" data-from="${node.from}" data-to="${node.to}" data-promo="${node.promo || ''}">`
      + `<span class="move-num">${num}</span>${sanHTML(node.san)}</button>`;
  };

  const SIDE_NAME = { w: 'Играю белыми', b: 'Играю чёрными' };
  const sideText = (tpl) => SIDE_NAME[tpl.side] || 'Сторона не указана';
  const sideDot = (tpl) => `<span class="side-dot ${SIDE_NAME[tpl.side] ? tpl.side : 'none'}" title="${sideText(tpl)}"></span>`;

  function renderHints() {
    const head = $('hints-head');
    const list = $('hints-list');
    const ply = curPly();
    $('hints').classList.remove('hidden');

    if (isEdit()) {
      const children = currentNode().children;
      head.innerHTML = 'Ходы шаблона из этой позиции';
      list.innerHTML = children.length
        ? `<div class="hint-card"><div class="chips">${children.map((n) => chipHTML(n, ply)).join('')}</div>`
          + `<div class="hint-line">${children.length > 1 ? 'Здесь развилка: ' + children.length + ' варианта.' : 'Сыграйте другой ход, чтобы добавить развилку.'}</div></div>`
        : '<p class="hints-empty">Здесь линия шаблона заканчивается.</p>';
      return;
    }

    $('hints').classList.toggle('hidden', !templates.length);
    if (!templates.length) return;

    const found = T.matches(sideIndex(), shown());
    head.innerHTML = found.length
      ? `Подсказки по шаблонам <span class="count">${found.length}</span>`
      : 'Подсказки по шаблонам';
    if (!found.length) {
      list.innerHTML = '<p class="hints-empty">Без шаблона — позиция не совпадает ни с одной схемой' + (mySide() ? ` за ${COLOR_NAME[mySide()]}` : '') + '.</p>';
      return;
    }
    list.innerHTML = found.map(({ tpl, next }) => {
      let body;
      if (next.length) {
        const cont = T.mainline(next[0], 8).slice(1);
        body = `<div class="hint-label">${next.length > 1 ? 'Варианты хода' : 'Следующий ход'} ${COLOR_NAME[shown().turn]}:</div>`
          + `<div class="chips">${next.map((n) => chipHTML(n, ply)).join('')}</div>`
          + (cont.length ? `<div class="hint-line">Дальше: ${lineHTML(cont, ply + 1)}</div>` : '');
      } else {
        body = '<div class="hint-line">Шаблон пройден до конца.</div>';
      }
      return `<div class="hint-card"><div class="hint-title">${sideDot(tpl)}${esc(tpl.name)}</div>${body}</div>`;
    }).join('');
  }

  /** Партия сошла с шаблона: предложить вилку в нём или новый шаблон. */
  function renderFork() {
    const left = isEdit() ? [] : departed();
    const box = $('fork-box');
    box.classList.toggle('hidden', !left.length);
    $('btn-save-game').classList.toggle('hidden', left.length > 0); // его заменяет «Создать новый шаблон»
    if (!left.length) { box.innerHTML = ''; return; }
    const at = left[0].ply;
    box.innerHTML = `<div class="fork-text">Ход <span class="move-num">${moveNum(at, true)}</span>${sanHTML(history[at].san)} — не по шаблону</div>`
      + left.map((d) => `<button class="btn primary" data-fork="${esc(d.tpl.id)}">${d.extend ? 'Продолжить шаблон' : 'Добавить вилку в'} «${esc(d.tpl.name)}»</button>`).join('')
      + '<button class="btn" data-new-tpl>Создать новый шаблон</button>';
  }

  function renderTemplates() {
    const el = $('tpl-list');
    const side = mySide();
    $('tpl-heading').textContent = 'Шаблоны' + (side ? ` за ${COLOR_NAME[side]}` : '');
    if (!templates.length) {
      el.innerHTML = '<p class="empty">Пока нет шаблонов.</p>';
      return;
    }
    const plural = (n, a, b, c) => {
      const m10 = n % 10, m100 = n % 100;
      return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c;
    };
    const own = templates.filter(fitsSide);
    const hidden = templates.length - own.length;
    el.innerHTML = (own.length ? '' : `<p class="empty">Нет шаблонов за ${COLOR_NAME[side]}.</p>`) + own.map((t) => {
      const moves = T.countMoves(t.root), lines = T.countLines(t.root);
      const sideHint = `${sideText(t)}. Нажмите, чтобы ${SIDE_NAME[t.side] ? 'сменить' : 'выбрать'}`;
      return `<div class="tpl-item" data-id="${t.id}">
          <button class="side-btn" data-act="side" title="${sideHint}" aria-label="${sideHint}"><span class="side-dot ${SIDE_NAME[t.side] ? t.side : 'none'}"></span></button>
          <button class="tpl-open" data-act="edit" title="Открыть и редактировать">
            <span class="tpl-title">${esc(t.name)}</span>
            <span class="tpl-meta">${moves} ${plural(moves, 'ход', 'хода', 'ходов')} · ${lines} ${plural(lines, 'линия', 'линии', 'линий')}</span>
          </button>
          <button class="icon-btn edit" data-act="edit" title="Редактировать шаблон">✎</button>
          <button class="icon-btn" data-act="delete" title="Удалить шаблон">✕</button>
        </div>`;
    }).join('') + (hidden ? `<p class="tpl-hidden">Ещё ${hidden} за ${COLOR_NAME[C.opp(side)]} — переверните доску, чтобы увидеть.</p>` : '');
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

  const flip = () => { flipped = !flipped; render(); };

  $('btn-new').addEventListener('click', () => {
    if (history.length && !confirm('Начать новую партию? Текущая будет сброшена.')) return;
    newGame();
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-flip').addEventListener('click', flip);
  $('btn-flip2').addEventListener('click', flip);
  $('btn-flip-quick').addEventListener('click', flip);
  $('auto-flip').addEventListener('change', (e) => { autoFlip = e.target.checked; update(); });
  $('nav-start').addEventListener('click', () => navTo('start'));
  $('nav-prev').addEventListener('click', () => navTo('prev'));
  $('nav-next').addEventListener('click', () => navTo('next'));
  $('nav-end').addEventListener('click', () => navTo('end'));

  $('moves').addEventListener('click', (e) => {
    const m = e.target.closest('.move');
    if (!m) return;
    if (isEdit()) setPath(T.pathTo(draft.root, treeNodes[Number(m.dataset.node)]));
    else view = Number(m.dataset.ply) + 1;
    resetUI();
    update();
  });

  // Подсказки: клик по ходу — сыграть его, наведение — показать на доске
  const chipMove = (chip) => ({ from: Number(chip.dataset.from), to: Number(chip.dataset.to), promo: chip.dataset.promo || null });
  $('hints-list').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const m = T.findMove(shown(), chipMove(chip));
    if (m) commit(m);
  });
  $('hints-list').addEventListener('mouseover', (e) => {
    const chip = e.target.closest('.chip');
    const next = chip ? chipMove(chip) : null;
    if ((next && hoverMove && next.from === hoverMove.from && next.to === hoverMove.to) || (!next && !hoverMove)) return;
    hoverMove = next;
    renderBoard();
  });
  $('hints-list').addEventListener('mouseleave', () => { if (hoverMove) { hoverMove = null; renderBoard(); } });

  $('tpl-add').addEventListener('click', () => startEditor(null));
  $('btn-save-game').addEventListener('click', () => { if (history.length) startEditor(null, true); });
  $('fork-box').addEventListener('click', (e) => {
    if (e.target.closest('[data-new-tpl]')) { startEditor(null, true); return; }
    const btn = e.target.closest('[data-fork]');
    const d = btn && departed().find((x) => x.tpl.id === btn.dataset.fork);
    if (d) startFork(d);
  });
  $('tpl-save').addEventListener('click', saveDraft);
  $('tpl-cancel').addEventListener('click', cancelDraft);
  $('tpl-delmove').addEventListener('click', deleteCurrentMove);
  $('tpl-promote').addEventListener('click', promoteBranch);
  $('tpl-name').addEventListener('input', (e) => { dirty = true; e.target.classList.remove('invalid'); });
  $('tpl-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveDraft(); });
  $('tpl-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.tpl-item').dataset.id;
    if (btn.dataset.act === 'delete') deleteTemplate(id);
    else if (btn.dataset.act === 'side') toggleSide(id);
    else startEditor(templates.find((t) => t.id === id));
  });

  $('promo').addEventListener('click', (e) => {
    if (e.target.id === 'promo') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    const nav = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'start', End: 'end' }[e.key];
    if (nav) { e.preventDefault(); navTo(nav); }
    if (e.key === 'Escape') { hidePromotion(); clearSelection(); renderBoard(); }
  });

  window.addEventListener('beforeunload', (e) => {
    if (isEdit() && dirty) { e.preventDefault(); e.returnValue = ''; }
  });
  // Шаблоны, изменённые в другой вкладке
  window.addEventListener('storage', () => {
    templates = T.load();
    index = T.buildIndex(templates);
    render();
  });

  // Окно на половину экрана: варианты шаблонов справа, в панели, а не под доской.
  // То же условие, что в css/style.css.
  const HALF_SCREEN = window.matchMedia('(min-width: 600px) and (max-width: 1100px), (min-width: 600px) and (max-aspect-ratio: 5/4)');
  function placeHints() {
    if (HALF_SCREEN.matches) $('hints-slot').after($('hints'));
    else document.querySelector('.board-area').append($('hints'));
  }
  HALF_SCREEN.addEventListener('change', placeHints);
  placeHints();

  newGame();
})();
