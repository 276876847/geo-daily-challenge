import 'flag-icons/css/flag-icons.min.css';
import './styles.css';
import { getDailyQuiz, getDateKey } from './lib/daily';
import {
  formatLngLat,
  invertLngLat,
  isPointInCountry,
  projectLngLat,
  renderCountryOutlineSvg,
  renderWorldMapSvg,
} from './lib/geo';
import {
  buildShareText,
  getRank,
  QUESTION_COUNT,
  QUESTION_TIME_MS,
  scoreQuestion,
  type QuestionType,
  type QuizQuestion,
} from './lib/quiz';
import {
  applyCompletion,
  getTodayRecord,
  isCompletedToday,
  loadState,
  saveState,
  type GeoDailyState,
} from './lib/storage';

type Screen = 'start' | 'quiz' | 'result';

interface AnswerRecord {
  question: QuizQuestion;
  selectedIndex: number | null;
  userText: string;
  correct: boolean;
  remainingMs: number;
  elapsedMs: number;
  score: number;
  clickedLngLat: [number, number] | null;
}

interface ReviewItem {
  question: QuizQuestion;
  userAnswer: string | null;
  correct: boolean | null;
}

interface ResultData {
  dateKey: string;
  score: number;
  correct: number;
  timeUsedMs: number | null;
  review: ReviewItem[];
  replay: boolean;
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('缺少 #app 挂载节点');

const worldMap = renderWorldMapSvg();

let screen: Screen = 'start';
let todayKey = getDateKey();
let state: GeoDailyState = loadState();

let quiz: QuizQuestion[] = [];
let qIndex = 0;
let answers: AnswerRecord[] = [];
let totalScore = 0;
let isReplay = false;
let activeResult: ResultData | null = null;
let todayDetail: { dateKey: string; result: ResultData } | null = null;

let answered = false;
let selectedIndex: number | null = null;
let clickedLngLat: [number, number] | null = null;
let timedOut = false;
let rafId = 0;
let questionStart = 0;

const GLOBE_SVG = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="24" cy="24" r="18"/><ellipse cx="24" cy="24" rx="8" ry="18"/><path d="M6 24h36M9.5 14h29M9.5 34h29"/></svg>`;

const LANDMARK_SVG = `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M32 8 10 22h44L32 8Z"/><path d="M14 22v24M24 22v24M40 22v24M50 22v24"/><path d="M8 54h48M12 46h40"/></svg>`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function typeLabel(type: QuestionType): string {
  switch (type) {
    case 'outline':
      return '轮廓猜国';
    case 'flag':
      return '国旗识别';
    case 'capital':
      return '首都问答';
    case 'locate':
      return '地图定位';
  }
}

function formatDuration(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} 秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes} 分 ${rest} 秒`;
}

/* ------------------------------ 开始页 ------------------------------ */

function renderStart(): void {
  screen = 'start';
  document.title = '地理每日挑战';
  const completed = isCompletedToday(state, todayKey);
  const record = getTodayRecord(state, todayKey);
  const streak = state.streak;
  const rank = record ? getRank(record.score) : '';

  const mainBlock =
    completed && record
      ? `
        <div class="today-result">
          <div class="today-result-item">
            <span class="stat-label">今日成绩</span>
            <strong class="today-score">${record.score}<small>/750</small></strong>
          </div>
          <div class="today-result-item">
            <span class="stat-label">答对</span>
            <strong>${record.correct}<small>/5</small></strong>
          </div>
          <div class="today-result-item">
            <span class="stat-label">段位</span>
            <strong class="rank-text">${escapeHtml(rank)}</strong>
          </div>
        </div>
        <div class="action-stack">
          <button class="btn btn-primary" type="button" data-action="view-report">查看今日战报</button>
          <button class="btn btn-secondary" type="button" data-action="replay">重玩今日（不计入打卡）</button>
        </div>`
      : `
        <div class="action-stack">
          <button class="btn btn-primary btn-hero" type="button" data-action="start">
            <span>开始今日挑战</span>
            <span class="btn-arrow" aria-hidden="true">→</span>
          </button>
        </div>`;

  app!.innerHTML = `
    <main class="screen start-screen screen-enter">
      <header class="brand">
        <span class="brand-mark">${GLOBE_SVG}</span>
        <div class="brand-text">
          <p class="eyebrow">每日 0 点更新 · 世界地理</p>
          <h1 class="title">地理每日挑战</h1>
        </div>
      </header>

      <section class="card hero-card">
        <div class="hero-deco" aria-hidden="true"></div>
        <div class="stat-row">
          <div class="stat-block">
            <span class="stat-label">连续打卡</span>
            <strong class="stat-value">${streak}<small>天</small></strong>
          </div>
          <div class="stat-divider" aria-hidden="true"></div>
          <div class="stat-block">
            <span class="stat-label">今日状态</span>
            <strong class="stat-value ${completed ? 'is-done' : 'is-pending'}">${completed ? '已完成' : '待挑战'}</strong>
          </div>
        </div>

        <p class="rules">每天 5 道世界地理题，每题 15 秒；答对越快分数越高，满分 750 分。</p>

        ${mainBlock}
      </section>

      <p class="footnote">5 道题 · 约 2 分钟 · 无需登录，进度保存在本机</p>
    </main>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ------------------------------ 答题页 ------------------------------ */

