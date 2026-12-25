import { redirect } from "next/navigation";
import { getCurrentUser, sanitizeUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const safe = sanitizeUser(user);
  return (
    <AppShell
      user={{
        id: safe.id,
        fullName: safe.fullName,
        username: safe.username,
        avatarColor: safe.avatarColor,
        favoriteEmoji: safe.favoriteEmoji,
        isDemo: safe.isDemo,
      }}
    >
      {children}
    </AppShell>
  );
}
