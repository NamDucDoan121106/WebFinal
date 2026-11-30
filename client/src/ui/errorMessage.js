export function errorMessage(error, fallback = "Something went wrong. Please try again.") {
    if (error?.code === "ERR_NETWORK") return "Cannot reach the server. Check your connection.";

    return error?.response?.data?.message || fallback;
}
