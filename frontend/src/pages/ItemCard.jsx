import { useState } from "react";
import { format } from "date-fns";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileDown,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Trash2,
} from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { fetchFullTextItem, itemUrl } from "@/app/apis";
import { canCopyImages, copyImageFromUrl, copyText, formatBytes, tokenizeLinks } from "@/utils/media";

function ItemKindIcon({ kind, mime }) {
  if (kind === "text") return <FileText className="size-4" />;
  if (mime?.startsWith("image/")) return <ImageIcon className="size-4" />;
  if (mime?.startsWith("video/")) return <FileVideo className="size-4" />;
  if (mime?.startsWith("audio/")) return <FileAudio className="size-4" />;
  return <FileDown className="size-4" />;
}

export function ItemCard({
  item,
  expandedText,
  onExpandText,
  onCollapseText,
  onOpenLightbox,
  onRequestRemove,
}) {
  const [loadingFull, setLoadingFull] = useState(false);
  const [copied, setCopied] = useState(false);

  const mime = item.preview_type || "";
  const isImage = mime.startsWith("image/");
  const isVideo = mime.startsWith("video/");
  const isAudio = mime.startsWith("audio/");
  const isText = item.kind === "text";

  const downloadHref = itemUrl(item.id, false);
  const previewHref = itemUrl(item.id, true);
  const isExpanded = expandedText !== undefined;
  const shownText = isExpanded ? expandedText : item.preview;
  const canExpand = isText && (item.size > 320 || (item.preview || "").split("\n").length > 6);
  const supportsImageCopy = isImage && canCopyImages();

  const handleToggleExpand = async () => {
    if (isExpanded) {
      onCollapseText(item.id);
      return;
    }
    setLoadingFull(true);
    try {
      const full = await fetchFullTextItem(item.id);
      onExpandText(item.id, full);
    } catch {
      toast.error("Couldn't load full text.");
    } finally {
      setLoadingFull(false);
    }
  };

  const handleCopyText = async () => {
    try {
      const full = isExpanded ? expandedText : await fetchFullTextItem(item.id);
      await copyText(full);
      setCopied(true);
      toast.success("Text copied to clipboard");
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Open the note to copy its text.");
    }
  };

  const handleCopyImage = async () => {
    try {
      await copyImageFromUrl(previewHref);
      setCopied(true);
      toast.success("Image copied to clipboard");
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Could not copy image. Try opening preview.");
    }
  };

  const formattedDate = (() => {
    try {
      return format(new Date(item.created), "dd MMM yyyy, hh:mm a");
    } catch {
      return item.created;
    }
  })();

  return (
    <Card className="py-0">
      <CardContent className="flex gap-3.5 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted text-foreground">
          <ItemKindIcon kind={item.kind} mime={mime} />
        </span>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <h3 className="text-sm font-semibold break-words">{item.name}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {formatBytes(item.size)} · {formattedDate}
            </p>
          </div>

          {isText && (
            <div className="space-y-1.5">
              <p
                className={
                  isExpanded
                    ? "text-sm leading-relaxed break-words whitespace-pre-wrap"
                    : "line-clamp-6 text-sm leading-relaxed break-words whitespace-pre-wrap"
                }
              >
                {tokenizeLinks(shownText).map((tok, i) =>
                  tok.type === "link" ? (
                    <a
                      key={i}
                      href={tok.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-success underline underline-offset-3 hover:opacity-80"
                    >
                      {tok.value}
                    </a>
                  ) : (
                    <span key={i}>{tok.value}</span>
                  ),
                )}
              </p>
              {canExpand && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  disabled={loadingFull}
                  onClick={handleToggleExpand}
                >
                  {loadingFull ? (
                    <Spinner className="size-3" />
                  ) : isExpanded ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                  {isExpanded ? "Show less" : "Read more"}
                </Button>
              )}
            </div>
          )}

          {isImage && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({ src: previewHref, name: item.name, downloadUrl: downloadHref })
              }
              className="block w-full overflow-hidden rounded-md border bg-muted/30 transition-opacity hover:opacity-90"
            >
              <img
                src={previewHref}
                loading="lazy"
                alt={item.name}
                className="mx-auto max-h-64 w-full object-contain"
              />
            </button>
          )}

          {isVideo && (
            <video
              src={previewHref}
              controls
              playsInline
              preload="none"
              aria-label={item.name}
              className="max-h-72 w-full rounded-md border bg-black"
            />
          )}

          {isAudio && (
            <audio
              src={previewHref}
              controls
              preload="none"
              aria-label={item.name}
              className="w-full"
            />
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {mime && (
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
                <a href={previewHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3" />
                  Preview
                </a>
              </Button>
            )}
            {supportsImageCopy && (
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={handleCopyImage}>
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                {copied ? "Copied" : "Copy image"}
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
              <a href={downloadHref}>
                <Download className="size-3" />
                {isText ? "Open raw" : "Download"}
              </a>
            </Button>
            {isText && (
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={handleCopyText}>
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                {copied ? "Copied" : "Copy text"}
              </Button>
            )}
            {item.mine && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto h-7 px-2 text-xs text-destructive hover:text-destructive"
                onClick={() => onRequestRemove(item)}
              >
                <Trash2 className="size-3" />
                Remove
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default ItemCard;
