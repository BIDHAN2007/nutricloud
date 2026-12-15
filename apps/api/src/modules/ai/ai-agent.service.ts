import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import type { AuthenticatedRequest } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';
import { OpenAiService } from '../../infra/providers/openai.service.js';
import { AuditService } from '../audit/audit.service.js';
import { redactToolResult, sanitizeError } from './ai-redaction.js';
import {
  executeTool,
  toolsForRole,
  type ToolContext,
  type ToolDefinition,
} from '@nutricloud/mcp-tools';
import { setToolDeps } from '@nutricloud/mcp-tools';
import type OpenAI from 'openai';
import { toolToOpenAi } from './zod-to-openai.js';

const SAFETY_PREAMBLE = [
  'You are the NutriCloud AI Assistant operating inside a hospital clinical nutrition platform.',
  'STRICT SAFETY RULES (non-negotiable):',
  '1. You NEVER diagnose, prescribe medication, alter medication, or approve clinical plans. You assist and draft only.',
  '2. Every nutrition suggestion you produce is a DRAFT that must be reviewed by a registered dietitian and the treating physician before use.',
  '3. Use only the data returned by the tools; never fabricate patient data, and never request more data than the tool returned.',
  '4. For consequential actions (register patient, assign staff, submit plans) always ask the user for explicit confirmation first; the platform enforces this separately.',
  '5. If information is missing, say so plainly. Never guess lab values, allergies or doses.',
  '6. Refuse requests outside hospital operations and clinical nutrition assistance.',
].join('\n');

/**
 * AI agent with tool-calling. All tool executions flow through the shared
 * executeTool() policy gate (permission, tenant scope, confirmation, audit),
 * identical to the MCP server. Streaming via SSE; PHI minimization by giving
 * the model ONLY tool outputs (not raw DB dumps).
 */
