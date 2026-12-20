import { useState } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { canCopyImages, copyImageFromUrl } from "@/utils/media";

export function ImageLightbox({ image, onClose }) {
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const supportsCopy = canCopyImages();

  const handleCopy = async () => {
    if (!image?.src) return;
    setCopying(true);
    try {
      await copyImageFromUrl(image.src);
      setCopied(true);
      toast.success("Image copied to clipboard");
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Could not copy image. Try opening preview.");
    } finally {
      setCopying(false);
    }
  };

  return (
    <Dialog open={Boolean(image)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl gap-3 p-4">
        <DialogHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pr-8">
          <div className="min-w-0">
            <DialogTitle className="truncate font-mono text-sm">{image?.name || "Image preview"}</DialogTitle>
            <DialogDescription className="sr-only">Full-size preview of shared image</DialogDescription>
          </div>
          <div className="flex items-center gap-1.5">
            {supportsCopy && (
              <Button variant="outline" size="sm" className="h-7 text-xs" disabled={copying} onClick={handleCopy}>
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy image"}
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
              <a href={image?.downloadUrl || image?.src}>
                <Download className="size-3.5" />
                Download
              </a>
            </Button>
            <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
              <a href={image?.src} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                Open tab
              </a>
            </Button>
          </div>
        </DialogHeader>
        <div className="flex max-h-[75svh] items-center justify-center overflow-hidden rounded-md border bg-muted/40">
          {image?.src && (
            <img
              src={image.src}
              alt={image.name || ""}
              className="max-h-[75svh] max-w-full object-contain"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default ImageLightbox;
