import { useEffect, useState } from 'react';
import { LoginEntry } from './components/LoginEntry';
import { Dashboard } from './components/Dashboard';
import { OperatorSession } from './types';

export default function App() {
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        setGeminiConfigured(Boolean(data?.geminiConfigured));
      })
      .catch(() => {
        setGeminiConfigured(false);
      });
  }, []);

  if (!session) {
    return (
      <LoginEntry
        onLogin={(op) => setSession(op)}
        geminiConfigured={geminiConfigured}
      />
    );
  }

  return (
    <Dashboard
      session={session}
      geminiConfigured={Boolean(geminiConfigured)}
      onSignOut={() => setSession(null)}
    />
  );
}
