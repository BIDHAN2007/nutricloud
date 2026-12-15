import { Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { NotificationsService } from './notifications.service.js';

const ListNotifications = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z.coerce.boolean().default(false),
});

@ApiBearerAuth()
@ApiTags('notifications')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Query(new ZodValidationPipe(ListNotifications)) q: z.infer<typeof ListNotifications>) {
    return this.notifications.listForUser(req.user.userId, q);
  }

  @Get('unread-count')
  unreadCount(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return this.notifications.unreadCount(req.user.userId).then((count) => ({ count }));
  }

  @Post(':id/read')
  markRead(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    return this.notifications.markRead(req.user.userId, id).then(() => ({ read: true }));
  }

  @Post('read-all')
  markAllRead(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return this.notifications.markAllRead(req.user.userId).then(() => ({ read: true }));
  }
}
