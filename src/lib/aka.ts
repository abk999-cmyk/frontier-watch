// Internal model names ("Model 7", codenames, pre-train names) shown beside consumer names.
// Pure: no React, no DOM. The evidence for each name lives in core.json (Model.aka).
import type { InternalName } from '../../shared/types.ts';

export type Aka = Pick<InternalName, 'name' | 'kind' | 'status'>;

export const AKA_KIND_LABEL: Record<InternalName['kind'], string> = {
  internal: 'Internal name',
  codename: 'Codename',
  pretrain: 'Base model',
  preview: 'Test name',
};

/** The quiet label next to a consumer name: "Model 7", "Doug base", "Orion, reported". */
export function akaLabel(a: Aka): string {
  const name = a.kind === 'pretrain' ? `${a.name} base` : a.name;
  return a.status === 'reported' ? `${name}, reported` : name;
}

/** The one name worth showing in a row: the first confirmed one, else the first reported one.
 *  Stealth test names ("gpt2-chatbot") and disputed names stay in the model sheet and search. */
export function primaryAka<T extends Aka>(list: readonly T[] | undefined): T | undefined {
  const own = list?.filter((a) => a.kind !== 'preview' && a.status !== 'disputed');
  return own?.find((a) => a.status === 'confirmed') ?? own?.[0];
}

/** Tooltip and screen-reader text listing every name: "Internal name: Model 7 (confirmed)". */
export function akaTitle(list: readonly Aka[]): string {
  return list.map((a) => `${AKA_KIND_LABEL[a.kind]}: ${a.name} (${a.status})`).join('\n');
}

/** Searchable text, so typing "Model 7" or "Orion" finds the consumer model. */
export const akaSearch = (list: readonly Aka[] | undefined): string => list?.map((a) => a.name).join(' ') ?? '';
