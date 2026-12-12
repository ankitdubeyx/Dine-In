import type { VegTag } from '@/lib/types';

export function VegBadge({ vegTag }: { vegTag: VegTag }) {
  const colorClass =
    vegTag === 'veg'
      ? 'border-secondary text-secondary'
      : 'border-tertiary text-tertiary';
  const dotClass = vegTag === 'veg' ? 'bg-secondary' : 'bg-tertiary';
  const label =
    vegTag === 'veg' ? 'Vegetarian' : vegTag === 'egg' ? 'Contains Egg' : 'Non-Veg';

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] border-2 shrink-0 ${colorClass}`}
    >
      <span className={`w-2 h-2 rounded-full ${dotClass}`} />
    </span>
  );
}
