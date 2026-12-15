/**
 * Shown the moment someone moves to another page, while the server prepares it. The sidebar and
 * top bar stay put; only the page area is replaced by this outline of a page.
 */
export default function Loading() {
  const bar = "bg-muted animate-pulse rounded-md motion-reduce:animate-none";
  return (
    <div
      role="status"
      aria-live="polite"
      className="px-4 pt-6 pb-10 sm:px-6 lg:px-8"
    >
      <span className="sr-only">Loading the page</span>
      <div aria-hidden="true" className="grid gap-5">
        <div className="grid gap-2">
          <div className={`${bar} h-3 w-28`} />
          <div className={`${bar} h-8 w-56`} />
          <div className={`${bar} h-3.5 w-80 max-w-full`} />
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-card grid gap-3 rounded-xl border p-4">
              <div className={`${bar} h-3 w-24`} />
              <div className={`${bar} h-7 w-16`} />
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="bg-card grid gap-3 rounded-xl border p-5 lg:col-span-7">
            <div className={`${bar} h-4 w-36`} />
            <div className={`${bar} h-48 w-full`} />
          </div>
          <div className="bg-card grid content-start gap-3 rounded-xl border p-5 lg:col-span-5">
            <div className={`${bar} h-4 w-28`} />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${bar} h-8 w-full`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
