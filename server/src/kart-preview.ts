import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { COLYSEUS_PATH, KART_ROOM_NAME } from '@pixelhub/shared';
import { Server } from 'colyseus';
import express from 'express';
import { loadPreviewConfig, type PreviewConfig } from './config';
import { KartRoom } from './rooms/KartRoom';

export interface KartPreviewServer {
  readonly server: Server;
  readonly httpServer: HttpServer;
}

function stripColyseusPrefix(req: IncomingMessage): void {
  if (!req.url) return;
  if (req.url === COLYSEUS_PATH) {
    req.url = '/';
  } else if (
    req.url.startsWith(`${COLYSEUS_PATH}/`) ||
    req.url.startsWith(`${COLYSEUS_PATH}?`)
  ) {
    req.url = req.url.slice(COLYSEUS_PATH.length) || '/';
  }
}

export function createKartPreviewServer(
  config: PreviewConfig,
  options: Readonly<{ gracefullyShutdown?: boolean }> = {},
): KartPreviewServer {
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', mode: 'local-kart-preview' });
  });
  app.use(express.static(config.siteDir));

  const httpServer = createServer(app);
  const server = new Server({
    server: httpServer,
    greet: false,
    gracefullyShutdown: options.gracefullyShutdown ?? true,
  });
  server.define(KART_ROOM_NAME, KartRoom).filterBy(['course']);

  // Mirror Vite/nginx proxy path rewriting so same-origin `/colyseus` works in loopback preview.
  httpServer.prependListener('request', stripColyseusPrefix);
  httpServer.prependListener('upgrade', stripColyseusPrefix);

  return { server, httpServer };
}

if (require.main === module) {
  const previewConfig = loadPreviewConfig();
  const { server } = createKartPreviewServer(previewConfig);
  server
    .listen(previewConfig.port, '127.0.0.1')
    .then(() => {
      // eslint-disable-next-line no-console
      console.info(`PixelHub kart preview: http://127.0.0.1:${previewConfig.port}/kart.html`);
    })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error(err);
      process.exit(1);
    });
}
