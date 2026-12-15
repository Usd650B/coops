import {
  DURATION_BANDS,
  formatRate,
  tierLabel,
  type PricingTier,
} from "@/lib/pricing/calculate";
import { cn } from "@/lib/utils";

/**
 * The price list: one row per monthly volume tier, one column per call length. Used on the
 * pricing page and in billing settings so customers always see the same table.
 */
export function RateTable({
  tiers,
  enterpriseFromCalls,
  discountPct = 0,
  highlight,
  className,
}: {
  tiers: PricingTier[];
  enterpriseFromCalls?: number;
  /** Shows rates with this discount taken off (annual plans). */
  discountPct?: number;
  /** Marks a tier row and a band column, e.g. the customer's current ones. */
  highlight?: { minCalls?: number; band?: number };
  className?: string;
}) {
  const sorted = [...tiers].sort((a, b) => a.minCalls - b.minCalls);
  const factor = 1 - discountPct / 100;
  const label = (t: PricingTier, last: boolean) => {
    if (!last || enterpriseFromCalls === undefined) return tierLabel(t);
    return `${t.minCalls.toLocaleString("en-US")} – ${enterpriseFromCalls.toLocaleString("en-US")}`;
  };
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">
          Price per scored call in US dollars, by monthly volume and call length
        </caption>
        <thead>
          <tr className="text-muted-foreground border-b text-left text-xs">
            <th scope="col" className="py-2 pr-4 font-medium">
              Calls a month
            </th>
            {DURATION_BANDS.map((b, i) => (
              <th
                key={b.label}
                scope="col"
                className={cn(
                  "py-2 pl-3 text-right font-medium",
                  highlight?.band === i && "text-foreground",
                )}
              >
                {b.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y tabular-nums">
          {sorted.map((t, ti) => {
            const current = highlight?.minCalls === t.minCalls;
            return (
              <tr
                key={t.minCalls}
                className={cn(current && "bg-brand-soft/60")}
              >
                <th scope="row" className="py-2.5 pr-4 text-left font-normal">
                  {label(t, ti === sorted.length - 1)}
                  {current && (
                    <span className="text-brand-ink ml-2 text-xs font-medium">
                      Your tier
                    </span>
                  )}
                </th>
                {t.bandRatesUsd.map((r, i) => (
                  <td
                    key={i}
                    className={cn(
                      "py-2.5 pl-3 text-right",
                      current &&
                        highlight?.band === i &&
                        "text-brand-ink font-semibold",
                    )}
                  >
                    {formatRate(r * factor)}
                  </td>
                ))}
              </tr>
            );
          })}
          {enterpriseFromCalls !== undefined && (
            <tr>
              <th scope="row" className="py-2.5 pr-4 text-left font-normal">
                Over {enterpriseFromCalls.toLocaleString("en-US")}
              </th>
              <td
                colSpan={DURATION_BANDS.length}
                className="text-muted-foreground py-2.5 pl-3 text-right"
              >
                Custom quote
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
