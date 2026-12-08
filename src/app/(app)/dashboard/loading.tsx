import { Skeleton } from "@/components/dashboard/Primitives";

/** Skeleton while the dashboard's analytics load. */
export default function Loading() {
  return (
    <div className="space-y-10" role="status" aria-label="Loading your dashboard">
      <div className="space-y-3"><Skeleton className="h-4 w-32" /><Skeleton className="h-9 w-72" /><Skeleton className="h-4 w-96 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="card space-y-3 p-5"><Skeleton className="h-4 w-24" /><Skeleton className="h-8 w-16" /><Skeleton className="h-3 w-32" /></div>)}
      </div>
      <div className="card space-y-4"><Skeleton className="h-5 w-40" />{[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-4 lg:col-span-2"><Skeleton className="h-5 w-32" /><Skeleton className="h-56 w-full" /></div>
        <div className="card space-y-4"><Skeleton className="h-5 w-32" /><Skeleton className="mx-auto h-40 w-40 rounded-pill" /></div>
      </div>
      <div className="card space-y-3"><Skeleton className="h-5 w-40" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
      <span className="sr-only">Loading your dashboard…</span>
    </div>
  );
}
