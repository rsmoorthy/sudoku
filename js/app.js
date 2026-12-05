/**
 * Sudoku Web App — Main UI & Gameplay Controller
 */

const App = (() => {
  // Game state
  let state = {
    difficulty: 'medium',
    puzzle: new Array(81).fill(0),   // initial givens (immutable)
    board: new Array(81).fill(0),    // current values
    solution: null,                  // solved board
    notes: new Array(81).fill(0),    // bitmask per cell (bits 0..8 for digits 1..9)
    elapsed: 0,                      // seconds
    mistakes: 0,
    hintsUsed: 0,
    completed: false,
    paused: false,
    // Editor mode
    editorMode: false,
    editorBoard: new Array(81).fill(0),
  };

  let settings = StorageManager.loadSettings();
  let selectedCell = -1;     // 0..80 or -1
  let activeDigit = 0;       // 1..9 (used in digit-first mode or quick highlighting)
  let notesMode = false;
  let undoStack = [];
  let redoStack = [];
  let activeHint = null;     // current Smart Hint object
  let timerInterval = null;

  // Gesture state for Digit-First opposite action (desktop dblclick / mobile long-press)
  const LONG_PRESS_MS = 260;
  let lastPointerType = 'mouse';
  let longPressTimer = null;
  let longPressStart = null;
  let longPressJustFired = false;
  let recentDigitFirstClicks = []; // [{ idx, time, pushedUndo }]

  // DOM references
  const dom = {};

  function $(id) { return document.getElementById(id); }

  function formatTime(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function init() {
    cacheDom();
    buildBoardDom();
    buildNumpadDom();

    ChainsManager.init(dom.board, dom.chainsSvg, () => {
      updateChainsToolbar();
      persistGame();
    });

    bindEvents();
    applySettingsToUI();

    const saved = StorageManager.loadGame();
    if (saved && Array.isArray(saved.board) && saved.board.length === 81 && !saved.completed) {
      restoreGame(saved);
    } else {
      startNewGame('medium', true);
    }

    startTimer();
  }

  function cacheDom() {
    dom.board = $('sudoku-board');
    dom.chainsSvg = $('chains-svg');
    dom.pauseOverlay = $('pause-overlay');
    dom.numpad = $('numpad');

    dom.difficultyLabel = $('difficulty-badge');
    dom.timerDisplay = $('timer-display');
    dom.mistakesDisplay = $('mistakes-display');
    dom.btnPause = $('btn-pause');

    dom.btnUndo = $('btn-undo');
    dom.btnRedo = $('btn-redo');
    dom.btnErase = $('btn-erase');
    dom.btnNotes = $('btn-notes');
    dom.btnAutoNotes = $('btn-auto-notes');
    dom.btnHint = $('btn-hint');
    dom.btnChains = $('btn-chains');
    dom.btnInputMode = $('btn-input-mode');

    // Chains toolbar
    dom.chainsBar = $('chains-toolbar');
    dom.btnChainStrong = $('btn-chain-strong');
    dom.btnChainWeak = $('btn-chain-weak');
    dom.btnChainColorA = $('btn-chain-color-a');
    dom.btnChainColorB = $('btn-chain-color-b');
    dom.chkChainAutoAlt = $('chk-chain-auto-alt');
    dom.btnChainUndo = $('btn-chain-undo');
    dom.btnChainClear = $('btn-chain-clear');
    dom.btnChainClose = $('btn-chain-close');

    // Hint banner
    dom.hintBanner = $('hint-banner');
    dom.hintTitle = $('hint-title');
    dom.hintMessage = $('hint-message');
    dom.btnHintApply = $('btn-hint-apply');
    dom.btnHintDismiss = $('btn-hint-dismiss');

    // Editor bar
    dom.editorBar = $('editor-bar');
    dom.editorStatus = $('editor-status');
    dom.btnEditorPlay = $('btn-editor-play');
    dom.btnEditorImport = $('btn-editor-import');
    dom.btnEditorClear = $('btn-editor-clear');
    dom.btnEditorCancel = $('btn-editor-cancel');

    // Top nav buttons
    dom.btnNewGame = $('btn-new-game');
    dom.btnEditor = $('btn-editor');
    dom.btnStats = $('btn-stats');
    dom.btnSettings = $('btn-settings');
    dom.btnHelp = $('btn-help');

    // Modals
    dom.modalBackdrop = $('modal-backdrop');
    dom.modals = {
      newGame: $('modal-new-game'),
      settings: $('modal-settings'),
      stats: $('modal-stats'),
      help: $('modal-help'),
      victory: $('modal-victory'),
      importExport: $('modal-import'),
    };

    dom.toast = $('toast');
  }

  function buildBoardDom() {
    dom.board.innerHTML = '';
    for (let i = 0; i < 81; i++) {
      const r = SudokuEngine.cellRow(i);
      const c = SudokuEngine.cellCol(i);
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.index = String(i);
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('tabindex', '-1');

      if ((Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1) {
        cell.classList.add('box-alt');
      }
      if (c === 2 || c === 5) cell.classList.add('border-right-thick');
      if (r === 2 || r === 5) cell.classList.add('border-bottom-thick');

      const valueEl = document.createElement('span');
      valueEl.className = 'cell-value';
      cell.appendChild(valueEl);

      const notesGrid = document.createElement('div');
      notesGrid.className = 'notes-grid';
      for (let d = 1; d <= 9; d++) {
        const noteSpan = document.createElement('span');
        noteSpan.className = 'note-digit';
        noteSpan.dataset.digit = String(d);
        noteSpan.dataset.cell = String(i);
        notesGrid.appendChild(noteSpan);
      }
      cell.appendChild(notesGrid);
      dom.board.appendChild(cell);
    }
  }

  function buildNumpadDom() {
    dom.numpad.innerHTML = '';
    for (let d = 1; d <= 9; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'num-btn';
      btn.dataset.digit = String(d);
      btn.innerHTML = `<span class="num-digit">${d}</span><span class="num-remaining" id="rem-${d}">9</span>`;
      btn.addEventListener('click', () => handleDigitPress(d));
      dom.numpad.appendChild(btn);
    }
  }

  function bindEvents() {
    // Track pointer type & mobile short long-press (260ms) for opposite action in Digit-First mode
    const cancelLongPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      longPressStart = null;
    };

    dom.board.addEventListener('pointerdown', (e) => {
      lastPointerType = e.pointerType || 'mouse';
      cancelLongPress();

      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (state.paused || state.editorMode || ChainsManager.isActive()) return;
      if (settings.inputMode !== 'digit-first' || activeDigit <= 0) return;

      const cellEl = e.target.closest('.cell');
      if (!cellEl) return;
      const idx = Number(cellEl.dataset.index);
      if (state.puzzle[idx] !== 0) return;

      longPressStart = { x: e.clientX, y: e.clientY, idx };
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        longPressStart = null;
        longPressJustFired = true;
        setTimeout(() => { longPressJustFired = false; }, 450);

        if (navigator.vibrate) {
          try { navigator.vibrate(15); } catch { /* ignore */ }
        }
        selectedCell = idx;
        pulseCell(idx);
        applyDigitToCell(idx, activeDigit, !notesMode);
      }, LONG_PRESS_MS);
    });

    dom.board.addEventListener('pointermove', (e) => {
      if (!longPressStart) return;
      const dist = Math.hypot(e.clientX - longPressStart.x, e.clientY - longPressStart.y);
      if (dist > 10) cancelLongPress();
    });

    dom.board.addEventListener('pointerup', cancelLongPress);
    dom.board.addEventListener('pointercancel', cancelLongPress);

    // Board click (delegated)
    dom.board.addEventListener('click', (e) => {
      if (longPressJustFired) {
        longPressJustFired = false;
        return;
      }
      if (state.paused) return;

      // In Chains mode, check if user clicked a candidate digit
      if (ChainsManager.isActive() && !state.editorMode) {
        const noteEl = e.target.closest('.note-digit');
        if (noteEl && noteEl.textContent.trim() !== '') {
          const cellIdx = Number(noteEl.dataset.cell);
          const digit = Number(noteEl.dataset.digit);
          if (state.board[cellIdx] === 0) {
            ChainsManager.handleCandidateClick(cellIdx, digit);
            return;
          }
        }
        // Clicking non-note area cancels pending chain endpoint
        ChainsManager.cancelPending();
        return;
      }

      const cellEl = e.target.closest('.cell');
      if (!cellEl) return;
      const idx = Number(cellEl.dataset.index);
      handleCellClick(idx, { opposite: e.shiftKey });
    });

    // Desktop double-click: symmetric opposite action in Digit-First mode
    dom.board.addEventListener('dblclick', (e) => {
      if (lastPointerType === 'touch') return;
      if (state.paused || state.editorMode || ChainsManager.isActive()) return;
      if (settings.inputMode !== 'digit-first' || activeDigit <= 0) return;

      const cellEl = e.target.closest('.cell');
      if (!cellEl) return;
      const idx = Number(cellEl.dataset.index);
      if (state.puzzle[idx] !== 0) return;

      // Cleanly roll back the two transient single-click actions that preceded dblclick
      const now = Date.now();
      let rollbacks = 0;
      while (recentDigitFirstClicks.length > 0 && rollbacks < 2) {
        const last = recentDigitFirstClicks[recentDigitFirstClicks.length - 1];
        if (last.idx === idx && now - last.time < 550) {
          recentDigitFirstClicks.pop();
          if (last.pushedUndo) revertLastUndo();
          rollbacks++;
        } else {
          break;
        }
      }

      selectedCell = idx;
      pulseCell(idx);
      applyDigitToCell(idx, activeDigit, !notesMode);
    });

    // Right-click on cell erases it (desktop only; prevents browser menu on mobile long-press)
    dom.board.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (lastPointerType === 'touch') return;
      if (state.paused || ChainsManager.isActive()) return;
      const cellEl = e.target.closest('.cell');
      if (!cellEl) return;
      const idx = Number(cellEl.dataset.index);
      selectedCell = idx;
      handleErase();
    });

    // Action buttons
    dom.btnUndo.addEventListener('click', handleUndo);
    dom.btnRedo.addEventListener('click', handleRedo);
    dom.btnErase.addEventListener('click', handleErase);
    dom.btnNotes.addEventListener('click', toggleNotesMode);
    dom.btnAutoNotes.addEventListener('click', handleAutoFillNotes);
    dom.btnHint.addEventListener('click', handleSmartHint);
    dom.btnChains.addEventListener('click', toggleChainsMode);
    dom.btnInputMode.addEventListener('click', toggleInputMode);
    dom.btnPause.addEventListener('click', togglePause);
    dom.pauseOverlay.addEventListener('click', () => {
      if (state.paused) togglePause();
    });

    // Chains toolbar controls
    dom.btnChainStrong.addEventListener('click', () => ChainsManager.setTool('strong'));
    dom.btnChainWeak.addEventListener('click', () => ChainsManager.setTool('weak'));
    dom.btnChainColorA.addEventListener('click', () => ChainsManager.setTool('colorA'));
    dom.btnChainColorB.addEventListener('click', () => ChainsManager.setTool('colorB'));
    dom.chkChainAutoAlt.addEventListener('change', (e) => ChainsManager.setAutoAlternate(e.target.checked));
    dom.btnChainUndo.addEventListener('click', () => ChainsManager.undoLink());
    dom.btnChainClear.addEventListener('click', () => ChainsManager.clear());
    dom.btnChainClose.addEventListener('click', () => ChainsManager.setActive(false));

    // Hint banner
    dom.btnHintApply.addEventListener('click', applyActiveHint);
    dom.btnHintDismiss.addEventListener('click', clearHint);

    // Editor bar
    dom.btnEditor.addEventListener('click', enterEditorMode);
    dom.btnEditorPlay.addEventListener('click', playEditorPuzzle);
    dom.btnEditorImport.addEventListener('click', () => openImportModal());
    dom.btnEditorClear.addEventListener('click', () => {
      state.editorBoard = new Array(81).fill(0);
      renderAll();
      updateEditorStatus();
    });
    dom.btnEditorCancel.addEventListener('click', exitEditorMode);

    // Top nav modals
    dom.btnNewGame.addEventListener('click', () => openModal('newGame'));
    dom.btnStats.addEventListener('click', () => { renderStatsModal(); openModal('stats'); });
    dom.btnSettings.addEventListener('click', () => openModal('settings'));
    dom.btnHelp.addEventListener('click', () => openModal('help'));

    // Close modals
    dom.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.modalBackdrop) closeAllModals();
    });
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', closeAllModals);
    });

    // New Game difficulty buttons
    document.querySelectorAll('[data-difficulty]').forEach(btn => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.difficulty;
        closeAllModals();
        startNewGame(diff, false);
      });
    });

    // Restart current puzzle button
    $('btn-restart-puzzle').addEventListener('click', () => {
      closeAllModals();
      restartCurrentPuzzle();
    });

    // Export current puzzle from New Game modal
    $('btn-export-puzzle').addEventListener('click', () => {
      closeAllModals();
      openImportModal(true);
    });

    // Import/Export modal actions
    $('btn-import-apply').addEventListener('click', handleImportString);
    $('btn-copy-export').addEventListener('click', () => {
      const txt = $('import-textarea').value.trim();
      if (navigator.clipboard && txt) {
        navigator.clipboard.writeText(txt).then(() => showToast('Puzzle string copied!'));
      }
    });

    // Victory modal button
    $('btn-victory-new').addEventListener('click', () => {
      closeAllModals();
      openModal('newGame');
    });

    // Stats reset
    $('btn-reset-stats').addEventListener('click', () => {
      if (confirm('Reset all statistics across all difficulties?')) {
        StorageManager.resetStats();
        renderStatsModal();
        showToast('Statistics cleared');
      }
    });

    // Settings controls
    bindSettingControl('set-input-mode', 'inputMode', 'select');
    bindSettingControl('set-error-check', 'errorCheck', 'select');
    bindSettingControl('set-highlight-peers', 'highlightPeers', 'checkbox');
    bindSettingControl('set-highlight-same', 'highlightSameDigit', 'checkbox');
    bindSettingControl('set-auto-remove-notes', 'autoRemoveNotes', 'checkbox');
    bindSettingControl('set-show-timer', 'showTimer', 'checkbox');
    bindSettingControl('set-show-remaining', 'showRemaining', 'checkbox');
    bindSettingControl('set-hide-completed', 'hideCompletedDigits', 'checkbox');

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyDown);
  }

  function bindSettingControl(id, key, type) {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      settings[key] = type === 'checkbox' ? el.checked : el.value;
      if (key === 'inputMode') {
        if (settings.inputMode === 'digit-first' && activeDigit === 0) {
          activeDigit = 1;
        }
      }
      StorageManager.saveSettings(settings);
      applySettingsToUI();
      renderAll();
    });
  }

  function applySettingsToUI() {
    $('set-input-mode').value = settings.inputMode;
    $('set-error-check').value = settings.errorCheck;
    $('set-highlight-peers').checked = settings.highlightPeers;
    $('set-highlight-same').checked = settings.highlightSameDigit;
    $('set-auto-remove-notes').checked = settings.autoRemoveNotes;
    $('set-show-timer').checked = settings.showTimer;
    $('set-show-remaining').checked = settings.showRemaining;
    $('set-hide-completed').checked = settings.hideCompletedDigits;

    dom.timerDisplay.classList.toggle('hidden-timer', !settings.showTimer);
    dom.numpad.classList.toggle('hide-remaining', !settings.showRemaining);

    // Update quick Input Mode toggle button
    const isDigitFirst = settings.inputMode === 'digit-first';
    dom.btnInputMode.classList.toggle('active', isDigitFirst);
    dom.btnInputMode.querySelector('.tool-label').textContent = isDigitFirst ? 'Digit 1st' : 'Cell 1st';
    dom.btnInputMode.title = isDigitFirst
      ? 'Input Mode: Digit First (select a number, then tap cells)'
      : 'Input Mode: Cell First (select a cell, then tap a number)';
  }

  // ==================== GAME LIFECYCLE ====================

  function startNewGame(difficulty, silent = false) {
    if (!silent && !state.completed && !state.editorMode && state.elapsed > 10) {
      StorageManager.recordAbandon(state.difficulty);
    }

    exitEditorMode(true);
    clearHint();
    ChainsManager.setActive(false);
    ChainsManager.clear();

    const generated = SudokuEngine.generate(difficulty);
    state = {
      difficulty,
      puzzle: generated.puzzle.slice(),
      board: generated.puzzle.slice(),
      solution: generated.solution.slice(),
      notes: new Array(81).fill(0),
      elapsed: 0,
      mistakes: 0,
      hintsUsed: 0,
      completed: false,
      paused: false,
      editorMode: false,
      editorBoard: new Array(81).fill(0),
    };

    undoStack = [];
    redoStack = [];
    selectedCell = -1;
    if (settings.inputMode === 'digit-first') {
      activeDigit = findFirstIncompleteDigit();
    } else {
      activeDigit = 0;
    }

    StorageManager.recordStart(difficulty);
    persistGame();
    renderAll();

    if (!silent) {
      const cfg = SudokuEngine.DIFFICULTY_CONFIG[difficulty];
      showToast(`New ${cfg ? cfg.label : difficulty} puzzle (${generated.clues} clues)`);
    }
  }

  function restartCurrentPuzzle() {
    if (state.editorMode) return;
    clearHint();
    ChainsManager.clear();
    state.board = state.puzzle.slice();
    state.notes = new Array(81).fill(0);
    state.elapsed = 0;
    state.mistakes = 0;
    state.completed = false;
    state.paused = false;
    undoStack = [];
    redoStack = [];
    persistGame();
    renderAll();
    showToast('Puzzle restarted');
  }

  function restoreGame(saved) {
    state = {
      difficulty: saved.difficulty || 'medium',
      puzzle: saved.puzzle,
      board: saved.board,
      solution: saved.solution || null,
      notes: saved.notes || new Array(81).fill(0),
      elapsed: saved.elapsed || 0,
      mistakes: saved.mistakes || 0,
      hintsUsed: saved.hintsUsed || 0,
      completed: !!saved.completed,
      paused: false,
      editorMode: false,
      editorBoard: new Array(81).fill(0),
    };
    undoStack = [];
    redoStack = [];
    if (saved.chains) {
      ChainsManager.deserialize(saved.chains);
    }
    if (settings.inputMode === 'digit-first') {
      activeDigit = findFirstIncompleteDigit();
    }
    renderAll();
  }

  function persistGame() {
    if (state.editorMode) return;
    StorageManager.saveGame({
      difficulty: state.difficulty,
      puzzle: state.puzzle,
      board: state.board,
      solution: state.solution,
      notes: state.notes,
      elapsed: state.elapsed,
      mistakes: state.mistakes,
      hintsUsed: state.hintsUsed,
      completed: state.completed,
      chains: ChainsManager.serialize(),
    });
  }

  // ==================== TIMER ====================

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (!state.paused && !state.completed && !state.editorMode && !isAnyModalOpen()) {
        state.elapsed += 1;
        dom.timerDisplay.textContent = formatTime(state.elapsed);
        if (state.elapsed % 5 === 0) persistGame();
      }
    }, 1000);
  }

  function togglePause() {
    if (state.completed || state.editorMode) return;
    state.paused = !state.paused;
    dom.pauseOverlay.classList.toggle('visible', state.paused);
    dom.board.classList.toggle('is-paused', state.paused);
    dom.btnPause.setAttribute('aria-pressed', String(state.paused));
    dom.btnPause.innerHTML = state.paused
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>'
      : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
  }

  // ==================== INPUT & MOVES ====================

  function pulseCell(idx) {
    const cellEl = dom.board.children[idx];
    if (!cellEl) return;
    cellEl.classList.remove('action-pulse');
    void cellEl.offsetWidth; // restart animation
    cellEl.classList.add('action-pulse');
  }

  function handleCellClick(idx, opts = {}) {
    selectedCell = idx;

    if (state.editorMode) {
      if (settings.inputMode === 'digit-first' && activeDigit > 0) {
        state.editorBoard[idx] = state.editorBoard[idx] === activeDigit ? 0 : activeDigit;
        updateEditorStatus();
      }
      renderAll();
      return;
    }

    if (settings.inputMode === 'digit-first' && activeDigit > 0) {
      // If clicking a given cell, switch active digit to that given
      if (state.puzzle[idx] !== 0) {
        activeDigit = state.puzzle[idx];
        renderAll();
        return;
      }
      const useNotes = opts.opposite ? !notesMode : notesMode;
      const beforeLen = undoStack.length;
      if (opts.opposite) pulseCell(idx);
      applyDigitToCell(idx, activeDigit, useNotes);
      if (!opts.opposite) {
        recentDigitFirstClicks.push({
          idx,
          time: Date.now(),
          pushedUndo: undoStack.length > beforeLen,
        });
        if (recentDigitFirstClicks.length > 4) recentDigitFirstClicks.shift();
      } else {
        recentDigitFirstClicks = [];
      }
      return;
    }

    // Cell-first mode: if cell has a digit, highlight that digit too
    if (state.board[idx] !== 0) {
      activeDigit = state.board[idx];
    } else {
      activeDigit = 0;
    }
    renderAll();
  }

  function handleDigitPress(digit, forceNotes = false) {
    if (state.paused) return;

    if (state.editorMode) {
      if (settings.inputMode === 'digit-first') {
        activeDigit = digit;
      } else if (selectedCell !== -1) {
        state.editorBoard[selectedCell] = state.editorBoard[selectedCell] === digit ? 0 : digit;
        updateEditorStatus();
      }
      renderAll();
      return;
    }

    if (settings.inputMode === 'digit-first') {
      activeDigit = digit;
      renderAll();
      return;
    }

    // Cell-first mode
    if (selectedCell === -1) {
      activeDigit = activeDigit === digit ? 0 : digit;
      renderAll();
      return;
    }
    applyDigitToCell(selectedCell, digit, forceNotes || notesMode);
  }

  function applyDigitToCell(idx, digit, isNote) {
    if (state.completed || state.puzzle[idx] !== 0) return;

    clearHint();

    if (isNote) {
      // Cannot add notes to a filled cell
      if (state.board[idx] !== 0) return;
      const bit = 1 << (digit - 1);
      const prevNotes = state.notes[idx];
      const nextNotes = prevNotes ^ bit;
      pushUndo({ type: 'note', idx, prevNotes, nextNotes });
      state.notes[idx] = nextNotes;
      if (!(nextNotes & bit)) {
        ChainsManager.pruneCell(idx, digit);
      }
      persistGame();
      renderAll();
      return;
    }

    // Placing a digit
    const prevVal = state.board[idx];
    const nextVal = prevVal === digit ? 0 : digit;
    const prevNotes = state.notes[idx];
    const clearedPeerNotes = [];

    if (nextVal !== 0 && settings.autoRemoveNotes) {
      const bit = 1 << (nextVal - 1);
      for (const peer of SudokuEngine.PEERS[idx]) {
        if (state.notes[peer] & bit) {
          clearedPeerNotes.push({ idx: peer, prevNotes: state.notes[peer] });
          state.notes[peer] &= ~bit;
          ChainsManager.pruneCell(peer, nextVal);
        }
      }
    }

    const addedMistake = !!(nextVal !== 0 && state.solution && nextVal !== state.solution[idx]);

    pushUndo({
      type: 'value',
      idx,
      prevVal,
      nextVal,
      prevNotes,
      nextNotes: nextVal !== 0 ? 0 : prevNotes,
      clearedPeerNotes,
      addedMistake,
    });

    state.board[idx] = nextVal;
    if (nextVal !== 0) {
      state.notes[idx] = 0;
      ChainsManager.pruneCell(idx);
      activeDigit = nextVal;

      if (addedMistake) {
        state.mistakes += 1;
      }
    }

    persistGame();
    renderAll();
    checkVictory();
  }

  function handleErase() {
    if (state.paused || state.completed) return;

    if (state.editorMode) {
      if (selectedCell !== -1 && state.editorBoard[selectedCell] !== 0) {
        state.editorBoard[selectedCell] = 0;
        updateEditorStatus();
        renderAll();
      }
      return;
    }

    if (selectedCell === -1 || state.puzzle[selectedCell] !== 0) return;

    const prevVal = state.board[selectedCell];
    const prevNotes = state.notes[selectedCell];
    if (prevVal === 0 && prevNotes === 0) return;

    clearHint();
    pushUndo({
      type: 'value',
      idx: selectedCell,
      prevVal,
      nextVal: 0,
      prevNotes,
      nextNotes: 0,
      clearedPeerNotes: [],
    });

    state.board[selectedCell] = 0;
    state.notes[selectedCell] = 0;
    ChainsManager.pruneCell(selectedCell);

    persistGame();
    renderAll();
  }

  function handleAutoFillNotes() {
    if (state.paused || state.completed || state.editorMode) return;

    const prevAllNotes = state.notes.slice();
    const nextAllNotes = state.notes.slice();
    let changed = false;

    for (let i = 0; i < 81; i++) {
      if (state.board[i] === 0) {
        const cands = SudokuEngine.getCandidates(state.board, i);
        let mask = 0;
        for (const d of cands) mask |= 1 << (d - 1);
        if (nextAllNotes[i] !== mask) {
          nextAllNotes[i] = mask;
          changed = true;
        }
      } else if (nextAllNotes[i] !== 0) {
        nextAllNotes[i] = 0;
        changed = true;
      }
    }

    if (!changed) {
      showToast('Candidates are already up to date');
      return;
    }

    pushUndo({ type: 'bulk-notes', prevAllNotes, nextAllNotes });
    state.notes = nextAllNotes;
    persistGame();
    renderAll();
    showToast('All valid candidates filled');
  }

  // ==================== UNDO / REDO ====================

  function pushUndo(action) {
    undoStack.push(action);
    redoStack = [];
    if (undoStack.length > 500) undoStack.shift();
  }

  function revertLastUndo() {
    if (undoStack.length === 0) return;
    const action = undoStack.pop();
    if (action.type === 'note') {
      state.notes[action.idx] = action.prevNotes;
    } else if (action.type === 'value') {
      state.board[action.idx] = action.prevVal;
      state.notes[action.idx] = action.prevNotes;
      for (const item of action.clearedPeerNotes) {
        state.notes[item.idx] = item.prevNotes;
      }
      if (action.addedMistake && state.mistakes > 0) {
        state.mistakes -= 1;
      }
    } else if (action.type === 'bulk-notes') {
      state.notes = action.prevAllNotes.slice();
    }
  }

  function handleUndo() {
    if (state.paused || state.editorMode || undoStack.length === 0) return;
    clearHint();
    const action = undoStack.pop();
    redoStack.push(action);

    if (action.type === 'note') {
      state.notes[action.idx] = action.prevNotes;
      selectedCell = action.idx;
    } else if (action.type === 'value') {
      state.board[action.idx] = action.prevVal;
      state.notes[action.idx] = action.prevNotes;
      for (const item of action.clearedPeerNotes) {
        state.notes[item.idx] = item.prevNotes;
      }
      selectedCell = action.idx;
    } else if (action.type === 'bulk-notes') {
      state.notes = action.prevAllNotes.slice();
    }

    persistGame();
    renderAll();
  }

  function handleRedo() {
    if (state.paused || state.editorMode || redoStack.length === 0) return;
    clearHint();
    const action = redoStack.pop();
    undoStack.push(action);

    if (action.type === 'note') {
      state.notes[action.idx] = action.nextNotes;
      selectedCell = action.idx;
    } else if (action.type === 'value') {
      state.board[action.idx] = action.nextVal;
      state.notes[action.idx] = action.nextNotes;
      const bit = action.nextVal > 0 ? (1 << (action.nextVal - 1)) : 0;
      for (const item of action.clearedPeerNotes) {
        state.notes[item.idx] &= ~bit;
      }
      selectedCell = action.idx;
    } else if (action.type === 'bulk-notes') {
      state.notes = action.nextAllNotes.slice();
    }

    persistGame();
    renderAll();
  }

  // ==================== SMART HINTS ====================

  function handleSmartHint() {
    if (state.paused || state.completed || state.editorMode) return;
    const hint = SudokuEngine.getSmartHint(state.board, state.solution);
    if (!hint) {
      showToast('No hint available');
      return;
    }
    activeHint = hint;
    state.hintsUsed += 1;
    if (hint.cell >= 0) selectedCell = hint.cell;

    dom.hintTitle.textContent = hint.title;
    dom.hintMessage.textContent = hint.message;
    dom.btnHintApply.style.display = hint.type === 'place' ? 'inline-flex' : 'none';
    dom.hintBanner.classList.add('visible');

    persistGame();
    renderAll();
  }

  function applyActiveHint() {
    if (!activeHint || activeHint.type !== 'place' || activeHint.cell < 0) return;
    const { cell, digit } = activeHint;
    clearHint();
    selectedCell = cell;
    applyDigitToCell(cell, digit, false);
  }

  function clearHint() {
    activeHint = null;
    dom.hintBanner.classList.remove('visible');
  }

  // ==================== MODES (NOTES, CHAINS, INPUT MODE) ====================

  function toggleNotesMode() {
    notesMode = !notesMode;
    dom.btnNotes.classList.toggle('active', notesMode);
    dom.btnNotes.setAttribute('aria-pressed', String(notesMode));
    dom.numpad.classList.toggle('notes-active', notesMode);
  }

  function toggleChainsMode() {
    if (state.editorMode || state.paused) return;
    const next = !ChainsManager.isActive();
    // If enabling Chains and board has no notes at all, auto-fill candidates so chains have nodes to click
    if (next && state.notes.every(n => n === 0)) {
      handleAutoFillNotes();
    }
    ChainsManager.setActive(next);
  }

  function updateChainsToolbar() {
    const active = ChainsManager.isActive();
    dom.btnChains.classList.toggle('active', active);
    dom.chainsBar.classList.toggle('visible', active);
    dom.board.classList.toggle('chains-mode', active);

    const tool = ChainsManager.getTool();
    dom.btnChainStrong.classList.toggle('active', tool === 'strong');
    dom.btnChainWeak.classList.toggle('active', tool === 'weak');
    dom.btnChainColorA.classList.toggle('active', tool === 'colorA');
    dom.btnChainColorB.classList.toggle('active', tool === 'colorB');
    dom.chkChainAutoAlt.checked = ChainsManager.isAutoAlternate();
  }

  function toggleInputMode() {
    settings.inputMode = settings.inputMode === 'cell-first' ? 'digit-first' : 'cell-first';
    if (settings.inputMode === 'digit-first' && activeDigit === 0) {
      activeDigit = findFirstIncompleteDigit();
    }
    StorageManager.saveSettings(settings);
    applySettingsToUI();
    renderAll();
    showToast(settings.inputMode === 'digit-first' ? 'Digit-First Mode' : 'Cell-First Mode');
  }

  // ==================== CUSTOM PUZZLE EDITOR ====================

  function enterEditorMode() {
    closeAllModals();
    clearHint();
    ChainsManager.setActive(false);
    state.editorMode = true;
    state.editorBoard = new Array(81).fill(0);
    selectedCell = 0;
    dom.editorBar.classList.add('visible');
    dom.difficultyLabel.textContent = 'Editor';
    updateEditorStatus();
    renderAll();
  }

  function exitEditorMode(silent = false) {
    if (!state.editorMode) return;
    state.editorMode = false;
    dom.editorBar.classList.remove('visible');
    if (!silent) renderAll();
  }

  function updateEditorStatus() {
    const clues = state.editorBoard.filter(v => v !== 0).length;
    if (clues < 17) {
      dom.editorStatus.textContent = `${clues} clues (minimum 17 for unique solution)`;
      dom.editorStatus.className = 'editor-status';
      dom.btnEditorPlay.disabled = clues === 0;
      return;
    }
    const res = SudokuEngine.solve(state.editorBoard, { maxSolutions: 2 });
    if (res.count === 0) {
      dom.editorStatus.textContent = `${clues} clues — No valid solution`;
      dom.editorStatus.className = 'editor-status status-err';
      dom.btnEditorPlay.disabled = true;
    } else if (res.count === 1) {
      dom.editorStatus.textContent = `${clues} clues — Valid unique puzzle ✓`;
      dom.editorStatus.className = 'editor-status status-ok';
      dom.btnEditorPlay.disabled = false;
    } else {
      dom.editorStatus.textContent = `${clues} clues — Multiple solutions`;
      dom.editorStatus.className = 'editor-status status-warn';
      dom.btnEditorPlay.disabled = false;
    }
  }

  function playEditorPuzzle() {
    const res = SudokuEngine.solve(state.editorBoard, { maxSolutions: 2 });
    if (res.count === 0) {
      showToast('Puzzle has no valid solution');
      return;
    }
    const customPuzzle = state.editorBoard.slice();
    state = {
      difficulty: 'custom',
      puzzle: customPuzzle,
      board: customPuzzle.slice(),
      solution: res.solution.slice(),
      notes: new Array(81).fill(0),
      elapsed: 0,
      mistakes: 0,
      hintsUsed: 0,
      completed: false,
      paused: false,
      editorMode: false,
      editorBoard: new Array(81).fill(0),
    };
    dom.editorBar.classList.remove('visible');
    undoStack = [];
    redoStack = [];
    ChainsManager.clear();
    StorageManager.recordStart('custom');
    persistGame();
    renderAll();
    showToast(res.count === 1 ? 'Custom puzzle started!' : 'Started (note: puzzle has multiple solutions)');
  }

  function openImportModal(isExport = false) {
    const textarea = $('import-textarea');
    const title = $('import-modal-title');
    if (isExport) {
      title.textContent = 'Export / Import Puzzle String';
      textarea.value = SudokuEngine.toString(state.puzzle);
    } else {
      title.textContent = 'Import 81-Character Puzzle';
      textarea.value = '';
    }
    openModal('importExport');
    setTimeout(() => textarea.focus(), 50);
  }

  function handleImportString() {
    const raw = $('import-textarea').value.trim();
    const parsed = SudokuEngine.parseString(raw);
    if (!parsed) {
      showToast('Enter exactly 81 digits (1–9, 0 or . for blanks)');
      return;
    }
    closeAllModals();
    if (!state.editorMode) enterEditorMode();
    state.editorBoard = parsed;
    updateEditorStatus();
    renderAll();
    showToast('Puzzle loaded into Editor');
  }

  // ==================== VICTORY & STATS ====================

  function checkVictory() {
    if (state.completed) return;
    if (state.board.includes(0)) return;

    // Verify all rows, cols, boxes are valid
    const check = SudokuEngine.solve(state.board, { maxSolutions: 1 });
    if (check.count !== 1) return;

    state.completed = true;
    ChainsManager.setActive(false);
    const stats = StorageManager.recordWin(state.difficulty, state.elapsed);
    const diffStats = stats[state.difficulty] || stats.custom;
    persistGame();

    $('victory-difficulty').textContent = getDifficultyLabel(state.difficulty);
    $('victory-time').textContent = formatTime(state.elapsed);
    $('victory-mistakes').textContent = String(state.mistakes);
    $('victory-streak').textContent = String(diffStats.currentStreak);
    $('victory-best').textContent = diffStats.bestTime !== null ? formatTime(diffStats.bestTime) : '--:--';

    openModal('victory');
  }

  function renderStatsModal() {
    const stats = StorageManager.loadStats();
    const tbody = $('stats-tbody');
    tbody.innerHTML = '';

    for (const d of StorageManager.DIFFICULTIES) {
      const s = stats[d];
      const winRate = s.started > 0 ? Math.round((s.won / s.started) * 100) + '%' : '—';
      const avgTime = s.won > 0 ? formatTime(Math.round(s.totalTime / s.won)) : '—';
      const bestTime = s.bestTime !== null ? formatTime(s.bestTime) : '—';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="diff-pill diff-${d}">${getDifficultyLabel(d)}</span></td>
        <td>${s.won} / ${s.started}</td>
        <td>${winRate}</td>
        <td class="mono">${bestTime}</td>
        <td class="mono">${avgTime}</td>
        <td>${s.bestStreak}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  // ==================== RENDERING ====================

  function getDifficultyLabel(diff) {
    if (diff === 'custom') return 'Custom';
    return SudokuEngine.DIFFICULTY_CONFIG[diff]?.label || diff;
  }

  function findFirstIncompleteDigit() {
    const counts = countDigits(state.board);
    for (let d = 1; d <= 9; d++) {
      if (counts[d] < 9) return d;
    }
    return 0;
  }

  function countDigits(board) {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) {
      if (board[i] > 0) counts[board[i]]++;
    }
    return counts;
  }

  function findConflicts(board) {
    const conflicts = new Set();
    for (const unit of SudokuEngine.UNITS) {
      const seen = new Map();
      for (const idx of unit) {
        const v = board[idx];
        if (v === 0) continue;
        if (seen.has(v)) {
          conflicts.add(idx);
          conflicts.add(seen.get(v));
        } else {
          seen.set(v, idx);
        }
      }
    }
    return conflicts;
  }

  function renderAll() {
    const activeBoard = state.editorMode ? state.editorBoard : state.board;
    const conflicts = settings.errorCheck !== 'off' ? findConflicts(activeBoard) : new Set();

    // Determine which digit should be highlighted across board & notes
    let highlightDigit = 0;
    if (settings.highlightSameDigit) {
      if (settings.inputMode === 'digit-first' && activeDigit > 0) {
        highlightDigit = activeDigit;
      } else if (selectedCell !== -1 && activeBoard[selectedCell] !== 0) {
        highlightDigit = activeBoard[selectedCell];
      } else if (activeDigit > 0) {
        highlightDigit = activeDigit;
      }
    }

    const peerSet = (selectedCell !== -1 && settings.highlightPeers && !ChainsManager.isActive())
      ? new Set(SudokuEngine.PEERS[selectedCell])
      : null;

    const hintRelated = activeHint ? new Set(activeHint.relatedCells || []) : null;

    const cells = dom.board.children;
    for (let i = 0; i < 81; i++) {
      const cellEl = cells[i];
      const val = activeBoard[i];
      const isGiven = !state.editorMode && state.puzzle[i] !== 0;

      // Classes
      cellEl.classList.toggle('given', isGiven);
      cellEl.classList.toggle('user-val', !isGiven && val !== 0);
      cellEl.classList.toggle('selected', i === selectedCell && !ChainsManager.isActive());
      cellEl.classList.toggle('peer', !!(peerSet && peerSet.has(i)));
      cellEl.classList.toggle('same-digit', val !== 0 && val === highlightDigit && i !== selectedCell);

      let isError = false;
      if (!state.editorMode && val !== 0 && !isGiven) {
        if (settings.errorCheck === 'conflicts' && conflicts.has(i)) isError = true;
        if (settings.errorCheck === 'solution' && (conflicts.has(i) || (state.solution && val !== state.solution[i]))) isError = true;
      } else if (state.editorMode && conflicts.has(i)) {
        isError = true;
      }
      // Also highlight given cell if it's part of a conflict
      const isConflictPeer = !isError && conflicts.has(i);
      cellEl.classList.toggle('error', isError);
      cellEl.classList.toggle('conflict-peer', isConflictPeer);

      // Hint highlights
      cellEl.classList.toggle('hint-target', !!(activeHint && activeHint.cell === i));
      cellEl.classList.toggle('hint-related', !!(hintRelated && hintRelated.has(i) && activeHint.cell !== i));

      // Value text
      const valEl = cellEl.firstElementChild;
      valEl.textContent = val !== 0 ? String(val) : '';

      // Notes
      const notesGrid = cellEl.lastElementChild;
      const mask = (!state.editorMode && val === 0) ? state.notes[i] : 0;
      const noteSpans = notesGrid.children;
      for (let d = 1; d <= 9; d++) {
        const span = noteSpans[d - 1];
        const hasNote = !!(mask & (1 << (d - 1)));
        span.textContent = hasNote ? String(d) : '';
        span.classList.toggle('note-highlight', hasNote && d === highlightDigit);
      }
    }

    // Header badges
    if (!state.editorMode) {
      dom.difficultyLabel.textContent = getDifficultyLabel(state.difficulty);
    }
    dom.timerDisplay.textContent = formatTime(state.elapsed);
    dom.mistakesDisplay.textContent = `Mistakes: ${state.mistakes}`;

    // Undo / Redo states
    dom.btnUndo.disabled = state.editorMode || undoStack.length === 0;
    dom.btnRedo.disabled = state.editorMode || redoStack.length === 0;

    // Numpad remaining counts & active state
    const counts = countDigits(activeBoard);
    const numBtns = dom.numpad.children;
    for (let d = 1; d <= 9; d++) {
      const btn = numBtns[d - 1];
      const remaining = Math.max(0, 9 - counts[d]);
      const remEl = btn.querySelector('.num-remaining');
      remEl.textContent = String(remaining);

      const completed = !state.editorMode && remaining === 0;
      btn.classList.toggle('completed', completed && settings.hideCompletedDigits);
      btn.classList.toggle('active-digit', d === activeDigit && (settings.inputMode === 'digit-first' || activeDigit > 0));
    }

    // Re-render chains SVG overlay
    ChainsManager.render();
  }

  // ==================== KEYBOARD ====================

  function handleKeyDown(e) {
    if (isAnyModalOpen()) {
      if (e.key === 'Escape') closeAllModals();
      return;
    }

    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
      return;
    }

    const key = e.key;

    if (key === 'Escape') {
      if (ChainsManager.isActive()) {
        ChainsManager.cancelPending();
      } else {
        clearHint();
        selectedCell = -1;
        renderAll();
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (key === ' ') {
      e.preventDefault();
      togglePause();
      return;
    }

    if (state.paused) return;

    // Arrow / WASD navigation
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      e.preventDefault();
      if (selectedCell === -1) {
        selectedCell = 0;
      } else {
        let r = SudokuEngine.cellRow(selectedCell);
        let c = SudokuEngine.cellCol(selectedCell);
        if (key === 'ArrowUp') r = (r + 8) % 9;
        if (key === 'ArrowDown') r = (r + 1) % 9;
        if (key === 'ArrowLeft') c = (c + 8) % 9;
        if (key === 'ArrowRight') c = (c + 1) % 9;
        selectedCell = r * 9 + c;
      }
      renderAll();
      return;
    }

    // Digits 1-9 (Shift+Digit toggles note even in normal mode)
    if (key >= '1' && key <= '9') {
      e.preventDefault();
      handleDigitPress(Number(key), e.shiftKey);
      return;
    }
    // Handle shifted number keys on US keyboards (!@#$%^&*() -> 1..9)
    const shiftedMap = { '!': 1, '@': 2, '#': 3, '$': 4, '%': 5, '^': 6, '&': 7, '*': 8, '(': 9 };
    if (shiftedMap[key]) {
      e.preventDefault();
      handleDigitPress(shiftedMap[key], true);
      return;
    }

    if (key === 'Backspace' || key === 'Delete' || key === '0') {
      e.preventDefault();
      handleErase();
      return;
    }

    const lower = key.toLowerCase();
    if (lower === 'n') { toggleNotesMode(); return; }
    if (lower === 'c') { toggleChainsMode(); return; }
    if (lower === 'h') { handleSmartHint(); return; }
    if (lower === 'u') { handleUndo(); return; }
    if (lower === 'm') { toggleInputMode(); return; }
  }

  // ==================== MODALS & TOAST ====================

  function openModal(name) {
    closeAllModals();
    if (dom.modals[name]) {
      dom.modalBackdrop.classList.add('visible');
      dom.modals[name].classList.add('visible');
    }
  }

  function closeAllModals() {
    dom.modalBackdrop.classList.remove('visible');
    Object.values(dom.modals).forEach(m => m && m.classList.remove('visible'));
  }

  function isAnyModalOpen() {
    return dom.modalBackdrop.classList.contains('visible');
  }

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('visible');
    }, 2400);
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    startNewGame,
    getState: () => state,
  };
})();
