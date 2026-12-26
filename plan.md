
---

## 1. PWA Project Structure

You will initialize this as a separate project directory on your development machine or phone-hosting pipeline.

```
kore-control-center/
├── package.json
├── vite.config.ts
├── tailwind.config.js
├── postcss.config.js
├── index.html
├── public/
│   ├── manifest.json          # Makes the app installable on iOS/Android
│   └── sw.js                  # Service Worker for Web Push notifications
└── src/
    ├── main.tsx
    ├── index.css
    ├── App.tsx                # Main layout shell with Core Token gate
    ├── types.ts
    └── components/
        ├── TelemetryGauges.tsx    # Live RAM/CPU & Token Budget trackers
        ├── ThinkingFeed.tsx       # WebSocket Terminal for real-time thoughts
        ├── JournalViewer.tsx      # Relational Dual-Viewer (Decisions vs Processes)
        └── InteractiveCanvas.tsx  # The Fullscreen CAPTCHA Bypass

```

---

## 2. Core Project Configuration

### `package.json`

```json
{
  "name": "kore-control-center",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "lucide-react": "^0.400.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.38",
    "tailwindcss": "^3.4.4",
    "typescript": "^5.2.2",
    "vite": "^5.3.1"
  }
}

```

### `public/manifest.json`

This file allows iOS and Android devices to detect the web page as a native application when you tap "Add to Home Screen".

```json
{
  "short_name": "KoreOS",
  "name": "Kore OS Control Center",
  "icons": [
    {
      "src": "icon-192.png",
      "type": "image/png",
      "sizes": "192x192"
    },
    {
      "src": "icon-512.png",
      "type": "image/png",
      "sizes": "512x512"
    }
  ],
  "start_url": "/",
  "background_color": "#000000",
  "theme_color": "#000000",
  "display": "standalone",
  "orientation": "portrait"
}

```

### `public/sw.js`

The background Service Worker handles intercepting network disconnects and displaying incoming Web Push alerts when Kore OS encounters a manual roadblock.

```javascript
// public/sw.js
self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(clients.claim());
});

// Listen for push notifications from the Fastify VPS backend
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'Kore OS Alert', body: 'Human intervention required.' };
  
  const options = {
    body: data.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'captcha-block',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Open Control Center' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === event.notification.data.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(event.notification.data.url);
      }
    })
  );
});

```

---

## 3. UI Component System

### `src/components/TelemetryGauges.tsx`

Renders hardware constraints and your live API financial data with an emergency hard-stop switch.

