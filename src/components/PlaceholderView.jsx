import Icon from './Icons';
import { NAV_ITEMS } from '../data/dashboardData';

// Simple stand-in screens for sections whose workflows are not built yet.

const COPY = {
  'shelter-requests': {
    title: 'Shelter Requests',
    text: 'Review, triage, and approve incoming resource requests from partner shelters.',
  },
  fairshare: {
    title: 'FairShare Allocation',
    text: 'Run proportional allocation runs that distribute available stock across approved requests.',
  },
  inventory: {
    title: 'Inventory Centers',
    text: 'Manage center profiles, stock levels, and reservation capacity.',
  },
  history: {
    title: 'Allocation History',
    text: 'Audit past allocation runs and their outcomes per shelter and center.',
  },
};

export default function PlaceholderView({ view }) {
  const item = NAV_ITEMS.find((entry) => entry.id === view);
  const copy = COPY[view] ?? { title: 'Section', text: '' };

  return (
    <div className="wa-panel wa-placeholder">
      <span className="wa-placeholder__icon">
        <Icon name={item?.icon ?? 'grid'} size={26} />
      </span>
      <h2 className="wa-panel__title">{copy.title}</h2>
      <p className="wa-panel__subtitle">{copy.text}</p>
      <p className="wa-placeholder__note">
        This screen is coming next. Live data will come from the WinterAid backend APIs.
      </p>
    </div>
  );
}
