import React, { useState } from 'react';
import { ShieldAlert, ArrowRight, CheckCircle2, MapPin, FileText, Camera } from 'lucide-react';
import { OperatorSession } from '../types';

interface LoginEntryProps {
  onLogin: (session: OperatorSession) => void;
  geminiConfigured: boolean | null;
}

export const LoginEntry: React.FC<LoginEntryProps> = ({ onLogin, geminiConfigured }) => {
  const [name, setName] = useState('Elena Vance');
  const [badgeId, setBadgeId] = useState('EOC-409');
  const [role, setRole] = useState<OperatorSession['role']>('Incident Commander');
  const [error, setError] = useState('');

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !badgeId.trim()) {
      setError('Operator name and badge or unit identifier are required.');
      return;
    }
    setError('');
    onLogin({
      name: name.trim(),
      badgeId: badgeId.trim().toUpperCase(),
      role,
      isDemo: false,
    });
  };

  const handleDemoEntry = () => {
    onLogin({
      name: 'Demo Responder',
      badgeId: 'DEMO-01',
      role: 'Incident Commander',
      isDemo: true,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          DisasterGuardAI
        </span>
        <div className="flex items-center gap-6 text-sm text-slate-600">
          <span className="hidden sm:inline whitespace-nowrap">Rapid Visual Triage</span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
          <span className="hidden sm:inline whitespace-nowrap">Geospatial Mapping</span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {geminiConfigured === null
              ? 'Checking AI Backend'
              : geminiConfigured
                ? 'Gemini Vision Ready'
                : 'Demo Heuristic Ready'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDemoEntry}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Enter Demo Workspace
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <section className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8 lg:p-10">
          <div>
            <p className="text-xs font-medium text-red-700 tracking-wide mb-3">
              Emergency Operations Command Console
            </p>
            <h1
              className="text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 mb-4"
              style={{ textWrap: 'balance' }}
            >
              Assess field disaster imagery in seconds, not hours.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl mb-8">
              Upload aerial or ground JPG/PNG field photographs to detect hazards, score severity with
              transparent multi-factor reasoning, plot incident coordinates on an interactive map, and
              export command-ready CSV and PDF situation reports.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-slate-100 pt-7">
              <div className="flex items-start gap-3">
                <Camera className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Annotated Object Detection</h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Bounding-box overlays with per-object confidence scores via Gemini Vision or local
                    demonstration fallback.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Explainable Severity Scoring</h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Four-factor breakdown covering life safety, structural integrity, infrastructure, and
                    secondary hazards.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Sample & Uploaded Geo-Pins</h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Interactive Leaflet map distinguishing pre-loaded sample coordinates from live field
                    uploads.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <FileText className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">CSV & PDF SitRep Export</h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    One-click downloadable field reports with embedded annotated imagery and agency
                    dispatch checklists.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              3 pre-loaded disaster scenarios ready
            </span>
            <span aria-hidden="true">·</span>
            <span>Includes runnable Python 3.13 Streamlit source</span>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Responder Sign In</h2>
            <p className="text-sm text-slate-600 mt-1 mb-6">
              Enter your operator credentials or launch directly into the pre-populated demo workspace.
            </p>

            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label htmlFor="op-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Operator Full Name
                </label>
                <input
                  id="op-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Elena Vance"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="op-badge" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Badge / Agency Unit ID
                </label>
                <input
                  id="op-badge"
                  type="text"
                  value={badgeId}
                  onChange={(e) => setBadgeId(e.target.value)}
                  placeholder="e.g., EOC-409"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="op-role" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Operational Role
                </label>
                <select
                  id="op-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as OperatorSession['role'])}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
                >
                  <option value="Incident Commander">Incident Commander</option>
                  <option value="Field Analyst">Field Analyst</option>
                  <option value="GIS Specialist">GIS Specialist</option>
                </select>
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Sign In to Command Console</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-200">
            <button
              type="button"
              onClick={handleDemoEntry}
              className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Quick Launch: Enter Demo Workspace
            </button>
            <p className="text-xs text-slate-500 mt-2.5 text-center">
              Demo mode pre-loads urban flood, seismic collapse, and wildfire field scenarios.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
