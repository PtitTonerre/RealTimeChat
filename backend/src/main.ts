import 'dotenv/config';

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { getFrontendOrigin,  getServerPort } from './config/app.config.js';
import { WS_MAX_PAYLOAD_BYTES } from './config/websocket.config.js';

async function bootstrap() {
  const frontendOrigin = getFrontendOrigin();
  const port = getServerPort();

  const app = await NestFactory.create(AppModule);

  app.use(cookieParser());

  app.enableCors({
    origin: frontendOrigin,
    credentials: true,
  });

  app.useWebSocketAdapter(
    new WsAdapter(app, {
      maxPayload: WS_MAX_PAYLOAD_BYTES,
    }),
  );

  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(port);
}

await bootstrap();
