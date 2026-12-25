import { z } from 'zod';
import { ValidationError } from '@tallyo/core';
import { assertRedacted } from './redact.js';

/** Schema for cloud categorization response. */
export const CloudCategorizeResultSchema = z.object({
  categoryName: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

/** Schema for cloud natural-language transaction extraction. */
export const CloudNlResultSchema = z.object({
  amountMinor: z.number().int().nullable(),
  currency: z.string().min(3).max(3).default('INR'),
  occurredOn: z.string().nullable(),
  merchant: z.string().nullable(),
  type: z.enum(['expense', 'income', 'transfer']),
  categoryName: z.string().nullable(),
});

/** Aggregated monthly summary figures sent to the cloud LLM (never raw rows). */
export const MonthlySummaryAggregatesSchema = z.object({
  month: z.string(),
  totalIncomeMinor: z.number().int(),
  totalExpenseMinor: z.number().int(),
  netMinor: z.number().int(),
  momChangePercent: z.number().nullable(),
  byCategory: z.array(
    z.object({
      categoryName: z.string(),
      spentMinor: z.number().int(),
    }),
  ),
  topMerchants: z.array(
    z.object({
      merchant: z.string(),
      spentMinor: z.number().int(),
    }),
  ),
  budgets: z.array(
    z.object({
      categoryName: z.string(),
      spentMinor: z.number().int(),
      limitMinor: z.number().int(),
      isOverBudget: z.boolean(),
    }),
  ),
  unusualCount: z.number().int().nonnegative(),
});

/** Type for monthly summary aggregates. */
export type MonthlySummaryAggregates = z.infer<typeof MonthlySummaryAggregatesSchema>;

/** Tool call invocation payload for finance chat. */
export interface ChatToolInvocation {
  name:
    | 'spend_by_category'
    | 'top_merchants'
    | 'compare_months'
    | 'account_balances'
    | 'transactions_search';
  arguments: Record<string, unknown>;
}

/** Provider interface implemented by Gemini free tier, OpenAI-compatible adapters, and Ollama. */
export interface CloudAiProvider {
  readonly name: string;
  categorize(params: {
    redactedMerchant: string;
    amountBucket: string;
    categories: readonly string[];
  }): Promise<{ categoryName: string; confidence: number }>;
  parseNaturalLanguage(params: {
    message: string;
    today: string;
    categories: readonly string[];
  }): Promise<z.infer<typeof CloudNlResultSchema>>;
  summarize(aggregates: MonthlySummaryAggregates): Promise<string>;
  chatWithTools(params: {
    question: string;
    executeTool: (invocation: ChatToolInvocation) => unknown;
  }): Promise<{ answer: string; toolCalls: { name: string; result: unknown }[] }>;
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw.replace(/```json|```/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) {
    throw new ValidationError('LLM response did not contain a JSON object');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
}

/** Google Gemini Free Tier REST adapter (generativelanguage.googleapis.com). */
export class GeminiFreeProvider implements CloudAiProvider {
  readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: typeof fetch;

  /** Create a Gemini REST adapter using an API key and optional model override. */
  constructor(options: { apiKey: string; model?: string; fetchImpl?: typeof fetch }) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? 'gemini-2.5-flash';
    this.fetchFn = options.fetchImpl ?? globalThis.fetch;
  }

  private async generateText(systemPrompt: string, userPrompt: string): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await this.fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.1 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API failed (${res.status}).`);
    }
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /** Categorize a redacted merchant via Gemini. */
  async categorize(params: {
    redactedMerchant: string;
    amountBucket: string;
    categories: readonly string[];
  }) {
    assertRedacted(params.redactedMerchant);
    const raw = await this.generateText(
      'You categorize personal finance transactions. Return ONLY JSON: {"categoryName": string, "confidence": number (0..1)}. Pick strictly from the provided categories.',
      `merchant="${params.redactedMerchant}"; amountBucket="${params.amountBucket}"; categories=${JSON.stringify(params.categories)}`,
    );
    return CloudCategorizeResultSchema.parse(extractJsonObject(raw));
  }

  /** Parse natural-language transaction text via Gemini. */
  async parseNaturalLanguage(params: {
    message: string;
    today: string;
    categories: readonly string[];
  }) {
    const raw = await this.generateText(
      'You extract one financial transaction from a short message. Return only JSON matching {"amountMinor": integer|null, "currency":"INR", "occurredOn":"YYYY-MM-DD"|null, "merchant":string|null, "type":"expense"|"income"|"transfer", "categoryName":string|null}.',
      `today=${params.today}; categories=${JSON.stringify(params.categories)}; message=${JSON.stringify(params.message)}`,
    );
    return CloudNlResultSchema.parse(extractJsonObject(raw));
  }

  /** Generate a 3-paragraph + 3-bullet monthly summary strictly from aggregates. */
  async summarize(aggregates: MonthlySummaryAggregates): Promise<string> {
    const validated = MonthlySummaryAggregatesSchema.parse(aggregates);
    return this.generateText(
      'You write a short, plain-language monthly spending summary for one person. Use only the numbers provided. Do not invent figures or give investment advice. Format: 3 short paragraphs, then 3 bullet suggestions. Amounts are in rupees (divide minor units by 100).',
      JSON.stringify(validated),
    );
  }

  /** Run finance chat using a two-turn tool selection + response loop. */
  async chatWithTools(params: {
    question: string;
    executeTool: (invocation: ChatToolInvocation) => unknown;
  }) {
    const planRaw = await this.generateText(
      'Select a safe finance query tool to answer the user question. Return ONLY JSON: {"name": "spend_by_category"|"top_merchants"|"compare_months"|"account_balances"|"transactions_search", "arguments": object}.',
      params.question,
    );
    const parsedCall = z
      .object({
        name: z.enum([
          'spend_by_category',
          'top_merchants',
          'compare_months',
          'account_balances',
          'transactions_search',
        ]),
        arguments: z.record(z.string(), z.unknown()).default({}),
      })
      .parse(extractJsonObject(planRaw));

    const toolResult = params.executeTool(parsedCall);
    const answer = await this.generateText(
      'Answer the user question concisely using only the provided tool output. Amounts are minor units (divide by 100 for INR).',
      `Question: ${params.question}\nTool(${parsedCall.name}) Result: ${JSON.stringify(toolResult)}`,
    );
    return {
      answer,
      toolCalls: [{ name: parsedCall.name, result: toolResult }],
    };
  }
}

/** Generic OpenAI-compatible REST adapter covering Groq, OpenRouter, and local Ollama. */
export class OpenAiCompatibleProvider implements CloudAiProvider {
  readonly name: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: typeof fetch;

  /** Create an OpenAI-compatible chat completions adapter. */
  constructor(options: {
    name?: string;
    baseUrl: string;
    apiKey?: string;
    model: string;
    fetchImpl?: typeof fetch;
  }) {
    this.name = options.name ?? 'openai-compatible';
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey ?? '';
    this.model = options.model;
    this.fetchFn = options.fetchImpl ?? globalThis.fetch;
  }

  private async complete(systemPrompt: string, userPrompt: string): Promise<string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    const res = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: this.model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`${this.name} API failed (${res.status}).`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return json.choices?.[0]?.message?.content ?? '';
  }

  /** Categorize a redacted merchant via OpenAI-compatible API. */
  async categorize(params: {
    redactedMerchant: string;
    amountBucket: string;
    categories: readonly string[];
  }) {
    assertRedacted(params.redactedMerchant);
    const raw = await this.complete(
      'You categorize personal finance transactions. Return ONLY JSON: {"categoryName": string, "confidence": number (0..1)}. Pick strictly from the provided categories.',
      `merchant="${params.redactedMerchant}"; amountBucket="${params.amountBucket}"; categories=${JSON.stringify(params.categories)}`,
    );
    return CloudCategorizeResultSchema.parse(extractJsonObject(raw));
  }

  /** Parse natural-language transaction text via OpenAI-compatible API. */
  async parseNaturalLanguage(params: {
    message: string;
    today: string;
    categories: readonly string[];
  }) {
    const raw = await this.complete(
      'You extract one financial transaction from a short message. Return only JSON matching {"amountMinor": integer|null, "currency":"INR", "occurredOn":"YYYY-MM-DD"|null, "merchant":string|null, "type":"expense"|"income"|"transfer", "categoryName":string|null}.',
      `today=${params.today}; categories=${JSON.stringify(params.categories)}; message=${JSON.stringify(params.message)}`,
    );
    return CloudNlResultSchema.parse(extractJsonObject(raw));
  }

  /** Generate a 3-paragraph + 3-bullet monthly summary strictly from aggregates. */
  async summarize(aggregates: MonthlySummaryAggregates): Promise<string> {
    const validated = MonthlySummaryAggregatesSchema.parse(aggregates);
    return this.complete(
      'You write a short, plain-language monthly spending summary for one person. Use only the numbers provided. Do not invent figures or give investment advice. Format: 3 short paragraphs, then 3 bullet suggestions. Amounts are in rupees (divide minor units by 100).',
      JSON.stringify(validated),
    );
  }

  /** Run finance chat using a safe query tool selection + answer pass. */
  async chatWithTools(params: {
    question: string;
    executeTool: (invocation: ChatToolInvocation) => unknown;
  }) {
    const planRaw = await this.complete(
      'Select a safe finance query tool to answer the user question. Return ONLY JSON: {"name": "spend_by_category"|"top_merchants"|"compare_months"|"account_balances"|"transactions_search", "arguments": object}.',
      params.question,
    );
    const parsedCall = z
      .object({
        name: z.enum([
          'spend_by_category',
          'top_merchants',
          'compare_months',
          'account_balances',
          'transactions_search',
        ]),
        arguments: z.record(z.string(), z.unknown()).default({}),
      })
      .parse(extractJsonObject(planRaw));

    const toolResult = params.executeTool(parsedCall);
    const answer = await this.complete(
      'Answer the user question concisely using only the provided tool output. Amounts are minor units (divide by 100 for INR).',
      `Question: ${params.question}\nTool(${parsedCall.name}) Result: ${JSON.stringify(toolResult)}`,
    );
    return {
      answer,
      toolCalls: [{ name: parsedCall.name, result: toolResult }],
    };
  }
}

/** Client-side CloudAiProvider proxy forwarding redacted/aggregated requests to the Tallyo server API. */
export class ServerProxyAiProvider implements CloudAiProvider {
  readonly name = 'tallyo-server-proxy';
  private readonly baseUrl: string;
  private readonly getAuthToken: () => Promise<string | null>;
  private readonly fetchFn: typeof fetch;

  /** Create a client-side proxy provider targeting /api/ai/* with Bearer auth. */
  constructor(options: {
    baseUrl: string;
    getAuthToken: () => Promise<string | null>;
    fetchImpl?: typeof fetch;
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.getAuthToken = options.getAuthToken;
    this.fetchFn = options.fetchImpl ?? globalThis.fetch;
  }

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    const token = await this.getAuthToken();
    if (!token) {
      throw new ValidationError('Sign in to use cloud AI suggestions.');
    }
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`Server AI proxy failed (${res.status}).`);
    }
    const maxBytes = 256 * 1024;
    const rawText = await res.text();
    if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
      throw new ValidationError('Server AI proxy response exceeded permitted size.');
    }
    return JSON.parse(rawText) as T;
  }

  /** Categorize a redacted merchant through POST /api/ai/categorize. */
  async categorize(params: {
    redactedMerchant: string;
    amountBucket: string;
    categories: readonly string[];
  }): Promise<{ categoryName: string; confidence: number }> {
    assertRedacted(params.redactedMerchant);
    const json = await this.postJson<unknown>('/api/ai/categorize', params);
    return CloudCategorizeResultSchema.parse(json);
  }

  /** Natural-language cloud fallback is only invoked server-side when configured. */
  async parseNaturalLanguage(): Promise<z.infer<typeof CloudNlResultSchema>> {
    throw new ValidationError('Cloud NL fallback requires a direct LLM endpoint.');
  }

  /** Summarize aggregated monthly figures through POST /api/ai/summarize. */
  async summarize(aggregates: MonthlySummaryAggregates): Promise<string> {
    const validated = MonthlySummaryAggregatesSchema.parse(aggregates);
    const json = await this.postJson<{ text: string }>('/api/ai/summarize', validated);
    return z.object({ text: z.string() }).parse(json).text;
  }

  /** Chat tool execution stays local unless a direct Ollama/LLM provider is configured. */
  async chatWithTools(): Promise<{
    answer: string;
    toolCalls: { name: string; result: unknown }[];
  }> {
    throw new ValidationError('Cloud chat requires a configured LLM tool endpoint.');
  }
}

/** Instantiate a CloudAiProvider from server environment variables (Gemini, Groq, OpenRouter, Ollama, or generic). */
export function createCloudAiProvider(env: {
  AI_PROVIDER?: string;
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
  AI_MODEL?: string;
}): CloudAiProvider | null {
  const provider = (env.AI_PROVIDER ?? '').trim().toLowerCase();
  const apiKey = (env.AI_API_KEY ?? '').trim();

  if (provider === 'ollama') {
    return new OpenAiCompatibleProvider({
      name: 'ollama',
      baseUrl: env.AI_BASE_URL ?? 'http://127.0.0.1:11434/v1',
      model: env.AI_MODEL ?? 'llama3.2',
    });
  }

  if (!apiKey) return null;

  if (provider === 'gemini' || !provider) {
    return new GeminiFreeProvider({ apiKey, model: env.AI_MODEL });
  }
  if (provider === 'groq') {
    return new OpenAiCompatibleProvider({
      name: 'groq',
      baseUrl: env.AI_BASE_URL ?? 'https://api.groq.com/openai/v1',
      apiKey,
      model: env.AI_MODEL ?? 'llama-3.3-70b-versatile',
    });
  }
  if (provider === 'openrouter') {
    return new OpenAiCompatibleProvider({
      name: 'openrouter',
      baseUrl: env.AI_BASE_URL ?? 'https://openrouter.ai/api/v1',
      apiKey,
      model: env.AI_MODEL ?? 'meta-llama/llama-3.3-70b-instruct:free',
    });
  }

  return new OpenAiCompatibleProvider({
    name: provider,
    baseUrl: env.AI_BASE_URL ?? 'https://api.openai.com/v1',
    apiKey,
    model: env.AI_MODEL ?? 'gpt-4o-mini',
  });
}
