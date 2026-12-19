export default function Badge({ text, kind }) {
  return <span className={`wa-badge wa-badge--${kind}`}>{text}</span>;
}
