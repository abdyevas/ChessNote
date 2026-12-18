/*
 * Шаблоны (дебютные схемы): дерево ходов с развилками, хранится в localStorage.
 * Узел: { from, to, promo, san, children: [] }. Корень шаблона: { children: [] }.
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

  const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  root.Templates = { load, save, sameMove, findMove, buildIndex, matches, countMoves, countLines, mainline, pathTo, newId };
})(window);
