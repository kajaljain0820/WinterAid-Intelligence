import { useState } from 'react';
import './App.css';
import Sidebar from './components/Sidebar';
import OverviewPage from './components/OverviewPage';
import ShelterRequestsPage from './components/ShelterRequestsPage';
import FairShareAllocationPage from './components/FairShareAllocationPage';
import AllocationHistoryPage from './components/AllocationHistoryPage';
import InventoryCentersPage from './components/InventoryCentersPage';
import PickupClaimsPage from './components/PickupClaimsPage';
import NearbySheltersPage from './components/NearbySheltersPage';
import { LoginPage, SignupPage } from './components/AuthPages';
import { useAuth } from './context/AuthContext';
import useDashboardData from './hooks/useDashboardData';
import { NAV_ITEMS } from './data/dashboardData';

function AuthenticatedDashboard() {
  const { user, logout } = useAuth();
  const [activeView, setActiveView] = useState('overview');
  const [navOpen, setNavOpen] = useState(false);
  const {
    stats,
    requests,
    inventory,
    isLoading,
    isFallback,
    error,
  } = useDashboardData();

  const activeLabel =
    NAV_ITEMS.find((item) => item.id === activeView)?.label ?? 'Overview';

  const volunteerLabel = user?.name || user?.email || 'Volunteer';

  return (
    <div className="wa-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        open={navOpen}
        onClose={() => setNavOpen(false)}
        onLogout={logout}
      />

      <div className="wa-main">
        <header className="wa-topbar">
          <button
            type="button"
            className="wa-topbar__menu"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
          >
            <span /><span /><span />
          </button>
          <span className="wa-topbar__crumb">{activeLabel}</span>
          <div className="wa-topbar__account">
            <span
              className="wa-topbar__user"
              title={user?.email || user?.sub || undefined}
            >
              {volunteerLabel}
            </span>
            <button
              type="button"
              className="wa-btn wa-btn--secondary wa-topbar__logout"
              onClick={logout}
            >
              Log out
            </button>
          </div>
        </header>

        <main className="wa-content">
          {activeView === 'overview' && (
            <OverviewPage
              stats={stats}
              requests={requests}
              inventory={inventory}
              isLoading={isLoading}
              isFallback={isFallback}
              error={error}
            />
          )}
          {activeView === 'shelter-requests' && <ShelterRequestsPage />}
          {activeView === 'nearby' && <NearbySheltersPage />}
          {activeView === 'fairshare' && <FairShareAllocationPage />}
          {activeView === 'history' && <AllocationHistoryPage />}
          {activeView === 'inventory' && <InventoryCentersPage />}
          {activeView === 'pickups' && <PickupClaimsPage />}
        </main>
      </div>
    </div>
  );
}

function App() {
  const { isAuthenticated, isLoading } = useAuth();
  const [authView, setAuthView] = useState('login');
  const [prefillEmail, setPrefillEmail] = useState('');
  const [authNotice, setAuthNotice] = useState(null);

  if (isLoading) {
    return (
      <div className="wa-auth-loading" role="status">
        <p className="wa-status wa-status--loading">
          Checking your WinterAid session…
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (authView === 'signup') {
      return (
        <SignupPage
          onSwitchToLogin={(email = '', notice = null) => {
            setPrefillEmail(email);
            setAuthNotice(notice);
            setAuthView('login');
          }}
        />
      );
    }

    return (
      <LoginPage
        initialEmail={prefillEmail}
        notice={authNotice}
        onSwitchToSignup={() => {
          setAuthNotice(null);
          setAuthView('signup');
        }}
      />
    );
  }

  return <AuthenticatedDashboard />;
}

export default App;
