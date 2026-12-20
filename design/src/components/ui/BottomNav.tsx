import React from 'react';
import { Compass, Home, ShoppingBag, Sparkles, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TabId } from '../../types/app';
import { tr } from '../../utils/i18n';

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab, clearOverlays, cartCount, settings } = useApp();
  const locale = settings.locale;

  const tabs: { id: TabId; label: string; Icon: React.ElementType; primary?: boolean }[] = [
    { id: 'home', label: tr(locale, 'home'), Icon: Home },
    { id: 'explore', label: tr(locale, 'explore'), Icon: Compass },
    { id: 'show', label: tr(locale, 'lightShow'), Icon: Sparkles, primary: true },
    { id: 'shop', label: tr(locale, 'shop'), Icon: ShoppingBag },
    { id: 'wallet', label: tr(locale, 'wallet'), Icon: Wallet },
  ];

  const handleSelect = (id: TabId) => {
    clearOverlays();
    setActiveTab(id);
  };

  return (
    <nav
      aria-label="Main navigation"
      className="shrink-0 w-full px-2 pt-1.5 z-20"
      style={{
        height: 'calc(var(--nav-height) + var(--safe-bottom))',
        paddingBottom: 'calc(8px + var(--safe-bottom))',
        background: 'var(--nav-bg)',
        borderTop: '1px solid var(--border)',
        backdropFilter: 'blur(20px)',
      }}
    >
      <div className="max-w-[660px] mx-auto h-full grid grid-cols-5 items-end">
        {tabs.map(({ id, label, Icon, primary }) => {
          const active = activeTab === id;

          if (primary) {
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                className="flex flex-col items-center justify-center gap-1 -mt-5 cursor-pointer group"
              >
                <span
                  className="w-[58px] h-[58px] rounded-full flex items-center justify-center transition-all duration-150 group-active:scale-95 text-white"
                  style={{
                    background: 'var(--aurora-orb)',
                    boxShadow: active
                      ? '0 10px 26px var(--primary-glow), 0 0 0 4px var(--bg)'
                      : '0 6px 18px var(--primary-glow), 0 0 0 4px var(--bg)',
                  }}
                >
                  <Icon className="w-6 h-6" strokeWidth={2.2} />
                </span>
                <span
                  className="text-[11px] font-bold leading-tight truncate max-w-full"
                  style={{ color: active ? 'var(--primary-ink)' : 'var(--text-secondary)' }}
                >
                  {label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(id)}
              aria-current={active ? 'page' : undefined}
              className="relative flex flex-col items-center justify-center min-h-[50px] gap-1 rounded-2xl cursor-pointer transition-colors"
              style={{
                color: active ? 'var(--text)' : 'var(--text-muted)',
              }}
            >
              <span
                className="relative flex items-center justify-center px-3 py-1 rounded-full transition-colors"
                style={{
                  background: active ? 'var(--primary-soft)' : 'transparent',
                  color: active ? 'var(--primary-ink)' : 'currentColor',
                }}
              >
                <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.4 : 1.85} />
                {id === 'shop' && cartCount > 0 && (
                  <span
                    className="absolute -top-1 end-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none text-white"
                    style={{ background: 'var(--primary)' }}
                  >
                    {cartCount}
                  </span>
                )}
              </span>
              <span
                className={`text-[11px] leading-tight truncate max-w-full ${
                  active ? 'font-bold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
