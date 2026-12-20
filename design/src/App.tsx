import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LiveAttendeeView } from './screens/LiveAttendeeView';
import { BottomNav } from './components/ui/BottomNav';
import { Snackbar } from './components/ui/Primitives';
import { HomeScreen } from './screens/HomeScreen';
import {
  BookingConfirmScreen,
  BookingScreen,
  EventDetailScreen,
  ExploreScreen,
} from './screens/ExploreScreen';
import { LightShowScreen } from './screens/LightShowScreen';
import {
  CartScreen,
  CheckoutScreen,
  PickupSlotScreen,
  ProductDetailScreen,
  ShopScreen,
} from './screens/ShopScreen';
import {
  NotificationsScreen,
  PickupPassScreen,
  TicketDetailScreen,
  WalletScreen,
} from './screens/WalletScreen';
import { HelpDeskScreen, ProfileScreen } from './screens/ProfileScreen';
import {
  AuthScreen,
  ConfirmEventScreen,
  JoinEventScreen,
  WelcomeScreen,
} from './screens/AuthFlow';

const AppShell: React.FC = () => {
  const { activeTab, currentOverlay, showStage, snackbar, dismissToast } = useApp();

  // Hide BottomNav during active light shows, checkout, auth onboarding, & deep flows
  const hideBottomNav =
    (activeTab === 'show' && showStage === 'active') ||
    (currentOverlay !== null &&
      [
        'welcome',
        'auth',
        'join',
        'confirm-event',
        'booking',
        'booking-confirm',
        'checkout',
        'pickup-slot',
        'cart',
        'product-detail',
      ].includes(currentOverlay.type));

  const renderContent = () => {
    if (currentOverlay) {
      switch (currentOverlay.type) {
        case 'welcome':
          return <WelcomeScreen />;
        case 'auth':
          return <AuthScreen mode={currentOverlay.mode} />;
        case 'join':
          return <JoinEventScreen />;
        case 'confirm-event':
          return <ConfirmEventScreen eventId={currentOverlay.eventId} />;
        case 'event-detail':
          return <EventDetailScreen eventId={currentOverlay.eventId} />;
        case 'booking':
          return <BookingScreen eventId={currentOverlay.eventId} />;
        case 'booking-confirm':
          return <BookingConfirmScreen ticketId={currentOverlay.ticketId} />;
        case 'product-detail':
          return <ProductDetailScreen productId={currentOverlay.productId} />;
        case 'cart':
          return <CartScreen />;
        case 'pickup-slot':
          return <PickupSlotScreen />;
        case 'checkout':
          return <CheckoutScreen />;
        case 'ticket-detail':
          return <TicketDetailScreen ticketId={currentOverlay.ticketId} />;
        case 'pickup-pass':
          return <PickupPassScreen orderId={currentOverlay.orderId} />;
        case 'notifications':
          return <NotificationsScreen />;
        case 'profile':
          return <ProfileScreen />;
        case 'help':
          return <HelpDeskScreen />;
      }
    }

    switch (activeTab) {
      case 'home':
        return <HomeScreen />;
      case 'explore':
        return <ExploreScreen />;
      case 'show':
        return <LightShowScreen />;
      case 'shop':
        return <ShopScreen />;
      case 'wallet':
        return <WalletScreen />;
    }
  };

  return (
    <div className="oc-app-shell">
      {renderContent()}
      {!hideBottomNav && <BottomNav />}
      {snackbar && (
        <Snackbar
          message={snackbar.message}
          tone={snackbar.tone}
          actionLabel={snackbar.actionLabel}
          onAction={snackbar.onAction}
          onDismiss={dismissToast}
          hasBottomNav={!hideBottomNav}
        />
      )}
    </div>
  );
};

export function App() {
  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('mode');
  const urlCodeParam = params.get('code');
  const urlCode = urlCodeParam ?? '';
  const urlApi = params.get('api') ?? undefined;
  const [liveMode, setLiveMode] = useState(urlMode === 'live' || Boolean(urlCodeParam));
  if (document.querySelector('meta[name="opticrowd-venue"]')) {
    return <LiveAttendeeView initialCode={params.get('code') ?? ''} initialApiBase={location.origin + '/api'} />;
  }

  if (liveMode) {
    return (
      <LiveAttendeeView
        initialCode={urlCode}
        initialApiBase={urlApi}
        onExitToDemo={() => {
          setLiveMode(false);
          const next = new URL(window.location.href);
          next.searchParams.delete('mode');
          window.history.replaceState({}, '', next.toString());
        }}
      />
    );
  }

  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

export default App;
