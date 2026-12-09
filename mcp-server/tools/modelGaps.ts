import type { Feature } from '../../src/features/behavior-model/domain/entities/Feature';
import { detectSpecGaps } from './specGaps';

/** Modeling checks shared by the solver and scenario-only comparisons. */
export const modelGaps = (feature: Feature, language: 'en' | 'fr' = 'en') =>
  detectSpecGaps(feature, new Set(), language)
    // Code coverage belongs to delivery. A lack of state/transition alone
    // does not establish a defect in a read or a final presentation.
    .filter((g) => !g.code.startsWith('decision:') && !['not-implemented', 'stateless-surface', 'untransitioned-states'].includes(g.code))
    .map((g) => ({ kind: `gap:${g.code}` as const, severity: g.severity, on: `${g.entityId}:${g.subjectId ?? ''}`, detail: g.reason }));
