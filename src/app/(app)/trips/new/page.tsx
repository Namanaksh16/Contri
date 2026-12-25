import type { Metadata } from "next";
import TripWizardPage from "./TripWizard";

export const metadata: Metadata = { title: "New Trip" };

export default function NewTripPage() {
  return <TripWizardPage />;
}
