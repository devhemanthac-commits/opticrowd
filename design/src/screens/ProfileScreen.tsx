import React from 'react';
import {
  BatteryCharging,
  Bell,
  Eye,
  Globe,
  HelpCircle,
  LogOut,
  Moon,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppBar } from '../components/ui/AppBar';
import {
  Banner,
  Button,
  SettingsToggle,
  StatusBadge,
} from '../components/ui/Primitives';
import { ThemePreference } from '../types/app';

export const ProfileScreen: React.FC = () => {
  const {
    user,
    signOut,
    pushOverlay,
    popOverlay,
    themePreference,
    setThemePreference,
    resolvedTheme,
    settings,
    updateSettings,
    isOfflineSimulated,
    setIsOfflineSimulated,
    setConnectionHealth,
    resetDemo,
  } = useApp();

  const themeOptions: { id: ThemePreference; label: string; desc: string; Icon: React.ElementType }[] = [
    { id: 'day', label: 'Daylight', desc: 'High contrast outdoors', Icon: Sun },
    { id: 'night', label: 'Night', desc: 'Low-glare dark mode', Icon: Moon },
    { id: 'auto', label: 'Auto', desc: 'Matches phone OS', Icon: Smartphone },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Profile & Settings" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-8">
        <div className="oc-container-form space-y-4">
        {/* Account row — borderless */}
        <section
          className="py-4 space-y-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center font-extrabold text-[17px] shrink-0"
              style={{
                background: user.isGuest ? 'var(--surface-muted)' : 'var(--primary)',
                color: user.isGuest ? 'var(--text)' : 'var(--text-inverse)',
              }}
            >
              {user.isGuest ? <User className="w-5 h-5" /> : user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-bold truncate">{user.name}</p>
              <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {user.contact}
              </p>
            </div>
            <StatusBadge label={user.isGuest ? 'Guest' : 'Member'} tone={user.isGuest ? 'neutral' : 'success'} />
          </div>

          <div className="flex gap-2">
            {user.isGuest ? (
              <>
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={() => pushOverlay({ type: 'auth', mode: 'login' })}
                >
                  Log In
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => pushOverlay({ type: 'welcome' })}
                >
                  Welcome Tour
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="outline"
                fullWidth
                icon={<LogOut className="w-4 h-4" />}
                onClick={signOut}
              >
                Sign Out to Guest Mode
              </Button>
            )}
          </div>
        </section>

        {/* Daylight / Night Appearance — borderless underline tabs */}
        <section
          className="py-4 space-y-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[17px] font-bold">Display Mode (Day &amp; Night)</h2>
            <StatusBadge label={`Active: ${resolvedTheme === 'day' ? 'Daylight' : 'Night'}`} tone="primary" />
          </div>
          <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            Engineered for sharp legibility in broad sunlight and comfortable low glare at night.
          </p>
          <div className="grid grid-cols-3 gap-4" style={{ borderBottom: '1px solid var(--border)' }}>
            {themeOptions.map(({ id, label, desc, Icon }) => {
              const active = themePreference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemePreference(id)}
                  className="py-3 flex flex-col items-start text-start gap-1 cursor-pointer -mb-px"
                  style={{
                    borderBottom: active ? '2.5px solid var(--primary)' : '2.5px solid transparent',
                  }}
                >
                  <Icon className="w-4 h-4" style={{ color: active ? 'var(--primary-ink)' : 'var(--text-muted)' }} />
                  <span className="font-display text-[14px] font-bold">{label}</span>
                  <span className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
                    {desc}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Accessibility & Language */}
        <section
          className="divide-y"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="py-3 space-y-2">
            <p className="text-[14px] font-bold flex items-center gap-2">
              <Globe className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
              Language (tested translations)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ locale: 'en' })}
                className="min-h-[44px] rounded-[12px] text-[13px] font-semibold cursor-pointer"
                style={{
                  background: settings.locale === 'en' ? 'var(--primary-soft)' : 'var(--surface-muted)',
                  color: settings.locale === 'en' ? 'var(--primary-ink)' : 'var(--text)',
                }}
              >
                English (LTR)
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ locale: 'ar' })}
                className="min-h-[44px] rounded-[12px] text-[13px] font-semibold cursor-pointer"
                style={{
                  background: settings.locale === 'ar' ? 'var(--primary-soft)' : 'var(--surface-muted)',
                  color: settings.locale === 'ar' ? 'var(--primary-ink)' : 'var(--text)',
                }}
              >
                العربية (RTL preview)
              </button>
            </div>
          </div>

          <div className="py-3 space-y-2">
            <p className="text-[14px] font-bold flex items-center gap-2">
              <Eye className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
              Text scaling
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['default', 'large', 'xl'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updateSettings({ textScale: sz })}
                  className="min-h-[42px] rounded-[12px] text-[12px] font-semibold cursor-pointer uppercase"
                  style={{
                    background: settings.textScale === sz ? 'var(--primary-soft)' : 'var(--surface-muted)',
                    color: settings.textScale === sz ? 'var(--primary-ink)' : 'var(--text)',
                  }}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <SettingsToggle
            label="Reduced motion"
            description="Minimizes screen transitions and color fades"
            checked={settings.reducedMotion}
            onChange={(v) => updateSettings({ reducedMotion: v })}
          />
          <SettingsToggle
            label="Notifications & reminders"
            description="Opt-in show alerts and pickup slot updates"
            icon={<Bell className="w-4 h-4" />}
            checked={settings.notificationsEnabled}
            onChange={(v) => updateSettings({ notificationsEnabled: v })}
          />
          <SettingsToggle
            label="Low-power OLED preference"
            description="Uses deeper dark surfaces & pauses optional sensors"
            icon={<BatteryCharging className="w-4 h-4" />}
            checked={settings.lowPowerPreference}
            onChange={(v) => updateSettings({ lowPowerPreference: v })}
          />
        </section>

        {/* Permissions & Connectivity status */}
        <section
          className="py-4 space-y-2.5 text-[13px]"
          style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
        >
          <h3 className="text-[14px] font-bold mb-1">Permissions &amp; connectivity</h3>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Camera permission</span>
            <StatusBadge
              label={settings.cameraPermission}
              tone={settings.cameraPermission === 'granted' ? 'success' : 'neutral'}
            />
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-secondary)' }}>Motion sensor permission</span>
            <StatusBadge
              label={settings.motionPermission}
              tone={settings.motionPermission === 'granted' ? 'success' : 'neutral'}
            />
          </div>
        </section>

        {/* Support & Help Desk shortcut */}
        <Button
          fullWidth
          variant="outline"
          icon={<HelpCircle className="w-4 h-4" />}
          onClick={() => pushOverlay({ type: 'help' })}
        >
          Help Desk, Lost &amp; Found &amp; FAQs
        </Button>

        {/* Prototype testing helpers */}
        <section
          className="py-4 space-y-3"
          style={{ borderTop: '1px dashed var(--border-strong)' }}
        >
          <p className="text-[12px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
            Prototype testing controls
          </p>
          <SettingsToggle
            label="Simulate offline state"
            description="Test offline banners & disabled checkout"
            icon={<WifiOff className="w-4 h-4" />}
            checked={isOfflineSimulated}
            onChange={(v) => {
              setIsOfflineSimulated(v);
              setConnectionHealth(v ? 'offline' : 'healthy');
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            fullWidth
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={resetDemo}
          >
            Reset prototype state
          </Button>
        </section>
        </div>
      </main>
    </div>
  );
};

