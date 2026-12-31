import type { ReactNode } from 'react';
import type { FieldKey } from '@/lib/fields';
import { matchOption, optionKey } from '@/lib/schema';
import { tierBars } from '@/lib/visuals';
import { OptionDot } from '../FieldIcon';
import { TierBars } from './TierBars';

const WORK_PATHS: Record<string, string> = {
  remote: 'M2.5 9L9 3.5 15.5 9M4.5 8v6.5h9V8M9 14.5V11',
  hybrid: 'M3 6.5h11M11 3.5l3 3-3 3M15 11.5H4M7 8.5l-3 3 3 3',
  'on site': 'M4 15V3h7v12M11 7h3.5v8M2.5 15h13M6.5 6h2M6.5 9h2M6.5 12h2',
  onsite: 'M4 15V3h7v12M11 7h3.5v8M2.5 15h13M6.5 6h2M6.5 9h2M6.5 12h2',
};

function WorkIcon({ type }: { type: string }) {
  const d = WORK_PATHS[optionKey(type)];
  return d ? (
    <svg className="work-icon" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
      <path d={d} />
    </svg>
  ) : null;
}

/** The small picture beside an option's name: tier bars, a work type icon, or Notion's color. */
export function optionMark(
  key: FieldKey,
  options: string[],
  colors?: Record<string, string>,
): (option: string) => ReactNode {
  return (option) => {
    if (!option) return null;
    if (key === 'workType') return <WorkIcon type={option} />;
    const saved = matchOption(options, option) ?? option;
    if (key === 'tier') {
      const at = options.indexOf(saved);
      return at < 0 ? null : (
        <TierBars filled={tierBars(at, options.length)} count={options.length} />
      );
    }
    return <OptionDot color={colors?.[saved]} />;
  };
}
