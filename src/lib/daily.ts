import { COUNTRIES } from '../data/countries';
import {
  buildChoiceOptions,
  buildPrompt,
  QUESTION_COUNT,
  shuffle,
  type QuestionSlot,
  type QuestionType,
  type QuizQuestion,
  type Rng,
} from './quiz';

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const SHANGHAI_OFFSET_HOURS = 8;

/** 按 Asia/Shanghai（UTC+8，无夏令时）计算日期键 YYYY-MM-DD */
export function getDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 给定日期键，返回前一天的日期键（纯日历运算，不受时区影响） */
export function previousDateKey(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new Error(`Invalid date key: ${dateKey}`);
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(utc - DAY_MS).toISOString().slice(0, 10);
}

/** cyrb128：把字符串哈希为 4 个 32 位整数，作为 PRNG 种子 */
export function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** mulberry32 PRNG：返回 [0, 1) 均匀分布函数 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 由日期字符串创建确定性 PRNG */
export function createRngFromDate(dateKey: string): Rng {
  const [seed] = cyrb128(`geo-daily:${dateKey}`);
  return mulberry32(seed);
}

const FIXED_SLOTS: readonly QuestionSlot[] = ['outline', 'flag', 'capital', 'locate', 'extra'];
const EXTRA_BASE_TYPES: readonly QuestionType[] = ['outline', 'flag', 'capital'];

/**
 * 生成某一天的 5 道题：纯函数，同一天所有用户得到同一套题。
 * - 5 个不同国家
 * - 题位固定为 outline/flag/capital/locate/extra，extra 从 outline/flag/capital 中伪随机
 * - 题目顺序由 PRNG 打乱
 */
export function getDailyQuiz(dateKey: string, pool = COUNTRIES): QuizQuestion[] {
  if (pool.length < QUESTION_COUNT) {
    throw new Error(`题库不足 ${QUESTION_COUNT} 个国家`);
  }
  const rng = createRngFromDate(dateKey);
  const pickedCountries = shuffle(pool, rng).slice(0, QUESTION_COUNT);

  const questions: QuizQuestion[] = FIXED_SLOTS.map((slot, index) => {
    const country = pickedCountries[index];
    let type: QuestionType;
    if (slot === 'extra') {
      type = EXTRA_BASE_TYPES[Math.floor(rng() * EXTRA_BASE_TYPES.length)];
    } else {
      type = slot;
    }

    const prompt = buildPrompt(country, type);
    if (type === 'locate') {
      return {
        id: `${dateKey}-${slot}-${country.id}`,
        dateKey,
        slot,
        type,
        country,
        prompt,
        options: [],
        answerIndex: -1,
        answerText: country.nameZh,
      };
    }

    const mode = type === 'capital' ? 'capital' : 'name';
    const { options, answerIndex, answerText } = buildChoiceOptions(country, mode, rng, pool);
    return {
      id: `${dateKey}-${slot}-${country.id}`,
      dateKey,
      slot,
      type,
      country,
      prompt,
      options,
      answerIndex,
      answerText,
    };
  });

  return shuffle(questions, rng);
}