function startQuiz(replay: boolean): void {
  stopTimer();
  todayKey = getDateKey();
  quiz = getDailyQuiz(todayKey);
  isReplay = replay;
  qIndex = 0;
  answers = [];
  totalScore = 0;
  resetQuestionState();
  screen = 'quiz';
  renderQuiz();
  startTimer();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function resetQuestionState(): void {
  answered = false;
  selectedIndex = null;
  clickedLngLat = null;
  timedOut = false;
}

function stopTimer(): void {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function updateTimerDom(remainingMs: number): void {
  const text = document.querySelector<HTMLElement>('#timer-text');
  const bar = document.querySelector<HTMLElement>('#timer-bar');
  const clamped = Math.max(0, Math.min(QUESTION_TIME_MS, remainingMs));
  if (text) text.textContent = `${Math.ceil(clamped / 1000)}s`;
  if (bar) bar.style.width = `${(clamped / QUESTION_TIME_MS) * 100}%`;
  const urgent = clamped <= 5000;
  text?.classList.toggle('is-urgent', urgent);
  bar?.classList.toggle('is-urgent', urgent);
}

function startTimer(): void {
  stopTimer();
  questionStart = performance.now();
  const tick = () => {
    if (screen !== 'quiz' || answered) {
      rafId = 0;
      return;
    }
    const elapsed = performance.now() - questionStart;
    const remaining = Math.max(0, QUESTION_TIME_MS - elapsed);
    updateTimerDom(remaining);
    if (remaining <= 0) {
      rafId = 0;
      finishQuestion({
        selectedIndex: null,
        correct: false,
        remainingMs: 0,
        timedOut: true,
        clicked: null,
      });
      return;
    }
    rafId = requestAnimationFrame(tick);
  };
  updateTimerDom(QUESTION_TIME_MS);
  rafId = requestAnimationFrame(tick);
}

function currentQuestion(): QuizQuestion | undefined {
  return quiz[qIndex];
}

function answerChoice(index: number): void {
  if (screen !== 'quiz' || answered) return;
  const q = currentQuestion();
  if (!q || q.type === 'locate' || index < 0 || index >= q.options.length) return;
  const elapsed = performance.now() - questionStart;
  stopTimer();
  if (elapsed >= QUESTION_TIME_MS) {
    finishQuestion({
      selectedIndex: null,
      correct: false,
      remainingMs: 0,
      timedOut: true,
      clicked: null,
    });
    return;
  }
  const remaining = Math.max(0, Math.min(QUESTION_TIME_MS, QUESTION_TIME_MS - elapsed));
  finishQuestion({
    selectedIndex: index,
    correct: index === q.answerIndex,
    remainingMs: remaining,
    timedOut: false,
    clicked: null,
  });
}

function answerLocate(lngLat: [number, number]): void {
  if (screen !== 'quiz' || answered) return;
  const q = currentQuestion();
  if (!q || q.type !== 'locate') return;
  const elapsed = performance.now() - questionStart;
  stopTimer();
  if (elapsed >= QUESTION_TIME_MS) {
    finishQuestion({
      selectedIndex: null,
      correct: false,
      remainingMs: 0,
      timedOut: true,
      clicked: lngLat,
    });
    return;
  }
  const remaining = Math.max(0, Math.min(QUESTION_TIME_MS, QUESTION_TIME_MS - elapsed));
  finishQuestion({
    selectedIndex: null,
    correct: isPointInCountry(q.country.id, lngLat),
    remainingMs: remaining,
    timedOut: false,
    clicked: lngLat,
  });
}

interface FinishParams {
  selectedIndex: number | null;
  correct: boolean;
  remainingMs: number;
  timedOut: boolean;
  clicked: [number, number] | null;
}

function finishQuestion(params: FinishParams): void {
  const q = currentQuestion();
  if (!q || answered) return;
  answered = true;
  selectedIndex = params.selectedIndex;
  clickedLngLat = params.clicked;
  timedOut = params.timedOut;

  const remainingMs = Math.max(0, Math.min(QUESTION_TIME_MS, params.remainingMs));
  const elapsedMs = QUESTION_TIME_MS - remainingMs;
  const gained = scoreQuestion(params.correct, remainingMs);
  totalScore += gained;

  let userText: string;
  if (params.timedOut) {
    userText = '超时未作答';
  } else if (q.type === 'locate') {
    userText = params.clicked
      ? `${params.correct ? '地图定位正确' : '地图定位错误'}（${formatLngLat(params.clicked)}）`
      : '未点击地图';
  } else if (params.selectedIndex !== null) {
    userText = q.options[params.selectedIndex] ?? '未作答';
  } else {
    userText = '未作答';
  }

  answers.push({
    question: q,
    selectedIndex: params.selectedIndex,
    userText,
    correct: params.correct,
    remainingMs,
    elapsedMs,
    score: gained,
    clickedLngLat: params.clicked,
  });

  renderQuiz();
  requestAnimationFrame(() => {
    const feedback = document.querySelector<HTMLElement>('.feedback');
    feedback?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function renderQuestionMedia(q: QuizQuestion): string {
  const last = answers[answers.length - 1];
  switch (q.type) {
    case 'outline':
      return `<div class="media-frame outline-frame">${renderCountryOutlineSvg(q.country.id)}</div>`;
    case 'flag':
      return `<div class="media-frame flag-frame">
        <span class="fi fi-${q.country.alpha2.toLowerCase()} flag-xl" role="img" aria-label="国旗"></span>
      </div>`;
    case 'capital':
      return `<div class="media-frame capital-frame">
        <span class="capital-emblem">${LANDMARK_SVG}</span>
        <span class="capital-hint">从四个选项中选出正确首都</span>
      </div>`;
    case 'locate': {
      const hint = !answered
        ? '点击地图上目标国家所在的位置'
        : timedOut
          ? '本题超时未作答 · 绿色区域为目标国家'
          : last?.correct
            ? '定位准确！绿色区域为目标国家'
            : '未点中目标国家 · 绿色区域为正确位置';
      return `<div class="map-frame">
        <div class="map-wrap">${worldMap.svg}</div>
        <p class="map-hint">${hint}</p>
      </div>`;
    }
  }
}

function renderOptions(q: QuizQuestion): string {
  if (q.type === 'locate') {
    if (answered) return '';
    return `<div class="locate-tip"><span class="locate-pulse" aria-hidden="true"></span>在地图上点击目标国家即可作答</div>`;
  }
  const buttons = q.options
    .map((label, index) => {
      let cls = 'option-btn';
      let mark = '';
      if (answered) {
        if (index === q.answerIndex) {
          cls += ' is-correct';
          mark = '<span class="option-mark" aria-hidden="true">✓</span>';
        } else if (index === selectedIndex) {
          cls += ' is-wrong';
          mark = '<span class="option-mark" aria-hidden="true">✕</span>';
        } else {
          cls += ' is-dim';
        }
      }
      return `<button class="${cls}" type="button" data-index="${index}" ${answered ? 'disabled' : ''}>
        <span class="option-key" aria-hidden="true">${index + 1}</span>
        <span class="option-label">${escapeHtml(label)}</span>
        ${mark}
      </button>`;
    })
    .join('');
  return `<div class="options" role="group" aria-label="选项">${buttons}</div>
    ${answered ? '' : '<p class="keyboard-hint">可按键盘 1–4 快速选择</p>'}`;
}

function renderFeedback(q: QuizQuestion): string {
  if (!answered) return '';
  const last = answers[answers.length - 1];
  const isCorrect = last?.correct ?? false;
  const stateClass = timedOut ? 'is-timeout' : isCorrect ? 'is-correct' : 'is-wrong';
  const icon = isCorrect ? '✓' : timedOut ? '!' : '✕';
  const title = isCorrect ? '回答正确' : timedOut ? '时间到！' : '回答错误';
  const sub = isCorrect
    ? `本题 +${last?.score ?? 0} 分`
    : timedOut
      ? '未在规定时间内作答，本题 0 分'
      : '本题 0 分';
  const gainBadge = isCorrect ? `<span class="gain-badge">+${last?.score ?? 0} 分</span>` : '';
  const isLast = qIndex === QUESTION_COUNT - 1;

  return `<section class="feedback ${stateClass}" aria-live="polite">
    <div class="feedback-head">
      <span class="feedback-icon" aria-hidden="true">${icon}</span>
      <div class="feedback-title-wrap">
        <strong class="feedback-title">${title}</strong>
        <span class="feedback-sub">${sub}</span>
      </div>
      ${gainBadge}
    </div>
    <p class="answer-line">正确答案：<strong>${escapeHtml(q.answerText)}</strong></p>
    <div class="knowledge-card">
      <span class="knowledge-title">知识卡</span>
      <p class="knowledge-line">${escapeHtml(q.country.nameZh)} — ${escapeHtml(q.country.capitalZh)} · ${escapeHtml(q.country.factZh)}</p>
    </div>
    <button class="btn btn-primary btn-next" type="button" data-action="next">
      ${isLast ? '查看结算' : '下一题'}
      <span class="btn-arrow" aria-hidden="true">→</span>
    </button>
  </section>`;
}

function renderQuiz(): void {
  const q = currentQuestion();
  if (!q) return;
  const last = answers[answers.length - 1];
  const progressPct = ((qIndex + (answered ? 1 : 0)) / QUESTION_COUNT) * 100;
  const remainingForRender = answered && last ? last.remainingMs : QUESTION_TIME_MS;
  const urgent = remainingForRender <= 5000;
  const modeTag = isReplay ? '<span class="mode-tag">重玩模式 · 不计入打卡</span>' : '';

  app!.innerHTML = `
    <main class="screen quiz-screen ${answered ? '' : 'screen-enter'}">
      <header class="quiz-top">
        <div class="quiz-meta">
          <div class="progress-label">第 <strong>${qIndex + 1}</strong> / ${QUESTION_COUNT} 题 ${modeTag}</div>
          <div class="score-chip"><span>当前分数</span><strong>${totalScore}</strong></div>
        </div>
        <div class="progress-track" aria-hidden="true">
          <div class="progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="timer-row">
          <div class="timer-track" aria-hidden="true">
            <div class="timer-bar ${urgent ? 'is-urgent' : ''}" id="timer-bar" style="width:${(remainingForRender / QUESTION_TIME_MS) * 100}%"></div>
          </div>
          <span class="timer-text ${urgent ? 'is-urgent' : ''}" id="timer-text">${Math.ceil(remainingForRender / 1000)}s</span>
        </div>
      </header>

      <section class="card question-card">
        <div class="question-kicker-row">
          <span class="question-kicker">${typeLabel(q.type)}题</span>
          <span class="question-max">本题满分 150</span>
        </div>
        <h2 class="question-prompt">${escapeHtml(q.prompt)}</h2>
        ${renderQuestionMedia(q)}
        ${renderOptions(q)}
      </section>

      ${renderFeedback(q)}
    </main>`;

  if (q.type === 'locate' && answered) {
    highlightLocate(q);
  }
}

function highlightLocate(q: QuizQuestion): void {
  const svg = document.querySelector<SVGSVGElement>('.world-map');
  if (!svg) return;
  const target = svg.querySelector<SVGPathElement>(
    `.world-country[data-id="${q.country.id}"]`,
  );
  target?.classList.add('world-country--target');
  if (clickedLngLat) {
    const point = projectLngLat(worldMap.projection, clickedLngLat);
    if (point) {
      const last = answers[answers.length - 1];
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', String(point[0]));
      circle.setAttribute('cy', String(point[1]));
      circle.setAttribute('r', '8');
      circle.setAttribute(
        'class',
        `click-marker ${last?.correct ? 'click-marker--ok' : 'click-marker--wrong'}`,
      );
      svg.appendChild(circle);
    }
  }
}

function goNext(): void {
  if (screen !== 'quiz' || !answered) return;
  if (qIndex < QUESTION_COUNT - 1) {
    qIndex += 1;
    resetQuestionState();
    renderQuiz();
    startTimer();
    window.scrollTo({ top: 0, behavior: 'auto' });
  } else {
    finishQuiz();
  }
}

function finishQuiz(): void {
  stopTimer();
  const correct = answers.filter((a) => a.correct).length;
  const timeUsedMs = answers.reduce((sum, a) => sum + a.elapsedMs, 0);
  const dateKey = quiz[0]?.dateKey ?? todayKey;

  if (!isReplay) {
    state = applyCompletion(state, dateKey, totalScore, correct);
    saveState(state);
  }

  const result: ResultData = {
    dateKey,
    score: totalScore,
    correct,
    timeUsedMs,
    review: answers.map((a) => ({
      question: a.question,
      userAnswer: a.userText,
      correct: a.correct,
    })),
    replay: isReplay,
  };
  if (!isReplay) todayDetail = { dateKey, result };
  activeResult = result;
  screen = 'result';
  renderResult();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ------------------------------ 结算页 ------------------------------ */

function viewTodayReport(): void {
  todayKey = getDateKey();
  const record = getTodayRecord(state, todayKey);
  if (!record) {
    renderStart();
    return;
  }
  if (
    todayDetail &&
    todayDetail.dateKey === todayKey &&
    todayDetail.result.score === record.score &&
    todayDetail.result.correct === record.correct
  ) {
    activeResult = todayDetail.result;
  } else {
    const quizForDay = getDailyQuiz(todayKey);
    activeResult = {
      dateKey: todayKey,
      score: record.score,
      correct: record.correct,
      timeUsedMs: null,
      review: quizForDay.map((q) => ({ question: q, userAnswer: null, correct: null })),
      replay: false,
    };
  }
  screen = 'result';
  renderResult();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderReviewItem(item: ReviewItem, index: number): string {
  const q = item.question;
  const badge =
    item.correct === null
      ? ''
      : item.correct
        ? '<span class="review-badge is-correct">答对</span>'
        : '<span class="review-badge is-wrong">答错</span>';
  const userAnswer = item.userAnswer ?? '—（历史记录未保留作答明细）';
  const userClass =
    item.correct === null ? 'is-muted' : item.correct ? 'is-correct-text' : 'is-wrong-text';

  return `<article class="card review-card">
    <div class="review-head">
      <span class="review-index">第 ${index + 1} 题 · ${typeLabel(q.type)}</span>
      ${badge}
    </div>
    <p class="review-prompt">${escapeHtml(q.prompt)}</p>
    <dl class="review-answers">
      <div>
        <dt>你的答案</dt>
        <dd class="${userClass}">${escapeHtml(userAnswer)}</dd>
      </div>
      <div>
        <dt>正确答案</dt>
        <dd class="is-correct-text">${escapeHtml(q.answerText)}</dd>
      </div>
    </dl>
    <div class="knowledge-card">
      <span class="knowledge-title">知识点</span>
      <p class="knowledge-line">${escapeHtml(q.country.nameZh)} — ${escapeHtml(q.country.capitalZh)} · ${escapeHtml(q.country.factZh)}</p>
    </div>
  </article>`;
}

function renderResult(): void {
  if (!activeResult) {
    renderStart();
    return;
  }
  const r = activeResult;
  const rank = getRank(r.score);
  const shareText = buildShareText(r.score, r.correct);
  const timeText = r.timeUsedMs === null ? '—' : formatDuration(r.timeUsedMs);
  const dateDisplay = r.dateKey;
  const replayNote = r.replay
    ? '重玩模式 · 本次成绩不计入今日打卡'
    : `今日战报 · ${dateDisplay}`;

  app!.innerHTML = `
    <main class="screen result-screen screen-enter">
      <section class="result-hero">
        <p class="eyebrow">${escapeHtml(replayNote)}</p>
        <div class="rank-badge">${escapeHtml(rank)}</div>
        <div class="score-display">
          <span class="score-num">${r.score}</span>
          <span class="score-max">/ 750</span>
        </div>
        <p class="result-caption">${r.score >= 650 ? '世界地理尽在掌握！' : r.score >= 500 ? '表现不错，再快一点就更棒了！' : r.score >= 350 ? '基础扎实，继续探索世界吧！' : r.score >= 200 ? '已经入门，明天再来挑战！' : '别灰心，每天进步一点点！'}</p>
      </section>

      <section class="card result-stats">
        <div class="result-stat">
          <span class="stat-label">答对</span>
          <strong>${r.correct}<small>/${QUESTION_COUNT}</small></strong>
        </div>
        <div class="result-stat">
          <span class="stat-label">用时</span>
          <strong class="time-value">${timeText}</strong>
        </div>
        <div class="result-stat">
          <span class="stat-label">段位</span>
          <strong class="rank-text">${escapeHtml(rank)}</strong>
        </div>
      </section>

      <section class="card share-card">
        <span class="share-title">分享战绩</span>
        <p class="share-text" id="share-text">${escapeHtml(shareText)}</p>
        <button class="btn btn-primary" type="button" data-action="copy-share">复制分享文案</button>
        <p class="copy-status" id="copy-status" role="status" aria-live="polite"></p>
      </section>

      <section class="review-section">
        <h2 class="section-title">5 题回顾</h2>
        <div class="review-list">
          ${r.review.map(renderReviewItem).join('')}
        </div>
      </section>

      <div class="result-actions">
        <button class="btn btn-secondary" type="button" data-action="home">返回首页</button>
      </div>
    </main>`;
  document.title = `今日战报 ${r.score}/750 · 地理每日挑战`;
}

/* ------------------------------ 复制分享 ------------------------------ */

function legacyCopy(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

async function copyShareText(): Promise<void> {
  if (!activeResult) return;
  const text = buildShareText(activeResult.score, activeResult.correct);
  const status = document.querySelector<HTMLElement>('#copy-status');
  const button = document.querySelector<HTMLButtonElement>('[data-action="copy-share"]');
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) ok = legacyCopy(text);

  if (status) {
    status.textContent = ok
      ? '已复制分享文案，快去分享给朋友吧！'
      : '复制失败，请长按选中文案手动复制。';
    status.classList.toggle('is-ok', ok);
    status.classList.toggle('is-error', !ok);
  }
  if (button && ok) {
    const original = '复制分享文案';
    button.textContent = '已复制 ✓';
    window.setTimeout(() => {
      button.textContent = original;
    }, 1800);
  }
}

/* ------------------------------ 事件与启动 ------------------------------ */

function goHome(): void {
  stopTimer();
  todayKey = getDateKey();
  renderStart();
}

app.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  if (!target) return;

  const actionEl = target.closest<HTMLElement>('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;
    switch (action) {
      case 'start':
        startQuiz(false);
        break;
      case 'replay':
        startQuiz(true);
        break;
      case 'view-report':
        viewTodayReport();
        break;
      case 'next':
        goNext();
        break;
      case 'copy-share':
        void copyShareText();
        break;
      case 'home':
        goHome();
        break;
    }
    return;
  }

  const optionEl = target.closest<HTMLButtonElement>('.option-btn');
  if (optionEl && !optionEl.disabled) {
    answerChoice(Number(optionEl.dataset.index));
    return;
  }

  const mapSvg = target.closest<SVGSVGElement>('svg.world-map');
  if (
    mapSvg &&
    screen === 'quiz' &&
    !answered &&
    currentQuestion()?.type === 'locate'
  ) {
    const ctm = mapSvg.getScreenCTM();
    if (!ctm) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    const lngLat = invertLngLat(worldMap.projection, point.x, point.y);
    if (lngLat) answerLocate(lngLat);
  }
});

window.addEventListener('keydown', (event) => {
  if (screen !== 'quiz' || answered) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key >= '1' && event.key <= '4') {
    const q = currentQuestion();
    if (!q || q.type === 'locate') return;
    const index = Number(event.key) - 1;
    if (index < q.options.length) {
      event.preventDefault();
      answerChoice(index);
    }
  }
});

renderStart();
