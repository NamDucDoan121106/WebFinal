import { z } from "zod";

export { noteIdSchema } from "./note-lock.validator.js";

export const shareIdSchema = z.coerce.number({
    message: "Invalid share ID."
})
    .int("Invalid share ID.")
    .positive("Invalid share ID.")
    .max(2147483647, "Invalid share ID.");

const permissionSchema = z.enum(["read", "edit"], {
    message: "Permission must be read-only or edit."
});

// One or more recipients, each a valid email.
export const createSharesSchema = z.object({
    emails: z.array(
        z.string()
            .trim()
            .toLowerCase()
            .max(254, "Email is too long.")
            .email("Invalid email address.")
    )
        .min(1, "Enter at least one email address.")
        .max(20, "You can share with at most 20 people at once."),

    permission: permissionSchema
});

export const updateShareSchema = z.object({
    permission: permissionSchema
});
