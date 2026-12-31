import { payBar, shortMoney, type PayRange } from '@/lib/visuals';

const dollars = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Where the pay sits between $0 and a round top. One amount shows as a dot. Read only. */
export function PayBar({ range }: { range: PayRange }) {
  const { min, max } = range;
  const { left, width, end } = payBar(range);
  const amounts = min === max ? dollars(min) : `${dollars(min)} to ${dollars(max)}`;
  return (
    <span className="pay-bar" role="img" aria-label={`${amounts} a year`}>
      <span className="pay-axis">
        <span
          className={`pay-fill${width ? '' : ' point'}`}
          style={{ left: `${left}%`, width: width ? `${width}%` : undefined }}
        />
      </span>
      <span className="pay-ends">
        <span>$0</span>
        <span>{shortMoney(end)}</span>
      </span>
    </span>
  );
}
