import type { ProverHost, ProjectChangeInput } from '../ProverPort';
export async function composeProjectChange(host: ProverHost, input: ProjectChangeInput) {
  const members = input.owner ? await host.features.loadMany(input.owner.featureIds) : [input.before];
  const before = new Map(members.map((f) => [String(f.id), f]));
  before.set(input.featureId, input.before);
  const after = new Map(before);
  if (input.remove) after.delete(input.featureId);
  else after.set(input.featureId, input.after);
  const changed = new Set([input.featureId]);
  for (const change of input.contextChanges ?? []) {
    let id = change.featureId;
    if (!change.blank) id = await host.features.resolveId(id);
    if (changed.has(id)) throw new Error(`Several drafts change feature ${id}; combine them into one ordered behavior model before verification.`);
    changed.add(id);
    if (!change.blank && !before.has(id)) throw new Error(`Context feature ${id} is not in this project.`);
    if (change.blank && after.has(id)) throw new Error(`Context feature ${id} already exists.`);
    if (change.remove) {
      if (change.operations?.length) throw new Error(`Removed context feature ${id} also has operations.`);
      if (!after.delete(id)) throw new Error(`Context feature ${id} was already removed.`);
      continue;
    }
    const base = change.blank ? host.features.blank(id, 'New feature') : after.get(id);
    if (!base) throw new Error(`Context feature ${id} was removed before its amendment.`);
    if (!change.operations?.length) throw new Error(`Context feature ${id} has no operations.`);
    const tried = host.features.tryChange(base, change.operations, change.mintedIds);
    if (tried.ok === false) throw new Error(tried.errors.join('; '));
    after.set(id, tried.after);
  }
  const rulesBefore = input.owner?.projectInvariants ?? [];
  let rulesAfter = rulesBefore;
  if (input.projectOperations?.length) {
    if (!input.owner) throw new Error('A project is required to compare changed project rules.');
    const tried = await host.projects.tryChange(input.owner.id, input.projectOperations);
    if (tried.ok === false) throw new Error(tried.errors.join('; '));
    rulesAfter = tried.projectInvariants;
  }
  return { before, after, rulesBefore, rulesAfter };
}
