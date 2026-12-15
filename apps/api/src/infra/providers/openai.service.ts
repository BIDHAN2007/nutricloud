import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';

/**
 * Real OpenAI integration (configurable model via AI_MODEL). Streaming chat
 * completions + tool calling. Unconfigured => callers get a clear disabled
 * error; the AI endpoints report AI_UNAVAILABLE rather than fake answers.
 */
@Injectable()
export class OpenAiService {
  private readonly logger = new Logger('OpenAI');
  readonly configured: boolean;
  private client: OpenAI | null = null;

  constructor(apiKey: string | undefined, private readonly model: string) {
    this.configured = Boolean(apiKey);
    if (this.configured) {
      this.client = new OpenAI({ apiKey: apiKey! });
    } else {
      this.logger.warn('OPENAI_API_KEY not set — the AI assistant is DISABLED. Responses will state unavailability.');
    }
  }

  get modelName(): string {
    return this.model;
  }

  streamChat(params: {
    messages: OpenAI.ChatCompletionMessageParam[];
    tools?: OpenAI.ChatCompletionTool[];
    temperature?: number;
  }): AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk> {
    if (!this.configured || !this.client) {
      throw new Error('AI_UNAVAILABLE: OPENAI_API_KEY not configured');
    }
    return this.client.chat.completions.create({
      model: this.model,
      messages: params.messages,
      tools: params.tools,
      tool_choice: params.tools ? 'auto' : undefined,
      temperature: params.temperature ?? 0.3,
      stream: true,
      // V2.4 (audit M2): bounded output — unbounded completions are a cost/DoS vector.
      max_tokens: 1500,
    }) as unknown as AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
  }

  async chat(params: {
    messages: OpenAI.ChatCompletionMessageParam[];
    tools?: OpenAI.ChatCompletionTool[];
    temperature?: number;
  }): Promise<OpenAI.ChatCompletion> {
    if (!this.configured || !this.client) {
      throw new Error('AI_UNAVAILABLE: OPENAI_API_KEY not configured');
    }
    return this.client.chat.completions.create({
      model: this.model,
      messages: params.messages,
      tools: params.tools,
      tool_choice: params.tools ? 'auto' : undefined,
      temperature: params.temperature ?? 0.3,
      max_tokens: 1500,
    });
  }
}
