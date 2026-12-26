/**
 * UNWRAPPING A LIST RESPONSE, IN ONE PLACE.
 *
 * The API returns a list either bare or inside an envelope, and the envelope's key is not
 * consistent across endpoints — `data`, `items`, `results`, and `plots` on one of them. This
 * function is the single answer to "where is the array".
 *
 * WHY IT IS HERE AND NOT COPIED INTO A PAGE. It used to be re-declared inside the component
 * body of eight pages, in four variants that disagreed about the wire format: three unwrapped
 * only `data`, two added `items` and `results`, three added `plots`. A response shaped
 * `{ items: [...] }` therefore rendered correctly on Plots, Herds, Organizations and Insurance
 * Units, and rendered EMPTY on New Policy, Invitations and Organization Detail. "This partner
 * has no policies" could be a copy-paste artefact rather than a fact — on screens a platform
 * admin uses to assess an insurer.
 *
 * If a new endpoint invents another key, add it here, once. Do not re-declare this in a page:
 * a local copy is how the variants happened.
 */

/** The envelope keys seen in the wild, in the order they are tried. */
const LIST_KEYS = ['data', 'items', 'results', 'plots'] as const;

/**
 * The array inside `value`, however it is wrapped, or `[]` when there is not one.
 *
 * Returns `[]` rather than throwing or returning null: a list screen with nothing to show is a
 * normal state, and every call site renders an empty list the same way. It does NOT distinguish
 * "the server sent an empty list" from "the server sent something unexpected" — if a caller
 * needs that difference, check the response before calling this.
 */
export function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of LIST_KEYS) {
      const nested = record[key];
      if (Array.isArray(nested)) return nested as T[];
    }
  }
  return [];
}
