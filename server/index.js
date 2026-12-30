import 'dotenv/config';
import { createServer } from 'node:http';

const port = Number(process.env.API_PORT || 3001);
const host = process.env.API_HOST || '127.0.0.1';
const maxBodyBytes = 16 * 1024;
const requestLimit = 12;
const requestWindowMs = 60 * 1000;
const requestCounts = new Map();
const supportedLanguages = new Set(['English', 'Hindi', 'Gujarati']);
const providerOrder = [
    { id: 'gemini', name: 'Gemini', key: 'GEMINI_API_KEY', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' },
    { id: 'groq', name: 'Groq', key: 'GROQ_API_KEY', model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile' },
    { id: 'openai', name: 'OpenAI', key: 'OPENAI_API_KEY', model: process.env.OPENAI_MODEL || 'gpt-4o-mini' },
    { id: 'anthropic', name: 'Anthropic', key: 'ANTHROPIC_API_KEY', model: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest' },
    { id: 'openrouter', name: 'OpenRouter', key: 'OPENROUTER_API_KEY', model: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini' },
    { id: 'together', name: 'Together', key: 'TOGETHER_API_KEY', model: process.env.TOGETHER_MODEL || 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
    { id: 'perplexity', name: 'Perplexity', key: 'PERPLEXITY_API_KEY', model: process.env.PERPLEXITY_MODEL || 'sonar' }
];
const providerTimeoutMs = 15_000;
const requestTimeoutMs = 60_000;

function sendJson(response, status, payload) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > maxBodyBytes) {
            const error = new Error('Request is too large.');
            error.statusCode = 413;
            throw error;
        }
        chunks.push(chunk);
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
        const error = new Error('Request body must be valid JSON.');
        error.statusCode = 400;
        throw error;
    }
}

function allowRequest(ip) {
    const now = Date.now();
    const current = requestCounts.get(ip);
    if (!current || now - current.startedAt >= requestWindowMs) {
        requestCounts.set(ip, { startedAt: now, count: 1 });
        return true;
    }
    if (current.count >= requestLimit) return false;
    current.count += 1;
    return true;
}

function cleanHistory(history) {
    if (!Array.isArray(history)) return null;
    return history.slice(-10).flatMap(item => {
        if (!item || !['user', 'model'].includes(item.role) || typeof item.text !== 'string') return [];
        const text = item.text.trim().slice(0, 2000);
        return text ? [{ role: item.role, parts: [{ text }] }] : [];
    });
}

class ProviderFailure extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
    }
}

function getConfiguredProviders() {
    return providerOrder.filter(provider => {
        const value = process.env[provider.key]?.trim();
        if (!value) return false;
        const lower = value.toLowerCase();
        return !lower.includes('your-')
            && !lower.includes('update')
            && !lower.includes('dummy')
            && !lower.includes('placeholder');
    });
}

async function fetchProviderJson(url, options, provider, signal) {
    let response;
    try {
        response = await fetch(url, { ...options, signal });
    } catch (error) {
        const statusCode = error.name === 'AbortError' ? 504 : 502;
        throw new ProviderFailure(`${provider.name} request failed`, statusCode);
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new ProviderFailure(`${provider.name} returned invalid JSON`, 502);
    }
    if (!response.ok) {
        throw new ProviderFailure(`${provider.name} returned HTTP ${response.status}`, response.status);
    }
    return result;
}

function getOpenAiMessages(history, message, systemPrompt) {
    return [
        { role: 'system', content: systemPrompt },
        ...history.map(item => ({
            role: item.role === 'model' ? 'assistant' : 'user',
            content: item.parts.map(part => part.text).join('')
        })),
        { role: 'user', content: message }
    ];
}

