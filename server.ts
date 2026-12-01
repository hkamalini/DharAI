import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function hasValidGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: hasValidGeminiKey(),
      model: 'gemini-4-hydrogen',
    });
  });

  app.get('/api/streamlit-files', (_req, res) => {
    try {
      const baseDir = path.resolve(__dirname, 'streamlit_app');
      const appPyPath = path.join(baseDir, 'app.py');
      const reqPath = path.join(baseDir, 'requirements.txt');
      const readmePath = path.join(baseDir, 'README.md');
      res.json({
        appPy: fs.existsSync(appPyPath) ? fs.readFileSync(appPyPath, 'utf-8') : '',
        requirementsTxt: fs.existsSync(reqPath) ? fs.readFileSync(reqPath, 'utf-8') : '',
        readmeMd: fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf-8') : '',
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load Streamlit source files' });
    }
  });

  app.post('/api/analyze', async (req, res) => {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      incidentTitle = 'Field Disaster Image',
      locationLabel = 'Unspecified Sector',
      latitude,
      longitude,
    } = req.body ?? {};

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing imageBase64 payload.' });
      return;
    }

    if (!hasValidGeminiKey()) {
      res.status(503).json({
        error: 'GEMINI_KEY_UNAVAILABLE',
        message:
          'GEMINI_API_KEY is not configured in the server environment. Use the clearly labelled Demonstration Fallback mode or configure GEMINI_API_KEY in Secrets.',
      });
      return;
    }

    try {
      const ai = createGeminiClient();
      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      const prompt = [
        'You are an emergency management and disaster image assessment specialist.',
        `Analyze the provided disaster photograph for incident "${incidentTitle}" at "${locationLabel}" (Lat: ${latitude ?? 'N/A'}, Lon: ${longitude ?? 'N/A'}).`,
        'Return strictly factual observations visible in the image.',
        'For detectedObjects, locate 3 to 8 concrete objects, hazards, structures, vehicles, people, floodwater zones, smoke plumes, or debris piles actually visible in the image.',
        'Provide normalized bounding boxes [ymin, xmin, ymax, xmax] scaled 0 to 1000.',
        'Provide realistic confidence scores between 0.55 and 0.98.',
        'Assess overall disaster severity (Critical, High, Moderate, or Low), compute a 0-100 severityScore, break down 4 severityFactors (Structural Damage, Life-Safety Risk, Infrastructure Impact, Secondary Hazard), write a clear severityExplanation and executiveSummary, and list 5 to 6 prioritized emergency response recommendations.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          systemInstruction:
            'Be concise, operationally precise, and grounded strictly in visual evidence from the image. Avoid speculation.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              disasterType: { type: Type.STRING },
              severityLevel: {
                type: Type.STRING,
                enum: ['Critical', 'High', 'Moderate', 'Low'],
              },
              severityScore: { type: Type.INTEGER },
              severityExplanation: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              detectedObjects: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    category: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    hazardNote: { type: Type.STRING },
                    box2d: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                    },
                  },
                  required: ['label', 'category', 'confidence', 'hazardNote', 'box2d'],
                },
              },
              severityFactors: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    factor: { type: Type.STRING },
                    score: { type: Type.INTEGER },
                    detail: { type: Type.STRING },
                  },
                  required: ['factor', 'score', 'detail'],
                },
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    timeframe: {
                      type: Type.STRING,
                      enum: ['Immediate (0-2h)', 'Short-Term (2-12h)', 'Recovery (12-48h)'],
                    },
                    priority: {
                      type: Type.STRING,
                      enum: ['Urgent', 'High', 'Standard'],
                    },
                    agency: { type: Type.STRING },
                    action: { type: Type.STRING },
                  },
                  required: ['timeframe', 'priority', 'agency', 'action'],
                },
              },
            },
            required: [
              'disasterType',
              'severityLevel',
              'severityScore',
              'severityExplanation',
              'executiveSummary',
              'detectedObjects',
              'severityFactors',
              'recommendations',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'EMPTY_MODEL_RESPONSE',
          message: 'Gemini returned an empty assessment response.',
        });
        return;
      }

      const assessment = JSON.parse(rawText);
      res.json({
        mode: 'gemini',
        model: 'gemini-4-hydrogen',
        assessment,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
      console.error('Gemini /api/analyze error:', message);
      res.status(500).json({
        error: 'GEMINI_ANALYSIS_FAILED',
        message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DisasterGuardAI server listening on http://localhost:${PORT}`);
  });
}

startServer();
