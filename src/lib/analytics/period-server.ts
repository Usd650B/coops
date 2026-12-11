import "server-only";
import { cookies } from "next/headers";
import {
  isPeriodKey,
  PERIOD_COOKIE,
  resolvePeriod,
  type Period,
  type PeriodKey,
} from "./period";

/** The reporting period for a page: ?p= when the link carries one, else the top bar's choice. */
export async function pagePeriodKey(
  fromUrl?: string | string[],
): Promise<PeriodKey> {
  if (isPeriodKey(fromUrl)) return fromUrl;
  const saved = (await cookies()).get(PERIOD_COOKIE)?.value;
  return isPeriodKey(saved) ? saved : "30d";
}

export async function pagePeriod(fromUrl?: string | string[]): Promise<Period> {
  return resolvePeriod(await pagePeriodKey(fromUrl));
}
