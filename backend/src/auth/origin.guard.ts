import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { getFrontendOrigin } from '../config/app.config.js';

@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request>();

    if (request.headers.origin !== getFrontendOrigin()) {
      throw new ForbiddenException('Origin not allowed');
    }

    return true;
  }
}