async function requestProvider(provider, { message, history, language }, signal) {
    const apiKey = process.env[provider.key];
    const systemPrompt = `You are LearnTwin, a friendly and accurate study tutor. Explain concepts clearly with short examples, adapt to the learner's level, and ask a clarifying question when needed. Reply in ${language}.`;

    if (provider.id === 'gemini') {
        const result = await fetchProviderJson(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents: [...history, { role: 'user', parts: [{ text: message }] }],
                    generationConfig: { temperature: 0.6, maxOutputTokens: 800 }
                })
            },
            provider,
            signal
        );
        return result?.candidates?.[0]?.content?.parts
            ?.map(part => typeof part.text === 'string' ? part.text : '')
            .join('')
            .trim();
    }

    const messages = getOpenAiMessages(history, message, systemPrompt);
    let url = 'https://api.openai.com/v1/chat/completions';
    let headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
    let body;
    if (provider.id === 'anthropic') {
        url = 'https://api.anthropic.com/v1/messages';
        headers = {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json'
        };
        body = JSON.stringify({
            model: provider.model,
            system: systemPrompt,
            messages: messages.slice(1).map(item => ({ role: item.role, content: item.content })),
            max_tokens: 800,
            temperature: 0.6
        });
    } else {
        if (provider.id === 'groq') url = 'https://api.groq.com/openai/v1/chat/completions';
        if (provider.id === 'openrouter') {
            url = 'https://openrouter.ai/api/v1/chat/completions';
            headers['HTTP-Referer'] = process.env.SITE_URL || 'http://localhost:5173';
            headers['X-Title'] = 'LearnTwin';
        }
        if (provider.id === 'together') url = 'https://api.together.xyz/v1/chat/completions';
        if (provider.id === 'perplexity') url = 'https://api.perplexity.ai/chat/completions';
        body = JSON.stringify({
            model: provider.model,
            messages,
            temperature: 0.6,
            max_tokens: 800
        });
    }

    const result = await fetchProviderJson(url, { method: 'POST', headers, body }, provider, signal);
    if (provider.id === 'anthropic') {
        return result?.content?.map(part => typeof part.text === 'string' ? part.text : '').join('').trim();
    }
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content.trim();
    return Array.isArray(content)
        ? content.map(part => typeof part?.text === 'string' ? part.text : '').join('').trim()
        : '';
}

async function handleTutor(request, response) {
    if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        sendJson(response, 405, { error: 'Use POST to ask the tutor a question.' });
        return;
    }
    const configuredProviders = getConfiguredProviders();
    if (!configuredProviders.length) {
        sendJson(response, 503, { error: 'No AI provider is configured. Add at least one provider API key to the local .env file and restart the API.' });
        return;
    }
    if (!allowRequest(request.socket.remoteAddress || 'unknown')) {
        sendJson(response, 429, { error: 'Too many tutor requests. Wait a minute and try again.' });
        return;
    }

    let body;
    try {
        body = await readJsonBody(request);
    } catch (error) {
        sendJson(response, error.statusCode || 400, { error: error.message });
        return;
    }

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const language = body?.language;
    const history = cleanHistory(body?.history);
    if (!message || message.length > 2000) {
        sendJson(response, 400, { error: 'Enter a question between 1 and 2,000 characters.' });
        return;
    }
    if (!supportedLanguages.has(language)) {
        sendJson(response, 400, { error: 'Choose English, Hindi, or Gujarati for the tutor response.' });
        return;
    }
    if (!history) {
        sendJson(response, 400, { error: 'Conversation history must be a list of messages.' });
        return;
    }

    const deadline = Date.now() + requestTimeoutMs;
    const failedProviders = [];
    for (const provider of configuredProviders) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) break;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Math.min(providerTimeoutMs, remainingMs));
        try {
            const reply = await requestProvider(provider, { message, history, language }, controller.signal);
            if (!reply) throw new ProviderFailure(`${provider.name} returned no answer`, 502);
            sendJson(response, 200, { reply, provider: provider.name });
            return;
        } catch (error) {
            const statusCode = error instanceof ProviderFailure ? error.statusCode : 502;
            failedProviders.push(provider.name);
            console.warn(`Tutor provider ${provider.name} failed (HTTP ${statusCode}).`);
        } finally {
            clearTimeout(timeout);
        }
    }
    const statusCode = Date.now() >= deadline ? 504 : 502;
    sendJson(response, statusCode, {
        error: failedProviders.length
            ? `All configured AI providers failed: ${failedProviders.join(', ')}. Please try again later.`
            : 'No AI provider responded before the request timed out. Please try again.'
    });
}

const server = createServer(async (request, response) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/api/tutor/status') {
        if (request.method !== 'GET') {
            response.setHeader('Allow', 'GET');
            sendJson(response, 405, { error: 'Use GET to check tutor status.' });
            return;
        }
        const providers = getConfiguredProviders().map(provider => provider.name);
        sendJson(response, 200, { configured: providers.length > 0, providers });
        return;
    }
    if (pathname !== '/api/tutor') {
        sendJson(response, 404, { error: 'API route not found.' });
        return;
    }
    try {
        await handleTutor(request, response);
    } catch (error) {
        console.error('Unhandled tutor API error:', error);
        sendJson(response, 500, { error: 'The tutor server encountered an error. Check server logs and try again.' });
    }
});

server.listen(port, host, () => {
    console.log(`LearnTwin AI API listening at http://${host}:${port}`);
});
