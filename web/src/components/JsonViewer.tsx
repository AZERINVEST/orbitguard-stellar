import React from 'react';

interface JsonViewerProps {
  data: unknown;
  maxHeight?: string;
}

function renderValue(val: unknown, indent = 0): React.ReactNode {
  const pad = '  '.repeat(indent);
  const nextPad = '  '.repeat(indent + 1);

  if (val === null || val === undefined) {
    return <span className="text-slate-500">null</span>;
  }
  if (typeof val === 'boolean') {
    return (
      <span className={val ? 'text-[#EF4444] font-semibold' : 'text-[#10B981] font-semibold'}>
        {String(val)}
      </span>
    );
  }
  if (typeof val === 'number' || typeof val === 'bigint') {
    return <span className="text-[#FFB800]">{String(val)}</span>;
  }
  if (typeof val === 'string') {
    const isError =
      val.includes('HostError') ||
      val.includes('Error(Contract') ||
      val.includes('VaultError::') ||
      val.includes('BLOCKED');
    const isOk = val === 'OK' || val.includes('APPROVED') || val.includes('LIVE');
    const cls = isError
      ? 'text-[#F87171]'
      : isOk
        ? 'text-[#00E5C3]'
        : 'text-[#7DD3FC]';
    return <span className={cls}>"{val}"</span>;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return <span className="text-slate-400">[]</span>;
    return (
      <>
        <span className="text-slate-400">[</span>
        {'\n'}
        {val.map((item, i) => (
          <React.Fragment key={i}>
            {nextPad}
            {renderValue(item, indent + 1)}
            {i < val.length - 1 ? <span className="text-slate-500">,</span> : null}
            {'\n'}
          </React.Fragment>
        ))}
        {pad}
        <span className="text-slate-400">]</span>
      </>
    );
  }
  if (typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-slate-400">{'{}'}</span>;
    return (
      <>
        <span className="text-slate-400">{'{'}</span>
        {'\n'}
        {entries.map(([k, v], i) => (
          <React.Fragment key={k}>
            {nextPad}
            <span className="text-[#94A3B8]">"{k}"</span>
            <span className="text-slate-500">: </span>
            {renderValue(v, indent + 1)}
            {i < entries.length - 1 ? <span className="text-slate-500">,</span> : null}
            {'\n'}
          </React.Fragment>
        ))}
        {pad}
        <span className="text-slate-400">{'}'}</span>
      </>
    );
  }
  return <span className="text-slate-300">{String(val)}</span>;
}

export const JsonViewer: React.FC<JsonViewerProps> = ({ data, maxHeight = '290px' }) => {
  return (
    <pre
      style={{ maxHeight }}
      className="recessed-panel overflow-y-auto whitespace-pre-wrap break-all p-4 font-mono text-[12px] leading-relaxed text-slate-200"
    >
      <code>{renderValue(data, 0)}</code>
    </pre>
  );
};
