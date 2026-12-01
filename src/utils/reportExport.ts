import { jsPDF } from 'jspdf';
import { DisasterIncident } from '../types';

function escapeCsv(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadIncidentCsv(incident: DisasterIncident): void {
  const a = incident.assessment;
  const lines: string[] = [];

  lines.push('SECTION,KEY,VALUE,EXTRA_1,EXTRA_2');
  lines.push(['INCIDENT', 'Incident ID', incident.id, '', ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Title', incident.title, '', ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Timestamp', incident.timestamp, '', ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Location Label', incident.locationLabel, incident.coordinateSource, ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Latitude', incident.latitude.toFixed(5), '', ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Longitude', incident.longitude.toFixed(5), '', ''].map(escapeCsv).join(','));
  lines.push(['INCIDENT', 'Analysis Engine', incident.analysisMode, incident.modelName, ''].map(escapeCsv).join(','));

  if (a) {
    lines.push(['ASSESSMENT', 'Disaster Type', a.disasterType, '', ''].map(escapeCsv).join(','));
    lines.push(['ASSESSMENT', 'Severity Level', a.severityLevel, `Score: ${a.severityScore}/100`, ''].map(escapeCsv).join(','));
    lines.push(['ASSESSMENT', 'Severity Explanation', a.severityExplanation, '', ''].map(escapeCsv).join(','));
    lines.push(['ASSESSMENT', 'Executive Summary', a.executiveSummary, '', ''].map(escapeCsv).join(','));

    lines.push('');
    lines.push('DETECTED_OBJECT,CATEGORY,CONFIDENCE_PCT,BOUNDING_BOX_NORM,HAZARD_NOTE');
    for (const det of a.detectedObjects) {
      lines.push(
        [
          det.label,
          det.category,
          `${(det.confidence * 100).toFixed(1)}%`,
          `[${det.box2d.join(', ')}]`,
          det.hazardNote,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    lines.push('');
    lines.push('RECOMMENDATION_TIMEFRAME,PRIORITY,AGENCY,ACTION,STATUS');
    for (const rec of a.recommendations) {
      lines.push(
        [
          rec.timeframe,
          rec.priority,
          rec.agency,
          rec.action,
          rec.completed ? 'Dispatched' : 'Pending',
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DisasterGuardAI_${incident.id}_Report.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadIncidentPdf(
  incident: DisasterIncident,
  annotatedCanvas: HTMLCanvasElement | null
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const maxTextW = pageW - margin * 2;
  let y = 16;

  const ensureSpace = (needed: number) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 16;
    }
  };

  // Header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('DisasterGuardAI — Emergency Situation Report', margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Incident ID: ${incident.id}  |  Generated: ${new Date().toISOString()}`, margin, 18);

  y = 32;
  doc.setTextColor(15, 23, 42);

  // Incident metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(incident.title, margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Location: ${incident.locationLabel} [${incident.coordinateSource} COORDINATES]  |  Lat: ${incident.latitude.toFixed(5)}, Lon: ${incident.longitude.toFixed(5)}`,
    margin,
    y
  );
  y += 5;
  doc.text(`Analysis Engine: ${incident.modelName} (${incident.analysisMode})`, margin, y);
  y += 7;

  const a = incident.assessment;
  if (a) {
    // Severity callout line
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, maxTextW, 14, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(
      `Severity: ${a.severityLevel.toUpperCase()} (${a.severityScore}/100)  —  ${a.disasterType}`,
      margin + 4,
      y + 8.5
    );
    y += 19;

    // Annotated image snapshot if available
    if (annotatedCanvas) {
      try {
        const imgData = annotatedCanvas.toDataURL('image/jpeg', 0.85);
        const aspect = annotatedCanvas.height / Math.max(1, annotatedCanvas.width);
        const drawW = Math.min(maxTextW, 130);
        const drawH = drawW * aspect;
        ensureSpace(drawH + 10);
        doc.addImage(imgData, 'JPEG', margin, y, drawW, drawH);
        y += drawH + 7;
      } catch {
        // Skip image embedding if tainted
      }
    }

    // Executive summary
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Executive Situation Summary', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const sumLines = doc.splitTextToSize(a.executiveSummary, maxTextW);
    doc.text(sumLines, margin, y);
    y += sumLines.length * 4.5 + 5;

    // Severity rationale
    ensureSpace(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Severity Assessment Rationale', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const expLines = doc.splitTextToSize(a.severityExplanation, maxTextW);
    doc.text(expLines, margin, y);
    y += expLines.length * 4.5 + 6;

    // Detections table
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Detected Objects & Hazards (${a.detectedObjects.length})`, margin, y);
    y += 5;

    doc.setFontSize(8.5);
    for (const det of a.detectedObjects) {
      ensureSpace(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(
        `• ${det.label} [${det.category}] — ${(det.confidence * 100).toFixed(0)}% confidence`,
        margin + 2,
        y
      );
      y += 4;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      const noteLines = doc.splitTextToSize(`  ${det.hazardNote} (Box: [${det.box2d.join(', ')}])`, maxTextW - 4);
      doc.text(noteLines, margin + 2, y);
      y += noteLines.length * 4 + 2;
    }

    y += 4;
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Emergency Response Recommendations', margin, y);
    y += 5;

    doc.setFontSize(8.5);
    for (const rec of a.recommendations) {
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(
        `[${rec.timeframe}] ${rec.priority.toUpperCase()} · ${rec.agency} (${rec.completed ? 'DISPATCHED' : 'PENDING'})`,
        margin + 2,
        y
      );
      y += 4;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      const recLines = doc.splitTextToSize(rec.action, maxTextW - 4);
      doc.text(recLines, margin + 2, y);
      y += recLines.length * 4 + 2.5;
    }
  }

  doc.save(`DisasterGuardAI_${incident.id}_SitRep.pdf`);
}
