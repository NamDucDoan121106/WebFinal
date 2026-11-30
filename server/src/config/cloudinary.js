import "dotenv/config";
import { v2 as cloudinary } from "cloudinary";
import { resolveCloudinarySettings } from "./cloudinary-settings.js";
import { AppError } from "../middleware/error.middleware.js";

export function getCloudinary() {
    const resolved = resolveCloudinarySettings();
    if (!resolved) {
        throw new AppError("Cloudinary is not configured on this server.", 503);
    }
    cloudinary.config(resolved.config);
    return cloudinary;
}
