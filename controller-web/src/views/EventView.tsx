import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ChevronDown, ChevronUp, Cloud, Save, ShieldAlert } from 'lucide-react';
import { useController } from '../context/ControllerContext';
import { awsHealthAdapter, CONTROLLER_AWS_CONFIG } from '../config/awsClient';
import type { AwsHealthCheckResult } from '../../../Core/src/index.ts';

export const EventView: React.FC = () => {
  const {
    event,
    auditLog,
    wireLog,
    ntpSamples,
    ntpEstimate,
    lastScanResult,
    lastPoseNote,
    updateEventDetails,
    closeEvent,
    reopenDemoEvent,
    runOpticalScan,
    runArPoseSimulation,
    replayStaleCommitTest,
  } = useController();

  const [name, setName] = useState(event?.name ?? 'AWS Winter Hacks 2027');
  const [venue, setVenue] = useState(event?.venue ?? 'Main Hall · Block A');
  const [joinCode, setJoinCode] = useState(event?.joinCode ?? '2027');
  const [diagOpen, setDiagOpen] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthResult, setHealthResult] = useState<AwsHealthCheckResult | null>(null);

  const handleCheckAwsHealth = async () => {
    setHealthLoading(true);
    const res = await awsHealthAdapter.checkHealth();
    setHealthResult(res);
    setHealthLoading(false);
  };

  // Sync form inputs whenever the active event updates asynchronously
  useEffect(() => {
    if (!event) return;
    setName(event.name);
    setVenue(event.venue);
    setJoinCode(event.joinCode);
  }, [event]);

  const qrPayload = JSON.stringify({
    app: 'opticrowd',
    eventId: event?.eventId ?? 'evt_winter_hacks_2027',
    code: joinCode,
  });

  return (
    <div className="space-y-6">
      {/* Banner Photo */}
      <div className="relative rounded-[26px] overflow-hidden h-44 flex items-end p-6">
        <img src="/images/event-lantern.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(13,9,14,0.2) 0%, rgba(13,9,14,0.9) 100%)' }}
        />
        <div className="relative z-10 text-white">
          <div className="flex items-center gap-2">
            <p className="text-[12px] text-white/80">Event Details</p>
            <span
              className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
              style={{
                background: event?.status === 'CLOSED' ? 'rgba(255,77,106,0.35)' : 'rgba(60,220,168,0.28)',
                color: '#FFFFFF',
              }}
            >
              {event?.status === 'CLOSED' ? 'Closed' : 'Open'}
            </span>
          </div>
          <h1 className="font-display text-[28px] font-bold">{name}</h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 cc-panel p-6 space-y-4">
          <h2 className="font-display text-[17px] font-bold">Settings</h2>
          <label htmlFor="evt-name" className="block space-y-1">
            <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>Event Name</span>
            <input
              id="evt-name"
              name="evt-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl text-[14px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
            />
          </label>
          <label htmlFor="evt-venue" className="block space-y-1">
            <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>Venue</span>
            <input
              id="evt-venue"
              name="evt-venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl text-[14px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
            />
          </label>
          <label htmlFor="evt-code" className="block space-y-1">
            <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>Join Code</span>
            <input
              id="evt-code"
              name="evt-code"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              className="w-full h-11 px-3.5 rounded-xl font-display text-[18px] font-bold tracking-widest"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
            />
          </label>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => updateEventDetails(name, venue, joinCode)}
              className="h-10 px-5 rounded-full text-[13px] font-bold text-white flex items-center gap-2 cursor-pointer"
              style={{ background: 'var(--brand-gradient)' }}
            >
              <Save className="w-4 h-4" /> Save
            </button>
            <button
              type="button"
              onClick={event?.status === 'OPEN' ? closeEvent : reopenDemoEvent}
              className="h-10 px-5 rounded-full text-[13px] font-semibold cursor-pointer"
              style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}
            >
              {event?.status === 'OPEN' ? 'Close Event' : 'Reopen Event'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 cc-panel p-6 flex flex-col items-center justify-center text-center gap-3">
          <div className="p-4 rounded-2xl bg-white">
            <QRCodeSVG value={qrPayload} size={172} level="M" />
          </div>
          <p className="font-display text-[26px] font-bold tracking-[0.16em]">{joinCode}</p>
          <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Demo QR preview only. Switch to Live mode for real 4-phone sync.
          </p>
        </div>
      </div>

      {/* Simple Activity Log */}
      <div className="cc-panel p-6 space-y-3">
        <h2 className="font-display text-[17px] font-bold">Recent Activity</h2>
        <div className="relative">
          <div className="space-y-2 max-h-48 overflow-y-auto cc-scroll pb-6 text-[13px]">
            {auditLog.slice(0, 8).map((a, i) => {
              const friendlyLabels: Record<string, string> = {
                EVENT_OPENED: 'Event opened for guests',
                EVENT_UPDATED: 'Event details updated',
                EVENT_CLOSED: 'Event closed',
                EVENT_REOPENED: 'Event reopened for guests',
                MAP_APPROVED: 'Crowd layout saved',
                SHOW_APPROVED: 'Show ready to play',
                SHOW_COMMITTED: 'Demo started',
                SHOW_STOPPED: 'Show stopped',
              };
              return (
                <div key={i} className="flex items-center justify-between gap-4 py-2" style={{ borderBottom: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text)' }}>{friendlyLabels[a.action] ?? a.detail}</span>
                  <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {new Date(a.timestampMs).toLocaleTimeString()}
                  </span>
                </div>
              );
            })}
          </div>
          <div
            className="pointer-events-none absolute bottom-0 left-0 right-0 h-8"
            style={{ background: 'linear-gradient(180deg, transparent, var(--surface))' }}
          />
        </div>
      </div>

      {/* Hidden-by-default Engineering Diagnostics (for Hackathon Judges / Debugging) */}
      <div className="cc-panel overflow-hidden">
        <button
          type="button"
          onClick={() => setDiagOpen((o) => !o)}
          className="w-full px-6 py-4 flex items-center justify-between text-[13px] font-semibold cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>Advanced Diagnostics (Engineers &amp; Judges)</span>
          {diagOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {diagOpen && (
          <div className="px-6 pb-6 space-y-5 text-[12px]" style={{ borderTop: '1px solid var(--border)' }}>
            {/* Live AWS Stack Status (opticrowd-dev / ap-southeast-2) */}
            <div className="pt-4 p-4 rounded-2xl space-y-3" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display text-[14px] font-bold flex items-center gap-1.5">
                    <Cloud className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                    AWS Backend ({CONTROLLER_AWS_CONFIG.region})
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    GET /health &amp; SigV4 WS ping are deployed · App routes &amp; Cognito JWT attach pending
                  </p>
                </div>
                <button
                  type="button"
                  disabled={healthLoading}
                  onClick={handleCheckAwsHealth}
                  className="h-8 px-3.5 rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border-strong)' }}
                >
                  {healthLoading ? 'Checking…' : 'Check /health'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                <div className="truncate">HTTP: {CONTROLLER_AWS_CONFIG.httpApiBaseUrl}</div>
                <div className="truncate">WS: {CONTROLLER_AWS_CONFIG.websocketUrl}</div>
                <div className="truncate">Table: {CONTROLLER_AWS_CONFIG.dynamoDbTableName} (TTL: expiresAt)</div>
                <div className="truncate">Pool: {CONTROLLER_AWS_CONFIG.cognitoUserPoolId}</div>
                <div className="truncate">Bucket: {CONTROLLER_AWS_CONFIG.assetsBucketName}</div>
                <div className="truncate">Model candidate: {CONTROLLER_AWS_CONFIG.bedrockModelId}</div>
              </div>
              {healthResult && (
                <div
                  className="px-3 py-2 rounded-xl font-mono text-[11px]"
                  style={{
                    background: healthResult.ok ? 'var(--success-soft)' : 'var(--caution-soft)',
                    color: healthResult.ok ? 'var(--success-ink)' : 'var(--caution-ink)',
                  }}
                >
                  {healthResult.ok
                    ? `OK ${healthResult.statusCode} · ${healthResult.latencyMs}ms · ${JSON.stringify(healthResult.body)}`
                    : `Unreachable from browser (${healthResult.error ?? `HTTP ${healthResult.statusCode}`}) · Check CORS or network`}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => runOpticalScan('edge-cases')} className="h-9 px-3 rounded-lg font-semibold cursor-pointer" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                Test Glare &amp; IPPE Flip
              </button>
              <button type="button" onClick={() => runOpticalScan('anchor-shift')} className="h-9 px-3 rounded-lg font-semibold cursor-pointer" style={{ background: 'var(--error-soft)', color: 'var(--error-ink)' }}>
                Test Anchor Shift
              </button>
              <button type="button" onClick={() => runArPoseSimulation('low-light')} className="h-9 px-3 rounded-lg font-semibold cursor-pointer" style={{ background: 'var(--surface-muted)' }}>
                Test Low-Light AR Gate
              </button>
              <button type="button" onClick={() => runArPoseSimulation('teleport')} className="h-9 px-3 rounded-lg font-semibold cursor-pointer" style={{ background: 'var(--surface-muted)' }}>
                Test Teleport Block
              </button>
              <button type="button" onClick={replayStaleCommitTest} className="h-9 px-3 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer" style={{ background: 'var(--error-soft)', color: 'var(--error-ink)' }}>
                <ShieldAlert className="w-3.5 h-3.5" /> Test Stale Replay Block
              </button>
            </div>

            {lastScanResult && (
              <div className="p-3 rounded-xl font-mono text-[11px]" style={{ background: 'var(--bg-subtle)' }}>
                Last optical scan: accepted={lastScanResult.accepted.length}, rejected={lastScanResult.rejected.length}
                {lastScanResult.warnings.length > 0 ? ` · ${lastScanResult.warnings.join(' | ')}` : ''}
              </div>
            )}
            {lastPoseNote && (
              <div className="p-3 rounded-xl font-mono text-[11px]" style={{ background: 'var(--bg-subtle)' }}>
                {lastPoseNote}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5 font-mono text-[11px]">
                <p className="font-sans font-semibold text-[12px]">Clock Sync (Best RTT {ntpEstimate.bestRttMs}ms, ±{ntpEstimate.uncertaintyMs}ms)</p>
                {ntpSamples.map((s, idx) => (
                  <div key={idx} className="flex justify-between px-3 py-1.5 rounded-lg" style={{ background: s.rttMs > 60 ? 'var(--error-soft)' : 'var(--surface-muted)' }}>
                    <span>#{idx} · {s.rttMs.toFixed(1)}ms</span>
                    <span>{s.rttMs > 60 ? 'SPIKE REJECTED' : s.rttMs === ntpEstimate.bestRttMs ? 'SELECTED' : 'OK'}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 font-mono text-[11px]">
                <p className="font-sans font-semibold text-[12px]">Recent Control Messages</p>
                {wireLog.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>Press Go Live or Stop to inspect exact byte sizes.</p>
                ) : (
                  wireLog.slice(0, 5).map((w) => (
                    <div key={w.id} className="px-3 py-1.5 rounded-lg" style={{ background: w.rejected ? 'var(--error-soft)' : 'var(--surface-muted)' }}>
                      {w.type} · {w.bytes} B · {w.note}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
