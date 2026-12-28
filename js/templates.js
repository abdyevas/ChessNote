/*
 * Шаблоны (дебютные схемы): дерево ходов с развилками, хранится в localStorage.
 * Узел: { from, to, promo, san, children: [] }. Корень шаблона: { children: [] }.
 * У шаблона есть side: 'w' | 'b' — за кого играли при записи; у старых шаблонов его может не быть.
 * Первый ребёнок узла — главная линия, остальные — развилки.
 */
(function (root) {
  'use strict';

  const C = root.Chess;
  const KEY = 'chessnote.templates.v1';

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
  }

  const sameMove = (node, m) => node.from === m.from && node.to === m.to && (node.promo || null) === (m.promo || null);

  /** Ход движка, соответствующий узлу шаблона, в данной позиции. */
  function findMove(state, node) {
    return C.legalMoves(state, node.from).find((m) => sameMove(node, m)) || null;
  }

  /**
   * Индекс для подсказок: для каждого шаблона — позиция -> узлы шаблона с этой позицией.
   * Поиск по позиции, а не по порядку ходов, поэтому перестановки ходов тоже находятся.
   */
  function buildIndex(templates) {
    return templates.map((tpl) => {
      const map = new Map();
      const walk = (node, state) => {
        const key = C.positionKey(state);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(node);
        for (const child of node.children) {
          const m = findMove(state, child);
          if (m) walk(child, C.applyMove(state, m));
        }
      };
      walk(tpl.root, C.initialState());
      return { tpl, map };
    });
  }

  /** Шаблоны, в которых встречается позиция, и ходы из неё. */
  function matches(index, state) {
    const key = C.positionKey(state);
    const out = [];
    for (const { tpl, map } of index) {
      const nodes = map.get(key);
      if (!nodes) continue;
      const next = [];
      const seen = new Set();
      for (const node of nodes) {
        for (const child of node.children) {
          const k = `${child.from}-${child.to}-${child.promo || ''}`;
          if (!seen.has(k)) { seen.add(k); next.push(child); }
        }
      }
      out.push({ tpl, next });
    }
    // сначала те, где есть продолжение
    return out.sort((a, b) => (b.next.length > 0) - (a.next.length > 0));
  }

  const countMoves = (node) => node.children.reduce((s, c) => s + 1 + countMoves(c), 0);
  const countLines = (node) => (node.children.length ? node.children.reduce((s, c) => s + countLines(c), 0) : 1);

  /** Главная линия от узла (включая сам узел), не длиннее n ходов. */
  function mainline(node, n) {
    const out = [node];
    let cur = node;
    while (cur.children.length && out.length < n) { cur = cur.children[0]; out.push(cur); }
    return out;
  }

  /** Путь от корня до узла (без корня) или null. */
  function pathTo(rootNode, target) {
    const path = [];
    const dfs = (node) => {
      for (const child of node.children) {
        path.push(child);
        if (child === target || dfs(child)) return true;
        path.pop();
      }
      return false;
    };
    return dfs(rootNode) ? path : null;
  }

  /** Сколько полуходов должно совпасть, чтобы партия считалась похожей на шаблон: по 3 хода каждой стороны. */
  const MIN_COMMON = 6;

  /**
   * Шаблоны, с которых партия сошла позже всего: [{ tpl, ply, path, extend }].
   * ply — сколько полуходов партии ещё совпадало, path — узлы шаблона до этого места,
   * extend — линия шаблона там кончилась (ход продолжит её, а не создаст вилку).
   * Сравниваются позиции, поэтому порядок ходов в партии и в шаблоне может быть разным.
   * Пусто, если партия всё ещё идёт по какому-то шаблону или совпало меньше MIN_COMMON полуходов.
   */
  function departures(index, states, moves) {
    const keys = states.map(C.positionKey);
    let best = 0;
    let out = [];
    for (const { tpl, map } of index) {
      let ply = keys.length - 1;
      while (ply > 0 && !map.has(keys[ply])) ply--;
      if (ply < MIN_COMMON || ply < best) continue;
      if (ply > best) { best = ply; out = []; }
      // Позиция могла получиться перестановкой ходов; предпочитаем тот же порядок, что в партии
      const paths = map.get(keys[ply]).map((node) => pathTo(tpl.root, node) || []);
      const path = paths.find((p) => p.length === ply && p.every((n, k) => sameMove(n, moves[k]))) || paths[0];
      const last = path[path.length - 1] || tpl.root;
      out.push({ tpl, ply, path, extend: !last.children.length });
    }
    return best === keys.length - 1 ? [] : out;
  }

  /** Дописывает ходы в дерево после пути path. Возвращает путь до последнего из них. */
  function addLine(rootNode, path, moves) {
    const out = [];
    let node = rootNode;
    for (const m of path.concat(moves)) {
      let child = node.children.find((n) => sameMove(n, m));
      if (!child) {
        child = { from: m.from, to: m.to, promo: m.promo || null, san: m.san, children: [] };
        node.children.push(child);
      }
      out.push(child);
      node = child;
    }
    return out;
  }

  const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  root.Templates = { load, save, sameMove, findMove, buildIndex, matches, countMoves, countLines, mainline, pathTo, departures, addLine, newId };
})(window);
