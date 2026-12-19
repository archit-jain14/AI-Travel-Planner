import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  RequestValidationError,
  validateChatRequest,
  validateGenerationRequest,
  validateModifyDayRequest,
  validateOptimisationRequest,
} from './server/aiValidation.ts';
import {
  GeminiPlannerError,
  generateItineraryWithGemini,
  getPrimaryGeminiModel,
  isGeminiConfigured,
  modifyDayWithGemini,
  optimiseItineraryWithGemini,
  processChatWithGemini,
} from './server/geminiPlanner.ts';
import {
  ExplorerUpstreamError,
  ExplorerValidationError,
  searchWorldwideDestination,
  validateExplorerSearchRequest,
} from './server/destinationExplorerProxy.ts';

interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
  keyPrefix: string;
  keyGenerator: (req: AuthenticatedRequest) => string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, 'dist');
const indexHtmlPath = path.resolve(distDir, 'index.html');

const rawPort = Number(process.env.PORT);
const PORT =
  Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const IS_VERCEL = Boolean(process.env.VERCEL);
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() || 'ai-travel-planner-cd399';

// Initialize Firebase Admin SDK with projectId only for stateless ID token verification.
// This requires no service account private key or GCP IAM grants and preserves firestore.rules.
const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: FIREBASE_PROJECT_ID });
const firebaseAdminAuth = getAuth(firebaseAdminApp);

function buildAllowedOrigins(port: number): Set<string> {
  const origins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ]);

  const rawAppUrl = process.env.APP_URL?.trim();
  if (rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
    try {
      origins.add(new URL(rawAppUrl).origin);
    } catch {
      // Ignore malformed APP_URL values
    }
  }

  return origins;
}

const allowedOrigins = buildAllowedOrigins(PORT);

function isOriginAllowed(req: Request, origin: string): boolean {
  if (allowedOrigins.has(origin)) {
    return true;
  }

  const host = req.get('x-forwarded-host') || req.get('host');
  if (!host) {
    return false;
  }

  const protoHeader = req.get('x-forwarded-proto') || req.protocol || 'https';
  const proto = protoHeader.split(',')[0]?.trim() || 'https';
  const primaryHost = host.split(',')[0]?.trim();
  if (!primaryHost) {
    return false;
  }

  return (
    origin === `${proto}://${primaryHost}` ||
    origin === `https://${primaryHost}` ||
    origin === `http://${primaryHost}`
  );
}

/**
 * Bounded per-instance sliding/fixed-window rate limiter.
 * Uses `trust proxy = 1` so Cloud Run forwarded client IPs are resolved accurately.
 * Note: On horizontally scaled Cloud Run deployments, pair with Redis/Memorystore or Cloud Armor
 * for global cross-instance enforcement.
 */
function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();
  const maxBuckets = options.maxBuckets ?? 5000;

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const now = Date.now();

    if (buckets.size >= maxBuckets) {
      for (const [bucketKey, bucket] of buckets.entries()) {
        if (bucket.resetAt <= now) {
          buckets.delete(bucketKey);
        }
      }
      if (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) {
          buckets.delete(oldestKey);
        }
      }
    }

    const key = `${options.keyPrefix}:${options.keyGenerator(req)}`;
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      const nextBucket: RateLimitBucket = {
        count: 1,
        resetAt: now + options.windowMs,
      };
      buckets.set(key, nextBucket);
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(nextBucket.resetAt / 1000)));
      return next();
    }

    current.count += 1;
    const remaining = Math.max(0, options.maxRequests - current.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(current.resetAt / 1000)));

    if (current.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before making another request.',
      });
    }

    return next();
  };
}

function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  if (req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
  }

  next();
}

function sameOriginCorsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const origin = req.get('origin');
  if (!origin) {
    return next();
  }

  if (!isOriginAllowed(req, origin)) {
    return res.status(403).json({
      error: 'Cross-origin access to API endpoints is not permitted.',
    });
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '600');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  return next();
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required. Missing Bearer token.',
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length < 20 || token.length > 4096) {
    return res.status(401).json({
      error: 'Authentication failed. Invalid token format.',
    });
  }

  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : null,
      emailVerified: Boolean(decoded.email_verified),
    };
    return next();
  } catch {
    return res.status(401).json({
      error: 'Authentication failed. Invalid or expired Firebase ID token.',
    });
  }
}

