export const ENV = {
    get GEMINI_PROXY_URL(): string {
        return "/api/gemini";
    },

    get GEMINI_TEXT_MODEL(): string {
        try {
            // @ts-ignore
            return process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash";
        } catch (e) {
            return "gemini-3.8-flash";
        }
    },

    get GEMINI_SUPPORT_MODEL(): string {
        try {
            // @ts-ignore
            return process.env.GEMINI_SUPPORT_MODEL || "gemini-4-hydrogen";
        } catch (e) {
            return "gemini-4-hydrogen";
        }
    },

    get GEMINI_SUPPORT_FALLBACK_MODEL(): string {
        try {
            // @ts-ignore
            return process.env.GEMINI_SUPPORT_FALLBACK_MODEL || "gemini-3-flash-preview";
        } catch (e) {
            return "gemini-3-flash-preview";
        }
    }
};
