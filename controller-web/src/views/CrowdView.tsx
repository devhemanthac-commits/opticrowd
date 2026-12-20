import React, { useRef, useState } from 'react';
import { Camera, Check, Plus, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { useController } from '../context/ControllerContext';

export const CrowdView: React.FC = () => {
  const {
    zone,
    participants,
    approvedMap,
    phoneRuntimes,
    hasUnsavedMapChanges,
    addParticipantPhone,
    moveParticipantManually,
    runOpticalScan,
    approveMap,
    togglePhoneOffline,
  } = useController();

  const canvasRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const onlineCount = phoneRuntimes.filter((r) => !r.offline).length;
  const tileClass =
    participants.length <= 6
      ? 'w-[54px] h-[74px] rounded-[14px]'
      : participants.length <= 16
        ? 'w-[42px] h-[56px] rounded-[12px]'
        : 'w-[34px] h-[44px] rounded-[10px]';

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    moveParticipantManually(
      draggingId,
      (e.clientX - rect.left) / rect.width,
      (e.clientY - rect.top) / rect.height,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-bold">Crowd Layout</h1>
          <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            Drag phones to match where people are standing, or scan the room with your camera.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => runOpticalScan('clean')}
            className="h-10 px-4 rounded-full text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
            style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }}
          >
            <Camera className="w-4 h-4" /> Sample Scan
          </button>
          <button
            type="button"
            onClick={addParticipantPhone}
            className="h-10 px-4 rounded-full text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
            style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }}
          >
            <Plus className="w-4 h-4" /> Add Demo Phone
          </button>
          <button
            type="button"
            onClick={approveMap}
            className="h-10 px-5 rounded-full text-[13px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--brand-gradient)' }}
          >
            <Check className="w-4 h-4" />
            {hasUnsavedMapChanges ? 'Save Layout *' : 'Save Layout'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Clean Interactive Crowd Canvas */}
        <div
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingId(null)}
          onPointerLeave={() => setDraggingId(null)}
          className="lg:col-span-8 relative aspect-[16/10] rounded-[26px] overflow-hidden select-none touch-none"
          style={{
            background: '#110D16',
            border: '1px solid var(--border-strong)',
          }}
        >
          <img
            src="/images/event-dome.jpg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
          />
          <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70 bg-black/40 border border-white/10">
            Front · Main Stage
          </div>

          {/* Subtle Stage Reference Pins */}
          {zone.anchors.map((a, idx) =>
            a.baselineDetection ? (
              <div
                key={a.anchorId}
                className="absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full text-[10px] font-semibold text-[#FBBF49] bg-black/55 border border-[#FBBF49]/40 pointer-events-none"
                style={{ left: `${a.baselineDetection.u * 100}%`, top: `${a.baselineDetection.v * 100}%` }}
              >
                Stage {idx === 0 ? 'L' : 'R'}
              </div>
            ) : null,
          )}

          {participants.map((p, idx) => {
            const u = p.viewPos?.[0] ?? 0.5;
            const v = p.viewPos?.[1] ?? 0.5;
            const rt = phoneRuntimes.find((r) => r.participantId === p.participantId);
            const isManual = p.mappingSource === 'MANUAL_GRID';
            return (
              <div
                key={p.participantId}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingId(p.participantId);
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  setDraggingId(null);
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 ${tileClass} flex flex-col items-center justify-center text-white cursor-grab active:cursor-grabbing shadow-xl`}
                style={{
                  left: `${u * 100}%`,
                  top: `${v * 100}%`,
                  background: rt?.offline
                    ? '#2A232E'
                    : isManual
                      ? 'linear-gradient(145deg, #D98A16, #965504)'
                      : 'linear-gradient(145deg, #FF6B52, #C7321D)',
                  border: draggingId === p.participantId ? '2px solid #FFFFFF' : '1.5px solid rgba(255,255,255,0.45)',
                  zIndex: draggingId === p.participantId ? 20 : 1,
                }}
              >
                {participants.length <= 16 && <Smartphone className="w-3.5 h-3.5 mb-0.5 opacity-90" />}
                <span className="font-display text-[10px] font-bold">P{idx + 1}</span>
              </div>
            );
          })}
        </div>

        {/* Clean Phone List */}
        <div className="lg:col-span-4 cc-panel p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[16px] font-bold">
              {onlineCount} / {participants.length} Online
            </h2>
            <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Saved layout #{approvedMap?.mapVersion ?? 1}
            </span>
          </div>

          <div className="relative">
            <div className="space-y-2 max-h-[380px] overflow-y-auto cc-scroll pb-6">
            {participants.map((p, idx) => {
              const rt = phoneRuntimes.find((r) => r.participantId === p.participantId);
              const friendlySource =
                p.mappingSource === 'MANUAL_GRID' ? 'Placed by hand' : 'Auto-mapped';
              return (
                <div
                  key={p.participantId}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl"
                  style={{ background: 'var(--surface-muted)' }}
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold">Phone {idx + 1}</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {rt?.offline ? 'Disconnected' : p.status === 'RESYNC_REQUIRED' ? 'Needs check' : friendlySource}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePhoneOffline(p.participantId)}
                    className="h-8 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      background: rt?.offline ? 'var(--error-soft)' : 'var(--success-soft)',
                      color: rt?.offline ? 'var(--error-ink)' : 'var(--success-ink)',
                    }}
                  >
                    {rt?.offline ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
                    {rt?.offline ? 'Offline' : 'Online'}
                  </button>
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
      </div>
    </div>
  );
};
