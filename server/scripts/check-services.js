import "dotenv/config";
import { resolveCloudinarySettings } from "../src/config/cloudinary-settings.js";
import { resolveDatabaseConfig } from "../src/config/database.js";

let failed = 0;
const present = (key) => Boolean(process.env[key]?.trim());
function check(name, result) {
    console.log(`[${result ? "PASS" : "FAIL"}] ${name}`);
    if (!result) failed++;
}
const production = process.env.NODE_ENV === "production";
const provider = process.env.MAIL_PROVIDER || "smtp";
try {
    const app = new URL(process.env.APP_URL || "");
    check("APP_URL (valid origin; HTTPS in production)", ["http:", "https:"].includes(app.protocol) && (!production || app.protocol === "https:"));
} catch { check("APP_URL", false); }
check("JWT_SECRET (at least 32 characters)", (process.env.JWT_SECRET || "").length >= 32);
try {
    const db = resolveDatabaseConfig();
    check("Database configuration (not a connection test)", !production || (db.target === "cloud" && Boolean(db.ssl) && process.env.DB_SSL === "true"));
} catch { check("Database configuration", false); }
check("MAIL_PROVIDER", ["smtp", "gmail-api"].includes(provider) && (!production || provider === "gmail-api"));
check("Email sender", present("MAIL_FROM") || present("SMTP_USER"));
if (provider === "gmail-api") {
    for (const key of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) check(key, present(key));
} else {
    for (const key of ["SMTP_USER", "SMTP_PASS"]) check(key, present(key));
}
const storage = resolveCloudinarySettings();
check("Cloudinary configuration", Boolean(storage));
if (storage) console.log(`Cloudinary source: ${storage.source}`);
check("GEMINI_API_KEY (AI rubric)", present("GEMINI_API_KEY"));
console.log("Gemini model: configured or application default; verify model availability via a real AI request.");
if (process.argv.includes("--cloudinary-live") && storage) {
    try {
        const { getCloudinary } = await import("../src/config/cloudinary.js");
        const result = await getCloudinary().api.ping();
        check("Cloudinary live ping", result?.status === "ok");
    } catch { check("Cloudinary live ping (check credentials/network)", false); }
}
console.log(`FINAL STATUS: ${failed ? `FAIL (${failed} checks)` : "PASS"}`);
console.log("Configuration PASS is not proof of live service access or feature acceptance.");
process.exitCode = failed ? 1 : 0;
