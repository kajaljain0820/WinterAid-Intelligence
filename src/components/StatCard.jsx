import Icon from './Icons';

export default function StatCard({ label, value, delta, icon }) {
  return (
    <article className="wa-stat-card">
      <div className="wa-stat-card__head">
        <span className="wa-stat-card__icon">
          <Icon name={icon} size={20} />
        </span>
        <span className="wa-stat-card__label">{label}</span>
      </div>
      <p className="wa-stat-card__value">{value.toLocaleString()}</p>
      <p className="wa-stat-card__delta">{delta}</p>
    </article>
  );
}
