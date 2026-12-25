import type { Metadata } from "next";
import { Suspense } from "react";
import { TripClient } from "@/components/trips/TripClient";
import { Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Trip" };

export default function TripPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-12" /><Skeleton className="h-64" /></div>}>
      <TripClient />
    </Suspense>
  );
}
