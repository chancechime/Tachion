export type PropertyType =
  'title' | 'rich_text' | 'url' | 'date' | 'status' | 'select' | 'multi_select' | 'number' | string;

export interface NormalizedProperty {
  type: PropertyType;
  /** Option names exactly as Notion returns them (trailing spaces kept). */
  options: string[];
  /** Relation columns: data source ID of the database they point at. */
  relatedTo?: string;
  /** Option name -> Notion color name. Missing in schemas cached before tiles had colors. */
  colors?: Record<string, string>;
  /** Status columns: Notion's groups (To-do, In progress, Complete) with their options. */
  groups?: { name: string; options: string[] }[];
}

export interface NormalizedSchema {
  dataSourceId: string;
  title: string;
  properties: Record<string, NormalizedProperty>;
  fetchedAt: number;
}

/** Location options that describe work arrangement rather than a place. */
export const WORK_TYPES = ['Hybrid', 'Remote', 'On-site'];

/** Case- and whitespace-insensitive key used to match text against option names. */
export function optionKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_]+/g, ' ')
    .trim();
}

/** Finds the existing option matching `text`, ignoring case and spacing. */
export function matchOption(options: string[], text: string): string | undefined {
  const k = optionKey(text);
  if (!k) return undefined;
  return options.find((o) => optionKey(o) === k);
}

/**
 * Existing options that share the most words with `current`, best first (ties keep the list's
 * order). The current value itself and options without a shared word are left out.
 */
export function closestOptions(options: string[], current: string, n = 3): string[] {
  const key = optionKey(current);
  const words = new Set(key.split(' ').filter(Boolean));
  return options
    .filter((o) => optionKey(o) !== key)
    .map((option) => ({
      option,
      shared: new Set(optionKey(option).split(' ')).intersection(words).size,
    }))
    .filter((o) => o.shared > 0)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, n)
    .map((o) => o.option);
}

export function optionsOf(schema: NormalizedSchema | null | undefined, prop: string): string[] {
  return schema?.properties[prop]?.options ?? [];
}

export function splitLocationOptions(options: string[]): { workTypes: string[]; cities: string[] } {
  const workKeys = WORK_TYPES.map(optionKey);
  const workTypes: string[] = [];
  const cities: string[] = [];
  for (const o of options) (workKeys.includes(optionKey(o)) ? workTypes : cities).push(o);
  return { workTypes, cities };
}
