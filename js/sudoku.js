/**
 * Sudoku Engine: Fast bitmask solver, uniqueness checker,
 * difficulty-tiered puzzle generator (Flash, Easy, Medium, Hard, Evil),
 * and logical Smart Hint analyzer.
 */

const SudokuEngine = (() => {
  const ALL_MASK = 0x1ff; // bits 0..8 for digits 1..9

  // Precompute peer indices and unit groups for all 81 cells
  const PEERS = Array.from({ length: 81 }, () => []);
  const ROWS = Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c));
  const COLS = Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c));
  const BOXES = Array.from({ length: 9 }, (_, b) => {
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    const cells = [];
    for (let r = br; r < br + 3; r++) {
      for (let c = bc; c < bc + 3; c++) {
        cells.push(r * 9 + c);
      }
    }
    return cells;
  });
  const UNITS = [...ROWS, ...COLS, ...BOXES];

  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    const set = new Set([...ROWS[r], ...COLS[c], ...BOXES[b]]);
    set.delete(i);
    PEERS[i] = Array.from(set);
  }

  function bitCount(n) {
    let c = 0;
    while (n) {
      n &= n - 1;
      c++;
    }
    return c;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function cellRow(i) { return Math.floor(i / 9); }
  function cellCol(i) { return i % 9; }
  function cellBox(i) { return Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3); }

  function formatCell(i) {
    return `R${cellRow(i) + 1}C${cellCol(i) + 1}`;
  }

  /**
   * Compute candidate bitmask for each cell on a board (array of 81 ints, 0 = empty).
   * Returns null if the board has an immediate contradiction.
   */
  function computeCandidateMasks(board) {
    const rowMask = new Int32Array(9);
    const colMask = new Int32Array(9);
    const boxMask = new Int32Array(9);

    for (let i = 0; i < 81; i++) {
      const v = board[i];
      if (v !== 0) {
        const bit = 1 << (v - 1);
        const r = cellRow(i);
        const c = cellCol(i);
        const b = cellBox(i);
        if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
          return null; // duplicate in unit
        }
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[b] |= bit;
      }
    }

    const cands = new Int32Array(81);
    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) {
        const r = cellRow(i);
        const c = cellCol(i);
        const b = cellBox(i);
        cands[i] = ALL_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
      }
    }
    return cands;
  }

  /**
   * Get array of valid candidate digits (1..9) for cell idx on board.
   */
  function getCandidates(board, idx) {
    if (board[idx] !== 0) return [];
    let used = 0;
    for (const p of PEERS[idx]) {
      if (board[p] !== 0) used |= 1 << (board[p] - 1);
    }
    const res = [];
    for (let d = 1; d <= 9; d++) {
      if (!(used & (1 << (d - 1)))) res.push(d);
    }
    return res;
  }

  /**
   * Fast backtracking solver with MRV (Minimum Remaining Values).
   * @param {number[]} inputBoard - 81-element array
   * @param {object} opts - { randomize: boolean, maxSolutions: number }
   * @returns {{ count: number, solution: number[] | null }}
   */
  function solve(inputBoard, opts = {}) {
    const randomize = !!opts.randomize;
    const maxSolutions = opts.maxSolutions || 1;
    const board = inputBoard.slice();
    const rowMask = new Int32Array(9);
    const colMask = new Int32Array(9);
    const boxMask = new Int32Array(9);

    for (let i = 0; i < 81; i++) {
      const v = board[i];
      if (v !== 0) {
        const bit = 1 << (v - 1);
        const r = cellRow(i);
        const c = cellCol(i);
        const b = cellBox(i);
        if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
          return { count: 0, solution: null };
        }
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[b] |= bit;
      }
    }

    let count = 0;
    let firstSolution = null;

    function backtrack() {
      let bestIdx = -1;
      let bestMask = 0;
      let minCount = 10;

      for (let i = 0; i < 81; i++) {
        if (board[i] === 0) {
          const r = cellRow(i);
          const c = cellCol(i);
          const b = cellBox(i);
          const mask = ALL_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
          if (mask === 0) return; // dead end
          const cnt = bitCount(mask);
          if (cnt < minCount) {
            minCount = cnt;
            bestIdx = i;
            bestMask = mask;
            if (cnt === 1) break;
          }
        }
      }

      if (bestIdx === -1) {
        count++;
        if (!firstSolution) firstSolution = board.slice();
        return;
      }

      const r = cellRow(bestIdx);
      const c = cellCol(bestIdx);
      const b = cellBox(bestIdx);

      let digits = [];
      for (let d = 1; d <= 9; d++) {
        if (bestMask & (1 << (d - 1))) digits.push(d);
      }
      if (randomize && digits.length > 1) {
        digits = shuffle(digits);
      }

      for (let k = 0; k < digits.length; k++) {
        const d = digits[k];
        const bit = 1 << (d - 1);
        board[bestIdx] = d;
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[b] |= bit;

        backtrack();
        if (count >= maxSolutions) {
          board[bestIdx] = 0;
          rowMask[r] ^= bit;
          colMask[c] ^= bit;
          boxMask[b] ^= bit;
          return;
        }

        board[bestIdx] = 0;
        rowMask[r] ^= bit;
        colMask[c] ^= bit;
        boxMask[b] ^= bit;
      }
    }

    backtrack();
    return { count, solution: firstSolution };
  }

  /**
   * Rate a puzzle's logical difficulty by simulating human solving techniques.
   * Returns { solvedLogically, maxTechnique, score, singlesOnly }
   * Technique levels:
   *   1: Naked Single
   *   2: Hidden Single
   *   3: Pointing Pair/Triple (Locked Candidates)
   *   4: Naked Pair
   *   5: Requires advanced techniques / chains / guessing
   */
  function rateDifficulty(puzzle) {
    const board = puzzle.slice();
    const cands = computeCandidateMasks(board);
    if (!cands) return { solvedLogically: false, maxTechnique: 5, score: 999 };

    let maxTech = 1;
    let score = 0;

    const place = (idx, d) => {
      board[idx] = d;
      cands[idx] = 0;
      const bit = 1 << (d - 1);
      for (const p of PEERS[idx]) {
        cands[p] &= ~bit;
      }
    };

    while (true) {
      let emptyCount = 0;
      let progress = false;

      // 1. Naked Singles
      for (let i = 0; i < 81; i++) {
        if (board[i] === 0) {
          emptyCount++;
          const m = cands[i];
          if (m !== 0 && (m & (m - 1)) === 0) {
            const d = Math.clz32(1) - Math.clz32(m) + 1;
            place(i, d);
            score += 1;
            progress = true;
          }
        }
      }
      if (emptyCount === 0) {
        return { solvedLogically: true, maxTechnique: maxTech, score };
      }
      if (progress) continue;

      // 2. Hidden Singles
      for (const unit of UNITS) {
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << (d - 1);
          let foundIdx = -1;
          let occurrences = 0;
          for (const idx of unit) {
            if (board[idx] === 0 && (cands[idx] & bit)) {
              foundIdx = idx;
              occurrences++;
              if (occurrences > 1) break;
            }
          }
          if (occurrences === 1) {
            place(foundIdx, d);
            maxTech = Math.max(maxTech, 2);
            score += 3;
            progress = true;
            break;
          }
        }
        if (progress) break;
      }
      if (progress) continue;

      // 3. Pointing Pairs / Triples (Box -> Row/Col)
      for (let b = 0; b < 9; b++) {
        const boxCells = BOXES[b];
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << (d - 1);
          const locs = [];
          for (const idx of boxCells) {
            if (board[idx] === 0 && (cands[idx] & bit)) locs.push(idx);
          }
          if (locs.length >= 2 && locs.length <= 3) {
            const sameRow = locs.every(i => cellRow(i) === cellRow(locs[0]));
            const sameCol = locs.every(i => cellCol(i) === cellCol(locs[0]));
            if (sameRow) {
              const r = cellRow(locs[0]);
              for (const idx of ROWS[r]) {
                if (cellBox(idx) !== b && (cands[idx] & bit)) {
                  cands[idx] &= ~bit;
                  progress = true;
                }
              }
            } else if (sameCol) {
              const c = cellCol(locs[0]);
              for (const idx of COLS[c]) {
                if (cellBox(idx) !== b && (cands[idx] & bit)) {
                  cands[idx] &= ~bit;
                  progress = true;
                }
              }
            }
          }
          if (progress) {
            maxTech = Math.max(maxTech, 3);
            score += 12;
            break;
          }
        }
        if (progress) break;
      }
      if (progress) continue;

      // 4. Naked Pairs
      for (const unit of UNITS) {
        const pairs = [];
        for (const idx of unit) {
          if (board[idx] === 0 && bitCount(cands[idx]) === 2) {
            pairs.push(idx);
          }
        }
        for (let a = 0; a < pairs.length; a++) {
          for (let b = a + 1; b < pairs.length; b++) {
            if (cands[pairs[a]] === cands[pairs[b]]) {
              const pairMask = cands[pairs[a]];
              for (const idx of unit) {
                if (idx !== pairs[a] && idx !== pairs[b] && (cands[idx] & pairMask)) {
                  cands[idx] &= ~pairMask;
                  progress = true;
                }
              }
              if (progress) {
                maxTech = Math.max(maxTech, 4);
                score += 20;
                break;
              }
            }
          }
          if (progress) break;
        }
        if (progress) break;
      }
      if (progress) continue;

      // Cannot progress with techniques 1-4 -> Evil / Advanced
      return { solvedLogically: false, maxTechnique: 5, score: score + emptyCount * 5 };
    }
  }

  /**
   * Difficulty configurations for the 5 difficulty tiers.
   */
  const DIFFICULTY_CONFIG = {
    flash:  { label: 'Flash',  minClues: 44, maxClues: 50, targetTech: [1, 2], maxAttempts: 4 },
    easy:   { label: 'Easy',   minClues: 36, maxClues: 42, targetTech: [1, 2], maxAttempts: 6 },
    medium: { label: 'Medium', minClues: 30, maxClues: 35, targetTech: [2, 3], maxAttempts: 10 },
    hard:   { label: 'Hard',   minClues: 25, maxClues: 29, targetTech: [3, 4, 5], maxAttempts: 14 },
    evil:   { label: 'Evil',   minClues: 22, maxClues: 26, targetTech: [4, 5], maxAttempts: 18 },
  };

  /**
   * Generate a guaranteed unique-solution Sudoku puzzle for the requested difficulty.
   * @param {'flash'|'easy'|'medium'|'hard'|'evil'} difficulty
   * @returns {{ puzzle: number[], solution: number[], difficulty: string, clues: number }}
   */
  function generate(difficulty = 'medium') {
    const cfg = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.medium;
    let bestCandidate = null;
    let bestDistance = Infinity;

    for (let attempt = 0; attempt < cfg.maxAttempts; attempt++) {
      // 1. Generate a random full valid grid
      const empty = new Array(81).fill(0);
      const { solution } = solve(empty, { randomize: true, maxSolutions: 1 });
      const puzzle = solution.slice();

      // Target clue count for this attempt
      const targetClues = cfg.minClues + Math.floor(Math.random() * (cfg.maxClues - cfg.minClues + 1));
      let clues = 81;

      // Remove cells symmetrically (180-degree rotational symmetry) for aesthetic boards
      const halfIndices = shuffle(Array.from({ length: 41 }, (_, i) => i));

      for (const idx of halfIndices) {
        if (clues <= targetClues) break;
        const mirror = 80 - idx;
        if (puzzle[idx] === 0) continue;

        const savedA = puzzle[idx];
        const savedB = puzzle[mirror];
        const step = idx === mirror ? 1 : 2;
        if (clues - step < cfg.minClues) continue;

        puzzle[idx] = 0;
        puzzle[mirror] = 0;

        const check = solve(puzzle, { maxSolutions: 2 });
        if (check.count === 1) {
          clues -= step;
        } else {
          puzzle[idx] = savedA;
          puzzle[mirror] = savedB;
        }
      }

      // For hard/evil, do a second single-cell pass if still above maxClues
      if (clues > cfg.maxClues) {
        const remaining = shuffle(
          puzzle.map((v, i) => (v !== 0 ? i : -1)).filter(i => i !== -1)
        );
        for (const idx of remaining) {
          if (clues <= targetClues) break;
          const saved = puzzle[idx];
          puzzle[idx] = 0;
          if (solve(puzzle, { maxSolutions: 2 }).count === 1) {
            clues--;
          } else {
            puzzle[idx] = saved;
          }
        }
      }

      const rating = rateDifficulty(puzzle);
      const techMatch = cfg.targetTech.includes(rating.maxTechnique);
      const clueMatch = clues >= cfg.minClues && clues <= cfg.maxClues;

      if (techMatch && clueMatch) {
        return { puzzle, solution, difficulty, clues };
      }

      // Track closest candidate in case we hit maxAttempts
      const targetMidTech = cfg.targetTech[Math.floor(cfg.targetTech.length / 2)];
      const dist = Math.abs(rating.maxTechnique - targetMidTech) * 10 + Math.abs(clues - targetClues);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestCandidate = { puzzle, solution, difficulty, clues };
      }
    }

    return bestCandidate;
  }

  /**
   * Smart Hint: Analyze the current board state and find the clearest next logical step.
   * Returns an object describing the hint so the UI can highlight and explain it.
   */
  function getSmartHint(board, solution) {
    // 1. Check if the user has any wrong entries first
    if (solution) {
      for (let i = 0; i < 81; i++) {
        if (board[i] !== 0 && board[i] !== solution[i]) {
          return {
            type: 'error',
            cell: i,
            digit: solution[i],
            title: 'Mistake Detected',
            message: `${formatCell(i)} currently has ${board[i]}, which conflicts with the puzzle's unique solution. Try erasing it.`,
            relatedCells: [i],
          };
        }
      }
    }

    const cands = computeCandidateMasks(board);
    if (!cands) {
      return {
        type: 'error',
        cell: -1,
        digit: 0,
        title: 'Conflict on Board',
        message: 'There is a duplicate digit in a row, column, or 3×3 box. Resolve the red conflict first.',
        relatedCells: [],
      };
    }

    // 2. Look for Naked Single
    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) {
        const m = cands[i];
        if (m !== 0 && (m & (m - 1)) === 0) {
          const d = Math.clz32(1) - Math.clz32(m) + 1;
          return {
            type: 'place',
            cell: i,
            digit: d,
            title: 'Naked Single',
            message: `${formatCell(i)} can only be ${d} — all other digits (1–9) already appear in its row, column, or 3×3 box.`,
            relatedCells: PEERS[i].filter(p => board[p] !== 0),
          };
        }
      }
    }

    // 3. Look for Hidden Single (Box, then Row, then Column)
    const unitGroups = [
      { list: BOXES, name: '3×3 box' },
      { list: ROWS, name: 'row' },
      { list: COLS, name: 'column' },
    ];
    for (const group of unitGroups) {
      for (let u = 0; u < 9; u++) {
        const unit = group.list[u];
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << (d - 1);
          let target = -1;
          let count = 0;
          for (const idx of unit) {
            if (board[idx] === 0 && (cands[idx] & bit)) {
              target = idx;
              count++;
              if (count > 1) break;
            }
          }
          if (count === 1) {
            return {
              type: 'place',
              cell: target,
              digit: d,
              title: 'Hidden Single',
              message: `In ${group.name} ${u + 1}, ${formatCell(target)} is the only cell where ${d} can go.`,
              relatedCells: unit.slice(),
            };
          }
        }
      }
    }

    // 4. Fallback: Reveal the empty cell with fewest candidates using solution
    if (solution) {
      let bestCell = -1;
      let minCands = 10;
      for (let i = 0; i < 81; i++) {
        if (board[i] === 0) {
          const cnt = bitCount(cands[i]);
          if (cnt < minCands) {
            minCands = cnt;
            bestCell = i;
          }
        }
      }
      if (bestCell !== -1) {
        return {
          type: 'place',
          cell: bestCell,
          digit: solution[bestCell],
          title: 'Advanced Deduction',
          message: `This position requires an advanced pattern (e.g., pair, pointing, or chain). ${formatCell(bestCell)} resolves to ${solution[bestCell]}.`,
          relatedCells: [bestCell],
        };
      }
    }

    return null;
  }

  /**
   * Parse an 81-character Sudoku string (digits 1-9, 0 or . for empty).
   */
  function parseString(str) {
    const cleaned = str.replace(/[^0-9.]/g, '');
    if (cleaned.length !== 81) return null;
    return Array.from(cleaned, ch => (ch === '.' ? 0 : parseInt(ch, 10)));
  }

  function toString(board) {
    return board.map(v => (v === 0 ? '.' : String(v))).join('');
  }

  return {
    PEERS,
    ROWS,
    COLS,
    BOXES,
    UNITS,
    DIFFICULTY_CONFIG,
    cellRow,
    cellCol,
    cellBox,
    formatCell,
    getCandidates,
    solve,
    rateDifficulty,
    generate,
    getSmartHint,
    parseString,
    toString,
  };
})();
