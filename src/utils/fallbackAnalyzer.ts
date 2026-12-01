import { DetectedObject, DisasterAssessment, SeverityLevel } from '../types';

/**
 * Demonstration Fallback Heuristic Analyzer
 * -----------------------------------------
 * Used ONLY when the user selects Demonstration Fallback or when live Gemini API
 * credentials are unavailable. Never claims to be a neural network or Gemini model.
 * Analyzes actual pixel luminance, RGB color dominance, and edge contrast across
 * a 12x9 spatial grid on the uploaded image to locate active visual zones.
 */
export async function runDemonstrationFallback(
  imageUrl: string,
  incidentTitle: string,
  locationLabel: string
): Promise<DisasterAssessment> {
  const img = await loadImage(imageUrl);
  const canvas = document.createElement('canvas');
  const w = 240;
  const h = 180;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas 2D context for fallback analysis.');
  }
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const cols = 12;
  const rows = 9;
  const cellW = w / cols;
  const cellH = h / rows;

  interface CellStats {
    r: number;
    c: number;
    fireScore: number;
    smokeScore: number;
    waterScore: number;
    debrisScore: number;
  }

  const cells: CellStats[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let fireHits = 0;
      let smokeHits = 0;
      let waterHits = 0;
      let edgeSum = 0;
      let count = 0;

      const x0 = Math.floor(col * cellW);
      const y0 = Math.floor(row * cellH);
      const x1 = Math.floor((col + 1) * cellW);
      const y1 = Math.floor((row + 1) * cellH);

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          // Warm flame / amber glow heuristic
          if (r > 185 && g > 75 && g < 210 && b < 110 && r - b > 85) {
            fireHits++;
          }
          // Dense dark/brownish smoke heuristic
          if (lum > 45 && lum < 135 && Math.abs(r - g) < 28 && r >= b) {
            smokeHits++;
          }
          // Turbid / reflective floodwater sheen heuristic
          if ((b >= r - 8 && lum > 55 && lum < 165) || (Math.abs(r - g) < 16 && Math.abs(g - b) < 18 && lum < 120)) {
            waterHits++;
          }

          // Simple horizontal gradient for rubble/structural texture
          if (x + 1 < w) {
            const nIdx = (y * w + (x + 1)) * 4;
            const nLum = 0.299 * data[nIdx] + 0.587 * data[nIdx + 1] + 0.114 * data[nIdx + 2];
            edgeSum += Math.abs(lum - nLum);
          }
          count++;
        }
      }

      const denom = Math.max(1, count);
      cells.push({
        r: row,
        c: col,
        fireScore: fireHits / denom,
        smokeScore: smokeHits / denom,
        waterScore: waterHits / denom,
        debrisScore: Math.min(1, edgeSum / denom / 38),
      });
    }
  }

  const avgFire = cells.reduce((s, c) => s + c.fireScore, 0) / cells.length;
  const avgSmoke = cells.reduce((s, c) => s + c.smokeScore, 0) / cells.length;
  const avgWater = cells.reduce((s, c) => s + c.waterScore, 0) / cells.length;
  const avgDebris = cells.reduce((s, c) => s + c.debrisScore, 0) / cells.length;

  const detectedObjects: DetectedObject[] = [];

  const clusterTopCells = (
    metric: keyof Pick<CellStats, 'fireScore' | 'smokeScore' | 'waterScore' | 'debrisScore'>,
    threshold: number,
    label: string,
    category: string,
    hazardNote: string
  ) => {
    const active = cells.filter((c) => c[metric] >= threshold);
    if (active.length === 0) return;

    const minR = Math.min(...active.map((c) => c.r));
    const maxR = Math.max(...active.map((c) => c.r));
    const minC = Math.min(...active.map((c) => c.c));
    const maxC = Math.max(...active.map((c) => c.c));
    const peak = Math.max(...active.map((c) => c[metric]));

    const ymin = Math.max(15, Math.round((minR / rows) * 1000));
    const xmin = Math.max(15, Math.round((minC / cols) * 1000));
    const ymax = Math.min(985, Math.round(((maxR + 1) / rows) * 1000));
    const xmax = Math.min(985, Math.round(((maxC + 1) / cols) * 1000));

    detectedObjects.push({
      id: `fallback-${metric}-${detectedObjects.length + 1}`,
      label,
      category,
      confidence: Number(Math.min(0.89, Math.max(0.52, 0.5 + peak * 0.42)).toFixed(2)),
      hazardNote,
      box2d: [ymin, xmin, ymax, xmax],
    });
  };

  clusterTopCells(
    'fireScore',
    0.12,
    'High-Thermal Flame / Ember Region (Heuristic)',
    'Thermal Signal',
    'Elevated red-amber luminance cluster detected in image region.'
  );
  clusterTopCells(
    'smokeScore',
    0.38,
    'Dense Smoke / Particulate Zone (Heuristic)',
    'Atmospheric Plume',
    'Low-saturation dark-gray cloud region identified by tonal clustering.'
  );
  clusterTopCells(
    'debrisScore',
    0.42,
    'High-Edge Rubble / Structural Texture (Heuristic)',
    'Structural Texture',
    'High spatial edge-gradient density indicating fractured surfaces or debris.'
  );
  clusterTopCells(
    'waterScore',
    0.46,
    'Surface Sheen / Possible Inundation Zone (Heuristic)',
    'Hydrological Texture',
    'Broad cool-slate tonal plane consistent with surface water or wet pavement.'
  );

  if (detectedObjects.length === 0) {
    // Guarantee at least one honest regional focus box based on peak edge contrast
    const peakCell = [...cells].sort((a, b) => b.debrisScore - a.debrisScore)[0];
    const ymin = Math.max(40, Math.round((Math.max(0, peakCell.r - 1) / rows) * 1000));
    const xmin = Math.max(40, Math.round((Math.max(0, peakCell.c - 2) / cols) * 1000));
    const ymax = Math.min(960, Math.round((Math.min(rows, peakCell.r + 3) / rows) * 1000));
    const xmax = Math.min(960, Math.round((Math.min(cols, peakCell.c + 3) / cols) * 1000));
    detectedObjects.push({
      id: 'fallback-roi-1',
      label: 'Primary High-Contrast Region (Heuristic)',
      category: 'Visual Anomaly',
      confidence: 0.61,
      hazardNote: 'Highest local edge-density zone detected by fallback pixel scanner.',
      box2d: [ymin, xmin, ymax, xmax],
    });
  }

  // Determine dominant heuristic disaster profile
  let disasterType = 'General Surface / Structural Hazard (Demo Heuristic)';
  if (avgFire > 0.035) {
    disasterType = 'Thermal / Wildfire Hazard (Demo Heuristic)';
  } else if (avgDebris > 0.34) {
    disasterType = 'Structural Debris / Collapse Risk (Demo Heuristic)';
  } else if (avgWater > 0.38) {
    disasterType = 'Flooding / Surface Inundation (Demo Heuristic)';
  } else if (avgSmoke > 0.35) {
    disasterType = 'Smoke / Haze Incident (Demo Heuristic)';
  }

  const rawScore = Math.round(
    Math.min(94, Math.max(38, 35 + avgFire * 360 + avgDebris * 65 + avgWater * 42 + avgSmoke * 35))
  );

  let severityLevel: SeverityLevel = 'Moderate';
  if (rawScore >= 82) severityLevel = 'Critical';
  else if (rawScore >= 66) severityLevel = 'High';
  else if (rawScore < 45) severityLevel = 'Low';

  return {
    disasterType,
    severityLevel,
    severityScore: rawScore,
    severityExplanation: `DEMONSTRATION FALLBACK ONLY (Not Gemini AI): Pixel-level color/edge heuristic on "${incidentTitle}" at ${locationLabel} measured fire/amber ratio ${(avgFire * 100).toFixed(1)}%, edge-texture density ${(avgDebris * 100).toFixed(1)}%, and surface water/slate coverage ${(avgWater * 100).toFixed(1)}%.`,
    executiveSummary: `Demonstration Fallback Assessment for "${incidentTitle}" (${locationLabel}): Local browser pixel-heuristic scanner flagged ${detectedObjects.length} region(s) of interest with a composite heuristic severity index of ${rawScore}/100 (${severityLevel}). For semantic object recognition and multi-factor reasoning, run Gemini Multimodal Vision when API credentials are configured.`,
    detectedObjects,
    severityFactors: [
      {
        factor: 'Thermal / Flame Signal',
        score: Math.min(100, Math.round(avgFire * 500 + 18)),
        detail: 'Measured from high red-to-blue luminance pixel clusters.',
      },
      {
        factor: 'Structural Edge Density',
        score: Math.min(100, Math.round(avgDebris * 140)),
        detail: 'Measured from local horizontal pixel luminance gradients.',
      },
      {
        factor: 'Surface Water / Runoff Coverage',
        score: Math.min(100, Math.round(avgWater * 120)),
        detail: 'Measured from cool-slate reflective surface ratios.',
      },
      {
        factor: 'Smoke / Visibility Obscuration',
        score: Math.min(100, Math.round(avgSmoke * 115)),
        detail: 'Measured from mid-low luminance desaturated pixel zones.',
      },
    ],
    recommendations: [
      {
        id: 'fb-rec-1',
        timeframe: 'Immediate (0-2h)',
        priority: 'Urgent',
        agency: 'Field Recon & Safety Officer',
        action: 'Verify visual conditions on-site or via live Gemini Vision before committing heavy apparatus.',
      },
      {
        id: 'fb-rec-2',
        timeframe: 'Immediate (0-2h)',
        priority: 'High',
        agency: 'Incident Command Post',
        action: `Establish initial hazard perimeter around ${locationLabel} and confirm access route clearance.`,
      },
      {
        id: 'fb-rec-3',
        timeframe: 'Short-Term (2-12h)',
        priority: 'High',
        agency: 'GIS & Utility Liaison',
        action: 'Cross-reference uploaded coordinates with local power, gas, and critical facility overlays.',
      },
      {
        id: 'fb-rec-4',
        timeframe: 'Recovery (12-48h)',
        priority: 'Standard',
        agency: 'Damage Assessment Team',
        action: 'Log follow-up aerial or ground imagery to track hazard recession and safe re-entry.',
      },
    ],
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for fallback analysis.'));
    img.src = src;
  });
}
