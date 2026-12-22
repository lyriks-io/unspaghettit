import { describe, expect, it } from 'vitest';
import { storefrontFeature } from '$features/behavior-model/infrastructure/seed/seedStorefront';
import {
  introducedValidationErrors,
  validateFeature,
  validateReferenceIntegrity
} from './FeatureValidator';
import type { Feature } from '$features/behavior-model/domain/entities/Feature';
import {
  asActionId,
  asEffectId,
  asEntityId,
  asEventDefinitionId,
  asFeatureId,
  asParameterId,
  asPersonaId,
  asResourceId,
  asRuleId,
  asScenarioId,
  asStateDefinitionId,
  asSurfaceId
} from '$features/behavior-model/domain/value-objects/ids';
import { asEventName } from '$features/behavior-model/domain/value-objects/EventName';
import { asStatePath } from '$features/behavior-model/domain/value-objects/StatePath';

describe('validateReferenceIntegrity', () => {
  it('passes the healthy seed', () => {
    expect(validateReferenceIntegrity(storefrontFeature).valid).toBe(true);
  });

  it('flags requiredStates that reference an undeclared path', () => {
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s.actions.map((c, j) =>
                j === 0
                  ? { ...c, requiredStates: [asStatePath('does.not.exist')] }
                  : c
              )
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(
        result.errors.some((e) => /requiredStates.*does\.not\.exist/.test(e))
      ).toBe(true);
    }
  });

  it('flags a set_state effect path that is not declared on the surface', () => {
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s.actions.map((c, j) =>
                j === 0
                  ? {
                      ...c,
                      effects: [
                        {
                          id: asEffectId('test-bad-setstate'),
                          type: 'set_state',
                          path: asStatePath('ghost.path'),
                          value: 1
                        }
                      ]
                    }
                  : c
              )
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /ghost\.path/.test(e))).toBe(true);
    }
  });

  it('flags a transition_surface effect targeting an unknown surface', () => {
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s.actions.map((c, j) =>
                j === 0
                  ? {
                      ...c,
                      effects: [
                        {
                          id: asEffectId('test-bad-transition'),
                          type: 'transition_surface',
                          target: asSurfaceId('nope')
                        }
                      ]
                    }
                  : c
              )
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(
        result.errors.some((e) => /transition_surface target "nope"/.test(e))
      ).toBe(true);
    }
  });

  it('flags emit_event and emittedEvents against unknown events only when events are declared', () => {
    // No events declared → silent (backward compat).
    const noEvents: Feature = {
      ...storefrontFeature,
      events: []
    };
    expect(validateReferenceIntegrity(noEvents).valid).toBe(true);

    // Declare an event that does NOT match what actions emit.
    const withMismatchedEvents: Feature = {
      ...storefrontFeature,
      events: [
        {
          id: asEventDefinitionId('test-evt-1'),
          name: asEventName('only.known.event')
        }
      ]
    };
    const result = validateReferenceIntegrity(withMismatchedEvents);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(
        result.errors.some((e) => /not registered in feature\.events/.test(e))
      ).toBe(true);
    }
  });

  it('flags a rule condition.left that references an undeclared path', () => {
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              rules: [
                ...s.rules,
                {
                  id: asRuleId('test-bad-rule'),
                  category: 'business',
                  condition: {
                    left: asStatePath('phantom.path'),
                    operator: 'equals',
                    right: 1
                  },
                  effect: {
                    id: asEffectId('test-bad-rule-effect'),
                    type: 'block_action',
                    reason: 'n/a'
                  }
                }
              ]
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /phantom\.path/.test(e))).toBe(true);
    }
  });

  // An enum names the CLOSED set of values a path may hold. That promise was only
  // enforced on defaultValue; the values rules and effects actually push through
  // the path went unchecked. This is the shape of a real defect: a plan enum of
  // [free, premium] whose upgrade action writes "family" leaves every
  // `plan == "premium"` gate silently denying a customer who paid MORE.
  const planFeature = (over: {
    enumValues?: string[];
    effectValue?: string;
    conditionRight?: string;
  }): Feature => {
    const s0 = storefrontFeature.surfaces[0]!;
    return {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              stateDefinitions: [
                ...s.stateDefinitions,
                {
                  id: asStateDefinitionId('sd-plan'),
                  path: asStatePath('user.plan'),
                  type: 'enum',
                  enumValues: over.enumValues ?? ['free', 'premium'],
                  defaultValue: 'free',
                  description: 'Entitlement tier.'
                }
              ],
              actions: s0.actions.map((c, j) =>
                j === 0
                  ? {
                      ...c,
                      effects: [
                        ...c.effects,
                        {
                          id: asEffectId('eff-upgrade'),
                          type: 'set_state',
                          path: asStatePath('user.plan'),
                          value: over.effectValue ?? 'premium',
                          description: 'Activate the plan.'
                        }
                      ],
                      rules: [
                        ...c.rules,
                        {
                          id: asRuleId('rule-gate'),
                          category: 'billing_quota',
                          description: 'Offline downloads require Premium.',
                          condition: {
                            left: asStatePath('user.plan'),
                            operator: 'equals',
                            right: over.conditionRight ?? 'premium'
                          },
                          effect: {
                            id: asEffectId('eff-gate'),
                            type: 'block_action',
                            reason: 'Premium only.',
                            description: 'Block.'
                          }
                        }
                      ]
                    }
                  : c
              )
            }
          : s
      )
    } as unknown as Feature;
  };

  it('flags a set_state that writes a value outside the enum domain', () => {
    const result = validateReferenceIntegrity(planFeature({ effectValue: 'family' }));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(
        result.errors.some((e) =>
          /set_state writes "family" is not one of the values "user\.plan" can hold \("free", "premium"\)/.test(e)
        )
      ).toBe(true);
    }
  });

  it('flags a condition comparing against a value the path can never hold', () => {
    const result = validateReferenceIntegrity(planFeature({ conditionRight: 'familly' }));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(
        result.errors.some((e) => /condition compares against "familly" is not one of/.test(e))
      ).toBe(true);
    }
  });

  it('accepts writes and comparisons inside the enum domain', () => {
    expect(
      validateReferenceIntegrity(
        planFeature({
          enumValues: ['free', 'premium', 'family'],
          effectValue: 'family',
          conditionRight: 'family'
        })
      ).valid
    ).toBe(true);
  });

  it('leaves non-enum paths and Expression values alone', () => {
    // A string path with no enum declaration has no domain to violate, and an
    // Expression resolves at run time so its value isn't knowable here.
    const withExpr = planFeature({});
    const s0 = withExpr.surfaces[0]!;
    const exprFeature = {
      ...withExpr,
      surfaces: withExpr.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s0.actions.map((c, j) =>
                j === 0
                  ? {
                      ...c,
                      effects: c.effects.map((e) =>
                        e.id === 'eff-upgrade'
                          ? { ...e, value: { kind: 'state', path: asStatePath('user.plan') } }
                          : e
                      )
                    }
                  : c
              )
            }
          : s
      )
    } as unknown as Feature;
    expect(validateReferenceIntegrity(exprFeature).valid).toBe(true);
  });

  it('does not strand a feature that already stores an out-of-domain enum write', () => {
    // The write gate is diff-aware: a pre-existing bad value must stay editable
    // (the error is in the baseline too), or shipping this check would make
    // every feature authored through the lax path unwritable.
    const stored = planFeature({ effectValue: 'family' });
    const edited: Feature = { ...stored, name: `${stored.name} (edited)` };
    expect(introducedValidationErrors(stored, edited)).toEqual([]);
  });

  it('flags an Expression on the right side that references an undeclared path', () => {
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s.actions.map((c, j) =>
                j === 0
                  ? {
                      ...c,
                      rules: [
                        ...c.rules,
                        {
                          id: asRuleId('test-bad-expr-rule'),
                          category: 'business',
                          condition: {
                            left: asStatePath('cart.itemCount'),
                            operator: 'greater_than',
                            right: { kind: 'state', path: asStatePath('not.declared') }
                          },
                          effect: {
                            id: asEffectId('test-bad-expr-effect'),
                            type: 'block_action',
                            reason: 'n/a'
                          }
                        }
                      ]
                    }
                  : c
              )
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /not\.declared/.test(e))).toBe(true);
    }
  });

  it('detects a transitive parent-surface cycle (A→B→A)', () => {
    const ids = storefrontFeature.surfaces.slice(0, 2).map((s) => s.id);
    const [a, b] = ids;
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s) => {
        if (s.id === a) return { ...s, parentSurfaceId: b };
        if (s.id === b) return { ...s, parentSurfaceId: a };
        return s;
      })
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /parent-surface cycle/.test(e))).toBe(true);
    }
  });

  // Handler-integrity checks live in validateReferenceIntegrity because they
  // depend on the event registry. apply_batch (and MutateFeature) run BOTH
  // passes so these errors surface at write time.
  it('rejects a handler whose triggeredByEvent has a required parameter with no default', () => {
    const surface = storefrontFeature.surfaces[0]!;
    const action: NonNullable<typeof surface.actions[number]> = {
      ...surface.actions[0]!,
      id: asActionId('handler-bad'),
      name: 'Bad Handler',
      intent: 'Has required param with no default and a triggeredByEvent.',
      triggeredByEvent: asEventName('order.placed'),
      parameters: [
        {
          id: 'p-bad' as never,
          name: 'mustHaveValue',
          type: 'string',
          required: true
        }
      ]
    };
    // Register the event so the not-registered branch doesn't fire and
    // obscure the parameter-error message we want to test.
    const broken: Feature = {
      ...storefrontFeature,
      events: [
        ...(storefrontFeature.events ?? []),
        {
          id: asEventDefinitionId('e-orderplaced'),
          name: asEventName('order.placed')
        }
      ],
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0 ? { ...s, actions: [...s.actions, action] } : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      const msg = result.errors.find((e) =>
        /handler.*required parameter "mustHaveValue".*no default/.test(e)
      );
      expect(msg).toBeDefined();
    }
  });

  it('rejects a handler whose triggeredByEvent is unregistered', () => {
    const surface = storefrontFeature.surfaces[0]!;
    const action: NonNullable<typeof surface.actions[number]> = {
      ...surface.actions[0]!,
      id: asActionId('handler-stray'),
      name: 'Stray Handler',
      intent: 'Subscribes to an event that does not exist.',
      triggeredByEvent: asEventName('does.not.exist'),
      // Need at least one registered event somewhere to flip enforceEvents on.
      emittedEvents: []
    };
    const broken: Feature = {
      ...storefrontFeature,
      events: [
        ...(storefrontFeature.events ?? []),
        {
          id: asEventDefinitionId('e-some-event'),
          name: asEventName('some.event')
        }
      ],
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0 ? { ...s, actions: [...s.actions, action] } : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      const msg = result.errors.find((e) =>
        /triggeredByEvent "does\.not\.exist" is not registered/.test(e)
      );
      expect(msg).toBeDefined();
    }
  });

  it('rejects an effect that writes a derived (computed) state path', () => {
    const surface = storefrontFeature.surfaces[0]!;
    // A derived path (constant expression, so the expression itself is clean).
    const derivedDef = {
      id: asStateDefinitionId('d-derived-total'),
      path: asStatePath('derived.total'),
      type: 'number' as const,
      defaultValue: 0,
      derived: {
        kind: 'add' as const,
        left: { kind: 'literal' as const, value: 1 },
        right: { kind: 'literal' as const, value: 1 }
      },
      description: 'computed total'
    };
    // An action that tries to set_state the derived path — not allowed.
    const writer: NonNullable<typeof surface.actions[number]> = {
      ...surface.actions[0]!,
      id: asActionId('writes-derived'),
      name: 'Writes Derived',
      intent: 'Illegally writes a computed path.',
      emittedEvents: [],
      effects: [
        {
          id: asEffectId('e-write-derived'),
          type: 'set_state',
          path: asStatePath('derived.total'),
          value: 5,
          description: 'should be rejected'
        }
      ]
    };
    const broken: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              stateDefinitions: [...s.stateDefinitions, derivedDef],
              actions: [...s.actions, writer]
            }
          : s
      )
    };
    const result = validateReferenceIntegrity(broken);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      const msg = result.errors.find((e) =>
        /writes derived path "derived\.total"/.test(e)
      );
      expect(msg).toBeDefined();
    }
  });
});

