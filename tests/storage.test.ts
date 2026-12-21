import { describe, expect, it } from 'vitest';
import {
  applyCompletion,
  defaultState,
  getTodayRecord,
  HISTORY_LIMIT,
  isCompletedToday,
  loadState,
  sanitizeState,
  saveState,
  STORAGE_KEY,
  type GeoDailyState,
  type StorageLike,
} from '../src/lib/storage';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
  };
}

const throwingStorage: StorageLike = {
  getItem() {
    throw new Error('storage unavailable');
  },
  setItem() {
    throw new Error('quota exceeded');
  },
};

describe('localStorage 打卡与连续天数', () => {
  it('首日完成：streak = 1，写入 lastDate 与 history', () => {
    const next = applyCompletion(defaultState(), '2026-12-21', 620, 4);
    expect(next.lastDate).toBe('2026-12-21');
    expect(next.streak).toBe(1);
    expect(next.history).toEqual([{ date: '2026-12-21', score: 620, correct: 4 }]);
    expect(isCompletedToday(next, '2026-12-21')).toBe(true);
    expect(getTodayRecord(next, '2026-12-21')).toEqual({
      date: '2026-12-21',
      score: 620,
      correct: 4,
    });
  });

  it('连续第二天完成：streak + 1', () => {
    const day1 = applyCompletion(defaultState(), '2026-12-20', 500, 3);
    const day2 = applyCompletion(day1, '2026-12-21', 620, 4);
    expect(day2.streak).toBe(2);
    expect(day2.lastDate).toBe('2026-12-21');
    expect(day2.history).toHaveLength(2);
  });

  it('同日重复完成：不重复计数、不重复写 history', () => {
    const day1 = applyCompletion(defaultState(), '2026-12-21', 620, 4);
    const again = applyCompletion(day1, '2026-12-21', 750, 5);
    expect(again).toBe(day1);
    expect(again.streak).toBe(1);
    expect(again.history).toHaveLength(1);
    expect(again.history[0].score).toBe(620);
  });

  it('断签（间隔一天以上）：streak 重置为 1', () => {
    const day1 = applyCompletion(defaultState(), '2026-12-18', 300, 2);
    const day2 = applyCompletion(day1, '2026-12-19', 400, 3);
    expect(day2.streak).toBe(2);
    const afterGap = applyCompletion(day2, '2026-12-21', 550, 4);
    expect(afterGap.streak).toBe(1);
    expect(afterGap.history.map((h) => h.date)).toEqual([
      '2026-12-18',
      '2026-12-19',
      '2026-12-21',
    ]);
  });

  it('跨年连续打卡也能正确 +1', () => {
    const day1 = applyCompletion(defaultState(), '2026-12-31', 500, 3);
    const day2 = applyCompletion(day1, '2027-01-01', 600, 4);
    expect(day2.streak).toBe(2);
  });

  it('history 最多保留 30 条（丢弃最旧记录）', () => {
    let state = defaultState();
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 35; i++) {
      const dateKey = new Date(start + i * 86400000).toISOString().slice(0, 10);
      state = applyCompletion(state, dateKey, 100 + i, 1);
    }
    expect(state.history).toHaveLength(HISTORY_LIMIT);
    expect(state.history[0].date).toBe('2026-01-06');
    expect(state.history[HISTORY_LIMIT - 1].date).toBe('2026-02-04');
    expect(state.streak).toBe(35);
  });

  it('重玩今日不修改状态（调用方不写入 + applyCompletion 幂等）', () => {
    const state = applyCompletion(defaultState(), '2026-12-21', 620, 4);
    const snapshot: GeoDailyState = JSON.parse(JSON.stringify(state));
    const replayResult = applyCompletion(state, '2026-12-21', 750, 5);
    expect(replayResult).toEqual(snapshot);
  });
});

describe('存储安全降级', () => {
  it('读写正常并与 STORAGE_KEY geo-daily:v1 对应', () => {
    const store = memoryStorage();
    const state = applyCompletion(defaultState(), '2026-12-21', 620, 4);
    expect(saveState(state, store)).toBe(true);
    expect(store.data[STORAGE_KEY]).toBe(JSON.stringify(state));
    expect(loadState(store)).toEqual(state);
  });

  it('无数据时返回默认状态', () => {
    expect(loadState(memoryStorage())).toEqual(defaultState());
  });

  it('JSON 损坏或结构非法时安全回落', () => {
    expect(loadState(memoryStorage({ [STORAGE_KEY]: '{bad json' }))).toEqual(defaultState());
    expect(loadState(memoryStorage({ [STORAGE_KEY]: 'null' }))).toEqual(defaultState());
    expect(loadState(memoryStorage({ [STORAGE_KEY]: '"hello"' }))).toEqual(defaultState());
    expect(
      sanitizeState({
        lastDate: 123,
        streak: -5,
        history: [{ date: 'bad' }, { date: '2026-12-21', score: 600, correct: 4 }],
      }),
    ).toEqual({
      lastDate: null,
      streak: 0,
      history: [{ date: '2026-12-21', score: 600, correct: 4 }],
    });
    expect(sanitizeState(null)).toEqual(defaultState());
  });

  it('storage 抛异常（不可用/配额满）时不崩溃', () => {
    expect(loadState(throwingStorage)).toEqual(defaultState());
    expect(saveState(defaultState(), throwingStorage)).toBe(false);
    expect(loadState(null)).toEqual(defaultState());
    expect(saveState(defaultState(), null)).toBe(false);
  });

  it('history 超长脏数据会被截断到 30 条', () => {
    const history = Array.from({ length: 50 }, (_, i) => ({
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      score: 500,
      correct: 3,
    }));
    expect(sanitizeState({ lastDate: null, streak: 1, history }).history).toHaveLength(30);
  });
});
