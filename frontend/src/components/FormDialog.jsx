import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormError } from "@/components/States";

/** A short react-hook-form form in a dialog. Mount it only while open. */
export function FormDialog({
  form,
  onSubmit,
  onClose,
  title,
  description,
  submitLabel = "Save",
  requireDirty = false,
  children,
}) {
  const id = useId();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const { isDirty, isSubmitting, errors } = form.formState;
  const requestClose = () => (isDirty ? setConfirmDiscard(true) : onClose());

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !isSubmitting && requestClose()}>
        <DialogContent className="max-h-[85svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription>
          </DialogHeader>
          <form id={id} noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormError message={errors.root?.message} />
            {children}
          </form>
          <DialogFooter>
            <Button type="submit" form={id} disabled={isSubmitting || (requireDirty && !isDirty)}>
              {isSubmitting && <Spinner />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard changes?"
        description="Your edits have not been saved."
        confirmLabel="Discard"
        onConfirm={onClose}
      />
    </>
  );
}
