import { useState } from "react";
import { Check, Eraser, Link2, Mic, MicOff, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "react-toastify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { inviteUrl } from "@/app/apis";
import { copyText } from "@/utils/media";
import { CreateGroupDialog, InviteFriendDialog } from "./GroupDialogs";

export function GroupPttBar({
  currentUser,
  groups,
  activeGroup,
  ptt,
  onSwitchGroup,
  onCreateGroup,
  onInviteFriend,
  onClearGroup,
  onDeleteGroup,
  clearPending,
  deletePending,
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleCopyInvite = async () => {
    if (!activeGroup?.invite_code) return;
    try {
      await copyText(inviteUrl(activeGroup.invite_code));
      setCopiedInvite(true);
      toast.success("Invite link copied to clipboard");
      setTimeout(() => setCopiedInvite(false), 1500);
    } catch {
      toast.error("Could not copy invite link");
    }
  };

  const onlineText = ptt.activeSpeaker
    ? `@${ptt.activeSpeaker} talking…`
    : `Online (${Math.max(1, ptt.onlineUsers.length)}): ${ptt.onlineUsers.join(", ") || currentUser || "you"}`;

  return (
    <>
      <Card className="py-0">
        <CardContent className="space-y-3 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={activeGroup ? String(activeGroup.id) : "personal"}
              onValueChange={(v) => onSwitchGroup(v === "personal" ? null : Number(v))}
            >
              <SelectTrigger className="h-8 w-52 text-xs font-medium" aria-label="Select space or group">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="personal">Personal (Only me)</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={String(g.id)}>
                    Group: {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              New group
            </Button>

            <Separator orientation="vertical" className="hidden h-5 sm:block" />

            <Button
              type="button"
              variant={ptt.isTalking ? "destructive" : "secondary"}
              size="sm"
              className="h-8 select-none"
              onPointerDown={(e) => {
                e.preventDefault();
                ptt.startTalk();
              }}
              onPointerUp={ptt.stopTalk}
              onPointerCancel={ptt.stopTalk}
              title="Hold T key or press and hold to talk live"
            >
              {ptt.isTalking ? <Mic className="size-3.5 animate-pulse" /> : <MicOff className="size-3.5" />}
              {ptt.isTalking ? "Talking (release)" : "Hold to talk"}
              {!ptt.isTalking && <Kbd className="ml-1">T</Kbd>}
            </Button>

            <StatusBadge
              label={onlineText}
              tone={ptt.activeSpeaker ? "success" : "neutral"}
              className="max-w-full truncate text-xs"
            />

            {activeGroup && (
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Button type="button" variant="outline" size="sm" className="h-8" onClick={handleCopyInvite}>
                  {copiedInvite ? <Check className="size-3.5" /> : <Link2 className="size-3.5" />}
                  {copiedInvite ? "Copied" : "Invite link"}
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setInviteOpen(true)}>
                  <UserPlus className="size-3.5" />
                  Add member
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setConfirmClear(true)}>
                  <Eraser className="size-3.5" />
                  Clear
                </Button>
                {activeGroup.role === "owner" && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </Button>
                )}
              </div>
            )}
          </div>

          {activeGroup?.members?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
              <span className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="size-3.5" />
                Members ({activeGroup.members.length}):
              </span>
              {activeGroup.members.map((m) => (
                <Badge key={m} variant="secondary" className="font-mono text-[11px]">
                  @{m}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {createOpen && (
        <CreateGroupDialog
          onCreate={(name) => onCreateGroup(name)}
          onClose={() => setCreateOpen(false)}
        />
      )}

      {inviteOpen && activeGroup && (
        <InviteFriendDialog
          groupName={activeGroup.name}
          onInvite={(username) => onInviteFriend(activeGroup?.id, username)}
          onClose={() => setInviteOpen(false)}
        />
      )}

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={`Clear all items and chat in "${activeGroup?.name ?? "group"}"?`}
        description="This permanently deletes every shared file, note, and message in this group."
        confirmLabel="Clear group"
        destructive
        loading={clearPending}
        onConfirm={async () => {
          await onClearGroup(activeGroup?.id);
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete group "${activeGroup?.name ?? "group"}"?`}
        description="This permanently deletes the group, its membership list, and all shared items and chat messages."
        confirmLabel="Delete group"
        destructive
        loading={deletePending}
        onConfirm={async () => {
          await onDeleteGroup(activeGroup?.id);
        }}
      />
    </>
  );
}

export default GroupPttBar;
