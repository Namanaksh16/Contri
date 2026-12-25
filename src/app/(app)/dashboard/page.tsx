import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardClient } from "./DashboardClient";
import { Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-36" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>}>
      <DashboardClient />
    </Suspense>
  );
}
