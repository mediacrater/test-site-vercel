// lib/i18n/scan-labels.ts
//
// Translates the fixed labels around AI results. The AI itself is asked to
// keep `severity` as "low" / "medium" / "high" in English (the VPS prompt
// rule in utils/outputLanguage.js), because scoreCalculator.ts, the timeline
// colours and the severity borders all key off those exact words. The words
// people read are swapped in here instead.

import type { TFunction } from './use-i18n';

type RiskClass = 'confidence-high' | 'confidence-medium' | 'confidence-low' | string;

/** riskClass is the stable value; riskLevel ("High Risk") is display text saved in English. */
export function riskLabel(t: TFunction, riskClass: RiskClass): string {
  if (riskClass === 'confidence-low') return t('risk.high');
  if (riskClass === 'confidence-medium') return t('risk.medium');
  return t('risk.low');
}

export function normalizeSeverity(severity: unknown): 'low' | 'medium' | 'high' {
  const value = typeof severity === 'string' ? severity.trim().toLowerCase() : '';
  return value === 'low' || value === 'high' ? value : 'medium';
}

export function severityLabel(t: TFunction, severity: unknown): string {
  return t(`severity.${normalizeSeverity(severity)}`);
}

/** groupViolationsByType() falls back to the English "Other". */
export function groupLabel(t: TFunction, type: string): string {
  return type === 'Other' ? t('common.otherGroup') : type;
}
