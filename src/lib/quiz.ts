import type { Country } from '../data/countries';
import { COUNTRIES } from '../data/countries';

/** 实际渲染题型 */
export type QuestionType = 'outline' | 'flag' | 'capital' | 'locate';
/** 每日题位：固定 5 个题位，extra 会解析为 outline/flag/capital 之一 */
export type QuestionSlot = 'outline' | 'flag' | 'capital' | 'locate' | 'extra';
export type ChoiceMode = 'name' | 'capital';

export const QUESTION_COUNT = 5;
export const OPTION_COUNT = 4;
export const QUESTION_TIME_MS = 15_000;
export const MAX_SCORE = 750;
export const OPTION_KEYS = ['1', '2', '3', '4'] as const;

export interface QuizQuestion {
  id: string;
  dateKey: string;
  slot: QuestionSlot;
  /** 已解析的实际题型（extra 已展开为 outline/flag/capital） */
  type: QuestionType;
  country: Country;
  prompt: string;
  /** 选择题为 4 个互异选项；locate 题无选项，为空数组 */
  options: string[];
  /** 正确选项下标；locate 题为 -1 */
  answerIndex: number;
  /** 正确答案文本（选择题为正确选项文本；locate 为国家中文名） */
  answerText: string;
}

export type Rng = () => number;

/** Fisher-Yates 洗牌，返回新数组，不修改入参 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 用于干扰项筛选的“相近地区”分组：南北美洲合并为美洲 */
export function regionGroup(continentZh: string): string {
  return continentZh === '北美洲' || continentZh === '南美洲' ? '美洲' : continentZh;
}

/**
 * 生成 4 选 1 选项：1 个正确 + 3 个干扰，选项互不重复。
 * 干扰项优先取同一大洲/相近地区，不足时从其余国家补齐。
 */
export function buildChoiceOptions(
  target: Country,
  mode: ChoiceMode,
  rng: Rng,
  pool: readonly Country[] = COUNTRIES,
): { options: string[]; answerIndex: number; answerText: string } {
  const labelOf = (c: Country) => (mode === 'capital' ? c.capitalZh : c.nameZh);
  const answerText = labelOf(target);
  const used = new Set<string>([answerText]);
  const distractors: string[] = [];

  const takeFrom = (candidates: readonly Country[]) => {
    for (const c of shuffle(candidates, rng)) {
      if (distractors.length >= OPTION_COUNT - 1) break;
      const label = labelOf(c);
      if (used.has(label)) continue;
      used.add(label);
      distractors.push(label);
    }
  };

  const others = pool.filter((c) => c.id !== target.id);
  const sameGroup = others.filter(
    (c) => regionGroup(c.continentZh) === regionGroup(target.continentZh),
  );
  const otherGroup = others.filter(
    (c) => regionGroup(c.continentZh) !== regionGroup(target.continentZh),
  );

  takeFrom(sameGroup);
  if (distractors.length < OPTION_COUNT - 1) takeFrom(otherGroup);

  const options = shuffle([answerText, ...distractors], rng);
  return { options, answerIndex: options.indexOf(answerText), answerText };
}

export function buildPrompt(country: Country, type: QuestionType): string {
  switch (type) {
    case 'outline':
      return '根据国家轮廓，猜猜这是哪个国家？';
    case 'flag':
      return '这是哪个国家的国旗？';
    case 'capital':
      return `「${country.nameZh}」的首都是？`;
    case 'locate':
      return `在地图上找到并点击「${country.nameZh}」`;
  }
}

/**
 * 单题计分：答对得 100 + round(剩余毫秒 / 15000 * 50)，答错/超时 0 分。
 * 剩余毫秒会被钳制到 [0, 15000]，避免异常时间导致越界分数。
 */
export function scoreQuestion(correct: boolean, remainingMs: number): number {
  if (!correct) return 0;
  const clamped = Math.max(0, Math.min(QUESTION_TIME_MS, remainingMs));
  return 100 + Math.round((clamped / QUESTION_TIME_MS) * 50);
}

export function getRank(score: number): string {
  if (score >= 650) return '地理达人';
  if (score >= 500) return '地理通';
  if (score >= 350) return '旅行家';
  if (score >= 200) return '探索者';
  return '地理萌新';
}

export function buildShareText(score: number, correct: number): string {
  const rank = getRank(score);
  return `我在「地理每日挑战」拿到 ${score}/750（${rank}），答对 ${correct}/5 题，来挑战我！`;
}