describe('reference-integrity hardening (params, bindToStatePath, scenarios)', () => {
  // A self-contained surface appended to the healthy seed: it declares its own
  // state path `inj.count` and an action `Do` with a `qty` parameter, so tests
  // control every path/param/scenario the new checks look at without depending
  // on the seed's internals. The rest of the feature stays valid.
  const paramRightRule = (paramName: string, id = 'inj-r') => ({
    id: asRuleId(id),
    category: 'permissions',
    condition: {
      left: asStatePath('inj.count'),
      operator: 'greater_than',
      right: { kind: 'param', name: paramName }
    },
    description: 'Blocks when the count exceeds the requested quantity.',
    effect: {
      id: asEffectId('inj-e'),
      type: 'block_action',
      reason: 'Count exceeds quantity.',
      description: 'Rejects the action.'
    }
  });

  const withInjected = (opts: {
    rules?: unknown[];
    params?: unknown[];
    surfaceRules?: unknown[];
    scenarios?: unknown[];
  }): Feature => ({
    ...storefrontFeature,
    surfaces: [
      ...storefrontFeature.surfaces,
      {
        id: asSurfaceId('inj'),
        name: 'Injected',
        type: 'screen',
        description: 'Injected surface for reference-integrity tests.',
        stateDefinitions: [
          {
            id: asStateDefinitionId('inj-sd'),
            path: asStatePath('inj.count'),
            type: 'number',
            defaultValue: 0,
            description: 'Injected item count.'
          }
        ],
        rules: (opts.surfaceRules ?? []) as never,
        invariants: [],
        transitions: [],
        actions: [
          {
            id: asActionId('inj-act'),
            name: 'Do',
            intent: 'Do a thing with a quantity.',
            parameters: (opts.params ?? [
              {
                id: asParameterId('inj-p'),
                name: 'qty',
                type: 'number',
                required: false,
                defaultValue: 1,
                description: 'Quantity requested.'
              }
            ]) as never,
            requiredStates: [],
            rules: (opts.rules ?? []) as never,
            invariants: [],
            effects: [],
            emittedEvents: [],
            transitions: [],
            scenarios: (opts.scenarios ?? []) as never
          }
        ]
      }
    ] as never
  });

  it('accepts a param reference in condition.right naming a declared parameter', () => {
    expect(validateReferenceIntegrity(withInjected({ rules: [paramRightRule('qty')] })).valid).toBe(
      true
    );
  });

  it('rejects a param reference naming a parameter the action does not have', () => {
    const result = validateReferenceIntegrity(withInjected({ rules: [paramRightRule('bogus')] }));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /parameter "bogus"/.test(e))).toBe(true);
    }
  });

  it('rejects a param reference in a surface rule, which has no parameter scope', () => {
    const result = validateReferenceIntegrity(
      withInjected({ surfaceRules: [paramRightRule('qty', 'inj-sr')] })
    );
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /no parameters/.test(e))).toBe(true);
    }
  });

  const paramWith = (extra: Record<string, unknown>) => [
    {
      id: asParameterId('inj-p'),
      name: 'qty',
      type: 'number',
      required: false,
      defaultValue: 1,
      description: 'Quantity requested.',
      ...extra
    }
  ];

  it('accepts a bindToStatePath that targets a declared surface path', () => {
    const feat = withInjected({ params: paramWith({ bindToStatePath: asStatePath('inj.count') }) });
    expect(validateReferenceIntegrity(feat).valid).toBe(true);
  });

  it('rejects a bindToStatePath that targets an undeclared path', () => {
    const feat = withInjected({ params: paramWith({ bindToStatePath: asStatePath('inj.nope') }) });
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /bindToStatePath "inj\.nope"/.test(e))).toBe(true);
    }
  });

  // A minimal, self-contained two-surface feature: surface "srf-a" declares
  // `order.total` (unshared), surface "srf-b" references it. Exercises the
  // prescriptive sharedWith message that names the declaring surface.
  const crossSurfaceFeature = (b: { effects?: unknown[]; params?: unknown[] }): Feature => ({
    id: asFeatureId('cross'),
    name: 'Cross',
    surfaces: [
      {
        id: asSurfaceId('srf-a'),
        name: 'Triage',
        type: 'screen',
        description: 'Declares the total.',
        stateDefinitions: [
          {
            id: asStateDefinitionId('a-total'),
            path: asStatePath('order.total'),
            type: 'number',
            defaultValue: 0,
            description: 'Order total.'
          }
        ],
        rules: [],
        invariants: [],
        transitions: [],
        actions: []
      },
      {
        id: asSurfaceId('srf-b'),
        name: 'Refund',
        type: 'screen',
        description: 'References the total without sharing it in.',
        stateDefinitions: [],
        rules: [],
        invariants: [],
        transitions: [],
        actions: [
          {
            id: asActionId('b-act'),
            name: 'Approve',
            intent: 'Approve the refund.',
            parameters: (b.params ?? []) as never,
            requiredStates: [],
            rules: [],
            invariants: [],
            effects: (b.effects ?? []) as never,
            emittedEvents: [],
            transitions: []
          }
        ]
      }
    ] as never,
    personas: [],
    resources: [],
    entities: [],
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z'
  });

  it('names the declaring surface and sharedWith when an effect writes an unshared path', () => {
    const feat = crossSurfaceFeature({
      effects: [
        { id: asEffectId('b-set'), type: 'set_state', path: asStatePath('order.total'), value: 1 }
      ]
    });
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      const msg = result.errors.find((e) => e.includes('order.total') && /sharedWith/.test(e));
      expect(msg).toBeDefined();
      expect(msg).toContain('srf-a');
      expect(msg).toContain('srf-b');
    }
  });

  it('names the declaring surface and sharedWith for an unshared bindToStatePath', () => {
    const feat = crossSurfaceFeature({
      params: [
        {
          id: asParameterId('b-amount'),
          name: 'amount',
          type: 'number',
          required: false,
          defaultValue: 0,
          description: 'Refund amount.',
          bindToStatePath: asStatePath('order.total')
        }
      ]
    });
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      const msg = result.errors.find((e) => /bindToStatePath/.test(e) && /sharedWith/.test(e));
      expect(msg).toBeDefined();
      expect(msg).toContain('srf-a');
    }
  });

  const scenario = (over: Record<string, unknown>) => ({
    id: asScenarioId('inj-sc'),
    name: 'A scenario',
    description: 'Scenario for reference-integrity tests.',
    stateOverrides: [],
    parameterOverrides: [],
    ...over
  });

  it('rejects a scenario stateOverride path not declared on any surface', () => {
    const feat = withInjected({
      scenarios: [scenario({ stateOverrides: [{ path: asStatePath('nope.here'), value: 1 }] })]
    });
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /stateOverride path "nope\.here"/.test(e))).toBe(true);
    }
  });

  it('rejects a scenario expectedTransition to an unknown surface, accepts a known one', () => {
    const bad = validateReferenceIntegrity(
      withInjected({ scenarios: [scenario({ expectedTransition: asSurfaceId('ghost') })] })
    );
    expect(bad.valid).toBe(false);
    if (!bad.valid) {
      expect(bad.errors.some((e) => /expectedTransition "ghost"/.test(e))).toBe(true);
    }
    const good = validateReferenceIntegrity(
      withInjected({ scenarios: [scenario({ expectedTransition: asSurfaceId('inj') })] })
    );
    expect(good.valid).toBe(true);
  });

  it('rejects a scenario expected-assertion path not declared on any surface', () => {
    const feat = withInjected({
      scenarios: [
        scenario({ expectedAssertions: [{ path: asStatePath('nope.assert'), operator: 'exists' }] })
      ]
    });
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /expected-assertion path "nope\.assert"/.test(e))).toBe(true);
    }
  });
});

