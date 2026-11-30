// Pure configuration parser: no SDK, network, or secret logging.
const value = (v) => typeof v === "string" ? v.trim() : "";
function usable(v) {
    return Boolean(v) && !/^(?:your(?:[_ -].*)?|replace(?:[_ -].*)?|change(?:[_ -].*)?|placeholder|api[_ -]?key|api[_ -]?secret|cloud[_ -]?name|<.*>)$/i.test(v) && !/\s/.test(v);
}
function valid(config) {
    return /^[A-Za-z0-9_-]+$/.test(config.cloud_name) &&
        [config.cloud_name, config.api_key, config.api_secret].every(usable);
}
export function resolveCloudinarySettings(settings = process.env) {
    const raw = value(settings.CLOUDINARY_URL);
    if (raw) {
        try {
            const url = new URL(raw);
            if (url.protocol === "cloudinary:" && !url.port &&
                (!url.pathname || url.pathname === "/")) {
                const config = {
                    cloud_name: url.hostname,
                    api_key: decodeURIComponent(url.username),
                    api_secret: decodeURIComponent(url.password),
                    secure: true
                };
                if (valid(config)) return { source: "CLOUDINARY_URL", config };
            }
        } catch { /* Never log the URL or parsing exception. */ }
    }
    const config = {
        cloud_name: value(settings.CLOUDINARY_CLOUD_NAME),
        api_key: value(settings.CLOUDINARY_API_KEY),
        api_secret: value(settings.CLOUDINARY_API_SECRET),
        secure: true
    };
    if (valid(config)) return { source: "CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET", config };
    return null;
}
