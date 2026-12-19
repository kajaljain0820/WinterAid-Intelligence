import StatCard from './StatCard';

// Icons line up with the metric order defined by the stats data source.
const STAT_ICONS = ['grid', 'inbox', 'scale', 'box'];

export default function StatsGrid({ stats }) {
  return (
    <section className="wa-stats" aria-label="Key metrics">
      {stats.map((stat, index) => (
        <StatCard
          key={stat.id}
          label={stat.label}
          value={stat.value}
          delta={stat.delta}
          icon={STAT_ICONS[index % STAT_ICONS.length]}
        />
      ))}
    </section>
  );
}
