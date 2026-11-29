import { KART_ROOM_NAME, ROOM_NAME } from '@pixelhub/shared';
import config from '@colyseus/tools';
import { registry } from './metrics';
import { WorldRoom } from './rooms/WorldRoom';
import { KartRoom } from './rooms/KartRoom';
import { getKartLobbyStatus } from './rooms/kartLobbyStatus';

export default config({
  initializeGameServer: (gameServer) => {
    gameServer.define(ROOM_NAME, WorldRoom);
    gameServer.define(KART_ROOM_NAME, KartRoom).filterBy(['course']);
  },

  initializeExpress: (app) => {
    app.get('/health', (_req, res) => {
      res.json({ status: 'ok' });
    });

    app.get('/kart/status', (_req, res) => {
      res.json(getKartLobbyStatus());
    });

    app.get('/metrics', (_req, res) => {
      registry
        .metrics()
        .then((body) => {
          res.set('Content-Type', registry.contentType);
          res.send(body);
        })
        .catch(() => {
          res.status(500).send('metrics collection failed');
        });
    });
  },
});
