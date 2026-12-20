import { useState } from 'react';
import './App.css';
import Sidebar from './components/Sidebar';
import OverviewPage from './components/OverviewPage';
import ShelterRequestsPage from './components/ShelterRequestsPage';
import FairShareAllocationPage from './components/FairShareAllocationPage';
import AllocationHistoryPage from './components/AllocationHistoryPage';
import InventoryCentersPage from './components/InventoryCentersPage';
import PickupClaimsPage from './components/PickupClaimsPage';
import useDashboardData from './hooks/useDashboardData';
import { NAV_ITEMS } from './data/dashboardData';

function App() {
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

  return (
    <div className="wa-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        open={navOpen}
        onClose={() => setNavOpen(false)}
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
          <span className="wa-topbar__user">Admin</span>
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
          {activeView === 'fairshare' && <FairShareAllocationPage />}
          {activeView === 'history' && <AllocationHistoryPage />}
          {activeView === 'inventory' && <InventoryCentersPage />}
          {activeView === 'pickups' && <PickupClaimsPage />}
        </main>
      </div>
    </div>
  );
}

export default App;
