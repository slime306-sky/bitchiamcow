import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, FileText, FileUp, Maximize2, Monitor, Send, Square, Upload, X } from "lucide-react";
import { toast } from "react-toastify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import {
  FileUpload,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadList,
  FileUploadTrigger,
} from "@/components/ui/file-upload";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TextAreaField } from "@/components/FormFields";
import { FormError } from "@/components/States";
import { MAX_FILE_BYTES, MAX_NOTE_BYTES, textNoteSchema } from "@/utils/schemas/share";
import { formatBytes } from "@/utils/media";
import { applyServerErrors } from "@/utils/errors";

export function ComposerCard({
  activeTab,
  onTabChange,
  onUploadFile,
  uploadingFile,
  uploadProgress,
  onShareText,
  screen,
  onVideoElement,
}) {
  const [files, setFiles] = useState([]);
  const [pasteNotice, setPasteNotice] = useState("");

  const noteForm = useForm({
    resolver: zodResolver(textNoteSchema),
    mode: "onTouched",
    defaultValues: { note: "" },
  });
  const noteVal = useWatch({ control: noteForm.control, name: "note" }) || "";
  const noteBytes = new TextEncoder().encode(noteVal).length;

  // Global clipboard image paste outside chat form -> auto-switches to File tab.
  useEffect(() => {
    const onPaste = (e) => {
      if (e.target?.closest?.("#chat-form")) return;
      const photo = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
      if (!photo) return;
      e.preventDefault();
      if (photo.size > MAX_FILE_BYTES) {
        toast.error("Photos must be 128 MiB or smaller.");
        return;
      }
      setFiles([photo]);
      setPasteNotice("Clipboard image ready — click Share file to upload.");
      onTabChange("files");
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [onTabChange]);

  const handleFileChange = (nextFiles) => {
    setPasteNotice("");
    const valid = nextFiles.filter((f) => {
      if (f.size > MAX_FILE_BYTES) {
        toast.error(`"${f.name}" exceeds the 128 MiB limit.`);
        return false;
      }
      return true;
    });
    setFiles(valid.slice(-1));
  };

  const handleUpload = async () => {
    const file = files[0];
    if (!file) return;
    try {
      await onUploadFile(file);
      setFiles([]);
      setPasteNotice("");
    } catch {
      // toast handled by axiosClient; keep file for retry
    }
  };

  const handleSubmitNote = async ({ note }) => {
    try {
      await onShareText(note);
      noteForm.reset();
    } catch (err) {
      applyServerErrors(err, noteForm.setError);
    }
  };

  const screenLive = screen.mode !== "idle" || Boolean(screen.activeSession);
  const hosting = screen.mode === "hosting";
  const watching = screen.mode === "watching";

  return (
    <Card>
      <Tabs value={activeTab} onValueChange={onTabChange}>
        <CardHeader className="pb-3">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="files" className="gap-1.5 text-xs">
              <FileUp className="size-3.5" />
              File
            </TabsTrigger>
            <TabsTrigger value="notes" className="gap-1.5 text-xs">
              <FileText className="size-3.5" />
              Text
            </TabsTrigger>
            <TabsTrigger value="screen" className="gap-1.5 text-xs">
              <Monitor className="size-3.5" />
              Screen
              {screenLive && <span className="size-2 rounded-full bg-success" aria-label="Live" />}
            </TabsTrigger>
          </TabsList>
        </CardHeader>

        <CardContent>
          <TabsContent value="files" className="mt-0 space-y-3">
            <FileUpload
              value={files}
              onValueChange={handleFileChange}
              maxFiles={1}
              disabled={uploadingFile}
              className="space-y-3"
            >
              <FileUploadDropzone className="gap-2.5 rounded-lg border-dashed bg-muted/30 p-6 text-center">
                <Upload className="size-5 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-sm font-medium">Drop a file or paste an image</p>
                  <p className="text-xs text-muted-foreground">Any file type · Up to 128 MiB</p>
                </div>
                <FileUploadTrigger asChild>
                  <Button type="button" variant="outline" size="sm" disabled={uploadingFile}>
                    Browse files
                  </Button>
                </FileUploadTrigger>
              </FileUploadDropzone>

              <FileUploadList>
                {files.map((file) => (
                  <FileUploadItem key={`${file.name}-${file.lastModified}`} value={file}>
                    <FileUploadItemPreview />
                    <FileUploadItemMetadata />
                    <FileUploadItemDelete asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={uploadingFile}
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </FileUploadItemDelete>
                  </FileUploadItem>
                ))}
              </FileUploadList>
            </FileUpload>

            {pasteNotice && <p className="text-xs text-success">{pasteNotice}</p>}

            {uploadingFile && uploadProgress > 0 && (
              <div className="space-y-1">
                <Progress value={uploadProgress} className="h-1.5" />
                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  Uploading {uploadProgress}%
                </p>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                disabled={!files.length || uploadingFile}
                onClick={handleUpload}
              >
                {uploadingFile ? <Spinner /> : <Upload className="size-3.5" />}
                Share file
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="notes" className="mt-0">
            <form
              noValidate
              onSubmit={noteForm.handleSubmit(handleSubmitNote)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  noteForm.handleSubmit(handleSubmitNote)();
                }
              }}
            >
              <FieldGroup className="gap-3">
                <FormError message={noteForm.formState.errors.root?.message} />
                <TextAreaField
                  control={noteForm.control}
                  name="note"
                  rows={5}
                  placeholder="Paste a link or write a note…"
                  aria-label="Text to share"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> ·{" "}
                    <span className="font-mono tabular-nums">
                      {formatBytes(noteBytes)} / {formatBytes(MAX_NOTE_BYTES)}
                    </span>
                  </span>
                  <Button type="submit" size="sm" disabled={noteForm.formState.isSubmitting}>
                    {noteForm.formState.isSubmitting ? <Spinner /> : <Send className="size-3.5" />}
                    Share text
                  </Button>
                </div>
              </FieldGroup>
            </form>
          </TabsContent>

          <TabsContent value="screen" className="mt-0 space-y-3">
            <div className={hosting || watching ? "overflow-hidden rounded-lg border bg-black" : "hidden"}>
              <video
                ref={onVideoElement}
                autoPlay
                playsInline
                muted
                className="block max-h-72 w-full bg-black"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground" role="status">
                {screen.statusText}
              </p>
              {(hosting || watching) && (
                <Badge variant="outline" className="border-success/30 bg-success/10 text-success">
                  Live
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!hosting && !watching && !screen.hasRemoteSession && (
                <Button type="button" size="sm" disabled={screen.starting} onClick={screen.startSharing}>
                  {screen.starting ? <Spinner /> : <Monitor className="size-3.5" />}
                  Share screen
                </Button>
              )}
              {!hosting && !watching && screen.hasRemoteSession && (
                <Button type="button" size="sm" onClick={() => screen.startWatching()}>
                  <Eye className="size-3.5" />
                  Watch screen
                </Button>
              )}
              {(hosting || watching) && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={screen.requestFullscreen}>
                    <Maximize2 className="size-3.5" />
                    Fullscreen
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => screen.stopAll(true, "Stopped.")}
                  >
                    <Square className="size-3.5" />
                    {hosting ? "Stop sharing" : "Leave"}
                  </Button>
                </>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Share a tab, window, or entire screen via WebRTC. Requires HTTPS or localhost.
            </p>
          </TabsContent>
        </CardContent>
      </Tabs>
    </Card>
  );
}

export default ComposerCard;
