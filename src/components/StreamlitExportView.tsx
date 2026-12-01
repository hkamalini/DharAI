import React, { useEffect, useState } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';

interface StreamlitFiles {
  appPy: string;
  requirementsTxt: string;
  readmeMd: string;
}

export const StreamlitExportView: React.FC = () => {
  const [files, setFiles] = useState<StreamlitFiles | null>(null);
  const [activeFile, setActiveFile] = useState<'appPy' | 'requirementsTxt' | 'readmeMd'>('appPy');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/streamlit-files')
      .then((r) => r.json())
      .then((data) => setFiles(data))
      .catch(() => setFiles({ appPy: '', requirementsTxt: '', readmeMd: '' }));
  }, []);

  const currentContent = files ? files[activeFile] : 'Loading Python source...';

  const handleCopy = async () => {
    if (!currentContent) return;
    await navigator.clipboard.writeText(currentContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const windowsCommands = [
    'cd streamlit_app',
    'python -m venv .venv',
    '.venv\\Scripts\\activate',
    'pip install -r requirements.txt',
    'set GEMINI_API_KEY=your_key_here',
    'streamlit run app.py',
  ].join('\n');

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Python 3.13 + Windows Streamlit Application Bundle
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Complete standalone Streamlit implementation located in <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/streamlit_app</code> with Python 3.13 Windows-compatible wheels.
            </p>
          </div>
          <Terminal className="w-5 h-5 text-slate-500 shrink-0" />
        </div>

        <pre className="bg-slate-900 text-slate-100 font-mono text-xs p-4 rounded-lg overflow-x-auto leading-relaxed">
          {windowsCommands}
        </pre>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveFile('appPy')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeFile === 'appPy' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              streamlit_app/app.py
            </button>
            <button
              type="button"
              onClick={() => setActiveFile('requirementsTxt')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeFile === 'requirementsTxt' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              requirements.txt
            </button>
            <button
              type="button"
              onClick={() => setActiveFile('readmeMd')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeFile === 'readmeMd' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              README.md
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy File'}</span>
          </button>
        </div>

        <pre className="p-5 text-xs font-mono text-slate-800 overflow-x-auto max-h-[560px] overflow-y-auto leading-relaxed bg-white">
          {currentContent || 'No content available.'}
        </pre>
      </div>
    </div>
  );
};
