// SPDX-License-Identifier: MIT OR Apache-2.0
import './cad-value.css';

const symbols: Record<string, [string, string, string]> = {
  POSI: ['⌖','位置度','Position'], FLAT: ['⏥','平面度','Flatness'], PARA: ['∥','平行度','Parallelism'],
  PERP: ['⟂','垂直度','Perpendicularity'], SPROF: ['⌓','面轮廓度','Surface profile'],
  LPROF: ['⌒','线轮廓度','Line profile'], ANGL: ['∠','倾斜度','Angularity'],
  CIRC: ['○','圆度','Circularity'], CYL: ['⌭','圆柱度','Cylindricity'], STRA: ['⏤','直线度','Straightness'],
  CONC: ['◎','同心度','Concentricity'], SYMM: ['⌯','对称度','Symmetry'],
};
const tags: Record<string, string> = {
  'MOD-DIAM': '⌀', 'HOLE-DIAM': '⌀', 'HOLE-DEPTH': '↧', 'HOLE-BORE': '⌴', 'HOLE-SINK': '⌵',
  'MOD-DEG': '°', 'MOD-PM': '±', 'CL-M': 'Ⓜ', 'MOD-MMC': 'Ⓜ', 'CL-L': 'Ⓛ', 'MOD-LMC': 'Ⓛ',
  'CL-S': 'Ⓢ', 'CL-P': 'Ⓟ', 'CL-F': 'Ⓕ', 'CL-T': 'Ⓣ',
};
function printable(value: string) {
  return value.replace(/<(MOD-[A-Z]+|HOLE-[A-Z]+|CL-[A-Z])>/gi, (raw, name: string) => tags[name.toUpperCase()] ?? raw)
    .replace(/<S#-(\d+)>/gi, '[$1]').replace(/[ \t]+°/g,'°').replace(/⌀[ \t]+/g, '⌀');
}

// Keep every frame and datum in drawing order. Fall back to the complete source
// if a row contains unsupported prose or a second independent tolerance.
export function toleranceFrames(value: string) {
  const source = printable(value).replace(/[⌖⏥∥⟂⌓]/gu, token =>
    '<GTOL-' + Object.keys(symbols).find(k => symbols[k][0] === token) + '>');
  const frames = source.trim().split(/(?=<GTOL-)/i);
  const rows: { code: string; zone: string; datums: string[] }[] = [];
  for (const frame of frames) {
    const match = /^<GTOL-([\w-]+)>\s*(⌀?[+\-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*[ⓂⓁⓈⓅⒻⓉ])*)\s*(.*)$/i
      .exec(frame.replace(/[|\s]+/g,' ').replace(/⌀ /g,'⌀').trim());
    if (!match) return [];
    const datums = match[3].replace(/ ([ⓂⓁⓈⓅⒻⓉ])/gu, '$1').split(/\s+/).filter(Boolean);
    if (datums.some(d => !/^[A-Z]{1,3}(?:-[A-Z]{1,3})?[ⓂⓁⓈⓅⒻⓉ]*$/i.test(d))) return [];
    rows.push({ code: match[1].toUpperCase(), zone: match[2].replaceAll(' ',''), datums });
  }
  return rows;
}

type Props = { value: string; kind: string; english: boolean; template?: string; peer?: string; side?: 'inch' | 'metric' };
export function CadValue({value, kind, english, template, peer, side}: Props) {
  if (!value?.trim() || value === '—') return <>—</>;
  if (kind === 'geometricTolerance') {
    const rows = toleranceFrames(template ?? value);
    const other = peer ? toleranceFrames(peer) : [];
    const expected = template ? Array.from(value.matchAll(/(?:第(\d+)框|Frame (\d+))\s+([+\-]?[\d.]+) mm/g)) : [];
    if (rows.length && (!template || rows.length === expected.length && expected.every((m,i) => Number(m[1] ?? m[2]) === i+1)))
      return <span className="cad-frames" title={value}>{rows.map(({code,zone,datums},i) => {
        const sym = symbols[code];
        const name = sym?.[english ? 2 : 1] ?? code;
        const ref = other[i];
        const displayed = template ? zone.replace(/[+\-]?[\d.]+/,expected[i][3]) : zone;
        const mod = (s: string) => s.replace(/[+\-]?[\d.]+/,'');
        return <span className="cad-frame" key={i} aria-label={[name,displayed,...datums].join(' ')}>
          <b title={name} data-diff={!!ref && code !== ref.code}>{sym?.[0] ?? code}</b>
          <span data-diff={!!ref && (side ? mod(zone) !== mod(ref.zone) : zone !== ref.zone)}>{displayed}</span>
          {datums.map((d,j) => <span key={j} data-diff={!!ref && d !== ref.datums[j]}>{d}</span>)}
        </span>;
      })}</span>;
  }
  const shown = printable(value);
  if (kind === 'roughness' && side && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(shown))
    return <>Ra {shown} <small>{side === 'inch' ? 'µin' : 'µm'}</small></>;
  if (peer && (kind === 'mixedText' || kind === 'thread') && shown !== printable(peer)) {
    const left = printable(peer);
    let start = 0, end = 0;
    while (start < Math.min(left.length,shown.length) && left[start] === shown[start]) start++;
    while (end < Math.min(left.length,shown.length)-start && left.at(-end-1) === shown.at(-end-1)) end++;
    return <>{shown.slice(0,start)}<mark className="cad-change">{shown.slice(start,shown.length-end)}</mark>{shown.slice(shown.length-end)}</>;
  }
  return <>{shown}</>;
}
