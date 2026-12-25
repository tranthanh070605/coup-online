'use strict';

const AG_LIMITS = {
  MIN: 2,
  MAX: 12,
};

const ROUND_OPTIONS = [1, 3, 5];
const BOARD_SIZES = [16, 24, 32];
const ASK_SECONDS = [45, 60, 90];

const ANSWER_MS = 20000;
const GUESS_MS = 20000;
const ROUND_END_MS = 6000;
const TURNS_PER_ROUND = 2;
const QUESTION_MAX_LEN = 80;
const STARS = [3, 2, 1];
const FIRST_TURN_BONUS = 1;

const AG_PHASES = {
  ASK: 'ASK',
  ANSWER: 'ANSWER',
  GUESS: 'GUESS',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER',
};

const VALID_ANSWERS = ['yes', 'no', 'unsure'];

const QUICK_QUESTIONS = [
  'Có cánh không?',
  'Sống dưới nước?',
  'Có 4 chân không?',
  'Là thú cưng?',
  'Ăn thịt không?',
  'Là sinh vật thần thoại?',
  'Lớn hơn con người?',
  'Có lông không?',
  'Biết bay không?',
  'Sống ở châu Á?',
  'Có sừng không?',
  'Đẻ trứng không?',
];

function createDefaultAGConfig() {
  return {
    rounds: 3,
    boardSize: 24,
    askSeconds: 60,
  };
}

function normalizeAGConfig(raw = {}) {
  const rounds = ROUND_OPTIONS.includes(Number(raw.rounds)) ? Number(raw.rounds) : 3;
  const boardSize = BOARD_SIZES.includes(Number(raw.boardSize)) ? Number(raw.boardSize) : 24;
  const askSeconds = ASK_SECONDS.includes(Number(raw.askSeconds)) ? Number(raw.askSeconds) : 60;
  return { rounds, boardSize, askSeconds };
}

function starsForCorrectGuess(finishOrder, turnUsed) {
  const idx = Math.max(0, Number(finishOrder) || 0);
  const base = idx < STARS.length ? STARS[idx] : STARS[STARS.length - 1];
  const bonus = Number(turnUsed) === 1 ? FIRST_TURN_BONUS : 0;
  return base + bonus;
}

module.exports = {
  AG_LIMITS,
  ROUND_OPTIONS,
  BOARD_SIZES,
  ASK_SECONDS,
  ANSWER_MS,
  GUESS_MS,
  ROUND_END_MS,
  TURNS_PER_ROUND,
  QUESTION_MAX_LEN,
  STARS,
  FIRST_TURN_BONUS,
  AG_PHASES,
  VALID_ANSWERS,
  QUICK_QUESTIONS,
  createDefaultAGConfig,
  normalizeAGConfig,
  starsForCorrectGuess,
};
