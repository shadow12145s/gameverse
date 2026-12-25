export function GameCardSkeleton() {
  return (
    <div className="gv-panel overflow-hidden">
      <div className="gv-skeleton aspect-[16/10] w-full rounded-none" />
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="gv-skeleton h-4 w-20 rounded-full" />
          <div className="gv-skeleton h-4 w-16 rounded-full" />
        </div>
        <div className="gv-skeleton h-5 w-3/4" />
        <div className="gv-skeleton h-3.5 w-full" />
        <div className="gv-skeleton h-3.5 w-2/3" />
        <div className="flex gap-2 pt-2">
          <div className="gv-skeleton h-9 flex-1" />
          <div className="gv-skeleton h-9 w-24" />
        </div>
      </div>
    </div>
  );
}

export function GameGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <GameCardSkeleton key={i} />
      ))}
    </div>
  );
}
