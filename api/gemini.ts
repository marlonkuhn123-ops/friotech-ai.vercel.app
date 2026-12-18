import { GoogleGenAI } from "@google/genai";

export const maxDuration = 60;

const ALLOWED_MODEL_RE = /^gemini-[a-z0-9.\-]+$/i;

const resolveModelName = (requestedModel?: string, modelSlot?: string): string => {
    if (requestedModel && ALLOWED_MODEL_RE.test(requestedModel.trim())) {
        return requestedModel.trim();
    }

    const envText = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3-flash-preview";
    const envSupport = process.env.GEMINI_SUPPORT_MODEL?.trim() || "gemini-3.1-pro-preview";
    const envFallback = process.env.GEMINI_SUPPORT_FALLBACK_MODEL?.trim() || envText;

    if (modelSlot === "support") return envSupport;
    if (modelSlot === "support_fallback") return envFallback;
    return envText;
};

const extractErrorInfo = (error: any) => {
    const rawMessage = String(error?.message || "Erro interno ao consultar a IA.");
    const lower = rawMessage.toLowerCase();
    let status = Number(error?.status || error?.code || 0);

    if (!status || status < 400 || status > 599) {
        if (rawMessage.includes("403") || lower.includes("permission_denied") || lower.includes("permission denied") || lower.includes("access_denied")) {
            status = 403;
        } else if (rawMessage.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted")) {
            status = 429;
        } else if (rawMessage.includes("404") || lower.includes("not found")) {
            status = 404;
        } else if (rawMessage.includes("400") || lower.includes("invalid_argument")) {
            status = 400;
        } else if (rawMessage.includes("503") || lower.includes("unavailable")) {
            status = 503;
        } else {
            status = 500;
        }
    }

    return { status, message: rawMessage };
};

export async function GET() {
    const envText = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3-flash-preview";
    const envSupport = process.env.GEMINI_SUPPORT_MODEL?.trim() || "gemini-3.1-pro-preview";
    const envFallback = process.env.GEMINI_SUPPORT_FALLBACK_MODEL?.trim() || envText;

    return Response.json({
        ok: true,
        configured: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY),
        models: {
            text: envText,
            support: envSupport,
            fallback: envFallback
        }
    });
}

export async function POST(request: Request) {
    const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
    if (!apiKey || apiKey.includes("PLACEHOLDER")) {
        console.error("[api/gemini] GEMINI_API_KEY ausente no servidor Vercel.");
        return Response.json(
            { error: { code: 500, message: "GEMINI_API_KEY não configurada no servidor." } },
            { status: 500 }
        );
    }

    let body: any;
    try {
        body = await request.json();
    } catch {
        return Response.json(
            { error: { code: 400, message: "Corpo JSON inválido." } },
            { status: 400 }
        );
    }

    const { contents, config, model, modelSlot, stream } = body || {};
    if (!contents) {
        return Response.json(
            { error: { code: 400, message: "Campo 'contents' obrigatório." } },
            { status: 400 }
        );
    }

    const modelName = resolveModelName(model, modelSlot);
    const ai = new GoogleGenAI({ apiKey });

    const safeConfig: Record<string, any> = {};
    if (config && typeof config === "object") {
        if (typeof config.systemInstruction === "string") safeConfig.systemInstruction = config.systemInstruction;
        if (typeof config.temperature === "number") safeConfig.temperature = config.temperature;
        if (typeof config.responseMimeType === "string") safeConfig.responseMimeType = config.responseMimeType;
        if (config.thinkingConfig && typeof config.thinkingConfig === "object") {
            safeConfig.thinkingConfig = config.thinkingConfig;
        }
    }

    if (stream) {
        try {
            const responseStream = await ai.models.generateContentStream({
                model: modelName,
                contents,
                config: safeConfig
            });

            const encoder = new TextEncoder();
            const readable = new ReadableStream({
                async start(controller) {
                    try {
                        for await (const chunk of responseStream) {
                            const chunkText = chunk.text || "";
                            const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
                            const sources = Array.isArray(groundingChunks)
                                ? groundingChunks
                                    .filter((c: any) => c?.web?.uri)
                                    .map((c: any) => ({ title: c.web.title || "Link", uri: c.web.uri }))
                                : [];

                            if (chunkText || sources.length > 0) {
                                controller.enqueue(
                                    encoder.encode(`data: ${JSON.stringify({ text: chunkText, sources })}\n\n`)
                                );
                            }
                        }
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: modelName })}\n\n`));
                    } catch (streamError: any) {
                        const info = extractErrorInfo(streamError);
                        console.error(`[api/gemini] Stream error (${modelName}, ${info.status}):`, info.message.slice(0, 300));
                        controller.enqueue(
                            encoder.encode(`data: ${JSON.stringify({ error: { code: info.status, message: info.message } })}\n\n`)
                        );
                    } finally {
                        controller.close();
                    }
                }
            });

            return new Response(readable, {
                status: 200,
                headers: {
                    "Content-Type": "text/event-stream; charset=utf-8",
                    "Cache-Control": "no-cache, no-transform",
                    "Connection": "keep-alive",
                    "X-Gemini-Model": modelName
                }
            });
        } catch (error: any) {
            const info = extractErrorInfo(error);
            console.error(`[api/gemini] Stream init error (${modelName}, ${info.status}):`, info.message.slice(0, 300));
            return Response.json(
                { error: { code: info.status, message: info.message, model: modelName } },
                { status: info.status }
            );
        }
    }

    try {
        const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: safeConfig
        });

        return Response.json(
            {
                text: response.text || "",
                model: modelName
            },
            {
                status: 200,
                headers: { "X-Gemini-Model": modelName }
            }
        );
    } catch (error: any) {
        const info = extractErrorInfo(error);
        console.error(`[api/gemini] Generate error (${modelName}, ${info.status}):`, info.message.slice(0, 300));
        return Response.json(
            { error: { code: info.status, message: info.message, model: modelName } },
            { status: info.status }
        );
    }
}
