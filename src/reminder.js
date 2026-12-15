'use strict';

// How often Ezuryseth reminds the user that a cleanup pass is due. The pick is
// saved on this PC; 0 turns the reminder off and anything unknown falls back
// to the weekly default, so a hand-edited settings file cannot silence it by
// accident.

const REMIND_CHOICES = Object.freeze([0, 3, 7, 14, 30]);
const DEFAULT_REMIND_DAYS = 7;

function normalizeRemindDays(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return REMIND_CHOICES.includes(number) ? number : DEFAULT_REMIND_DAYS;
}

module.exports = { REMIND_CHOICES, DEFAULT_REMIND_DAYS, normalizeRemindDays };