/* ── Help Desk & Emergency Guidance ───────────────────────────────── */
export const HelpDeskScreen: React.FC = () => {
  const { popOverlay } = useApp();
  const faqs = [
    {
      q: 'Do I need an account for the light show?',
      a: 'No. Guest mode lets you register, calibrate, and participate fully without signing up.',
    },
    {
      q: 'What if mobile signal drops during the show?',
      a: 'Short outages continue using locally cached playback. If sync or authorization lease is lost, your screen shifts safely to neutral black until you reconnect.',
    },
    {
      q: 'Where are organiser controls and block editing?',
      a: 'Show control, animation compilation, block-map editing, and vendor order fulfilment run on separate organiser and vendor websites — not inside the attendee app.',
    },
    {
      q: 'Lost & found',
      a: 'Bring or report lost items at Help Desk · Gate A Hub (open continuously until 1 hour after the finale).',
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Help Desk" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <Banner
          tone="error"
          title="Emergency guidance"
          message="This app is NOT a certified emergency or safety system. In an emergency, follow venue steward instructions immediately, move toward illuminated exits, or call your local emergency number (112)."
        />

        <section className="space-y-2.5">
          <h2 className="text-[16px] font-bold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" style={{ color: 'var(--primary-ink)' }} />
            Frequently asked questions
          </h2>
          {faqs.map((f) => (
            <details
              key={f.q}
              className="py-4 group"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <summary className="text-[14px] font-bold cursor-pointer list-none flex items-center justify-between gap-2">
                <span>{f.q}</span>
              </summary>
              <p className="text-[13px] mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {f.a}
              </p>
            </details>
          ))}
        </section>
        </div>
      </main>
    </div>
  );
};
