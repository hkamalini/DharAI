import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { DisasterIncident } from '../types';

interface IncidentMapProps {
  incidents: DisasterIncident[];
  activeIncidentId: string;
  onSelectIncident: (id: string) => void;
  onMapClickCoordinates?: (lat: number, lon: number) => void;
}

const SEVERITY_COLOR: Record<string, string> = {
  Critical: '#DC2626',
  High: '#D97706',
  Moderate: '#0284C7',
  Low: '#16A34A',
};

export const IncidentMap: React.FC<IncidentMapProps> = ({
  incidents,
  activeIncidentId,
  onSelectIncident,
  onMapClickCoordinates,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [33.5, -40],
      zoom: 2,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    if (onMapClickCoordinates) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onMapClickCoordinates(
          Number(e.latlng.lat.toFixed(5)),
          Number(e.latlng.lng.toFixed(5))
        );
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [onMapClickCoordinates]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const active = incidents.find((i) => i.id === activeIncidentId);

    incidents.forEach((inc) => {
      const sev = inc.assessment?.severityLevel ?? 'Moderate';
      const color = SEVERITY_COLOR[sev] ?? '#0F172A';
      const isSelected = inc.id === activeIncidentId;
      const isUploaded = inc.coordinateSource === 'UPLOADED';

      const marker = L.circleMarker([inc.latitude, inc.longitude], {
        radius: isSelected ? 11 : 8,
        color: isUploaded ? '#0F172A' : '#FFFFFF',
        weight: isSelected ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const sourceBadge = isUploaded ? '[UPLOADED COORDINATES]' : '[SAMPLE COORDINATES]';
      const popupHtml = `
        <div style="font-family: 'DM Sans', sans-serif; min-width: 200px;">
          <div style="font-size: 11px; font-weight: 700; color: ${isUploaded ? '#B91C1C' : '#475569'}; margin-bottom: 4px;">
            ${sourceBadge}
          </div>
          <div style="font-size: 13px; font-weight: 700; color: #0F172A; margin-bottom: 2px;">
            ${escapeHtml(inc.title)}
          </div>
          <div style="font-size: 12px; color: #475569; margin-bottom: 6px;">
            ${escapeHtml(inc.locationLabel)}
          </div>
          <div style="font-size: 11px; font-family: monospace; color: #334155;">
            Lat: ${inc.latitude.toFixed(5)} | Lon: ${inc.longitude.toFixed(5)}
          </div>
          <div style="font-size: 12px; font-weight: 600; color: ${color}; margin-top: 4px;">
            Severity: ${sev}${inc.assessment ? ` (${inc.assessment.severityScore}/100)` : ''}
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        onSelectIncident(inc.id);
      });

      marker.addTo(group);

      if (isSelected) {
        marker.openPopup();
      }
    });

    if (active) {
      map.setView([active.latitude, active.longitude], 11, { animate: true });
    }
  }, [incidents, activeIncidentId, onSelectIncident]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span>Click any pin to inspect incident</span>
          <span aria-hidden="true">·</span>
          <span>Click map canvas to set coordinates for active uploaded incident</span>
        </div>
        <div className="flex items-center gap-4 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 border border-slate-900 inline-block" />
            Critical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600 border border-white inline-block" />
            High
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-600 border border-white inline-block" />
            Moderate
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="w-full h-[360px] rounded-lg border border-slate-200 bg-slate-100 overflow-hidden"
      />
    </div>
  );
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
