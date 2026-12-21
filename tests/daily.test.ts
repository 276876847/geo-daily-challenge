import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/data/countries';
import {
  createRngFromDate,
  cyrb128,
  getDailyQuiz,
  getDateKey,
  mulberry32,
  previousDateKey,
} from '../src/lib/daily';
import {
  OPTION_COUNT,
  QUESTION_COUNT,
  QUESTION_TIME_MS,
  regionGroup,
  shuffle,
  type QuestionSlot,
  type QuestionType,
} from '../src/lib/quiz';

const FIXED_SLOTS: QuestionSlot[] = ['outline', 'flag', 'capital', 'locate', 'extra'];
const BASE_TYPES = new Set<QuestionType>(['outline', 'flag', 'capital']);

describe('日期键与 PRNG', () => {
  it('按 Asia/Shanghai（UTC+8）计算日期键', () => {
    expect(getDateKey(new Date('2026-12-20T15:59:59.999Z'))).toBe('2026-12-20');
    expect(getDateKey(new Date('2026-12-20T16:00:00.000Z'))).toBe('2026-12-21');
    expect(getDateKey(new Date('2026-12-21T15:59:59.000Z'))).toBe('2026-12-21');
    expect(getDateKey(new Date('2026-12-21T16:00:00.000Z'))).toBe('2026-12-22');
  });

  it('previousDateKey 正确跨月、跨年、跨闰年', () => {
    expect(previousDateKey('2026-01-01')).toBe('2025-12-31');
    expect(previousDateKey('2026-03-01')).toBe('2026-02-28');
    expect(previousDateKey('2024-03-01')).toBe('2024-02-29');
    expect(previousDateKey('2026-12-21')).toBe('2026-12-20');
  });

  it('mulberry32 输出 [0,1) 且同种子可复现', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    for (let i = 0; i < 50; i++) {
      const v = a();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(v).toBe(b());
    }
    const [s1] = cyrb128('2026-12-21');
    const [s2] = cyrb128('2026-12-22');
    expect(s1).not.toBe(s2);
    expect(shuffle([1, 2, 3, 4, 5], createRngFromDate('2026-12-21'))).toHaveLength(5);
  });
});

