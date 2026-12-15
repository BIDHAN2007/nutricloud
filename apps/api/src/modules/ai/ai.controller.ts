import { Body, Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { AiAgentService } from './ai-agent.service.js';
import { zodToJsonSchemaTools } from './zod-to-openai.js';

const AskInput = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
});

@ApiBearerAuth()
@ApiTags('ai')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'ai', version: '1' })
export class AiController {
  constructor(private readonly agent: AiAgentService) {}

  /**
   * Streaming ask endpoint (SSE). Emits:
   *  - event: token   data: {text}
   *  - event: tool    data: {name, result} (after execution)
   *  - event: done    data: {conversationId, usage}
   *  - event: error   data: {code, message}
   */
  @Post('ask')
  @RequirePermissions('ai:chat')
  ask(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Body() raw: unknown) {
    const parsed = AskInput.safeParse(raw);
    if (!parsed.success) {
      throw new (require('@nestjs/common')).BadRequestException({
        code: 'VALIDATION',
        message: 'Invalid ask payload',
        details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return this.agent.streamConversation({
      user: req.user,
      conversationId: parsed.data.conversationId,
      message: parsed.data.message,
    });
  }

  @Get('conversations')
  @RequirePermissions('ai:chat')
  conversations(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return this.agent.listConversations(req.user.userId);
  }

  @Get('conversations/:id')
  @RequirePermissions('ai:chat')
  messages(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    return this.agent.getMessages(req.user.userId, id);
  }

  @Get('tools')
  @RequirePermissions('ai:chat')
  tools(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return { tools: this.agent.toolsForRole(req.user.role).map((t) => ({ name: t.name, description: t.description })) };
  }
}
