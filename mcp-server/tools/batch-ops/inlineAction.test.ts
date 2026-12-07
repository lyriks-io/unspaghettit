import { describe, expect, it } from 'vitest';
import { validationFeature, VALIDATION } from '../../../src/features/behavior-model/domain/services/DisabledElements.fixture';
import { applyOps } from './applyOps';
import type { Op } from './opHelpers';

describe('add_action never discards inline children (EVO-131)', () => {
  it.each(['parameters', 'effects', 'onBlockedEffects'])('refuses %s, even an empty array, and preserves the original feature', (field) => {
    const feature = validationFeature();
    const before = JSON.stringify(feature);
    expect(() => applyOps(feature, [
      { kind: 'add_action', surfaceId: VALIDATION.surface, name: 'Earlier', intent: 'Earlier.' },
      { kind: 'add_action', surfaceId: VALIDATION.surface, name: 'Discarded', intent: 'Must refuse.', [field]: [] }
    ] as Op[], () => 'new-id')).toThrow(new RegExp(`unsupported inline fields: ${field}`));
    expect(JSON.stringify(feature)).toBe(before);
  });

  it('names every unsupported field and the supported operations', () => {
    expect(() => applyOps(validationFeature(), [{ kind: 'add_action', surfaceId: VALIDATION.surface, name: 'No', intent: 'No.', parameters: [], effects: [], onBlockedEffects: [] }], () => 'id')).toThrow(/parameters, effects, onBlockedEffects.*add_parameter.*add_effect.*onBlocked:true/);
  });

  it('keeps parameters, success effects, blocked feedback and ids in the documented multi-operation form', () => {
    let n = 0;
    const result = applyOps(validationFeature(), [
      { kind: 'add_action', ref: 'a', surfaceId: VALIDATION.surface, name: 'New', intent: 'New.', emittedEvents: ['changed'] },
      { kind: 'add_parameter', ref: 'p', surfaceId: VALIDATION.surface, actionRef: 'a', name: 'note', type: 'string', required: false, description: 'Note.' },
      { kind: 'add_effect', ref: 'e', surfaceId: VALIDATION.surface, actionRef: 'a', effect: { type: 'show_message', message: 'Saved', description: 'Saved.' } },
      { kind: 'add_effect', ref: 'b', surfaceId: VALIDATION.surface, actionRef: 'a', onBlocked: true, effect: { type: 'show_message', message: 'Refused', description: 'Refused.' } }
    ], () => `mint-${n++}`);
    const action = result.next.surfaces.flatMap(s => s.actions).find(a => String(a.id) === result.refs.a)!;
    expect(action.parameters[0]?.id).toBe(result.refs.p);
    expect(action.effects[0]?.id).toBe(result.refs.e);
    expect(action.onBlockedEffects?.[0]?.id).toBe(result.refs.b);
    expect(action.emittedEvents).toEqual(['changed']);
  });
});
