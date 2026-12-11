/**
 * Study Session Generator
 * Pure logic module — NO UI or Database imports.
 *
 * Assembles a balanced, deduplicated session of words based on:
 * - 50% due review words
 * - 25% new words
 * - 25% hard words
 * Adapting dynamically when any pool is underfilled.
 */

/**
 * Generates an array of words for a study session.
 *
 * @param {Object} params
 * @param {Array} [params.dueWords=[]] - Words due for review (scheduled next_review_at <= now)
 * @param {Array} [params.newWords=[]] - Words the user has not studied yet
 * @param {Array} [params.hardWords=[]] - Words with high failure rate or low ease factor
 * @param {number} [params.sessionSize=10] - Desired number of words in session
 * @returns {Array} Ordered, deduplicated array of word items
 */
export function generateSession({
  dueWords = [],
  newWords = [],
  hardWords = [],
  sessionSize = 10,
}) {
  const safeSessionSize = Math.max(1, sessionSize);
  const selected = [];
  const seenIds = new Set();

  function addItem(item) {
    if (!item) return false;
    const key = item.id || (item.headword && `${item.headword}-${item.part_of_speech}`);
    if (!key || seenIds.has(key)) return false;
    seenIds.add(key);
    selected.push(item);
    return true;
  }

  // 1. Calculate target allocations (50% due, 25% new, 25% hard)
  const targetDue = Math.round(safeSessionSize * 0.5);
  const targetNew = Math.round(safeSessionSize * 0.25);
  const targetHard = Math.max(0, safeSessionSize - targetDue - targetNew);

  // 2. Select from Due words
  let dueCount = 0;
  for (const word of dueWords) {
    if (dueCount >= targetDue || selected.length >= safeSessionSize) break;
    if (addItem(word)) {
      dueCount += 1;
    }
  }

  // 3. Select from New words
  let newCount = 0;
  for (const word of newWords) {
    if (newCount >= targetNew || selected.length >= safeSessionSize) break;
    if (addItem(word)) {
      newCount += 1;
    }
  }

  // 4. Select from Hard words
  let hardCount = 0;
  for (const word of hardWords) {
    if (hardCount >= targetHard || selected.length >= safeSessionSize) break;
    if (addItem(word)) {
      hardCount += 1;
    }
  }

  // 5. Backfill if some pools were empty/undersized
  // Priority: remaining due -> remaining hard -> remaining new
  const backfillPools = [dueWords, hardWords, newWords];
  for (const pool of backfillPools) {
    if (selected.length >= safeSessionSize) break;
    for (const word of pool) {
      if (selected.length >= safeSessionSize) break;
      addItem(word);
    }
  }

  return selected;
}

/**
 * Generates a prioritized Smart Review session containing ONLY due and difficult
 * words (never unstudied new words).
 *
 * Ordering:
 * 1. Due words — most overdue first (earliest next_review_at), tie-broken by lowest ease_factor.
 * 2. Hard words — lowest ease_factor first, then highest failure delta, then earliest next_review_at.
 *
 * Each returned item is annotated with `reviewReason`:
 * - `{ type: 'overdue', overdueDays: number }` (overdue by >= 1 day)
 * - `{ type: 'due', overdueDays: 0 }` (due today)
 * - `{ type: 'hard' }` (not yet due, but difficult)
 *
 * @param {Object} params
 * @param {Array} [params.dueWords=[]]
 * @param {Array} [params.hardWords=[]]
 * @param {number} [params.sessionSize=15]
 * @param {Date} [params.now=new Date()]
 * @returns {Array}
 */
export function generateSmartReviewSession({
  dueWords = [],
  hardWords = [],
  sessionSize = 15,
  now = new Date(),
}) {
  const safeSessionSize = Math.max(1, sessionSize);
  const nowMs = now.getTime();
  const DAY_MS = 1000 * 60 * 60 * 24;

  const getNextReviewMs = (w) => {
    const raw = w?.progress?.next_review_at;
    const ms = raw ? new Date(raw).getTime() : Number.MAX_SAFE_INTEGER;
    return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
  };

  const getEaseFactor = (w) => {
    const val = Number(w?.progress?.ease_factor);
    return Number.isFinite(val) && val > 0 ? val : 2.5;
  };

  const getFailDelta = (w) => {
    const incorrect = Number(w?.progress?.incorrect_count || 0);
    const correct = Number(w?.progress?.correct_count || 0);
    return incorrect - correct;
  };

  const sortedDue = [...dueWords].sort((a, b) => {
    const dueDiff = getNextReviewMs(a) - getNextReviewMs(b);
    if (dueDiff !== 0) return dueDiff;
    const easeDiff = getEaseFactor(a) - getEaseFactor(b);
    if (easeDiff !== 0) return easeDiff;
    return getFailDelta(b) - getFailDelta(a);
  });

  const sortedHard = [...hardWords].sort((a, b) => {
    const easeDiff = getEaseFactor(a) - getEaseFactor(b);
    if (easeDiff !== 0) return easeDiff;
    const failDiff = getFailDelta(b) - getFailDelta(a);
    if (failDiff !== 0) return failDiff;
    return getNextReviewMs(a) - getNextReviewMs(b);
  });

  const selected = [];
  const seenIds = new Set();

  const addItem = (item, reviewReason) => {
    if (!item || selected.length >= safeSessionSize) return false;
    const key = item.id || (item.headword && `${item.headword}-${item.part_of_speech}`);
    if (!key || seenIds.has(key)) return false;
    seenIds.add(key);
    selected.push({ ...item, reviewReason });
    return true;
  };

  for (const word of sortedDue) {
    if (selected.length >= safeSessionSize) break;
    const dueMs = getNextReviewMs(word);
    const overdueDays =
      dueMs < nowMs ? Math.floor((nowMs - dueMs) / DAY_MS) : 0;
    addItem(
      word,
      overdueDays >= 1
        ? { type: 'overdue', overdueDays }
        : { type: 'due', overdueDays: 0 }
    );
  }

  for (const word of sortedHard) {
    if (selected.length >= safeSessionSize) break;
    addItem(word, { type: 'hard' });
  }

  return selected;
}

/**
 * Shuffles an array randomly (Fisher-Yates)
 */
export function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