function validateAiRequestInput(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  if (!req.is('application/json')) {
    return res.status(415).json({
      error: 'Unsupported media type. Expected application/json.',
    });
  }

  if (
    req.body === null ||
    typeof req.body !== 'object' ||
    Array.isArray(req.body)
  ) {
    return res.status(400).json({
      error: 'Invalid request payload. Expected a JSON object.',
    });
  }

  const keys = Object.keys(req.body as Record<string, unknown>);
  if (keys.length > 25) {
    return res.status(400).json({
      error: 'Request payload contains too many fields.',
    });
  }

  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return res.status(400).json({
        error: 'Invalid field name in request payload.',
      });
    }
  }

  return next();
}

const healthRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: 'health-ip',
  keyGenerator: (req) => req.ip || 'unknown',
});

const preAuthAiIpRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'ai-preauth-ip',
  keyGenerator: (req) => req.ip || 'unknown',
});

const authenticatedAiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'ai-uid',
  keyGenerator: (req) => req.authUser?.uid || req.ip || 'unknown',
});

const preAuthExploreIpRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'explore-preauth-ip',
  keyGenerator: (req) => req.ip || 'unknown',
});

const authenticatedExploreRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'explore-uid',
  keyGenerator: (req) => req.authUser?.uid || req.ip || 'unknown',
});

// Centralized error handler without leaking secrets or stack traces
function centralizedErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.headersSent) {
    return next(err);
  }

  const errorObj = err as { status?: number; type?: string; message?: string };
  if (errorObj?.type === 'entity.too.large' || errorObj?.status === 413) {
    return res.status(413).json({
      error: 'Request payload exceeds the 64 KB limit.',
    });
  }

  if (err instanceof SyntaxError && errorObj?.status === 400) {
    return res.status(400).json({
      error: 'Malformed JSON in request body.',
    });
  }

  const requestUrl = req.originalUrl || req.path;
  console.error(
    `[server] Unhandled error on ${req.method} ${requestUrl}: ${
      err instanceof Error ? err.message : 'Unknown error'
    }`
  );

  if (requestUrl.startsWith('/api') || req.path.startsWith('/api')) {
    return res.status(500).json({
      error: 'Internal server error.',
    });
  }

  return res.status(500).send('Internal server error.');
}

export const app = express();

