"use client";

import { useState } from "react";
import { Dices, UserPlus } from "lucide-react";
import { Avatar, Badge, Button, Card, ConfirmDialog, FieldError, Input, Label, Modal, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiDelete, apiPatch, apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney } from "@/lib/calculations/money";
import { AVATAR_EMOJIS, FUN_NICKNAMES, MEMBER_COLORS } from "@/lib/constants/categories";
import type { TripDetail } from "@/types/api";
import type { TripMemberRecord } from "@/types";

export function MembersTab({
  detail, onChanged, addOpen, onAddOpenChange,
}: {
  detail: TripDetail;
  onChanged: () => void;
  addOpen: boolean;
  onAddOpenChange: (v: boolean) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(AVATAR_EMOJIS[2]);
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<TripMemberRecord | null>(null);
  const [roleTarget, setRoleTarget] = useState<TripMemberRecord | null>(null);
  const [newRole, setNewRole] = useState<"admin" | "member" | "viewer">("member");
  const currency = detail.trip.baseCurrency;
  const canManage = detail.role === "owner" || detail.role === "admin";
  const isOwner = detail.role === "owner";

  async function addMember() {
    setError(null);
    if (!name.trim()) {
      setError("Enter a name.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiPost<unknown>(`/api/trips/${detail.trip.id}/members`, {
        displayName: name.trim(),
        emoji,
        avatarColor: MEMBER_COLORS[(detail.members.length + 1) % MEMBER_COLORS.length],
        nickname: nickname.trim() || undefined,
      });
      toast(res.message ?? "The squad just got bigger!");
      setName("");
      setNickname("");
      onAddOpenChange(false);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeMember() {
    if (!removeTarget) return;
    setSaving(true);
    try {
      const res = await apiDelete<unknown>(`/api/trips/${detail.trip.id}/members/${removeTarget.id}`);
      toast(res.message ?? "Member removed.");
      setRemoveTarget(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function changeRole() {
    if (!roleTarget) return;
    setSaving(true);
    try {
      await apiPatch(`/api/trips/${detail.trip.id}/members/${roleTarget.id}`, { role: newRole });
      toast(`${roleTarget.displayName} is now ${newRole === "admin" ? "an admin" : `a ${newRole}`}.`);
      setRoleTarget(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {detail.members.filter((m) => m.status === "active").length} active member{detail.members.filter((m) => m.status === "active").length === 1 ? "" : "s"} · friends can join without an account
        </p>
        {canManage && (
          <Button size="sm" onClick={() => onAddOpenChange(true)}>
            <UserPlus className="h-4 w-4" /> Add member
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {detail.members.map((m) => {
          const b = detail.balances.find((x) => x.memberId === m.id);
          return (
            <Card key={m.id} className={m.status === "inactive" ? "opacity-60" : ""}>
              <div className="flex items-start gap-3">
                <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-bold">{m.displayName}</p>
                  {m.nickname && <p className="truncate text-xs text-brand-pink">&ldquo;{m.nickname}&rdquo;</p>}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone={m.role === "owner" ? "lime" : m.role === "admin" ? "purple" : "neutral"}>{m.role}</Badge>
                    {m.id === detail.currentMemberId && <Badge tone="blue">You</Badge>}
                    {m.isGuest && <Badge tone="amber">Guest</Badge>}
                    {m.status === "inactive" && <Badge tone="coral">Inactive</Badge>}
                  </div>
                </div>
              </div>
              {b && (
                <p className="mt-3 text-xs text-muted">
                  Paid {formatMoney(b.paidMinor, currency)} · Share {formatMoney(b.shareMinor, currency)} ·{" "}
                  <span className={b.netMinor > 0 ? "font-semibold text-brand-lime" : b.netMinor < 0 ? "font-semibold text-brand-coral" : "font-semibold text-muted"}>
                    {b.netMinor > 0 ? `Receives ${formatMoney(b.netMinor, currency)}` : b.netMinor < 0 ? `Pays ${formatMoney(-b.netMinor, currency)}` : "Settled ✅"}
                  </span>
                </p>
              )}
              {(canManage || m.id === detail.currentMemberId) && m.role !== "owner" && m.status === "active" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {isOwner && (
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() => {
                        setRoleTarget(m);
                        setNewRole(m.role === "admin" ? "member" : m.role === "member" ? "admin" : "member");
                      }}
                    >
                      Change role
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="text-brand-coral" onClick={() => setRemoveTarget(m)}>
                    {m.id === detail.currentMemberId ? "Leave trip" : "Remove"}
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Card className="text-xs leading-relaxed text-muted">
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-fg/80">Roles and permissions</p>
        <p><span className="font-semibold text-fg/80">Owner</span> manages everything, including deletion and ownership. <span className="font-semibold text-fg/80">Admin</span> adds members, expenses, games and reports. <span className="font-semibold text-fg/80">Member</span> adds expenses when allowed and records or confirms their own payments. <span className="font-semibold text-fg/80">Viewer</span> can look but never change money records.</p>
        <p className="mt-2">Removing a member keeps all their expenses, balances and payment history. They are marked inactive, never erased.</p>
        {detail.role === "member" && (
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setRemoveTarget(detail.members.find((m) => m.id === detail.currentMemberId) ?? null)}>
              Leave trip
            </Button>
            <span>You can leave after checking your outstanding balance.</span>
          </div>
        )}
      </Card>

      {/* Add member modal */}
      <Modal open={addOpen} onClose={() => onAddOpenChange(false)} title="Add a member" subtitle="No account needed. They get an avatar and their own balance." maxWidth="max-w-md">
        <div className="space-y-4">
          <div>
            <Label htmlFor="member-name">Name</Label>
            <Input id="member-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya" maxLength={40} />
          </div>
          <div>
            <Label>Avatar emoji</Label>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEmoji(e)}
                  aria-pressed={emoji === e}
                  className={`grid h-10 w-10 place-items-center rounded-xl text-lg transition ${emoji === e ? "bg-brand-lime text-ink" : "bg-surface-3 hover:bg-surface-3/70"}`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label htmlFor="member-nick">Fun nickname (optional)</Label>
                <Input id="member-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Budget Nawab" maxLength={40} />
              </div>
              <Button
                type="button"
                variant="soft"
                size="icon"
                aria-label="Suggest a random nickname"
                onClick={() => setNickname(FUN_NICKNAMES[Math.floor(Math.random() * FUN_NICKNAMES.length)])}
              >
                <Dices className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <FieldError>{error}</FieldError>
          <div className="flex gap-3">
            <Button variant="soft" className="flex-1" onClick={() => onAddOpenChange(false)}>Cancel</Button>
            <Button className="flex-1" onClick={addMember} loading={saving}>Add to squad</Button>
          </div>
        </div>
      </Modal>

      {/* Remove confirm */}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={removeMember}
        title={removeTarget?.id === detail.currentMemberId ? "Leave this trip?" : `Remove ${removeTarget?.displayName}?`}
        message={
          <>
            Financial history is kept. {removeTarget?.displayName} becomes inactive and their expenses and balances stay in the trip.
            {removeTarget && (() => {
              const b = detail.balances.find((x) => x.memberId === removeTarget.id);
              if (!b || b.netMinor === 0) return null;
              return (
                <span className="mt-2 block font-semibold text-brand-coral">
                  Current outstanding balance: {formatMoney(Math.abs(b.netMinor), currency)} ({b.netMinor < 0 ? "they owe" : "they should receive"}).
                </span>
              );
            })()}
          </>
        }
        confirmLabel={removeTarget?.id === detail.currentMemberId ? "Leave trip" : "Remove member"}
        danger
        loading={saving}
      />

      {/* Role modal */}
      <Modal open={Boolean(roleTarget)} onClose={() => setRoleTarget(null)} title={`Role for ${roleTarget?.displayName}`} maxWidth="max-w-sm">
        <Label htmlFor="role-select">Trip role</Label>
        <Select id="role-select" value={newRole} onChange={(e) => setNewRole(e.target.value as "admin" | "member" | "viewer")}>
          <option value="admin">Admin — manage members, expenses, games, reports</option>
          <option value="member">Member — add expenses and own payments</option>
          <option value="viewer">Viewer — read-only access</option>
        </Select>
        <div className="mt-5 flex gap-3">
          <Button variant="soft" className="flex-1" onClick={() => setRoleTarget(null)}>Cancel</Button>
          <Button className="flex-1" onClick={changeRole} loading={saving}>Save role</Button>
        </div>
      </Modal>
    </div>
  );
}
