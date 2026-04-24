import { NextResponse } from "next/server";
import * as googleTTS from "google-tts-api";

export async function POST(req: Request) {
    try {
        const { message, topic, history, base64Audio } = await req.json();

        // Server-side API key configuration
        const apiKey = process.env.GEMINI_API_KEY;

        if (!apiKey) {
            return NextResponse.json({ error: "Gemini API key is not configured on the server." }, { status: 400 });
        }

        const systemInstruction = `You are an expert AI companion conducting a discussion on the topic: "${topic}". Wait for the user to speak or write, and provide brief, conversational, and highly engaging responses. Keep your answers suitable for voice synthesis. Do not use complex markdown formatting or long code blocks as this will be spoken out loud.`;

        const contents = [];

        // Format history
        if (history && history.length > 0) {
            for (const msg of history) {
                contents.push({
                    role: msg.role === "assistant" ? "model" : "user",
                    parts: [{ text: msg.content }]
                });
            }
        }

        // Add new user message
        const currentUserMessage: any = {
            role: "user",
            parts: []
        };

        if (base64Audio) {
            currentUserMessage.parts.push({
                inlineData: {
                    mimeType: "audio/webm", // from MediaRecorder
                    data: base64Audio
                }
            });
            if (message) {
                currentUserMessage.parts.push({ text: message });
            } else {
                // If no text, just an instruction so Gemini knows what to do with the audio
                currentUserMessage.parts.push({ text: "Please respond to my voice." });
            }
        } else if (message) {
            currentUserMessage.parts.push({ text: message });
        } else {
            currentUserMessage.parts.push({ text: "Hello, let's start!" });
        }

        contents.push(currentUserMessage);

        const payload: any = {
            systemInstruction: {
                parts: [{ text: systemInstruction }]
            },
            contents: contents,
            generationConfig: {
                temperature: 0.7,
            }
        };

        // Requested Model: Gemini 2.5 Flash as specified
        const modelName = "gemini-2.5-flash";

        // Attempt standard v1beta fetch.
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok) {
            return NextResponse.json({ error: data.error?.message || "Error from Gemini API" }, { status: response.status });
        }

        let replyText = "No response received.";

        if (data.candidates?.[0]?.content?.parts) {
            for (const p of data.candidates[0].content.parts) {
                if (p.text) replyText = p.text;
            }
        }

        let audioBase64Chunks = [];
        try {
            // Generate robust audio with Google TTS
            const results = await googleTTS.getAllAudioBase64(replyText, {
                lang: 'en',
                slow: false,
                host: 'https://translate.google.com',
                splitPunct: ',.?',
            });
            audioBase64Chunks = results.map((r: any) => r.base64);
        } catch (e) {
            console.error("TTS Generation Error:", e);
        }

        return NextResponse.json({ reply: replyText, audioBase64Chunks });
    } catch (error: any) {
        console.error(error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