app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(securityHeadersMiddleware);
  app.use('/api', sameOriginCorsMiddleware);
  app.use('/api', express.json({ limit: '64kb', strict: true }));
  app.use('/api', express.urlencoded({ extended: false, limit: '16kb' }));

  // Public health check (never exposes secrets, API keys, or stack traces)
  app.get('/api/health', healthRateLimiter, (_req, res) => {
    const geminiConfigured = isGeminiConfigured();

    res.status(200).json({
      status: 'ok',
      service: 'ai-travel-planner-api',
      environment: IS_PRODUCTION ? 'production' : 'development',
      timestamp: new Date().toISOString(),
      auth: {
        provider: 'firebase-admin',
        projectId: FIREBASE_PROJECT_ID,
      },
      ai: {
        phase: 'phase-2d-full-ai-suite',
        geminiConfigured,
        primaryModel: getPrimaryGeminiModel(),
      },
      explore: {
        provider: 'wikipedia-wikimedia-commons',
        zeroCost: true,
      },
      rateLimiting: {
        mode: 'per-instance-memory',
        trustProxy: true,
      },
    });
  });

  // Protected AI router (Phase 1 auth/rate-limits + Stages 2A, 2B, 2C, 2D Gemini routes)
  const aiRouter = express.Router();
  aiRouter.use(
    preAuthAiIpRateLimiter,
    requireFirebaseAuth,
    authenticatedAiRateLimiter,
    validateAiRequestInput
  );

  aiRouter.get('/status', (req: AuthenticatedRequest, res) => {
    res.status(200).json({
      authenticated: true,
      uid: req.authUser?.uid ?? null,
      phase: 'phase-2d-full-ai-suite',
      geminiConfigured: isGeminiConfigured(),
      primaryModel: getPrimaryGeminiModel(),
    });
  });

  aiRouter.post('/generate', async (req: AuthenticatedRequest, res) => {
    try {
      const validated = validateGenerationRequest(req.body);
      const result = await generateItineraryWithGemini(validated);
      return res.status(200).json(result);
    } catch (err) {
      if (err instanceof RequestValidationError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: false,
        });
      }
      if (err instanceof GeminiPlannerError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
      }

      console.error(
        `[server] Unexpected error on POST /api/ai/generate: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`
      );
      return res.status(503).json({
        error: 'Unable to reach Gemini service right now.',
        code: 'AI_UNAVAILABLE',
        retryable: true,
      });
    }
  });

  aiRouter.post('/optimize', async (req: AuthenticatedRequest, res) => {
    try {
      const validated = validateOptimisationRequest(req.body);
      const result = await optimiseItineraryWithGemini(validated);
      return res.status(200).json(result);
    } catch (err) {
      if (err instanceof RequestValidationError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: false,
        });
      }
      if (err instanceof GeminiPlannerError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
      }

      console.error(
        `[server] Unexpected error on POST /api/ai/optimize: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`
      );
      return res.status(503).json({
        error: 'Unable to reach Gemini service right now.',
        code: 'AI_UNAVAILABLE',
        retryable: true,
      });
    }
  });

  aiRouter.post('/modify-day', async (req: AuthenticatedRequest, res) => {
    try {
      const validated = validateModifyDayRequest(req.body);
      const result = await modifyDayWithGemini(validated);
      return res.status(200).json(result);
    } catch (err) {
      if (err instanceof RequestValidationError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: false,
        });
      }
      if (err instanceof GeminiPlannerError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
      }

      console.error(
        `[server] Unexpected error on POST /api/ai/modify-day: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`
      );
      return res.status(503).json({
        error: 'Unable to reach Gemini service right now.',
        code: 'AI_UNAVAILABLE',
        retryable: true,
      });
    }
  });

  aiRouter.post('/chat', async (req: AuthenticatedRequest, res) => {
    try {
      const validated = validateChatRequest(req.body);
      const result = await processChatWithGemini(validated);
      return res.status(200).json(result);
    } catch (err) {
      if (err instanceof RequestValidationError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: false,
        });
      }
      if (err instanceof GeminiPlannerError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
      }

      console.error(
        `[server] Unexpected error on POST /api/ai/chat: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`
      );
      return res.status(503).json({
        error: 'Unable to reach Gemini service right now.',
        code: 'AI_UNAVAILABLE',
        retryable: true,
      });
    }
  });

  aiRouter.use((_req, res) => {
    res.status(404).json({
      error: 'AI endpoint not found.',
    });
  });

  app.use('/api/ai', aiRouter);

  // Protected zero-cost Worldwide Destination Explorer router (Wikipedia / Wikimedia Commons)
  const exploreRouter = express.Router();
  exploreRouter.use(
    preAuthExploreIpRateLimiter,
    requireFirebaseAuth,
    authenticatedExploreRateLimiter,
    validateAiRequestInput
  );

  exploreRouter.get('/status', (req: AuthenticatedRequest, res) => {
    res.status(200).json({
      authenticated: true,
      uid: req.authUser?.uid ?? null,
      provider: 'wikipedia-wikimedia-commons',
      zeroCost: true,
    });
  });

  exploreRouter.post('/search', async (req: AuthenticatedRequest, res) => {
    try {
      const validated = validateExplorerSearchRequest(req.body);
      const result = await searchWorldwideDestination(validated);
      return res.status(200).json(result);
    } catch (err) {
      if (err instanceof ExplorerValidationError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: false,
          available: false,
        });
      }
      if (err instanceof ExplorerUpstreamError) {
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
          available: false,
        });
      }

      console.error(
        `[server] Unexpected error on POST /api/explore/search: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`
      );
      return res.status(503).json({
        error: 'Unable to reach public destination service right now.',
        code: 'EXPLORER_UNAVAILABLE',
        retryable: true,
        available: false,
      });
    }
  });

  exploreRouter.use((_req, res) => {
    res.status(404).json({
      error: 'Explore endpoint not found.',
    });
  });

  app.use('/api/explore', exploreRouter);

  // Unknown API route handler (returns JSON 404 instead of SPA index.html)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
    });
  });

  // API error handler ensures /api errors return JSON on both Vercel and standalone Node
  app.use('/api', centralizedErrorHandler);

async function startServer() {
  // Frontend middleware / static production hosting (local dev & standalone Node hosting)
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { maxAge: '1h' }));

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }
      if (req.path.startsWith('/api')) {
        return next();
      }
      if (
        !indexHtmlPath.startsWith(distDir + path.sep) ||
        !fs.existsSync(indexHtmlPath)
      ) {
        return res.status(503).send('Production build not found. Run npm run build first.');
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(centralizedErrorHandler);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `AI Travel Planner server listening on http://0.0.0.0:${PORT} (${
        IS_PRODUCTION ? 'production' : 'development'
      })`
    );
  });
}

// Only start the standalone HTTP listener / Vite middleware outside Vercel Serverless
if (!IS_VERCEL) {
  void startServer();
}

export default app;
