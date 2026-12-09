import { z } from 'zod';
import {
  addEffectToCapability,
  addOnBlockedEffectToCapability,
  removeEffectFromCapability,
  removeOnBlockedEffectFromCapability,
  updateEffectOnCapability,
  updateOnBlockedEffectOnCapability
} from '../../src/features/behavior-model/domain/services/FeatureTransforms';
import type { Effect } from '../../src/features/behavior-model/domain/value-objects/Effect';
import {
  asActionId,
  asEffectId,
  asFeatureId,
  asSurfaceId
} from '../../src/features/behavior-model/domain/value-objects/ids';
import { runMutation, type ToolDeps } from './_shared';

const effectSchemaDescription =
  'Discriminated by `type`: set_state{path,value,description} | show_message{message,tone?:info|success|warning|error,description} | emit_event{event,description} | block_action{reason,description} | allow_action{description} | transition_surface{target,description} | append_to_list{path,item,description} | remove_from_list{path,where?:{field,equals},value?,item?,description} | update_list_item{path,where:{field,equals},field,value,description} | invoke_operation{dependencyId,operation,resultPath?,resultValue?,description} | no_feedback{reason,description} (onBlocked:true ONLY). description is mandatory. no_feedback states that a blocked attempt shows nothing, on purpose, and `reason` says why (e.g. "background sync, nobody is watching"); the simulator treats it as a no-op. It is valid only among the onBlocked effects of an action and is refused anywhere else. Use it instead of inventing a show_message the product never displays; for an action no person fires, set `actor` on the action instead. invoke_operation calls an operation on a feature Dependency (charge a card, publish a message, ask a human); it writes the modeled return value to resultPath when given (like set_state) so rules/outcomes can branch on it, else it is a fire-and-forget call. The dependency operation holds the timeout/retry/idempotency contract; model a failure with an action outcome on the result. set_state.value (and append_to_list.item, the *.where.equals comparand, update_list_item.value) can be either a raw literal OR a structured Expression { kind:"literal"|"state"|"param"|"add"|"sub"|"mul"|"div"|"mod"|"min"|"max"|"neg", ... }. See add_action_rule description for the full AST. Example: value:{ kind:"add", left:{kind:"state",path:"player.vx"}, right:{kind:"param",name:"ax"} } writes vx+ax. The collection effects mutate an array-typed state path WITHOUT overwriting it: append_to_list pushes item; remove_from_list drops elements matching where{field,equals} (objects) or value (alias item; scalars/whole-object). Omit neither a value/item nor a where selector; conflicting item and value are refused; update_list_item sets `field` to value on every element matching where. Example: append_to_list{path:"cart.lines",item:{kind:"param",name:"line"}} then update_list_item{path:"cart.lines",where:{field:"productId",equals:{kind:"param",name:"productId"}},field:"qty",value:{kind:"param",name:"qty"}}. advance_time{by} moves the simulation clock (the reserved numeric path `clock.now`, seeded to 0 and readable from any surface) forward by `by` logical time units (never backward); model deadlines as conditions/invariants comparing a stored timestamp to clock.now (e.g. invariant "token valid": { left:"token.expiresAt", operator:"greater_than", right:{kind:"state",path:"clock.now"} }) and advance the clock via this effect or a scenario `timeAdvance` to drive past them. transition_surface accepts `targetRef` in apply_batch to point at a surface created earlier in the same batch (mirrors add_transition).';

const KNOWN_EFFECT_TYPES = [
  'set_state',
  'show_message',
  'emit_event',
  'block_action',
  'allow_action',
  'transition_surface',
  'append_to_list',
  'remove_from_list',
  'update_list_item',
  'advance_time',
  'invoke_operation',
  'no_feedback'
] as const;

const effectInputSchema = z
  .record(z.string(), z.unknown())
  .superRefine((effect, ctx) => {
    if (typeof effect.description !== 'string' || effect.description.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Effect description is required'
      });
    }
    // Validate type up-front so bad data can't land in storage and crash the
    // simulator later with "Cannot read properties of undefined (reading
    // 'blocked')". Common slip: writing "block" instead of "block_action".
    const type = (effect as { type?: unknown }).type;
    if (typeof type !== 'string' || !(KNOWN_EFFECT_TYPES as readonly string[]).includes(type)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Effect.type must be one of ${KNOWN_EFFECT_TYPES.join(', ')} (got ${JSON.stringify(type)})`
      });
    }
  })
  .describe(effectSchemaDescription);

export const registerEffectTools = (deps: ToolDeps): void => {
  const { server, ids } = deps;

  server.registerTool(
    'add_effect',
    {
      description:
        'Append Effect to an Action. By default it fires on action SUCCESS. Pass onBlocked:true to append to the action\'s onBlockedEffects instead — the fallback the simulator runs when the action is BLOCKED (state mutations are suppressed, but transition_surface / emit_event / show_message still fire), so a rejected action can still redirect or notify. When a blocked attempt is silent on purpose, say so with a `no_feedback{reason}` effect here: it satisfies the blocked-run check without a message that does not exist in the product. For conditional blocks themselves, use add_action_rule.',
      inputSchema: {
        featureId: z.string(),
        surfaceId: z.string(),
        actionId: z.string(),
        effect: effectInputSchema,
        onBlocked: z
          .boolean()
          .optional()
          .describe('Append to onBlockedEffects (the blocked-path fallback) instead of the success-path effects.')
      }
    },
    async ({ featureId, surfaceId, actionId, effect, onBlocked }) => {
      const built = {
        ...(effect as object),
        id: asEffectId((effect as { id?: string }).id ?? ids())
      } as unknown as Effect;
      return runMutation(
        deps,
        {
          featureId: asFeatureId(featureId),
          transform: (exp) =>
            (onBlocked ? addOnBlockedEffectToCapability : addEffectToCapability)(
              exp,
              asSurfaceId(surfaceId),
              asActionId(actionId),
              built
            )
        },
        { createdId: built.id }
      );
    }
  );

  server.registerTool(
    'update_effect',
    {
      description: 'Patch Effect fields. Id fixed. Pass onBlocked:true to target the action\'s onBlockedEffects list instead of its success-path effects.',
      inputSchema: {
        featureId: z.string(),
        surfaceId: z.string(),
        actionId: z.string(),
        effectId: z.string(),
        patch: z.record(z.string(), z.unknown()),
        onBlocked: z.boolean().optional()
      }
    },
    async ({ featureId, surfaceId, actionId, effectId, patch, onBlocked }) =>
      runMutation(deps, {
        featureId: asFeatureId(featureId),
        transform: (exp) =>
          (onBlocked ? updateOnBlockedEffectOnCapability : updateEffectOnCapability)(
            exp,
            asSurfaceId(surfaceId),
            asActionId(actionId),
            asEffectId(effectId),
            patch as Partial<Effect>
          )
      })
  );

  server.registerTool(
    'remove_effect',
    {
      description: 'Delete Effect from Action. Pass onBlocked:true to remove from the action\'s onBlockedEffects list instead of its success-path effects.',
      inputSchema: {
        featureId: z.string(),
        surfaceId: z.string(),
        actionId: z.string(),
        effectId: z.string(),
        onBlocked: z.boolean().optional()
      }
    },
    async ({ featureId, surfaceId, actionId, effectId, onBlocked }) =>
      runMutation(deps, {
        featureId: asFeatureId(featureId),
        transform: (exp) =>
          (onBlocked ? removeOnBlockedEffectFromCapability : removeEffectFromCapability)(
            exp,
            asSurfaceId(surfaceId),
            asActionId(actionId),
            asEffectId(effectId)
          )
      })
  );
};
