import { useState } from "react";
import { ArrowLeftRight, ExternalLink, Eye, MessageSquare, Monitor } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  useClearGroup,
  useCreateGroup,
  useDeleteGroup,
  useInviteFriend,
  useRemoveItem,
  useShareState,
  useShareText,
  useSwitchGroup,
  useUploadFile,
} from "@/app/query/useShare";
import { usePtt } from "@/hooks/usePtt";
import { useScreenShare } from "@/hooks/useScreenShare";
import { GroupPttBar } from "./GroupPttBar";
import { ComposerCard } from "./ComposerCard";
import { ItemsFeed } from "./ItemsFeed";
import { ChatSidebar } from "./ChatSidebar";

export function ShareWorkspacePage() {
  const initialGroup = new URLSearchParams(window.location.search).get("group") || undefined;
  const [beforeCursor, setBeforeCursor] = useState(null);
  const [groupParam, setGroupParam] = useState(initialGroup);
  const [composerTab, setComposerTab] = useState("files");
  const [uploadProgress, setUploadProgress] = useState(0);

  const shareQuery = useShareState(beforeCursor, groupParam);
  const state = shareQuery.data;
  const currentUser = state?.current_user || "anonymous";
  const groups = state?.groups || [];
  const activeGroup = state?.active_group || null;
  const items = state?.items || [];

  const uploadFile = useUploadFile();
  const shareText = useShareText();
  const removeItem = useRemoveItem();
  const createGroup = useCreateGroup();
  const inviteFriend = useInviteFriend();
  const switchGroup = useSwitchGroup();
  const clearGroup = useClearGroup();
  const deleteGroup = useDeleteGroup();

  const ptt = usePtt(activeGroup?.id || null);
  const screen = useScreenShare(currentUser);

  const handleSwitchGroup = async (gid) => {
    setGroupParam(undefined);
    setBeforeCursor(null);
    await switchGroup.mutateAsync(gid);
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  const handleCreateGroup = async (name) => {
    const created = await createGroup.mutateAsync({ name });
    setGroupParam(String(created?.id));
    setBeforeCursor(null);
  };

  const handleDeleteGroup = async (gid) => {
    await deleteGroup.mutateAsync(gid);
    setGroupParam(undefined);
    setBeforeCursor(null);
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  const showScreenBanner = screen.hasRemoteSession && screen.mode === "idle" && composerTab !== "screen";

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur lg:px-6">
        <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ArrowLeftRight className="size-4" />
          </span>
          <span>bitch im cow</span>
        </div>

        <Badge variant="secondary" className="hidden font-mono text-xs sm:inline-flex">
          @{currentUser}
        </Badge>

        <div className="ml-auto flex items-center gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 lg:hidden">
                <MessageSquare className="size-3.5" />
                Chat
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
              <SheetHeader>
                <SheetTitle>{activeGroup ? `${activeGroup.name} chat` : "Personal chat"}</SheetTitle>
                <SheetDescription>Real-time messages for the active space.</SheetDescription>
              </SheetHeader>
              <div className="mt-4">
                <ChatSidebar currentUser={currentUser} activeGroup={activeGroup} />
              </div>
            </SheetContent>
          </Sheet>

          <Button variant="outline" size="sm" className="h-8" asChild>
            <a href="/portal">
              Portal
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="@container/content mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 lg:p-6">
        {showScreenBanner && (
          <Alert className="flex items-center justify-between gap-4 border-success/40 bg-success/10">
            <div className="flex items-start gap-2.5">
              <Monitor className="mt-0.5 size-4 text-success" />
              <div>
                <AlertTitle className="text-success">Live screen share in progress</AlertTitle>
                <AlertDescription>{screen.activeSession?.name} is sharing their screen.</AlertDescription>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => {
                setComposerTab("screen");
                screen.startWatching();
              }}
            >
              <Eye className="size-3.5" />
              Watch
            </Button>
          </Alert>
        )}

        <GroupPttBar
          currentUser={currentUser}
          groups={groups}
          activeGroup={activeGroup}
          ptt={ptt}
          onSwitchGroup={handleSwitchGroup}
          onCreateGroup={handleCreateGroup}
          onInviteFriend={(groupId, username) => inviteFriend.mutateAsync({ groupId, username })}
          onClearGroup={(gid) => clearGroup.mutateAsync(gid)}
          onDeleteGroup={handleDeleteGroup}
          clearPending={clearGroup.isPending}
          deletePending={deleteGroup.isPending}
        />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(300px,0.9fr)]">
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Share between devices</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Drop files, paste screenshots, share notes, talk live, or broadcast your screen.
              </p>
            </div>

            <ComposerCard
              activeTab={composerTab}
              onTabChange={setComposerTab}
              onUploadFile={async (file) => {
                setUploadProgress(0);
                try {
                  await uploadFile.mutateAsync({ file, onProgress: setUploadProgress });
                  setBeforeCursor(null);
                } finally {
                  setUploadProgress(0);
                }
              }}
              uploadingFile={uploadFile.isPending}
              uploadProgress={uploadProgress}
              onShareText={async (note) => {
                await shareText.mutateAsync({ note });
                setBeforeCursor(null);
              }}
              screen={screen}
              onVideoElement={screen.setVideoElement}
            />
          </div>

          <ItemsFeed
            items={items}
            older={Boolean(state?.older)}
            nextBefore={state?.next_before}
            hasBeforeCursor={Boolean(beforeCursor)}
            isLoading={shareQuery.isLoading}
            isFetching={shareQuery.isFetching}
            isError={shareQuery.isError}
            error={shareQuery.error}
            onRetry={shareQuery.refetch}
            onLoadOlder={setBeforeCursor}
            onResetCursor={() => setBeforeCursor(null)}
            onRemoveItem={(id) => removeItem.mutateAsync(id)}
            removing={removeItem.isPending}
          />

          <div className="hidden lg:block">
            <ChatSidebar currentUser={currentUser} activeGroup={activeGroup} />
          </div>
        </div>
      </main>
    </div>
  );
}

export default ShareWorkspacePage;
