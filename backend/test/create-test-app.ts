import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module.js';
import { WS_MAX_PAYLOAD_BYTES } from '../src/config/websocket.config.js';

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();

  app.use(cookieParser());

  app.useWebSocketAdapter(
    new WsAdapter(app, {
      maxPayload: WS_MAX_PAYLOAD_BYTES,
    }),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  try {
    await app.init();

    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
