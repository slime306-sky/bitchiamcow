import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FieldGroup } from "@/components/ui/field";
import { FormDialog } from "@/components/FormDialog";
import { TextField } from "@/components/FormFields";
import { createGroupSchema, inviteFriendSchema } from "@/utils/schemas/share";
import { applyServerErrors } from "@/utils/errors";

export function CreateGroupDialog({ onCreate, onClose }) {
  const form = useForm({
    resolver: zodResolver(createGroupSchema),
    mode: "onTouched",
    defaultValues: { name: "" },
  });

  const handleSubmit = async (values) => {
    try {
      await onCreate(values.name);
      onClose();
    } catch (err) {
      applyServerErrors(err, form.setError);
    }
  };

  return (
    <FormDialog
      form={form}
      onSubmit={handleSubmit}
      onClose={onClose}
      title="Create a new group"
      description="Create a private shared space for files, notes, chat, and walkie-talkie audio."
      submitLabel="Create group"
    >
      <FieldGroup>
        <TextField
          control={form.control}
          name="name"
          label="Group name"
          placeholder="e.g. Study Bros"
          maxLength={48}
          autoFocus
        />
      </FieldGroup>
    </FormDialog>
  );
}

export function InviteFriendDialog({ groupName, onInvite, onClose }) {
  const form = useForm({
    resolver: zodResolver(inviteFriendSchema),
    mode: "onTouched",
    defaultValues: { username: "" },
  });

  const handleSubmit = async (values) => {
    try {
      await onInvite(values.username);
      onClose();
    } catch (err) {
      applyServerErrors(err, form.setError);
    }
  };

  return (
    <FormDialog
      form={form}
      onSubmit={handleSubmit}
      onClose={onClose}
      title={`Add member to ${groupName || "group"}`}
      description="Enter an approved Gatekeeper username to grant access immediately."
      submitLabel="Add member"
    >
      <FieldGroup>
        <TextField
          control={form.control}
          name="username"
          label="Username"
          placeholder="e.g. alex.patel"
          autoFocus
        />
      </FieldGroup>
    </FormDialog>
  );
}
