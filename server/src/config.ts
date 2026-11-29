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

/** Reads configuration from the environment. Secrets are never hardcoded. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawPort = env.PORT ?? String(DEFAULT_PORT);
  const port = Number.parseInt(rawPort, 10);
  if (Number.isNaN(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${rawPort}`);
  }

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
  const rawPort = env.PORT ?? String(DEFAULT_PREVIEW_PORT);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid preview port: ${rawPort}`);
  }
  const siteDir = resolve(argv[2] ?? 'client/dist');
  return { port, siteDir };
}
