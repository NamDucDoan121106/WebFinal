import { z } from "zod";

export const noteIdSchema = z.coerce.number({
    message: "Invalid note ID."
})
    .int("Invalid note ID.")
    .positive("Invalid note ID.")
    .max(2147483647, "Invalid note ID.");

const notePassword = z.string({
    message: "Password is required."
})
    .min(4, "Note password must be at least 4 characters.")
    .max(72, "Note password must not exceed 72 characters.");

function matchPasswords(data, ctx) {
    if (data.password !== data.confirm_password) {
        ctx.addIssue({
            code: "custom",
            path: ["confirm_password"],
            message: "Passwords do not match."
        });
    }
}

// Enable protection: enter the new password twice.
export const enableLockSchema = z.object({
    password: notePassword,
    confirm_password: z.string()
}).superRefine(matchPasswords);

// Unlock / disable: current password only.
export const currentPasswordSchema = z.object({
    current_password: z.string({
        message: "Current password is required."
    }).min(1, "Current password is required.").max(72)
});

// Change: current password + new password twice.
export const changeLockSchema = z.object({
    current_password: z.string({
        message: "Current password is required."
    }).min(1, "Current password is required.").max(72),

    password: notePassword,
    confirm_password: z.string()
})
    .superRefine(matchPasswords)
    .refine(
        data => data.current_password !== data.password,
        {
            path: ["password"],
            message: "New password must be different from the current one."
        }
    );
