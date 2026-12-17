import { useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState, ErrorState } from "@/components/States";
import { ImageLightbox } from "./ImageLightbox";
import { ItemCard } from "./ItemCard";

export function ItemsFeed({
  items,
  older,
  nextBefore,
  hasBeforeCursor,
  isLoading,
  isFetching,
  isError,
  error,
  onRetry,
  onLoadOlder,
  onResetCursor,
  onRemoveItem,
  removing,
}) {
  const [filter, setFilter] = useState("");
  const [expandedMap, setExpandedMap] = useState({});
  const [lightboxImage, setLightboxImage] = useState(null);
  const [removingItem, setRemovingItem] = useState(null);

  const needle = filter.trim().toLowerCase();
  const visibleItems = needle
    ? items.filter(
        (it) =>
          (it.name || "").toLowerCase().includes(needle) ||
          (expandedMap[it.id] || it.preview || "").toLowerCase().includes(needle),
      )
    : items;

  return (
    <section className="space-y-3" aria-labelledby="items-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="items-heading" className="text-lg font-semibold tracking-tight">
          Shared items
        </h2>
        <Button variant="ghost" size="sm" className="h-8" onClick={onRetry} disabled={isFetching}>
          {isFetching ? <Spinner /> : <RefreshCw className="size-3.5" />}
          Refresh
        </Button>
      </div>

      <InputGroup>
        <InputGroupAddon align="inline-start">
          <Search className="size-3.5 text-muted-foreground" />
        </InputGroupAddon>
        <InputGroupInput
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter shared items…"
          aria-label="Filter shared items"
        />
        {filter && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" onClick={() => setFilter("")} aria-label="Clear filter">
              <X className="size-3.5" />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      {isError ? (
        <ErrorState title="Could not load shared items" message={error?.message} onRetry={onRetry} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i}>
              <CardContent className="flex gap-3.5 p-4">
                <Skeleton className="size-9 rounded-md" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-12 w-full" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          title={needle ? "No shared items match your filter" : "No shared items yet"}
          description={
            needle
              ? `No item matched "${filter}".`
              : "Drop a file or share a text note to make it available across your devices."
          }
          action={
            needle ? (
              <Button variant="outline" size="sm" onClick={() => setFilter("")}>
                Clear filter
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              expandedText={expandedMap[item.id]}
              onExpandText={(id, full) => setExpandedMap((prev) => ({ ...prev, [id]: full }))}
              onCollapseText={(id) =>
                setExpandedMap((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                })
              }
              onOpenLightbox={setLightboxImage}
              onRequestRemove={setRemovingItem}
            />
          ))}
        </div>
      )}

      {(hasBeforeCursor || older) && (
        <div className="flex items-center justify-between pt-2">
          {hasBeforeCursor ? (
            <Button variant="outline" size="sm" onClick={onResetCursor}>
              <ArrowLeft className="size-3.5" />
              Newest items
            </Button>
          ) : (
            <span />
          )}
          {older && nextBefore && (
            <Button variant="outline" size="sm" onClick={() => onLoadOlder(nextBefore)}>
              Older items
              <ArrowRight className="size-3.5" />
            </Button>
          )}
        </div>
      )}

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />

      <ConfirmDialog
        open={Boolean(removingItem)}
        onOpenChange={(open) => !open && setRemovingItem(null)}
        title={`Remove "${removingItem?.name ?? "item"}"?`}
        description="This permanently removes the shared item for everyone in this space."
        confirmLabel="Remove"
        destructive
        loading={removing}
        onConfirm={async () => {
          await onRemoveItem(removingItem?.id);
        }}
      />
    </section>
  );
}

export default ItemsFeed;
