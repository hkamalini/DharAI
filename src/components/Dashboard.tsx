import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  Sparkles,
  Cpu,
  MapPin,
  LogOut,
  Search,
  CheckSquare,
  Square,
  AlertTriangle,
  Menu,
  X,
  Code2,
  LayoutDashboard,
  Layers,
} from 'lucide-react';
import {
  DisasterAssessment,
  DisasterIncident,
  OperatorSession,
  SeverityLevel,
} from '../types';
import { SAMPLE_INCIDENTS } from '../data/sampleIncidents';
import { AnnotatedCanvas } from './AnnotatedCanvas';
import { IncidentMap } from './IncidentMap';
import { StreamlitExportView } from './StreamlitExportView';
import { runDemonstrationFallback } from '../utils/fallbackAnalyzer';
import { downloadIncidentCsv, downloadIncidentPdf } from '../utils/reportExport';

interface DashboardProps {
  session: OperatorSession;
  geminiConfigured: boolean;
  onSignOut: () => void;
}

type WorkspaceTab = 'studio' | 'queue' | 'streamlit';

const SEVERITY_STYLES: Record<SeverityLevel, { text: string; bar: string; surface: string }> = {
  Critical: { text: 'text-red-700', bar: 'bg-red-600', surface: 'bg-red-50 border-red-200' },
  High: { text: 'text-amber-700', bar: 'bg-amber-600', surface: 'bg-amber-50 border-amber-200' },
  Moderate: { text: 'text-sky-700', bar: 'bg-sky-600', surface: 'bg-sky-50 border-sky-200' },
  Low: { text: 'text-emerald-700', bar: 'bg-emerald-600', surface: 'bg-emerald-50 border-emerald-200' },
};

