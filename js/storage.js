/**
 * StorageManager: Persists game state, user settings, and per-difficulty statistics
 * in browser localStorage.
 */

const StorageManager = (() => {
  const KEYS = {
    SETTINGS: 'darksudoku_settings_v1',
    GAME: 'darksudoku_game_v1',
    STATS: 'darksudoku_stats_v1',
  };

  const DEFAULT_SETTINGS = {
    inputMode: 'cell-first',      // 'cell-first' | 'digit-first'
    highlightPeers: true,         // Highlight row, column, and 3x3 box of selected cell
    highlightSameDigit: true,     // Highlight all cells & notes matching selected digit
    autoRemoveNotes: true,        // Automatically clear peer notes when placing a digit
    errorCheck: 'solution',       // 'off' | 'conflicts' | 'solution'
    showTimer: true,              // Display elapsed game timer
    showRemaining: true,          // Show remaining count badge on keypad digits
    hideCompletedDigits: true,    // Dim/disable completed digits (all 9 placed)
    confirmReset: true,
  };

  const DIFFICULTIES = ['flash', 'easy', 'medium', 'hard', 'evil', 'custom'];

  function createEmptyStats() {
    const stats = {};
    for (const d of DIFFICULTIES) {
      stats[d] = {
        started: 0,
        won: 0,
        bestTime: null,
        totalTime: 0,
        currentStreak: 0,
        bestStreak: 0,
      };
    }
    return stats;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(KEYS.SETTINGS);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      // One-time upgrade: previous default was 'conflicts', which left non-conflicting mistakes unhighlighted
      if (!parsed._v2ErrorDefault) {
        parsed.errorCheck = 'solution';
        parsed._v2ErrorDefault = true;
        saveSettings({ ...DEFAULT_SETTINGS, ...parsed });
      }
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
    } catch { /* ignore quota errors */ }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(KEYS.GAME);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveGame(gameState) {
    try {
      localStorage.setItem(KEYS.GAME, JSON.stringify(gameState));
    } catch { /* ignore quota errors */ }
  }

  function clearGame() {
    try {
      localStorage.removeItem(KEYS.GAME);
    } catch { /* ignore */ }
  }

  function loadStats() {
    const base = createEmptyStats();
    try {
      const raw = localStorage.getItem(KEYS.STATS);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      for (const d of DIFFICULTIES) {
        if (parsed[d]) {
          base[d] = { ...base[d], ...parsed[d] };
        }
      }
      return base;
    } catch {
      return base;
    }
  }

  function saveStats(stats) {
    try {
      localStorage.setItem(KEYS.STATS, JSON.stringify(stats));
    } catch { /* ignore */ }
  }

  function recordStart(difficulty) {
    const stats = loadStats();
    const key = stats[difficulty] ? difficulty : 'custom';
    stats[key].started += 1;
    saveStats(stats);
    return stats;
  }

  function recordWin(difficulty, elapsedSeconds) {
    const stats = loadStats();
    const key = stats[difficulty] ? difficulty : 'custom';
    const entry = stats[key];
    entry.won += 1;
    entry.totalTime += elapsedSeconds;
    if (entry.bestTime === null || elapsedSeconds < entry.bestTime) {
      entry.bestTime = elapsedSeconds;
    }
    entry.currentStreak += 1;
    if (entry.currentStreak > entry.bestStreak) {
      entry.bestStreak = entry.currentStreak;
    }
    saveStats(stats);
    return stats;
  }

  function recordAbandon(difficulty) {
    const stats = loadStats();
    const key = stats[difficulty] ? difficulty : 'custom';
    stats[key].currentStreak = 0;
    saveStats(stats);
    return stats;
  }

  function resetStats() {
    const empty = createEmptyStats();
    saveStats(empty);
    return empty;
  }

  return {
    DEFAULT_SETTINGS,
    DIFFICULTIES,
    loadSettings,
    saveSettings,
    loadGame,
    saveGame,
    clearGame,
    loadStats,
    recordStart,
    recordWin,
    recordAbandon,
    resetStats,
  };
})();
