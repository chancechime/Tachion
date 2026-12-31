import { payBar, shortMoney, type PayRange } from '@/lib/visuals';

const dollars = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * Where the posting's pay sits between round amounts just outside it, with a mark at the amount you save.
 * One amount shows as a dot. Read only.
 */
export function PayBar({ range, amount }: { range: PayRange; amount?: number | null }) {
  const { min, max } = range;
  const { start, end, left, width, mark } = payBar(range, amount);
  const amounts = min === max ? dollars(min) : `${dollars(min)} to ${dollars(max)}`;
  return (
    <span className="pay-bar" role="img" aria-label={`${amounts} a year`}>
      <span className="pay-axis">
        <span
          className={`pay-fill${width ? '' : ' point'}`}
          style={{ left: `${left}%`, width: width ? `${width}%` : undefined }}
        />
        {mark !== undefined && <span className="pay-mark" style={{ left: `${mark}%` }} />}
      </span>
      <span className="pay-ends">
        <span>{shortMoney(start)}</span>
        <span>{shortMoney(end)}</span>
      </span>
    </span>
  );
}
