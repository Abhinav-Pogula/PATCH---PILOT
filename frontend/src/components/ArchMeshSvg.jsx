const KIND_COLOR = {
  module: '#10B981',
  route: '#38BDF8',
  store: '#F59E0B',
  compiler: '#A78BFA',
};

export default function ArchMeshSvg({
  architecture,
  selectedNodeId,
  onSelectNode,
  activeLayer = 'All',
  zoom = 1,
  viewBox = '0 0 720 320',
  className = 'w-full h-auto block select-none',
}) {
  const nodes = architecture?.nodes || [];
  const edges = architecture?.edges || [];
  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  return (
    <svg
      viewBox={viewBox}
      className={className}
      role="img"
      aria-label="Interactive repository architecture mesh"
    >
      <defs>
        <pattern id="pp-mesh-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#pp-mesh-grid)" rx="10" />
      <g transform={`scale(${zoom})`}>
        {edges.map((edge, idx) => {
          const a = nodeMap[edge.from];
          const b = nodeMap[edge.to];
          if (!a || !b) return null;
          const x1 = a.x + a.w;
          const y1 = a.y + a.h / 2;
          const x2 = b.x;
          const y2 = b.y + b.h / 2;
          const midX = (x1 + x2) / 2;
          const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
          const isConnected = edge.from === selectedNodeId || edge.to === selectedNodeId;
          const stroke = isConnected ? 'rgba(16, 185, 129, 0.78)' : 'rgba(255, 255, 255, 0.18)';
          return (
            <g key={`${edge.from}-${edge.to}-${idx}`}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={isConnected ? 2 : 1.25}
                className={edge.dashed ? 'pp-flow-dash' : ''}
              />
              {edge.label && (
                <text
                  x={midX}
                  y={(y1 + y2) / 2 - 6}
                  textAnchor="middle"
                  fill={isConnected ? '#10B981' : '#A1A1AA'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {nodes.map((n) => {
          const isSel = n.id === selectedNodeId;
          const dim = activeLayer !== 'All' && n.layer !== activeLayer;
          const accent = KIND_COLOR[n.kind] || '#10B981';
          const fill = isSel ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255, 255, 255, 0.045)';
          const stroke = isSel ? accent : 'rgba(255, 255, 255, 0.14)';
          return (
            <g
              key={n.id}
              className="cursor-pointer"
              opacity={dim ? 0.32 : 1}
              onClick={() => onSelectNode?.(n.id)}
            >
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx="10"
                fill={fill}
                stroke={stroke}
                strokeWidth={isSel ? 1.6 : 1}
              />
              <circle cx={n.x + 14} cy={n.y + 18} r="3.5" fill={isSel ? accent : '#A1A1AA'} />
              <text
                x={n.x + 24}
                y={n.y + 21}
                fill="#FFFFFF"
                fontFamily="Inter, sans-serif"
                fontSize="11.5"
                fontWeight="600"
              >
                {n.label}
              </text>
              <text
                x={n.x + 14}
                y={n.y + 39}
                fill="#A1A1AA"
                fontFamily="JetBrains Mono, monospace"
                fontSize="9.5"
              >
                {n.sub}
              </text>
              {n.latency && (
                <text
                  x={n.x + n.w - 10}
                  y={n.y + 53}
                  textAnchor="end"
                  fill={accent}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="8.5"
                >
                  {n.latency}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

