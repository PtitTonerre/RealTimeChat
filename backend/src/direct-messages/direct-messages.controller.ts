import { OriginGuard } from '../auth/origin.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { AuthenticatedRequest } from '../auth/session.guard.js';
import { UsersService } from '../auth/users.service.js';
import { DirectMessagesService } from './direct-messages.service.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { SendDirectMessageDto } from './dto/send-direct-message.dto.js';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

@UseGuards(SessionGuard)
@Controller('dm')
export class DirectMessagesController {
  constructor(
    private readonly users: UsersService,
    private readonly messages: DirectMessagesService,
  ) {}

  @Get('users')
  searchUsers(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
  ) {
    return this.users.search(
      req.authUser.id,
      typeof search === 'string' ? search : '',
    );
  }

  @Get('conversations')
  getConversations(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.messages.getConversations(
      req.authUser.id,
    );
  }

  @Post('conversations')
  @UseGuards(OriginGuard)
  createConversation(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateConversationDto,
  ) {
    return this.messages.createConversation(
      req.authUser.id,
      dto.otherUserId,
    );
  }

  @Get('conversations/:id/messages')
  getMessages(
    @Req() req: AuthenticatedRequest,
    @Param('id') conversationId: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.messages.getMessages(
      req.authUser.id,
      conversationId,
      typeof cursor === 'string'
        ? cursor
        : undefined,
    );
  }

  @Post('conversations/:id/messages')
  @UseGuards(OriginGuard)
  sendMessage(
    @Req() req: AuthenticatedRequest,
    @Param('id') conversationId: string,
    @Body() dto: SendDirectMessageDto,
  ) {
    return this.messages.sendMessage(
      req.authUser.id,
      conversationId,
      dto.content,
      dto.clientMessageId,
      dto.replyToId,
    );
  }
}
