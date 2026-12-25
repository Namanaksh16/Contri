"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { apiPost, errorMessage } from "@/lib/client/api";
import { useToast } from "@/components/providers";

export default function JoinTripPage() {
  const params = useParams<{ tripId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const tripId = params.tripId;
  const token = searchParams.get("token") ?? "";
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(true);

  useEffect(() => {
    if (!tripId || !token) {
      setError("This invite link is missing its token.");
      setJoining(false);
      return;
    }

    let cancelled = false;
    apiPost<{ tripId: string; alreadyMember: boolean }>(`/api/trips/${tripId}/join`, { token })
      .then((res) => {
        if (cancelled) return;
        toast(res.data.alreadyMember ? "You're already in this trip!" : "Joined the trip! 🎉");
        router.replace(`/trips/${tripId}?joined=1`);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = errorMessage(err);
        if (msg.toLowerCase().includes("sign in")) {
          const nextPath = `/trips/${tripId}/join?token=${encodeURIComponent(token)}`;
          router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
          return;
        }
        setError(msg);
        setJoining(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tripId, token, router, toast]);

  if (joining) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-12">
        <Card className="space-y-3 text-center">
          <p className="font-display text-2xl font-bold">Joining trip…</p>
          <p className="text-sm text-muted">Adding you to the squad.</p>
          <Skeleton className="h-12" />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-12">
      <EmptyState
        emoji="🔗"
        title="Could not join trip"
        hint={error ?? "The invite link may be invalid."}
        action={<Link href="/dashboard"><Button>Back to dashboard</Button></Link>}
      />
    </div>
  );
}
