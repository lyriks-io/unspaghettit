/**
 * The public surface of the behavior-digest feature: what other features may import from it.
 * Another feature imports `$features/behavior-digest`, never a file inside this folder.
 */
export { digestHasContent } from './domain/DigestSpec';
export type { DigestDetailLevel, DigestSpec } from './domain/DigestSpec';
export type { DigestScopeRef } from './domain/ports/DigestProjector';
export { buildDigest } from './domain/services/buildDigest';
export { markdownDigestExporter } from './infrastructure/exporters/MarkdownDigestExporter';
