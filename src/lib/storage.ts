import { previousDateKey } from './daily';

export const STORAGE_KEY = 'geo-daily:v1';
export const HISTORY_LIMIT = 30;

export interface HistoryEntry {
  date: string;
  score: number;
  correct: number;
}

export interface GeoDailyState {
  lastDate: string | null;
  streak: number;
  history: HistoryEntry[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultState(): GeoDailyState {
  return { lastDate: null, streak: 0, history: [] };
}

function isValidHistoryEntry(value: unknown): value is HistoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(v.date) &&
    typeof v.score === 'number' &&
    Number.isFinite(v.score) &&
    typeof v.correct === 'number' &&
    Number.isFinite(v.correct)
  );
}

/** 清洗任意输入，损坏或缺失字段时安全回落，保证不抛异常 */
export function sanitizeState(raw: unknown): GeoDailyState {
  if (typeof raw !== 'object' || raw === null) return defaultState();
  const obj = raw as Record<string, unknown>;
  const lastDate =
    typeof obj.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastDate)
      ? obj.lastDate
      : null;
  const streak =
    typeof obj.streak === 'number' && Number.isFinite(obj.streak) && obj.streak >= 0
      ? Math.floor(obj.streak)
      : 0;
  const history = Array.isArray(obj.history)
    ? obj.history.filter(isValidHistoryEntry).slice(-HISTORY_LIMIT)
    : [];
  return { lastDate, streak, history };
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    // 某些隐私模式/沙箱下访问 localStorage 会直接抛异常
    return null;
  }
}

/** 读取本地进度；storage 不可用或 JSON 损坏时返回默认状态 */
export function loadState(storage?: StorageLike | null): GeoDailyState {
  const store = resolveStorage(storage);
  if (!store) return defaultState();
  try {
    const text = store.getItem(STORAGE_KEY);
    if (!text) return defaultState();
    return sanitizeState(JSON.parse(text));
  } catch {
    return defaultState();
  }
}

/** 写入本地进度；失败（配额满、隐私模式等）返回 false，不抛异常 */
export function saveState(state: GeoDailyState, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * 完成一次今日挑战后的纯状态转移：
 * - lastDate 为昨天：streak + 1
 * - lastDate 为今天：不重复计数，原样返回
 * - 其他情况（首次/断签）：streak = 1
 * - history 追加当日记录，最多保留最近 HISTORY_LIMIT 条
 */
export function applyCompletion(
  state: GeoDailyState,
  dateKey: string,
  score: number,
  correct: number,
): GeoDailyState {
  if (state.lastDate === dateKey) {
    // 今日已完成：不重复计数；若历史记录因脏数据缺失当日条目，仅补齐记录
    if (getTodayRecord(state, dateKey)) return state;
    return {
      ...state,
      history: [...state.history, { date: dateKey, score, correct }].slice(-HISTORY_LIMIT),
    };
  }
  const yesterday = previousDateKey(dateKey);
  const streak = state.lastDate === yesterday ? state.streak + 1 : 1;
  const history = [...state.history, { date: dateKey, score, correct }].slice(-HISTORY_LIMIT);
  return { lastDate: dateKey, streak, history };
}

export function getTodayRecord(state: GeoDailyState, dateKey: string): HistoryEntry | undefined {
  for (let i = state.history.length - 1; i >= 0; i--) {
    if (state.history[i].date === dateKey) return state.history[i];
  }
  return undefined;
}

export function isCompletedToday(state: GeoDailyState, dateKey: string): boolean {
  return state.lastDate === dateKey && getTodayRecord(state, dateKey) !== undefined;
}
