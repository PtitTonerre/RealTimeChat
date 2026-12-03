import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { OriginGuard } from './origin.guard.js';

import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

function createContext(
  origin?: string,
): ExecutionContext {
  const request = {
    headers: {
      origin,
    },
  };

  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('OriginGuard', () => {
  const guard = new OriginGuard();

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts the configured frontend origin', () => {
    vi.stubEnv(
      'FRONTEND_ORIGIN',
      'http://localhost:5173',
    );

    expect(
      guard.canActivate(
        createContext('http://localhost:5173'),
      ),
    ).toBe(true);
  });

  it('rejects an untrusted origin', () => {
    vi.stubEnv(
      'FRONTEND_ORIGIN',
      'http://localhost:5173',
    );

    expect(() =>
      guard.canActivate(
        createContext('https://malicious.example'),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects a missing origin', () => {
    vi.stubEnv(
      'FRONTEND_ORIGIN',
      'http://localhost:5173',
    );

    expect(() =>
      guard.canActivate(createContext()),
    ).toThrow(ForbiddenException);
  });

  it('rejects origins with a different port', () => {
    vi.stubEnv(
      'FRONTEND_ORIGIN',
      'http://localhost:5173',
    );

    expect(() =>
      guard.canActivate(
        createContext('http://localhost:3000'),
      ),
    ).toThrow(ForbiddenException);
  });
});
