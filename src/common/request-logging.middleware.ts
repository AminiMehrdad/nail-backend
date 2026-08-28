import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');
  use(request: Request, response: Response, next: NextFunction) {
    const started = Date.now();
    response.on('finish', () =>
      this.logger.log(
        JSON.stringify({
          method: request.method,
          path: request.path,
          statusCode: response.statusCode,
          durationMs: Date.now() - started,
        }),
      ),
    );
    next();
  }
}
