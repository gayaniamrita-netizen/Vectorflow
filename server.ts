import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  formatAiApiError,
  runGenerateAsset,
  runGenerateBackground,
  runPlanVisuals,
  type AiInteractionPayload,
} from './functions/lib/aiApiHandler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiRunner() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets and restart.',
    );
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return (payload: AiInteractionPayload) => ai.interactions.create(payload);
}

function asBodyObject(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

const app = express();
app.use(express.json({ limit: '5mb' }));

app.post('/api/ai/plan-visuals', async (req: Request, res: Response) => {
  try {
    const result = await runPlanVisuals(asBodyObject(req.body), getGeminiRunner());
    res.status(result.status).json(result.data);
  } catch (err) {
    const info = formatAiApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/ai/generate-asset', async (req: Request, res: Response) => {
  try {
    const result = await runGenerateAsset(asBodyObject(req.body), getGeminiRunner());
    res.status(result.status).json(result.data);
  } catch (err) {
    const info = formatAiApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/ai/generate-background', async (req: Request, res: Response) => {
  try {
    const result = await runGenerateBackground(asBodyObject(req.body), getGeminiRunner());
    res.status(result.status).json(result.data);
  } catch (err) {
    const info = formatAiApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.use((_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VectorFlow Studio server listening on http://localhost:${PORT}`);
  });
}

void startServer();
