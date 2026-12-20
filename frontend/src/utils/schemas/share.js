import { z } from "zod";

// Respect strict Content-Security-Policy (no unsafe-eval) without console warnings.
z.config({ jitless: true });

export const MAX_FILE_BYTES = 128 * 1024 * 1024;
export const MAX_NOTE_BYTES = 256 * 1024;

export const textNoteSchema = z.object({
  note: z
    .string()
    .refine((v) => v.trim().length > 0, "Enter some text or paste a link to share")
    .refine((v) => new TextEncoder().encode(v).length <= MAX_NOTE_BYTES, "Text must fit within 256 KiB"),
});

export const chatMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Enter a message")
    .max(2000, "Message must be 2,000 characters or fewer"),
});

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a group name")
    .max(48, "Group name must be 48 characters or fewer"),
});

export const inviteFriendSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Enter a valid username (at least 2 characters)")
    .max(48, "Username is too long"),
});
