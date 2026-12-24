export type PropertyType =
  'title' | 'rich_text' | 'url' | 'date' | 'status' | 'select' | 'multi_select' | 'number' | string;

export interface NormalizedProperty {
  type: PropertyType;
  /** Option names exactly as Notion returns them (trailing spaces kept). */
  options: string[];
  /** Relation columns: data source ID of the database they point at. */
  relatedTo?: string;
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
