import Icon from './Icons';
import { NAV_ITEMS } from '../data/dashboardData';

export default function Sidebar({ activeView, onNavigate, open, onClose, onLogout }) {
  return (
    <>
      {open && (
        <button
          type="button"
          className="wa-scrim"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}
      <aside className={`wa-sidebar ${open ? 'wa-sidebar--open' : ''}`}>
        <div className="wa-sidebar__brand">
          <span className="wa-sidebar__logo" aria-hidden="true">
            <Icon name="box" size={20} />
          </span>
          <span className="wa-sidebar__brand-text">
            WinterAid <strong>Intelligence</strong>
          </span>
        </div>

        <nav className="wa-sidebar__nav" aria-label="Dashboard sections">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`wa-nav-item ${
                activeView === item.id ? 'wa-nav-item--active' : ''
              }`}
              onClick={() => {
                onNavigate(item.id);
                onClose();
              }}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="wa-sidebar__footer">
          <p className="wa-sidebar__footer-title">Operations Console</p>
          <p className="wa-sidebar__footer-text">Winter response season 2025</p>
          {onLogout && (
            <button
              type="button"
              className="wa-sidebar__logout"
              onClick={onLogout}
            >
              Log out
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