describe('每日出题 getDailyQuiz', () => {
  it('同参数完全确定（多次调用结果一致）', () => {
    const first = getDailyQuiz('2026-12-21');
    const second = getDailyQuiz('2026-12-21');
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('不同日期题目变化', () => {
    const a = getDailyQuiz('2026-12-21');
    const b = getDailyQuiz('2026-12-22');
    const c = getDailyQuiz('2027-01-01');
    const keys = [a, b, c].map((q) => q.map((x) => `${x.type}-${x.country.id}`).join(','));
    expect(new Set(keys).size).toBe(3);
  });

  it('每天 5 题、5 个不同国家、题位组合固定、extra 解析为 outline/flag/capital', () => {
    const quiz = getDailyQuiz('2026-12-21');
    expect(quiz).toHaveLength(QUESTION_COUNT);
    expect(new Set(quiz.map((q) => q.country.id)).size).toBe(QUESTION_COUNT);
    expect(quiz.map((q) => q.slot).sort()).toEqual([...FIXED_SLOTS].sort());

    const types = quiz.map((q) => q.type);
    for (const required of ['outline', 'flag', 'capital', 'locate'] as QuestionType[]) {
      expect(types).toContain(required);
    }
    const extra = quiz.find((q) => q.slot === 'extra')!;
    expect(BASE_TYPES.has(extra.type)).toBe(true);
    expect(types.filter((t) => t !== 'locate').length).toBe(4);
  });

  it('选择题 4 个互异选项且包含正确答案；locate 无选项', () => {
    for (const q of getDailyQuiz('2026-12-21')) {
      expect(q.country.id).toBeTruthy();
      expect(q.prompt.length).toBeGreaterThan(0);
      expect(q.id).toContain(q.dateKey);
      if (q.type === 'locate') {
        expect(q.options).toEqual([]);
        expect(q.answerIndex).toBe(-1);
        expect(q.answerText).toBe(q.country.nameZh);
      } else {
        expect(q.options).toHaveLength(OPTION_COUNT);
        expect(new Set(q.options).size).toBe(OPTION_COUNT);
        expect(q.answerIndex).toBeGreaterThanOrEqual(0);
        expect(q.answerIndex).toBeLessThan(OPTION_COUNT);
        expect(q.options[q.answerIndex]).toBe(q.answerText);
        if (q.type === 'capital') {
          expect(q.answerText).toBe(q.country.capitalZh);
          expect(q.prompt).toContain(q.country.nameZh);
        } else {
          expect(q.answerText).toBe(q.country.nameZh);
        }
      }
    }
  });

  it('连续 30 天的不变量均成立', () => {
    const start = Date.UTC(2026, 11, 1);
    for (let d = 0; d < 30; d++) {
      const dateKey = new Date(start + d * 86400000).toISOString().slice(0, 10);
      const quiz = getDailyQuiz(dateKey);
      expect(quiz).toHaveLength(5);
      expect(new Set(quiz.map((q) => q.country.id)).size).toBe(5);
      expect(quiz.map((q) => q.slot).sort()).toEqual([...FIXED_SLOTS].sort());
      for (const q of quiz) {
        if (q.type !== 'locate') {
          expect(q.options).toHaveLength(4);
          expect(new Set(q.options).size).toBe(4);
          expect(q.options[q.answerIndex]).toBe(q.answerText);
        }
      }
    }
  });

  it('干扰项优先选择同一大洲/相近地区', () => {
    const byLabel = new Map<string, (typeof COUNTRIES)[number]>();
    for (const c of COUNTRIES) {
      byLabel.set(c.nameZh, c);
      byLabel.set(c.capitalZh, c);
    }
    // 遍历多天，检查非大洋洲目标（同组国家充足）的干扰项均来自同一地区组
    for (const dateKey of ['2026-12-21', '2026-12-22', '2027-01-01', '2027-06-18']) {
      for (const q of getDailyQuiz(dateKey)) {
        if (q.type === 'locate') continue;
        const group = regionGroup(q.country.continentZh);
        if (group === '大洋洲') continue;
        for (const option of q.options) {
          const optCountry = byLabel.get(option)!;
          expect(optCountry, `选项 ${option} 应可映射到国家`).toBeDefined();
          expect(regionGroup(optCountry.continentZh)).toBe(group);
        }
      }
    }
  });

  it('题型顺序由 PRNG 打乱（并非恒为固定顺序）', () => {
    const orders = new Set<string>();
    for (let d = 1; d <= 10; d++) {
      const dateKey = `2026-12-${String(d).padStart(2, '0')}`;
      orders.add(getDailyQuiz(dateKey).map((q) => q.slot).join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe('计分与段位', () => {
  it('计分公式：基础 100 + 速度奖励 round(剩余毫秒/15000*50)', async () => {
    const { scoreQuestion, MAX_SCORE } = await import('../src/lib/quiz');
    expect(scoreQuestion(true, QUESTION_TIME_MS)).toBe(150);
    expect(scoreQuestion(true, 0)).toBe(100);
    expect(scoreQuestion(true, 7500)).toBe(125);
    expect(scoreQuestion(true, 3750)).toBe(113);
    expect(scoreQuestion(true, 14999)).toBe(150);
    expect(scoreQuestion(true, 1000)).toBe(103);
    expect(scoreQuestion(false, QUESTION_TIME_MS)).toBe(0);
    expect(scoreQuestion(false, 0)).toBe(0);
    // 超时按答错处理
    expect(scoreQuestion(false, 0)).toBe(0);
    // 异常剩余时间钳制，不产生越界分数
    expect(scoreQuestion(true, -500)).toBe(100);
    expect(scoreQuestion(true, 30000)).toBe(150);
    expect(MAX_SCORE).toBe(5 * 150);
  });

  it('段位边界', async () => {
    const { getRank } = await import('../src/lib/quiz');
    expect(getRank(750)).toBe('地理达人');
    expect(getRank(650)).toBe('地理达人');
    expect(getRank(649)).toBe('地理通');
    expect(getRank(500)).toBe('地理通');
    expect(getRank(499)).toBe('旅行家');
    expect(getRank(350)).toBe('旅行家');
    expect(getRank(349)).toBe('探索者');
    expect(getRank(200)).toBe('探索者');
    expect(getRank(199)).toBe('地理萌新');
    expect(getRank(0)).toBe('地理萌新');
  });

  it('分享文案格式正确', async () => {
    const { buildShareText } = await import('../src/lib/quiz');
    expect(buildShareText(620, 4)).toBe(
      '我在「地理每日挑战」拿到 620/750（地理通），答对 4/5 题，来挑战我！',
    );
  });
});
