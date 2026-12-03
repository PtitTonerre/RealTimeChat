import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { OriginGuard } from './origin.guard.js';
import { UsersService } from './users.service.js';
import { SessionService } from './session.service.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [
    PrismaModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 60,
      },
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    UsersService,
    SessionService,
    SessionGuard,
    OriginGuard,
  ],
  exports: [
    AuthService,
    UsersService,
    SessionGuard,
  ],
})
export class AuthModule {}
