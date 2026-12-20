import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { MessageSquare, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { TextAreaField } from "@/components/FormFields";
import { EmptyState, ErrorState } from "@/components/States";
import { useChatMessages, useRemoveMessage, useSendMessage } from "@/app/query/useShare";
import { chatMessageSchema } from "@/utils/schemas/share";

export function ChatSidebar({ currentUser, activeGroup }) {
  const { data, isLoading, isError, error, refetch } = useChatMessages();
  const sendMessage = useSendMessage();
  const removeMessage = useRemoveMessage();

  const [deletingMsg, setDeletingMsg] = useState(null);
  const [draftRequest, setDraftRequest] = useState(null);
  const endRef = useRef(null);

  const messages = useMemo(() => data?.messages || [], [data]);

  const form = useForm({
    resolver: zodResolver(chatMessageSchema),
    mode: "onSubmit",
    defaultValues: { body: "" },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const handleSend = async ({ body }) => {
    const clean = body.trim();
    if (!clean) return;
    const reqId = draftRequest?.body === clean ? draftRequest.id : crypto.randomUUID();
    if (draftRequest?.body !== clean) {
      setDraftRequest({ body: clean, id: reqId });
    }
    try {
      await sendMessage.mutateAsync({
        name: currentUser || "anonymous",
        body: clean,
        requestId: reqId,
      });
      setDraftRequest(null);
      form.reset();
    } catch {
      // keep draftRequest for idempotent retry
    }
  };

  return (
    <>
      <Card className="flex flex-col lg:sticky lg:top-20">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="size-4 text-muted-foreground" />
            {activeGroup ? `${activeGroup.name} chat` : "Personal chat"}
          </CardTitle>
          <CardDescription>
            {activeGroup ? "Visible to members of this group." : "Private notes & chat visible only to you."}
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          <ScrollArea className="h-[340px] rounded-lg border bg-muted/30 p-3">
            {isError ? (
              <ErrorState title="Chat unavailable" message={error?.message} onRetry={refetch} />
            ) : isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="space-y-1.5">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-4 w-full" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <EmptyState
                className="border-0 py-10"
                icon={MessageSquare}
                title="No messages yet"
                description="Send a quick message or link below."
              />
            ) : (
              <div className="space-y-3">
                {messages.map((msg) => {
                  const timeLabel = (() => {
                    try {
                      return format(new Date(msg.created), "hh:mm a");
                    } catch {
                      return "";
                    }
                  })();
                  return (
                    <div key={msg.id} className="group rounded-md border bg-card px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-xs font-semibold">@{msg.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground tabular-nums">{timeLabel}</span>
                          {Boolean(msg.mine) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-6 text-muted-foreground hover:text-destructive"
                              onClick={() => setDeletingMsg(msg)}
                              aria-label="Delete message"
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-sm leading-snug break-words whitespace-pre-wrap">{msg.body}</p>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>
            )}
          </ScrollArea>

          <form
            id="chat-form"
            noValidate
            onSubmit={form.handleSubmit(handleSend)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                form.handleSubmit(handleSend)();
              }
            }}
          >
            <FieldGroup className="gap-2">
              <TextAreaField
                control={form.control}
                name="body"
                rows={2}
                maxLength={2000}
                placeholder="Write a message… (Ctrl+Enter to send)"
                aria-label="Chat message"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Signed in as <span className="font-mono">@{currentUser || "anonymous"}</span>
                </span>
                <Button type="submit" size="sm" disabled={form.formState.isSubmitting || sendMessage.isPending}>
                  {sendMessage.isPending ? <Spinner /> : <Send className="size-3.5" />}
                  Send
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deletingMsg)}
        onOpenChange={(open) => !open && setDeletingMsg(null)}
        title="Delete this message?"
        description="This removes the message for everyone in this space."
        confirmLabel="Delete message"
        destructive
        loading={removeMessage.isPending}
        onConfirm={async () => {
          await removeMessage.mutateAsync(deletingMsg?.id);
        }}
      />
    </>
  );
}

export default ChatSidebar;