export const Dashboard: React.FC<DashboardProps> = ({
  session,
  geminiConfigured,
  onSignOut,
}) => {
  const [incidents, setIncidents] = useState<DisasterIncident[]>(SAMPLE_INCIDENTS);
  const [activeId, setActiveId] = useState<string>(SAMPLE_INCIDENTS[0].id);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'All' | SeverityLevel>('All');

  const annotatedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeIncident = useMemo(
    () => incidents.find((i) => i.id === activeId) ?? incidents[0],
    [incidents, activeId]
  );

  const handleCanvasReady = useCallback((canvas: HTMLCanvasElement | null) => {
    annotatedCanvasRef.current = canvas;
  }, []);

  const updateIncident = useCallback(
    (id: string, updater: (inc: DisasterIncident) => DisasterIncident) => {
      setIncidents((prev) => prev.map((inc) => (inc.id === id ? updater(inc) : inc)));
    },
    []
  );

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
      setAnalysisError('Please upload a valid JPG or PNG image file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;

      const newId = `INC-2026-${String(incidents.length + 17).padStart(3, '0')}`;
      const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      const newIncident: DisasterIncident = {
        id: newId,
        title: baseTitle || 'Uploaded Field Photograph',
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
        imageUrl: dataUrl,
        mimeType: file.type || 'image/jpeg',
        latitude: 37.7749,
        longitude: -122.4194,
        locationLabel: 'Uploaded Field Sector (Edit Coordinates)',
        coordinateSource: 'UPLOADED',
        analysisMode: 'pending',
        modelName: 'Not Yet Analyzed',
        assessment: null,
      };

      setIncidents((prev) => [newIncident, ...prev]);
      setActiveId(newId);
      setActiveTab('studio');
      setSelectedDetectionId(null);
      setAnalysisError(null);
    };
    reader.readAsDataURL(file);
  };

  const getImageAsBase64 = async (inc: DisasterIncident): Promise<{ base64: string; mimeType: string }> => {
    if (inc.imageUrl.startsWith('data:')) {
      return { base64: inc.imageUrl, mimeType: inc.mimeType };
    }
    const resp = await fetch(inc.imageUrl);
    const blob = await resp.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve({
          base64: typeof reader.result === 'string' ? reader.result : '',
          mimeType: blob.type || inc.mimeType || 'image/jpeg',
        });
      };
      reader.onerror = () => reject(new Error('Failed to encode sample image for analysis.'));
      reader.readAsDataURL(blob);
    });
  };

  const handleAnalyzeGemini = async () => {
    if (!activeIncident) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    setSelectedDetectionId(null);

    try {
      const { base64, mimeType } = await getImageAsBase64(activeIncident);
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          incidentTitle: activeIncident.title,
          locationLabel: activeIncident.locationLabel,
          latitude: activeIncident.latitude,
          longitude: activeIncident.longitude,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.message || payload.error || 'Gemini Vision request failed.');
      }

      const raw = payload.assessment;
      const normalized: DisasterAssessment = {
        disasterType: raw.disasterType || 'Disaster Incident',
        severityLevel: raw.severityLevel || 'Moderate',
        severityScore: Number(raw.severityScore ?? 65),
        severityExplanation: raw.severityExplanation || '',
        executiveSummary: raw.executiveSummary || '',
        detectedObjects: (raw.detectedObjects || []).map(
          (d: DisasterAssessment['detectedObjects'][number], idx: number) => ({
            id: `gem-det-${idx + 1}`,
            label: d.label,
            category: d.category,
            confidence: Number(d.confidence ?? 0.75),
            hazardNote: d.hazardNote,
            box2d:
              Array.isArray(d.box2d) && d.box2d.length === 4
                ? [d.box2d[0], d.box2d[1], d.box2d[2], d.box2d[3]]
                : [150, 150, 850, 850],
          })
        ),
        severityFactors: raw.severityFactors || [],
        recommendations: (raw.recommendations || []).map(
          (r: DisasterAssessment['recommendations'][number], idx: number) => ({
            id: `gem-rec-${idx + 1}`,
            timeframe: r.timeframe,
            priority: r.priority,
            agency: r.agency,
            action: r.action,
            completed: false,
          })
        ),
      };

      updateIncident(activeIncident.id, (inc) => ({
        ...inc,
        analysisMode: 'gemini',
        modelName: payload.model || 'gemini-4-hydrogen',
        assessment: normalized,
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Gemini analysis.';
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeFallback = async () => {
    if (!activeIncident) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    setSelectedDetectionId(null);

    try {
      const assessment = await runDemonstrationFallback(
        activeIncident.imageUrl,
        activeIncident.title,
        activeIncident.locationLabel
      );
      updateIncident(activeIncident.id, (inc) => ({
        ...inc,
        analysisMode: 'demonstration-fallback',
        modelName: 'Demonstration Fallback (Local Pixel/Edge Heuristic)',
        assessment,
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fallback analysis failed.';
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleRecommendation = (recId: string) => {
    if (!activeIncident?.assessment) return;
    updateIncident(activeIncident.id, (inc) => {
      if (!inc.assessment) return inc;
      return {
        ...inc,
        assessment: {
          ...inc.assessment,
          recommendations: inc.assessment.recommendations.map((r) =>
            r.id === recId ? { ...r, completed: !r.completed } : r
          ),
        },
      };
    });
  };

  const handleMapClickCoordinates = useCallback(
    (lat: number, lon: number) => {
      if (!activeIncident) return;
      updateIncident(activeIncident.id, (inc) => ({
        ...inc,
        latitude: lat,
        longitude: lon,
        coordinateSource: 'UPLOADED',
      }));
    },
    [activeIncident, updateIncident]
  );

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      const matchesSearch =
        inc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inc.locationLabel.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inc.id.toLowerCase().includes(searchQuery.toLowerCase());
      const sev = inc.assessment?.severityLevel;
      const matchesSeverity = severityFilter === 'All' || sev === severityFilter;
      return matchesSearch && matchesSeverity;
    });
  }, [incidents, searchQuery, severityFilter]);

  const meanConfidencePct = useMemo(() => {
    const dets = activeIncident?.assessment?.detectedObjects ?? [];
    if (dets.length === 0) return '—';
    const avg = dets.reduce((s, d) => s + d.confidence, 0) / dets.length;
    return `${(avg * 100).toFixed(1)}%`;
  }, [activeIncident]);

  const criticalCount = useMemo(
    () => incidents.filter((i) => i.assessment?.severityLevel === 'Critical' || i.assessment?.severityLevel === 'High').length,
    [incidents]
  );

  const activeSeverity = activeIncident?.assessment?.severityLevel;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          DisasterGuardAI
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="p-3 space-y-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            setActiveTab('studio');
            setMobileNavOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeTab === 'studio'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">Assessment Studio</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('queue');
            setMobileNavOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeTab === 'queue'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">Incident Queue & Map</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('streamlit');
            setMobileNavOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeTab === 'streamlit'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Code2 className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">Streamlit Python App</span>
        </button>
      </nav>

      <div className="flex-1 overflow-y-auto p-3">
        <div className="px-2 pb-2 text-xs font-semibold text-slate-500">
          Incidents & Samples ({incidents.length})
        </div>
        <div className="space-y-1">
          {incidents.map((inc) => {
            const selected = inc.id === activeIncident?.id;
            const sev = inc.assessment?.severityLevel;
            return (
              <button
                key={inc.id}
                type="button"
                onClick={() => {
                  setActiveId(inc.id);
                  setActiveTab('studio');
                  setSelectedDetectionId(null);
                  setAnalysisError(null);
                  setMobileNavOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-slate-100 border-slate-300 text-slate-900'
                    : 'bg-white border-transparent hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="text-xs font-semibold truncate">{inc.title}</div>
                <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5 truncate">
                  <span className="font-mono">{inc.coordinateSource}</span>
                  <span aria-hidden="true">·</span>
                  <span className={sev ? SEVERITY_STYLES[sev].text : 'text-slate-500'}>
                    {sev ?? 'Pending'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 border-t border-slate-200 bg-slate-50">
        <div className="text-xs font-semibold text-slate-900 truncate">{session.name}</div>
        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
          {session.role} · <span className="font-mono">{session.badgeId}</span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-600 truncate">
              <span className="text-slate-400">Operations</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-medium text-slate-900">
                {activeTab === 'studio'
                  ? activeIncident?.title
                  : activeTab === 'queue'
                    ? 'Incident Queue & Geospatial Map'
                    : 'Streamlit Python 3.13 Bundle'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => activeIncident && downloadIncidentCsv(activeIncident)}
              disabled={!activeIncident}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                activeIncident && downloadIncidentPdf(activeIncident, annotatedCanvasRef.current)
              }
              disabled={!activeIncident}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* 4-Column KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Incidents Logged</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {incidents.length}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {criticalCount} High / Critical alerts
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Severity</div>
              <div
                className={`text-2xl font-bold mt-1 tabular-nums ${
                  activeSeverity ? SEVERITY_STYLES[activeSeverity].text : 'text-slate-900'
                }`}
              >
                {activeSeverity ?? 'Pending'}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {activeIncident?.assessment
                  ? `Index ${activeIncident.assessment.severityScore} / 100`
                  : 'Run analysis to score'}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Detected Objects</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {activeIncident?.assessment?.detectedObjects.length ?? 0}
              </div>
              <div className="text-xs text-slate-500 mt-1 truncate">
                {activeIncident?.analysisMode === 'gemini'
                  ? 'Gemini Vision (gemini-4-hydrogen)'
                  : activeIncident?.analysisMode === 'demonstration-fallback'
                    ? 'Demonstration Fallback'
                    : 'Awaiting Scan'}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Mean Confidence</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums font-mono">
                {meanConfidencePct}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono truncate">
                {activeIncident?.latitude.toFixed(3)}, {activeIncident?.longitude.toFixed(3)}
              </div>
            </div>
          </section>

          {activeTab === 'streamlit' ? (
            <StreamlitExportView />
          ) : activeTab === 'queue' ? (
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search incident ID, title, sector..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['All', 'Critical', 'High', 'Moderate', 'Low'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setSeverityFilter(level)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          severityFilter === level
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="py-2.5 pr-4">Incident</th>
                        <th className="py-2.5 px-4">Location & Coords</th>
                        <th className="py-2.5 px-4">Source</th>
                        <th className="py-2.5 px-4">Severity</th>
                        <th className="py-2.5 px-4 text-right">Objects</th>
                        <th className="py-2.5 pl-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredIncidents.map((inc) => {
                        const sev = inc.assessment?.severityLevel;
                        return (
                          <tr key={inc.id} className="hover:bg-slate-50">
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-slate-900">{inc.title}</div>
                              <div className="text-xs text-slate-500 font-mono">{inc.id}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-slate-800">{inc.locationLabel}</div>
                              <div className="text-xs font-mono text-slate-500">
                                {inc.latitude.toFixed(4)}, {inc.longitude.toFixed(4)}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-700">
                              {inc.coordinateSource}
                            </td>
                            <td className="py-3 px-4 font-medium">
                              <span className={sev ? SEVERITY_STYLES[sev].text : 'text-slate-500'}>
                                {sev ? `${sev} (${inc.assessment?.severityScore}/100)` : 'Pending'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              {inc.assessment?.detectedObjects.length ?? 0}
                            </td>
                            <td className="py-3 pl-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveId(inc.id);
                                  setActiveTab('studio');
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-base font-bold text-slate-900 mb-3">
                  Geospatial Incident Map (Sample & Uploaded Coordinates)
                </h2>
                <IncidentMap
                  incidents={incidents}
                  activeIncidentId={activeIncident.id}
                  onSelectIncident={(id) => setActiveId(id)}
                  onMapClickCoordinates={handleMapClickCoordinates}
                />
              </section>
            </div>
          ) : (
            /* Assessment Studio */
            <div className="space-y-6">
              {/* Upload + Metadata + AI Controls */}
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5">
                    <h2 className="text-base font-bold text-slate-900 mb-1">
                      1. Disaster Image Ingestion (JPG / PNG)
                    </h2>
                    <p className="text-xs text-slate-600 mb-3">
                      Upload a field image or pick a pre-loaded scenario from the sidebar.
                    </p>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0])}
                    />

                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleFileUpload(e.dataTransfer.files?.[0]);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-300 hover:border-slate-500 rounded-xl p-5 text-center cursor-pointer bg-slate-50 hover:bg-slate-100/70 transition-colors"
                    >
                      <Upload className="w-6 h-6 text-slate-500 mx-auto mb-2" />
                      <div className="text-sm font-semibold text-slate-900">
                        Click or drop JPG / PNG disaster photo
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Analyzed securely on server via Gemini Vision or local heuristic fallback
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Incident Title
                        </label>
                        <input
                          type="text"
                          value={activeIncident.title}
                          onChange={(e) =>
                            updateIncident(activeIncident.id, (inc) => ({
                              ...inc,
                              title: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Location Label ({activeIncident.coordinateSource})
                        </label>
                        <input
                          type="text"
                          value={activeIncident.locationLabel}
                          onChange={(e) =>
                            updateIncident(activeIncident.id, (inc) => ({
                              ...inc,
                              locationLabel: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Latitude
                        </label>
                        <input
                          type="number"
                          step="0.0001"
                          value={activeIncident.latitude}
                          onChange={(e) =>
                            updateIncident(activeIncident.id, (inc) => ({
                              ...inc,
                              latitude: Number(e.target.value) || 0,
                              coordinateSource: 'UPLOADED',
                            }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Longitude
                        </label>
                        <input
                          type="number"
                          step="0.0001"
                          value={activeIncident.longitude}
                          onChange={(e) =>
                            updateIncident(activeIncident.id, (inc) => ({
                              ...inc,
                              longitude: Number(e.target.value) || 0,
                              coordinateSource: 'UPLOADED',
                            }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleAnalyzeGemini}
                        disabled={isAnalyzing}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {isAnalyzing
                            ? 'Running Vision Analysis...'
                            : 'Analyze with Gemini Vision'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleAnalyzeFallback}
                        disabled={isAnalyzing}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Cpu className="w-4 h-4" />
                        <span>Run Demonstration Fallback</span>
                      </button>

                      <span className="text-xs text-slate-500">
                        {geminiConfigured
                          ? 'Gemini API configured on server'
                          : 'Gemini key absent — Fallback mode available'}
                      </span>
                    </div>

                    {analysisError && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>{analysisError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleAnalyzeFallback}
                          className="px-3 py-1 bg-amber-700 text-white font-semibold rounded hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                        >
                          Use Demonstration Fallback
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Visual Annotation + Severity Assessment */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between gap-4 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        2. Annotated Visual Detections
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Engine: {activeIncident.modelName}
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-600">
                      {activeIncident.coordinateSource}
                    </span>
                  </div>

                  <AnnotatedCanvas
                    imageUrl={activeIncident.imageUrl}
                    altText={activeIncident.title}
                    detections={activeIncident.assessment?.detectedObjects ?? []}
                    selectedDetectionId={selectedDetectionId}
                    onSelectDetection={setSelectedDetectionId}
                    onCanvasReady={handleCanvasReady}
                  />
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  {activeIncident.assessment ? (
                    <div className="space-y-5">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <h2 className="text-base font-bold text-slate-900">
                            3. Disaster Severity Assessment
                          </h2>
                          <span
                            className={`text-xs font-bold ${
                              SEVERITY_STYLES[activeIncident.assessment.severityLevel].text
                            }`}
                          >
                            {activeIncident.assessment.severityLevel.toUpperCase()} ·{' '}
                            <span className="font-mono">
                              {activeIncident.assessment.severityScore}/100
                            </span>
                          </span>
                        </div>

                        <div className="text-sm font-semibold text-slate-800 mb-2">
                          {activeIncident.assessment.disasterType}
                        </div>

                        {activeIncident.analysisMode === 'demonstration-fallback' && (
                          <div className="mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                            Demonstration Fallback Output — Run Gemini Vision for live semantic AI
                            summary.
                          </div>
                        )}

                        <p className="text-xs text-slate-600 leading-relaxed">
                          {activeIncident.assessment.severityExplanation}
                        </p>
                      </div>

                      <div className="border-t border-slate-100 pt-4 space-y-3">
                        <h3 className="text-xs font-semibold text-slate-700">
                          Multi-Factor Severity Breakdown
                        </h3>
                        {activeIncident.assessment.severityFactors.map((sf) => (
                          <div key={sf.factor}>
                            <div className="flex justify-between text-xs mb-1">
                              <span className="font-medium text-slate-800">{sf.factor}</span>
                              <span className="font-mono text-slate-600">{sf.score}/100</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  sf.score >= 80
                                    ? 'bg-red-600'
                                    : sf.score >= 60
                                      ? 'bg-amber-600'
                                      : 'bg-sky-600'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, sf.score))}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">{sf.detail}</p>
                          </div>
                        ))}
                      </div>

                      <div className="border-t border-slate-100 pt-4">
                        <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                          Executive Assessment Summary
                        </h3>
                        <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                          {activeIncident.assessment.executiveSummary}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12">
                      <AlertTriangle className="w-8 h-8 text-slate-400 mb-3" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Image Uploaded — Awaiting Analysis
                      </h3>
                      <p className="text-xs text-slate-500 max-w-xs mt-1.5 mb-4">
                        Click &ldquo;Analyze with Gemini Vision&rdquo; or &ldquo;Run Demonstration
                        Fallback&rdquo; above to detect objects, score severity, and generate
                        recommendations.
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {/* Detected Objects Table */}
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-base font-bold text-slate-900 mb-3">
                  4. Detected Objects & Confidence Scores
                </h2>
                {activeIncident.assessment &&
                activeIncident.assessment.detectedObjects.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                          <th className="py-2.5 pr-4">Object / Hazard</th>
                          <th className="py-2.5 px-4">Category</th>
                          <th className="py-2.5 px-4 text-right">Confidence</th>
                          <th className="py-2.5 px-4">Normalized Box [y1,x1,y2,x2]</th>
                          <th className="py-2.5 pl-4">Operational Hazard Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeIncident.assessment.detectedObjects.map((det) => {
                          const isSelected = selectedDetectionId === det.id;
                          return (
                            <tr
                              key={det.id}
                              onClick={() =>
                                setSelectedDetectionId(isSelected ? null : det.id)
                              }
                              className={`cursor-pointer transition-colors ${
                                isSelected ? 'bg-red-50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 pr-4 font-semibold text-slate-900">
                                {det.label}
                              </td>
                              <td className="py-2.5 px-4 text-slate-600">{det.category}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {(det.confidence * 100).toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                                [{det.box2d.join(', ')}]
                              </td>
                              <td className="py-2.5 pl-4 text-xs text-slate-600">
                                {det.hazardNote}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No detections available yet for this incident. Run an analysis above to inspect
                    annotated regions.
                  </p>
                )}
              </section>

              {/* Map + Emergency Response Recommendations */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-red-600" />
                      <span>5. Interactive Incident Map</span>
                    </h2>
                    <span className="text-xs font-mono text-slate-600">
                      Active: [{activeIncident.coordinateSource}]{' '}
                      {activeIncident.latitude.toFixed(4)}, {activeIncident.longitude.toFixed(4)}
                    </span>
                  </div>
                  <IncidentMap
                    incidents={incidents}
                    activeIncidentId={activeIncident.id}
                    onSelectIncident={(id) => {
                      setActiveId(id);
                      setSelectedDetectionId(null);
                    }}
                    onMapClickCoordinates={handleMapClickCoordinates}
                  />
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="text-base font-bold text-slate-900 mb-1">
                    6. Emergency Response Recommendations
                  </h2>
                  <p className="text-xs text-slate-500 mb-4">
                    Click any action item to mark dispatch status before exporting SitRep PDF/CSV.
                  </p>

                  {activeIncident.assessment &&
                  activeIncident.assessment.recommendations.length > 0 ? (
                    <div className="space-y-2.5">
                      {activeIncident.assessment.recommendations.map((rec) => (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => handleToggleRecommendation(rec.id)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors flex items-start gap-3 cursor-pointer ${
                            rec.completed
                              ? 'bg-emerald-50/70 border-emerald-200'
                              : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {rec.completed ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                              <span
                                className={
                                  rec.priority === 'Urgent'
                                    ? 'text-red-700'
                                    : rec.priority === 'High'
                                      ? 'text-amber-700'
                                      : 'text-slate-700'
                                }
                              >
                                {rec.priority}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-slate-600">{rec.timeframe}</span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-slate-800">{rec.agency}</span>
                            </div>
                            <p
                              className={`text-xs mt-1 leading-relaxed ${
                                rec.completed ? 'line-through text-slate-500' : 'text-slate-800'
                              }`}
                            >
                              {rec.action}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Response actions will populate once image assessment completes.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
