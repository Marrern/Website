const SkeletonBlock = ({ className = '' }) => (
  <div aria-hidden="true" className={`animate-pulse rounded-lg bg-gray-200 ${className}`} />
);

export const ListingGridSkeleton = ({ count = 6, columns = 'sm:grid-cols-2 lg:grid-cols-3' }) => (
  <div role="status" aria-label="Loading listings" className={`grid grid-cols-1 gap-4 ${columns}`}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <SkeletonBlock className="aspect-[4/3] w-full rounded-none" />
        <div className="space-y-3 p-4">
          <SkeletonBlock className="h-4 w-4/5" />
          <SkeletonBlock className="h-5 w-2/5" />
          <div className="flex items-center gap-2 pt-1">
            <SkeletonBlock className="h-7 w-7 rounded-full" />
            <SkeletonBlock className="h-3 w-1/3" />
          </div>
        </div>
      </div>
    ))}
    <span className="sr-only">Loading listings…</span>
  </div>
);

export const CategoryGridSkeleton = ({ count = 8 }) => (
  <div role="status" aria-label="Loading categories" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="rounded-2xl border border-gray-200 bg-white p-4">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBlock className="h-4 w-3/4" />
            <SkeletonBlock className="h-3 w-1/2" />
          </div>
        </div>
      </div>
    ))}
    <span className="sr-only">Loading categories…</span>
  </div>
);

export const ConversationListSkeleton = ({ count = 5 }) => (
  <div role="status" aria-label="Loading conversations" className="space-y-1 p-2">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex items-center gap-3 rounded-lg p-2">
        <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <SkeletonBlock className="h-4 w-3/5" />
          <SkeletonBlock className="h-3 w-4/5" />
        </div>
        <SkeletonBlock className="h-3 w-12" />
      </div>
    ))}
    <span className="sr-only">Loading conversations…</span>
  </div>
);

export const PageCardSkeleton = ({ count = 3 }) => (
  <div role="status" aria-label="Loading content" className="space-y-5">
    <SkeletonBlock className="h-8 w-2/5" />
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-2xl border border-gray-200 bg-white p-4">
          <SkeletonBlock className="mb-4 h-32 w-full" />
          <SkeletonBlock className="mb-3 h-4 w-3/4" />
          <SkeletonBlock className="h-3 w-1/2" />
        </div>
      ))}
    </div>
    <span className="sr-only">Loading content…</span>
  </div>
);
