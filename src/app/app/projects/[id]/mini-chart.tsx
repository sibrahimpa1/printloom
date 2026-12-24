import type { Chart } from "@/lib/sheet/types";
import { parseRange } from "@/lib/sheet/types";
import type { CellValue } from "@/lib/sheet/evaluate";

/** Lightweight SVG preview of a chart from the live computed values. */
export function MiniChart({ chart, values, palette }: { chart: Chart; values: CellValue[][]; palette: string[] }) {
  const pick = (ref: string) => {
    const { from, to } = parseRange(ref);
    const out: CellValue[] = [];
    for (let r = from.row; r <= to.row; r++) for (let c = from.col; c <= to.col; c++) out.push(values[r]?.[c] ?? null);
    return out;
  };
  const cats = pick(chart.categories).map((v) => String(v ?? ""));
  const series = chart.series.map((s) => ({ name: s.name, data: pick(s.ref).map((v) => (typeof v === "number" ? v : 0)) }));
  const W = 260, H = 150, pad = 18;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  let body: React.ReactNode;
  if (chart.type === "pie" || chart.type === "doughnut") {
    const data = series[0]?.data ?? [];
    const total = data.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = 75, cy = H / 2, R = 60;
    // Start angle of each slice = running sum of the previous slices.
    const starts = data.map((_, i) => -Math.PI / 2 + (data.slice(0, i).reduce((a, b) => a + Math.max(0, b), 0) / total) * Math.PI * 2);
    body = (<>
      {data.map((d, i) => {
        const a0 = starts[i];
        const a1 = a0 + (Math.max(0, d) / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        // Rounded so server and client produce byte-identical paths (no hydration mismatch).
        const r2 = (n: number) => Math.round(n * 100) / 100;
        const p = `M${cx},${cy} L${r2(cx + R * Math.cos(a0))},${r2(cy + R * Math.sin(a0))} A${R},${R} 0 ${large} 1 ${r2(cx + R * Math.cos(a1))},${r2(cy + R * Math.sin(a1))} Z`;
        return <path key={i} d={p} fill={`#${palette[i % palette.length]}`} stroke="#faf8fd" strokeWidth={2}><title>{`${cats[i]}: ${d.toLocaleString("en-US")}`}</title></path>;
      })}
      {chart.type === "doughnut" && <circle cx={cx} cy={cy} r={R * 0.55} fill="#faf8fd" />}
      {cats.slice(0, 8).map((c, i) => <g key={i}><rect x={150} y={12 + i * 16} width={8} height={8} fill={`#${palette[i % palette.length]}`} /><text x={162} y={20 + i * 16} fontSize={12} fill="#453c57">{c.slice(0, 15)}</text></g>)}
    </>);
  } else if (chart.type === "line") {
    body = series.map((s, si) => <polyline key={si} fill="none" stroke={`#${palette[si]}`} strokeWidth={2} points={s.data.map((d, i) => `${Math.round(pad + (i * (W - 2 * pad)) / Math.max(1, s.data.length - 1))},${Math.round(H - pad - (d / max) * (H - 2 * pad))}`).join(" ")} />);
  } else {
    const n = cats.length || 1;
    const bw = (W - 2 * pad) / n;
    body = series.map((s, si) => s.data.map((d, i) => {
      const w = (bw * 0.75) / series.length;
      if (chart.type === "bar") {
        const h = (H - 2 * pad) / n;
        return <rect key={`${si}-${i}`} x={pad} y={pad + i * h + si * (h * 0.75 / series.length)} width={(d / max) * (W - 2 * pad)} height={(h * 0.75) / series.length} fill={`#${palette[si]}`} rx={3}><title>{`${cats[i]}: ${d.toLocaleString("en-US")}`}</title></rect>;
      }
      return <rect key={`${si}-${i}`} x={pad + i * bw + si * w + bw * 0.12} y={H - pad - (d / max) * (H - 2 * pad)} width={w} height={(d / max) * (H - 2 * pad)} fill={`#${palette[si]}`} rx={3}><title>{`${cats[i]}: ${d.toLocaleString("en-US")}`}</title></rect>;
    }));
  }
  return (
    <div className="well mb-3">
      <p className="mb-1 text-[13px] font-medium">{chart.title}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={chart.title}>{body}</svg>
      {chart.series.length > 1 && <div className="mt-1 flex gap-3 text-xs text-muted">{chart.series.map((s, i) => <span key={s.name} className="flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: `#${palette[i]}` }} />{s.name}</span>)}</div>}
    </div>
  );
}