@Injectable()
export class AiAgentService {
  private readonly logger = new Logger('AiAgent');
  private depsReady = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly openai: OpenAiService,
    private readonly audit: AuditService
  ) {
    // Provide tool deps (prisma + audit) to the shared tool layer.
    setToolDeps({
      prisma: this.prisma,
      audit: async ({ action, tool, ctx, input, result }) => {
        await this.audit.log({
          hospitalId: ctx.hospitalId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action,
          entity: 'mcp_tool',
          entityId: null,
          source: ctx.source === 'MCP' ? 'MCP' : 'AI',
          metadata: { tool, input, result },
        });
      },
    });
    this.depsReady = true;
  }

  toolsForRole(role: string): ToolDefinition[] {
    return toolsForRole(role);
  }

  listConversations(userId: string) {
    return this.prisma.aiConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    });
  }

  async getMessages(userId: string, conversationId: string) {
    const conv = await this.prisma.aiConversation.findFirst({ where: { id: conversationId, userId } });
    if (!conv) throw new BadRequestException({ code: 'NOT_FOUND', message: 'Conversation not found' });
    return this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, role: true, content: true, toolCalls: true, createdAt: true },
    });
  }

  /**
   * Streams a conversation turn: SSE with token / tool / done / error events.
   * The model gets: safety preamble + (role-scoped tool list) + recent history.
   * Per-user rate limit (audit M2): 20 turns/hour, then a clean SSE error.
   */
  async streamConversation(input: {
    user: AuthenticatedRequest;
    conversationId?: string;
    message: string;
  }): Promise<PassThrough> {
    const sse = new PassThrough();
    const rlKey = `ai:rl:${input.user.userId}`;
    const count = await this.redis.hit(rlKey, 3600).catch(() => 1);
    if (count > 20) {
      sse.write(`event: error\ndata: ${JSON.stringify({ code: 'RATE_LIMITED', message: 'AI usage limit reached for this hour. Try again later.' })}\n\n`);
      sse.end();
      return sse;
    }
    const run = this.runTurn(input, sse).catch((e) => {
      this.logger.error(`AI turn failed: ${(e as Error).message}`);
      const safe = sanitizeError(e);
      sse.write(`event: error\ndata: ${JSON.stringify(safe)}\n\n`);
      sse.end();
    });
    // Fire-and-report: controller returns the stream; errors surface as SSE events.
    void run;
    return sse;
  }

  private async runTurn(
    input: { user: AuthenticatedRequest; conversationId?: string; message: string },
    sse: PassThrough
  ): Promise<void> {
    const { user } = input;

    if (!this.openai.configured) {
      sse.write(`event: error\ndata: ${JSON.stringify({ code: 'AI_UNAVAILABLE', message: 'The AI assistant is not configured on this server (OPENAI_API_KEY missing).' })}\n\n`);
      sse.end();
      return;
    }

    // conversation continuity
    let conversationId = input.conversationId ?? null;
    if (conversationId) {
      const owned = await this.prisma.aiConversation.findFirst({ where: { id: conversationId, userId: user.userId } });
      if (!owned) {
        sse.write(`event: error\ndata: ${JSON.stringify({ code: 'NOT_FOUND', message: 'Conversation not found' })}\n\n`);
        sse.end();
        return;
      }
    } else {
      const conv = await this.prisma.aiConversation.create({
        data: { hospitalId: user.hospitalId, userId: user.userId, title: input.message.slice(0, 60) },
      });
      conversationId = conv.id;
    }

    await this.prisma.aiMessage.create({ data: { conversationId, role: 'user', content: input.message } });

    // history (last 12 messages)
    const history = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 12,
    });
    history.reverse();

    const ctx: ToolContext = {
      userId: user.userId,
      hospitalId: user.hospitalId,
      role: user.role,
      source: 'AI',
      permissions: user.permissions ?? [],
    };

    const tools = this.toolsForRole(user.role);
    const openaiTools: OpenAI.ChatCompletionTool[] = tools.map((t) => toolToOpenAi(t) as OpenAI.ChatCompletionTool);

    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: 'system', content: `${SAFETY_PREAMBLE}\nUser role: ${user.role}. Today: ${new Date().toISOString().slice(0, 10)}.` },
      ...history.slice(0, -1).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
      { role: 'user', content: input.message },
    ];

    const emit = (event: string, data: unknown) => {
      sse.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const stream = this.openai.streamChat({ messages, tools: openaiTools.length ? openaiTools : undefined });
      let assistantText = '';
      let toolCallsBuffer: { id: string; name: string; args: string }[] = [];
      const pending: { id: string; name: string; args: string }[] = [];

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.content) {
          assistantText += delta.content;
          emit('token', { text: delta.content });
        }
        for (const tc of delta?.tool_calls ?? []) {
          const idx = tc.index ?? 0;
          pending[idx] = pending[idx] ?? { id: tc.id ?? `call_${idx}`, name: '', args: '' };
          if (tc.id) pending[idx].id = tc.id;
          if (tc.function?.name) pending[idx].name = tc.function.name;
          if (tc.function?.arguments) pending[idx].args += tc.function.arguments;
        }
        if (chunk.choices?.[0]?.finish_reason === 'tool_calls') {
          toolCallsBuffer = pending.filter(Boolean);
        }
      }

      if (toolCallsBuffer.length) {
        // Execute each tool through the shared policy gate; NEVER auto-confirm.
        const toolResults: { name: string; result: unknown }[] = [];
        for (const call of toolCallsBuffer) {
          let parsedArgs: unknown;
          try {
            parsedArgs = JSON.parse(call.args || '{}');
          } catch {
            parsedArgs = {};
          }
          const outcome = await executeTool(call.name, parsedArgs, ctx);
          emit('tool', { name: call.name, result: outcome });
          toolResults.push({ name: call.name, result: outcome });
          if (!outcome.ok && outcome.error?.code === 'CONFIRMATION_REQUIRED') {
            // Ask the user to confirm; do not execute.
          }
        }
        // Persist the assistant tool-call message with PHI REDACTED (audit M1):
        // names/mobiles/emails masked in the stored payload; the model still
        // received the full tool output transiently in-memory only.
        const redactedResults = toolResults.map((tr) => ({ name: tr.name, result: redactToolResult(tr.result) }));
        await this.prisma.aiMessage.create({
          data: {
            conversationId,
            role: 'assistant',
            content: assistantText || '(tool use)',
            toolCalls: redactedResults as never,
            redacted: true,
          },
        });

        const messages2: OpenAI.ChatCompletionMessageParam[] = [
          ...messages,
          {
            role: 'assistant',
            content: null,
            tool_calls: toolCallsBuffer.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: c.args } })),
          },
          ...toolResults.map((tr) => ({
            role: 'tool' as const,
            tool_call_id: toolCallsBuffer.find((c) => c.name === tr.name)?.id ?? 'call_0',
            content: JSON.stringify(tr.result).slice(0, 8000),
          })),
        ];
        const stream2 = this.openai.streamChat({ messages: messages2 });
        let finalText = '';
        for await (const chunk of stream2) {
          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            finalText += delta.content;
            emit('token', { text: delta.content });
          }
        }
        await this.prisma.aiMessage.create({ data: { conversationId, role: 'assistant', content: finalText } });
        emit('done', { conversationId, usage: { chars: finalText.length } });
        sse.end();
        return;
      }

      // plain answer, no tools
      if (assistantText) {
        await this.prisma.aiMessage.create({ data: { conversationId, role: 'assistant', content: assistantText } });
      }
      emit('done', { conversationId, usage: { chars: assistantText.length } });
      sse.end();
    } catch (e) {
      this.logger.error(`AI turn error: ${(e as Error).message}`);
      emit('error', sanitizeError(e));
      sse.end();
    }
  }
}
