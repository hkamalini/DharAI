import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Download } from 'lucide-react';
import { DetectedObject } from '../types';

interface AnnotatedCanvasProps {
  imageUrl: string;
  altText: string;
  detections: DetectedObject[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string | null) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
}

const BOX_COLORS = [
  '#DC2626', // crimson
  '#D97706', // amber
  '#0284C7', // sky
  '#16A34A', // emerald
  '#7C3AED', // violet
  '#EA580C', // orange
];

export const AnnotatedCanvas: React.FC<AnnotatedCanvasProps> = ({
  imageUrl,
  altText,
  detections,
  selectedDetectionId,
  onSelectDetection,
  onCanvasReady,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    let active = true;
    setImgError(false);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const maxW = 1000;
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const width = Math.max(320, Math.round(img.naturalWidth * scale));
      const height = Math.max(240, Math.round(img.naturalHeight * scale));

      canvas.width = width;
      canvas.height = height;

      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      if (showBoxes && detections.length > 0) {
        detections.forEach((det, idx) => {
          const [ymin, xmin, ymax, xmax] = det.box2d;
          const x = (xmin / 1000) * width;
          const y = (ymin / 1000) * height;
          const boxW = Math.max(12, ((xmax - xmin) / 1000) * width);
          const boxH = Math.max(12, ((ymax - ymin) / 1000) * height);

          const isSelected = selectedDetectionId === det.id;
          const color = BOX_COLORS[idx % BOX_COLORS.length];

          ctx.save();
          ctx.lineWidth = isSelected ? 4 : 2.5;
          ctx.strokeStyle = color;
          ctx.strokeRect(x, y, boxW, boxH);

          if (isSelected) {
            ctx.fillStyle = `${color}26`;
            ctx.fillRect(x, y, boxW, boxH);
          }

          const labelText = `${det.label} (${Math.round(det.confidence * 100)}%)`;
          ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
          const textMetrics = ctx.measureText(labelText);
          const padX = 8;
          const tagW = textMetrics.width + padX * 2;
          const tagH = 22;
          const tagY = y >= tagH + 4 ? y - tagH : y;
          const tagX = Math.min(Math.max(0, x), Math.max(0, width - tagW));

          ctx.fillStyle = color;
          ctx.fillRect(tagX, tagY, tagW, tagH);

          ctx.fillStyle = '#FFFFFF';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, tagX + padX, tagY + tagH / 2);
          ctx.restore();
        });
      }

      onCanvasReady?.(canvas);
    };

    img.onerror = () => {
      if (!active) return;
      setImgError(true);
      onCanvasReady?.(null);
    };

    img.src = imageUrl;

    return () => {
      active = false;
    };
  }, [imageUrl, detections, showBoxes, selectedDetectionId, onCanvasReady]);

  const handleDownloadAnnotatedPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'DisasterGuardAI_Annotated.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          {detections.length > 0
            ? `${detections.length} region${detections.length === 1 ? '' : 's'} annotated · Click table row to highlight`
            : 'No bounding-box detections rendered yet'}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showBoxes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showBoxes ? 'Hide Boxes' : 'Show Boxes'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadAnnotatedPng}
            disabled={imgError}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save Annotated PNG</span>
          </button>
        </div>
      </div>

      <div className="relative w-full bg-slate-900 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center min-h-[280px]">
        {imgError ? (
          <div className="p-8 text-center text-slate-300 text-sm">
            Unable to render image preview for {altText}. Please upload a valid JPG or PNG file.
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onClick={() => onSelectDetection(null)}
            className="w-full h-auto max-h-[440px] object-contain block cursor-crosshair"
            aria-label={altText}
          />
        )}
      </div>
    </div>
  );
};
