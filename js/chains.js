/**
 * ChainsManager: Visualizes and edits logical candidate chains (Strong/Weak links
 * and Candidate Coloring) directly over the Sudoku board using an SVG overlay.
 * Supports advanced solving strategies (AIC, X-Chains, XY-Chains).
 */

const ChainsManager = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let svgEl = null;
  let boardEl = null;

  let active = false;
  let tool = 'strong'; // 'strong' | 'weak' | 'colorA' | 'colorB'
  let autoAlternate = true;

  // links: Array of { from: {cell, digit}, to: {cell, digit}, type: 'strong'|'weak' }
  let links = [];
  // coloredNodes: Map of "cell:digit" -> 'A' | 'B'
  let coloredNodes = new Map();
  // Currently selected start node when building a chain
  let pendingNode = null; // { cell, digit } | null

  let onChangeCallback = null;

  function init(boardElement, svgElement, onChange) {
    boardEl = boardElement;
    svgEl = svgElement;
    onChangeCallback = onChange;

    window.addEventListener('resize', () => {
      if (links.length > 0 || coloredNodes.size > 0 || pendingNode) {
        render();
      }
    });
  }

  function isActive() { return active; }
  function getTool() { return tool; }
  function isAutoAlternate() { return autoAlternate; }
  function hasChains() { return links.length > 0 || coloredNodes.size > 0; }

  function setActive(val) {
    active = !!val;
    if (!active) {
      pendingNode = null;
    }
    render();
    if (onChangeCallback) onChangeCallback();
  }

  function setTool(newTool) {
    tool = newTool;
    if (tool === 'colorA' || tool === 'colorB') {
      pendingNode = null;
    }
    render();
    if (onChangeCallback) onChangeCallback();
  }

  function setAutoAlternate(val) {
    autoAlternate = !!val;
    if (onChangeCallback) onChangeCallback();
  }

  function cancelPending() {
    if (pendingNode) {
      pendingNode = null;
      render();
      if (onChangeCallback) onChangeCallback();
    }
  }

  function nodeKey(cell, digit) {
    return `${cell}:${digit}`;
  }

  /**
   * Handle clicking on a candidate (cell, digit) while Chain Mode is active.
   */
  function handleCandidateClick(cell, digit) {
    if (!active) return false;

    if (tool === 'colorA' || tool === 'colorB') {
      const key = nodeKey(cell, digit);
      const color = tool === 'colorA' ? 'A' : 'B';
      if (coloredNodes.get(key) === color) {
        coloredNodes.delete(key);
      } else {
        coloredNodes.set(key, color);
      }
      render();
      if (onChangeCallback) onChangeCallback();
      return true;
    }

    // Link building mode ('strong' or 'weak')
    if (!pendingNode) {
      pendingNode = { cell, digit };
      render();
      if (onChangeCallback) onChangeCallback();
      return true;
    }

    // Clicking the same node ends the current chain strand
    if (pendingNode.cell === cell && pendingNode.digit === digit) {
      pendingNode = null;
      render();
      if (onChangeCallback) onChangeCallback();
      return true;
    }

    // Check if an identical link already exists; if so, remove it (toggle off)
    const existingIdx = links.findIndex(l =>
      (l.from.cell === pendingNode.cell && l.from.digit === pendingNode.digit &&
       l.to.cell === cell && l.to.digit === digit) ||
      (l.to.cell === pendingNode.cell && l.to.digit === pendingNode.digit &&
       l.from.cell === cell && l.from.digit === digit)
    );

    if (existingIdx !== -1) {
      links.splice(existingIdx, 1);
      pendingNode = null;
    } else {
      links.push({
        from: { ...pendingNode },
        to: { cell, digit },
        type: tool,
      });
      // Advance pending node for continuous chain drawing
      pendingNode = { cell, digit };
      if (autoAlternate) {
        tool = tool === 'strong' ? 'weak' : 'strong';
      }
    }

    render();
    if (onChangeCallback) onChangeCallback();
    return true;
  }

  function undoLink() {
    if (links.length > 0) {
      const popped = links.pop();
      pendingNode = { ...popped.from };
      if (autoAlternate) {
        tool = popped.type;
      }
      render();
      if (onChangeCallback) onChangeCallback();
    }
  }

  function clear() {
    links = [];
    coloredNodes.clear();
    pendingNode = null;
    render();
    if (onChangeCallback) onChangeCallback();
  }

  /**
   * Remove any links/colors attached to a cell when that cell is filled with a value,
   * or when a specific candidate is removed.
   */
  function pruneCell(cell, specificDigit = null) {
    let changed = false;
    const prevLen = links.length;
    links = links.filter(l => {
      const matchFrom = l.from.cell === cell && (specificDigit === null || l.from.digit === specificDigit);
      const matchTo = l.to.cell === cell && (specificDigit === null || l.to.digit === specificDigit);
      return !(matchFrom || matchTo);
    });
    if (links.length !== prevLen) changed = true;

    for (const key of Array.from(coloredNodes.keys())) {
      const [cStr, dStr] = key.split(':');
      if (Number(cStr) === cell && (specificDigit === null || Number(dStr) === specificDigit)) {
        coloredNodes.delete(key);
        changed = true;
      }
    }

    if (pendingNode && pendingNode.cell === cell && (specificDigit === null || pendingNode.digit === specificDigit)) {
      pendingNode = null;
      changed = true;
    }

    if (changed) render();
  }

  /**
   * Compute center coordinates (relative to boardEl) for a given (cell, digit) candidate slot.
   */
  function getCandidateCenter(cell, digit) {
    if (!boardEl) return null;
    const cellEl = boardEl.querySelector(`.cell[data-index="${cell}"]`);
    if (!cellEl) return null;

    const boardRect = boardEl.getBoundingClientRect();
    const noteEl = cellEl.querySelector(`.note-digit[data-digit="${digit}"]`);
    const targetRect = noteEl ? noteEl.getBoundingClientRect() : cellEl.getBoundingClientRect();

    return {
      x: targetRect.left - boardRect.left + targetRect.width / 2,
      y: targetRect.top - boardRect.top + targetRect.height / 2,
      r: Math.max(7, Math.min(targetRect.width, targetRect.height) * 0.48),
    };
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function render() {
    if (!svgEl || !boardEl) return;
    const rect = boardEl.getBoundingClientRect();
    svgEl.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    svgEl.innerHTML = '';

    if (links.length === 0 && coloredNodes.size === 0 && !pendingNode) {
      return;
    }

    // 1. Render colored candidate circles first (underneath lines)
    for (const [key, color] of coloredNodes.entries()) {
      const [cell, digit] = key.split(':').map(Number);
      const pt = getCandidateCenter(cell, digit);
      if (!pt) continue;
      svgEl.appendChild(createSvgEl('circle', {
        cx: pt.x,
        cy: pt.y,
        r: pt.r,
        class: `chain-node-color chain-color-${color.toLowerCase()}`,
      }));
    }

    // 2. Render chain links
    const linkedEndpoints = new Map(); // key -> { pt, strongCount, weakCount }
    for (const link of links) {
      const p1 = getCandidateCenter(link.from.cell, link.from.digit);
      const p2 = getCandidateCenter(link.to.cell, link.to.digit);
      if (!p1 || !p2) continue;

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) continue;

      // Shorten endpoints slightly so the line meets the node ring cleanly
      const pad = Math.min(p1.r * 0.85, dist * 0.3);
      const ux = dx / dist;
      const uy = dy / dist;
      const x1 = p1.x + ux * pad;
      const y1 = p1.y + uy * pad;
      const x2 = p2.x - ux * pad;
      const y2 = p2.y - uy * pad;

      // Subtle quadratic curve if cells are in the same row/col and far apart
      const sameRow = Math.abs(p1.y - p2.y) < 4;
      const sameCol = Math.abs(p1.x - p2.x) < 4;
      let pathD;
      if ((sameRow || sameCol) && dist > rect.width * 0.22) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const bend = Math.min(18, dist * 0.08);
        const cx = mx - uy * bend;
        const cy = my + ux * bend;
        pathD = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
      } else {
        pathD = `M ${x1} ${y1} L ${x2} ${y2}`;
      }

      svgEl.appendChild(createSvgEl('path', {
        d: pathD,
        class: `chain-link chain-link-${link.type}`,
      }));

      const k1 = nodeKey(link.from.cell, link.from.digit);
      const k2 = nodeKey(link.to.cell, link.to.digit);
      if (!linkedEndpoints.has(k1)) linkedEndpoints.set(k1, p1);
      if (!linkedEndpoints.has(k2)) linkedEndpoints.set(k2, p2);
    }

    // 3. Render endpoint rings for linked nodes
    for (const pt of linkedEndpoints.values()) {
      svgEl.appendChild(createSvgEl('circle', {
        cx: pt.x,
        cy: pt.y,
        r: pt.r * 0.9,
        class: 'chain-node-ring',
      }));
    }

    // 4. Render pending start node ring
    if (pendingNode) {
      const pt = getCandidateCenter(pendingNode.cell, pendingNode.digit);
      if (pt) {
        svgEl.appendChild(createSvgEl('circle', {
          cx: pt.x,
          cy: pt.y,
          r: pt.r * 1.05,
          class: `chain-node-pending chain-pending-${tool}`,
        }));
      }
    }
  }

  function serialize() {
    return {
      links,
      coloredNodes: Array.from(coloredNodes.entries()),
    };
  }

  function deserialize(data) {
    links = Array.isArray(data?.links) ? data.links : [];
    coloredNodes = new Map(Array.isArray(data?.coloredNodes) ? data.coloredNodes : []);
    pendingNode = null;
    render();
  }

  return {
    init,
    isActive,
    getTool,
    isAutoAlternate,
    hasChains,
    setActive,
    setTool,
    setAutoAlternate,
    cancelPending,
    handleCandidateClick,
    undoLink,
    clear,
    pruneCell,
    render,
    serialize,
    deserialize,
  };
})();
