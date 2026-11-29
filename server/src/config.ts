import { resolve } from 'node:path';
import { DEFAULT_PORT } from '@pixelhub/shared';

export interface LiveKitConfig {
  readonly url: string;
  readonly apiKey: string;
  readonly apiSecret: string;
}

export interface ServerConfig {
  readonly port: number;
  /** Present only when proximity audio (M3) is configured. */
  readonly livekit: LiveKitConfig | null;
  /** Persistent JSON file for shared kart race leaderboards. */
  readonly kartScoresFile: string;
}

export interface PreviewConfig {
  readonly port: number;
  readonly siteDir: string;
}

const DEFAULT_PREVIEW_PORT = 5175;
const DEFAULT_KART_SCORES_FILE = '.kart-scores.json';

function parsePort(raw: string, min: number, max: number, label: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < min || port > max) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }
  return port;
}

/** Reads configuration from the environment. Secrets are never hardcoded. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = parsePort(env.PORT ?? String(DEFAULT_PORT), 1, 65535, 'PORT');

  // TODO(M3, proximity audio): when LIVEKIT_* are set, the server will issue
  // LiveKit access tokens scoped per room/participant. See src/audio/livekit.ts.
  const livekit =
    env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET
      ? { url: env.LIVEKIT_URL, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET }
      : null;

  const kartScoresFile = resolve(env.PIXELHUB_KART_SCORES_FILE ?? DEFAULT_KART_SCORES_FILE);

  return { port, livekit, kartScoresFile };
}

/** Reads configuration for the loopback kart preview server. */
export function loadPreviewConfig(
  argv: readonly string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env,
): PreviewConfig {
  const port = parsePort(env.PORT ?? String(DEFAULT_PREVIEW_PORT), 1024, 65535, 'preview port');
  const siteDir = resolve(argv[2] ?? 'client/dist');
  return { port, siteDir };
}