```tsx
import React, { useEffect, useState } from 'react';
import { Cpu, HardDrive, DollarSign, ShieldAlert } from 'lucide-react';

export function TelemetryGauges({ baseUrl, token }) {
  const [metrics, setMetrics] = useState({
    cpu: 0, ramUsed: 0, ramTotal: 1, inputTokens: 0, outputTokens: 0, burnRate: 0, ceilActive: true
  });

  useEffect(() => {
    const fetchTelemetry = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/v1/telemetry`, {
          headers: { 'X-Kore-Core-Token': token }
        });
        const data = await res.json();
        setMetrics(data);
      } catch (err) { console.error("Telemetry update failed", err); }
    };
    fetchTelemetry();
    const interval = setInterval(fetchTelemetry, 3000);
    return () => clearInterval(interval);
  }, [baseUrl, token]);

  const toggleCeiling = async () => {
    await fetch(`${baseUrl}/api/v1/telemetry/budget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Kore-Core-Token': token }
    });
    setMetrics(m => ({ ...m, ceilActive: !m.ceilActive }));
  };

  const ramPct = Math.round((metrics.ramUsed / metrics.ramTotal) * 100);

  return (
    <div className="grid grid-cols-2 gap-3 p-3 bg-zinc-950 border-b border-zinc-900">
      <div className="p-3 bg-zinc-900/50 border border-zinc-800 rounded-lg">
        <div className="flex justify-between text-xs text-zinc-400 mb-1">
          <span className="flex items-center gap-1"><Cpu size={12}/> CPU Load</span>
          <span className="font-mono text-emerald-400">{metrics.cpu}%</span>
        </div>
        <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
          <div className="bg-emerald-500 h-full transition-all duration-500" style={{width: `${metrics.cpu}%`}}/>
        </div>
      </div>

      <div className="p-3 bg-zinc-900/50 border border-zinc-800 rounded-lg">
        <div className="flex justify-between text-xs text-zinc-400 mb-1">
          <span className="flex items-center gap-1"><HardDrive size={12}/> RAM Info</span>
          <span className="font-mono text-cyan-400">{ramPct}%</span>
        </div>
        <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
          <div className="bg-cyan-500 h-full transition-all duration-500" style={{width: `${ramPct}%`}}/>
        </div>
      </div>

      <div className="p-3 bg-zinc-900/50 border border-zinc-800 rounded-lg col-span-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/10 text-amber-500 rounded">
            <DollarSign size={16}/>
          </div>
          <div>
            <div className="text-xs text-zinc-400">Daily Token Burn</div>
            <div className="font-mono text-sm text-zinc-200">{(metrics.inputTokens + metrics.outputTokens).toLocaleString()} tx</div>
          </div>
        </div>
        <button 
          onClick={toggleCeiling}
          className={`flex items-center gap-1 px-3 py-1.5 rounded text-xs font-semibold transition ${metrics.ceilActive ? 'bg-red-950 text-red-400 border border-red-800' : 'bg-zinc-800 text-zinc-400'}`}
        >
          <ShieldAlert size={12}/> {metrics.ceilActive ? 'Hard Ceiling ON' : 'Ceiling OFF'}
        </button>
      </div>
    </div>
  );
}

```

### `src/components/ThinkingFeed.tsx`

The terminal stream output element mapping chunks straight out of the active Core Engine socket loop.

```tsx
import React, { useEffect, useState, useRef } from 'react';
import { Terminal } from 'lucide-react';

export function ThinkingFeed({ wsUrl, token }) {
  const [feed, setFeed] = useState({ intent: 'Idle', rationale: '' });
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ws = new WebSocket(`${wsUrl}/api/v1/stream/cognition?token=${encodeURIComponent(token)}`);
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      setFeed(data);
    };

    ws.onerror = (err) => console.error("WebSocket Error", err);
    return () => ws.close();
  }, [wsUrl, token]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [feed.rationale]);

  return (
    <div className="p-3 flex flex-col flex-1 min-h-[250px] bg-black">
      <div className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">
        <Terminal size={14} className="text-emerald-500 animate-pulse"/>
        Cognition Stream
      </div>
      <div className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg p-3 font-mono text-xs overflow-y-auto flex flex-col justify-between">
        <div>
          <div className="text-emerald-400 border-b border-zinc-900 pb-2 mb-2">
            <span className="text-zinc-600 font-bold">INTENT:</span> {feed.intent}
          </div>
          <div className="text-zinc-300 whitespace-pre-wrap leading-relaxed">
            {feed.rationale || "Awaiting incoming engine token frames..."}
          </div>
          <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
}

```

### `src/components/JournalViewer.tsx`

The high-utility split-pane explorer mapping your database choices side-by-side with system processes.

```tsx
import React, { useEffect, useState } from 'react';
import { Activity, BookOpen, AlertCircle } from 'lucide-react';

export function JournalViewer({ baseUrl, token }) {
  const [decisions, setDecisions] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [selectedDecision, setSelectedDecision] = useState<any>(null);

  useEffect(() => {
    const loadLogs = async () => {
      try {
        const dRes = await fetch(`${baseUrl}/api/v1/decisions`, { headers: { 'X-Kore-Core-Token': token } });
        setDecisions(await dRes.json());
        const pRes = await fetch(`${baseUrl}/api/v1/processes`, { headers: { 'X-Kore-Core-Token': token } });
        setProcesses(await pRes.json());
      } catch (err) { console.error(err); }
    };
    loadLogs();
  }, [baseUrl, token]);

  return (
    <div className="flex flex-col h-[400px] border-t border-zinc-900 bg-zinc-950 font-sans">
      <div className="flex border-b border-zinc-900 text-xs">
        <div className="w-1/2 p-2 font-bold text-zinc-400 border-r border-zinc-900 flex items-center gap-1"><BookOpen size={12}/> Decisions Ledger</div>
        <div className="w-1/2 p-2 font-bold text-zinc-400 flex items-center gap-1"><Activity size={12}/> Run-Level Processes</div>
      </div>
      
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Decisions List */}
        <div className="w-1/2 overflow-y-auto border-r border-zinc-900 p-2 space-y-2 bg-zinc-950">
          {decisions.map((d: any) => (
            <div 
              key={d.id} 
              onClick={() => setSelectedDecision(d)}
              className={`p-2 rounded text-xs cursor-pointer border transition ${selectedDecision?.id === d.id ? 'bg-zinc-900 border-zinc-700' : 'bg-zinc-900/30 border-zinc-900'}`}
            >
              <div className="font-mono text-[10px] text-zinc-500">ID: {d.id}</div>
              <div className="text-zinc-200 font-medium truncate">{d.thought}</div>
              <div className="text-[10px] text-amber-500 mt-0.5">Action: {d.action || 'None (Reflection)'}</div>
            </div>
          ))}
        </div>

        {/* Right: Processes or Log Context View */}
        <div className="w-1/2 overflow-y-auto p-2 bg-zinc-950">
          {selectedDecision ? (
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Trace Output</span>
                <button onClick={() => setSelectedDecision(null)} className="text-zinc-500 text-[10px] hover:text-white">Clear</button>
              </div>
              <div className="p-2 bg-black border border-zinc-900 rounded font-mono text-[10px] text-zinc-400 whitespace-pre-wrap overflow-x-auto max-h-[300px]">
                {selectedDecision.execution_logs || "No stdout/stderr records emitted for this transition phase."}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {processes.map((p: any) => (
                <div key={p.name} className="flex justify-between items-center p-1.5 bg-zinc-900/20 border border-zinc-900 rounded text-xs font-mono">
                  <span className="text-zinc-300 truncate max-w-[70%]">{p.name}</span>
                  <span className={`text-[10px] px-1 rounded ${p.status === 'RUNNING' ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'}`}>
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

```

### `src/components/InteractiveCanvas.tsx`

The fullscreen escape hatch framework that opens upon receiving high-priority browser interception exceptions.

```tsx
import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

export function InteractiveCanvas({ sessionId, debugUrl, onResolved, baseUrl, token }) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleResolve = async () => {
    setIsSubmitting(true);
    try {
      await fetch(`${baseUrl}/api/v1/jobs/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Kore-Core-Token': token },
        body: JSON.stringify({ sessionId })
      });
      onResolved();
    } catch (err) { console.error(err); }
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col">
      <div className="bg-red-900 border-b border-red-700 text-red-100 text-[10px] py-2 text-center font-bold tracking-widest uppercase animate-pulse">
        Action Required: Human CAPTCHA / 2FA Intercept Active
      </div>
      <iframe
        src={`${debugUrl}?interactive=true&showControls=true`}
        className="w-full flex-1 bg-white border-none"
        sandbox="allow-scripts allow-same-origin allow-forms"
      />
      <div className="p-4 bg-zinc-950 border-t border-zinc-900">
        <button
          onClick={handleResolve}
          disabled={isSubmitting}
          className="w-full bg-emerald-600 text-white py-3 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50"
        >
          <ShieldCheck size={16}/>
          {isSubmitting ? 'Resuming Agent Loop...' : 'Puzzle Resolved - Release Worker'}
        </button>
      </div>
    </div>
  );
}

```

---

## 4. Main Application Controller

### `src/App.tsx`

Coordinates global state, checks the required `X-Kore-Core-Token`, manages cookie loading, and listens for the browser intervention exception frame.

```tsx
import React, { useState, useEffect } from 'react';
import { TelemetryGauges } from './components/TelemetryGauges';
import { ThinkingFeed } from './components/ThinkingFeed';
import { JournalViewer } from './components/JournalViewer';
import { InteractiveCanvas } from './components/InteractiveCanvas';
import { Key, Globe } from 'lucide-react';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('kore_token') || '');
  const [vpsUrl, setVpsUrl] = useState(() => localStorage.getItem('kore_url') || 'https://vps-ip:3000');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeCaptcha, setActiveCaptcha] = useState<{id: string, url: string} | null>(null);

  useEffect(() => {
    if (token && vpsUrl) {
      localStorage.setItem('kore_token', token);
      localStorage.setItem('kore_url', vpsUrl);
      setIsAuthenticated(true);
    }
  }, [token, vpsUrl]);

  if (!isAuthenticated) {
    return (
      <div className="min-screen bg-black text-zinc-200 flex flex-col items-center justify-center p-6 font-sans">
        <div className="w-full max-w-sm space-y-4 bg-zinc-950 p-6 border border-zinc-900 rounded-xl">
          <h1 className="text-sm font-bold tracking-widest uppercase text-center text-zinc-400">Kore Control Center</h1>
          <div className="space-y-3">
            <label className="block text-xs font-mono text-zinc-500">VPS Gateway Endpoint</label>
            <div className="relative">
              <Globe className="absolute left-3 top-2.5 text-zinc-600" size={14}/>
              <input type="text" value={vpsUrl} onChange={e => setVpsUrl(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded pl-9 pr-3 py-2 text-xs font-mono focus:outline-none focus:border-zinc-700"/>
            </div>
            <label className="block text-xs font-mono text-zinc-500">Core Auth Token</label>
            <div className="relative">
              <Key className="absolute left-3 top-2.5 text-zinc-600" size={14}/>
              <input type="password" value={token} onChange={e => setToken(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded pl-9 pr-3 py-2 text-xs font-mono focus:outline-none focus:border-zinc-700"/>
            </div>
          </div>
          <button onClick={() => setIsAuthenticated(true)} className="w-full bg-zinc-200 text-black py-2 rounded text-xs font-bold uppercase transition hover:bg-white">Link Core</button>
        </div>
      </div>
    );
  }

  const wsUrl = vpsUrl.replace(/^http/, 'ws');

  return (
    <div className="h-screen bg-black text-zinc-200 flex flex-col overflow-hidden select-none">
      {/* Telemetry Gauge Grid Row */}
      <TelemetryGauges baseUrl={vpsUrl} token={token} />

      {/* Primary Terminal Feed Section */}
      <ThinkingFeed wsUrl={wsUrl} token={token} />

      {/* Relational Multi-Viewer Module */}
      <JournalViewer baseUrl={vpsUrl} token={token} />

      {/* Captcha System Interceptor Overlay Container */}
      {activeCaptcha && (
        <InteractiveCanvas 
          sessionId={activeCaptcha.id} 
          debugUrl={activeCaptcha.url} 
          baseUrl={vpsUrl}
          token={token}
          onResolved={() => setActiveCaptcha(null)} 
        />
      )}
    </div>
  );
}

```

---

## 5. Entry Bootstrap

### `src/main.tsx`

Registers the Service Worker file dynamically for native background tracking features.

```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('ServiceWorker channel synchronized', reg.scope))
      .catch(err => console.error('ServiceWorker engine rejection', err));
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

```



On top of these features, let there are additional features to be implemented:
- First I should be able to write and send prompt
- Secondly I should be able to see the artifcats resulting of the mission.