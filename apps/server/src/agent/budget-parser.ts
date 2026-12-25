import type { BudgetCheckWarning } from '@twiggy-genie/shared';
import { roundToPaise } from '../services/order-pricing.service.js';

const NON_CURRENCY_UNIT_SUFFIX =
  '(?!\\s*(?:min|mins|minute|minutes|sec|secs|second|seconds|hr|hrs|hour|hours|km|kms|kilometer|kilometers|m|meters|%|percent|items?|dishes?|plates?|bowls?|pcs|pieces?|people|persons?|pax|days?|weeks?)\\b)';

const EXPLICIT_BUDGET_PATTERNS: RegExp[] = [
  new RegExp(
    `\\b(?:under|below|within|max(?:imum)?(?:\\s+budget|\\s+total)?|budget(?:\\s+of|\\s+is|\\s+to|\\s+at)?(?:\\s+now)?|up\\s*to|at\\s*most|not\\s+more\\s+than)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d{2,6}(?:\\.\\d{1,2})?)${NON_CURRENCY_UNIT_SUFFIX}\\b`,
    'i',
  ),
  new RegExp(
    `(?:₹|rs\\.?|inr)\\s*(\\d{2,6}(?:\\.\\d{1,2})?)\\s*(?:or\\s+less|max(?:imum)?|budget|limit)\\b`,
    'i',
  ),
];

const CLEAR_BUDGET_PATTERN =
  /\b(?:no\s+budget\s+limit|remove\s+budget(?:\s+limit)?|ignore\s+my\s+budget|clear\s+budget(?:\s+limit)?)\b/i;

export function extractExplicitBudgetFromMessage(text: string): number | 'clear' | null {
  if (CLEAR_BUDGET_PATTERN.test(text)) {
    return 'clear';
  }

  for (const pattern of EXPLICIT_BUDGET_PATTERNS) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > 0) {
        return roundToPaise(value);
      }
    }
  }

  return null;
}

const CONFIRM_INTENT_PATTERNS: RegExp[] = [
  /^\s*(?:yes|yep|yeah|sure|ok|okay|confirm|confirmed|go\s+ahead|place\s+(?:the\s+|my\s+)?order|place\s+it|do\s+it|proceed)(?:[.,!\s]+(?:and\s+)?(?:please|thanks|thank\s+you|now|confirm(?:\s+(?:the\s+|my\s+)?order)?|place(?:\s+(?:the\s+|my\s+)?order)?|go\s+ahead|proceed))*\s*[.!]?\s*$/i,
  /^\s*(?:confirm\s+(?:the\s+|my\s+)?order|place\s+(?:the\s+|my\s+)?order(?:\s+now)?|yes[,\s]+(?:please\s+)?(?:place|confirm)(?:\s+(?:the\s+|my\s+)?order)?)\s*[.!]?\s*$/i,
];

const NON_CONFIRM_CUE_PATTERN =
  /[?]|\b(?:not|no|don't|dont|do\s+not|cancel|wait|hold|change|update|modify|remove|delete|add|swap|replace|instead|but|however|except|what|how|why|show|edit|check|less|more)\b/i;

export function isExplicitOrderConfirmationMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (NON_CONFIRM_CUE_PATTERN.test(trimmed)) return false;
  return CONFIRM_INTENT_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function evaluateBudgetWarnings(options: {
  orderTotalInr: number;
  explicitBudgetInr: number | null;
  defaultBudgetInr?: number;
}): {
  blockedByExplicitBudget: boolean;
  warnings: BudgetCheckWarning[];
} {
  const warnings: BudgetCheckWarning[] = [];
  const total = roundToPaise(options.orderTotalInr);
  let blockedByExplicitBudget = false;

  if (options.explicitBudgetInr !== null && total > roundToPaise(options.explicitBudgetInr)) {
    blockedByExplicitBudget = true;
    warnings.push({
      kind: 'explicit_budget_exceeded',
      budgetInr: roundToPaise(options.explicitBudgetInr),
      orderTotalInr: total,
      message: `Order total ₹${total} exceeds your explicit budget limit of ₹${roundToPaise(options.explicitBudgetInr)} (including taxes and delivery fee).`,
    });
  } else if (
    options.defaultBudgetInr !== undefined &&
    total > roundToPaise(options.defaultBudgetInr)
  ) {
    warnings.push({
      kind: 'profile_budget_exceeded',
      budgetInr: roundToPaise(options.defaultBudgetInr),
      orderTotalInr: total,
      message: `Order total ₹${total} is above your profile default budget of ₹${roundToPaise(options.defaultBudgetInr)}. Please confirm if you still want to proceed.`,
    });
  }

  return { blockedByExplicitBudget, warnings };
}
