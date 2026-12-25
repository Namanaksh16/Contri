import type { Metadata } from "next";
import { WrappedClient } from "@/components/trips/WrappedClient";

export const metadata: Metadata = { title: "Contri Wrapped" };

export default function WrappedPage() {
  return <WrappedClient />;
}