describe('reference-integrity hardening (events, resources, personas, quantifiers)', () => {
  it('rejects a triggeredByEvent whose name is not a valid event name, catalog or not', () => {
    const feat: Feature = {
      ...storefrontFeature,
      surfaces: storefrontFeature.surfaces.map((s, i) =>
        i === 0
          ? {
              ...s,
              actions: s.actions.map((a, j) =>
                j === 0 ? ({ ...a, triggeredByEvent: 'Bad Name!' } as never) : a
              )
            }
          : s
      )
    };
    const result = validateFeature(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /triggeredByEvent/.test(e))).toBe(true);
    }
  });

  it('rejects an entity resourceId that does not resolve to a declared resource', () => {
    const feat: Feature = {
      ...storefrontFeature,
      entities: [
        {
          id: asEntityId('e1'),
          namespace: 'ghost',
          description: 'Entity with a dangling resource link.',
          fields: [],
          resourceId: asResourceId('nope-res')
        } as never
      ]
    };
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /resourceId "nope-res" does not resolve/.test(e))).toBe(true);
    }
  });

  it('rejects a persona stateOverride path not declared on any surface', () => {
    const feat: Feature = {
      ...storefrontFeature,
      personas: [
        {
          id: asPersonaId('p1'),
          name: 'Ghost',
          description: 'Persona with a bad override path.',
          stateOverrides: [{ path: asStatePath('nope.persona'), value: 1 }],
          parameterOverrides: []
        } as never
      ]
    };
    const result = validateReferenceIntegrity(feat);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /stateOverride path "nope\.persona"/.test(e))).toBe(true);
    }
  });

  // A self-contained surface with an array state and an action whose rule is an
  // all_match quantifier, so the body's outer references can be exercised.
  const withQuantifier = (rightPath: string): Feature => ({
    ...storefrontFeature,
    surfaces: [
      ...storefrontFeature.surfaces,
      {
        id: asSurfaceId('q'),
        name: 'Quant',
        type: 'screen',
        description: 'Surface for quantifier-body tests.',
        stateDefinitions: [
          {
            id: asStateDefinitionId('q-items'),
            path: asStatePath('q.items'),
            type: 'array',
            defaultValue: [],
            description: 'The list quantified over.'
          },
          {
            id: asStateDefinitionId('q-cap'),
            path: asStatePath('q.cap'),
            type: 'number',
            defaultValue: 0,
            description: 'An outer threshold the body may compare to.'
          }
        ] as never,
        rules: [
          {
            id: asRuleId('q-r'),
            category: 'validation',
            condition: {
              kind: 'all_match',
              overPath: asStatePath('q.items'),
              as: 'line',
              // `line.qty` is element-scoped (valid); the right compares to
              // `rightPath`, which the test flips between a declared outer path
              // and an undeclared one.
              where: {
                left: asStatePath('line.qty'),
                operator: 'greater_than',
                right: { kind: 'state', path: asStatePath(rightPath) }
              }
            },
            description: 'Every line qty must exceed the outer threshold.',
            effect: {
              id: asEffectId('q-e'),
              type: 'block_action',
              reason: 'A line is under the cap.',
              description: 'Rejects when any line is under the outer cap.'
            }
          }
        ] as never,
        invariants: [],
        transitions: [],
        actions: []
      }
    ] as never
  });

  it('accepts a quantifier body that references a declared outer path (element-scoped refs skipped)', () => {
    expect(validateReferenceIntegrity(withQuantifier('q.cap')).valid).toBe(true);
  });

  it('rejects a quantifier body that references an undeclared outer path', () => {
    const result = validateReferenceIntegrity(withQuantifier('q.ghost'));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.some((e) => /quantifier body references unknown state path "q\.ghost"/.test(e))).toBe(
        true
      );
    }
  });
});
