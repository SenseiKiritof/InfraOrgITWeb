import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { Handle, Position } from "@xyflow/react";
import { siDocker } from "simple-icons";
import type { GraphNodeData } from "../../lib/buildGraph";
import type { TopologyProject } from "../../lib/diagrams";
import { techIcon } from "../../lib/techIcon";

const SIDES = [
  ["top", Position.Top],
  ["right", Position.Right],
  ["bottom", Position.Bottom],
  ["left", Position.Left],
] as const;

function Anchors({
  source = false,
  target = false,
}: {
  source?: boolean;
  target?: boolean;
}) {
  return (
    <>
      {SIDES.flatMap(([name, position]) => {
        const handles = [];
        if (source)
          handles.push(
            <Handle
              key={`s-${name}`}
              id={`s-${name}`}
              type="source"
              position={position}
              className="graph-handle"
            />,
          );
        if (target)
          handles.push(
            <Handle
              key={`t-${name}`}
              id={`t-${name}`}
              type="target"
              position={position}
              className="graph-handle"
            />,
          );
        return handles;
      })}
    </>
  );
}

function Projects({ projects }: { projects: TopologyProject[] }) {
  if (projects.length === 0) return null;
  const shown = projects.slice(0, 3);
  const extra = projects.length - shown.length;
  // One line only: buildGraph reserves a fixed height (header, APP_H).
  return (
    <div className="flex min-w-0 gap-1 overflow-hidden">
      {shown.map((project) => (
        <span
          key={project.id}
          className="graph-project min-w-0 truncate"
          title={project.name}
        >
          {project.name}
        </span>
      ))}
      {extra > 0 && <span className="graph-project shrink-0">+{extra}</span>}
    </div>
  );
}

function Container({
  data,
  variant,
}: {
  data: GraphNodeData;
  variant: "provider" | "environment" | "server";
}) {
  const tone = variant === "environment" ? environmentTone(data.label) : "";
  return (
    <div className={`graph-node graph-node-${variant}`}>
      <div
        className={`graph-header graph-header-${variant} ${tone}`}
        title={data.label}
      >
        <span className="min-w-0 flex-1 truncate">{data.label}</span>
        <Projects projects={data.projects} />
      </div>
      {variant === "server" && <Anchors source target />}
    </div>
  );
}

const ENVIRONMENT_TONES: [RegExp, string][] = [
  [/\b(pre|test|staging|collaudo)\b/i, "graph-header-env-test"],
  [/\b(int|integrat\w*)\b/i, "graph-header-env-int"],
  [/\b(prod\w*)\b/i, "graph-header-env-prod"],
];

function environmentTone(label: string): string {
  return ENVIRONMENT_TONES.find(([pattern]) => pattern.test(label))?.[1] ?? "";
}

function isDark(hex: string): boolean {
  const [r, g, b] = [0, 2, 4].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2;
}

function TechIcon({
  type,
  name,
  size,
}: {
  type: string;
  name: string;
  size: number;
}) {
  const icon = techIcon(type, name);
  if (!("path" in icon)) {
    const Fallback = icon;
    return <Fallback width={size} height={size} className="shrink-0" />;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={isDark(icon.hex) ? "currentColor" : `#${icon.hex}`}
      className="shrink-0"
      role="img"
    >
      <title>{icon.title}</title>
      <path d={icon.path} />
    </svg>
  );
}

export function ProviderNode({ data }: { data: GraphNodeData }) {
  return <Container data={data} variant="provider" />;
}

export function EnvironmentNode({ data }: { data: GraphNodeData }) {
  return <Container data={data} variant="environment" />;
}

export function ServerNode({ data }: { data: GraphNodeData }) {
  return <Container data={data} variant="server" />;
}

export function ApplicationNode({ data }: { data: GraphNodeData }) {
  return (
    <div className="graph-node graph-node-application">
      <Anchors source target />
      {data.runtime === "Container" && (
        <svg
          viewBox="0 0 24 24"
          width={12}
          height={12}
          fill={`#${siDocker.hex}`}
          className="absolute top-1 right-1"
          role="img"
        >
          <title>Container</title>
          <path d={siDocker.path} />
        </svg>
      )}
      <div className="flex items-center gap-1.5 pr-4">
        <TechIcon
          type={data.applicationType ?? ""}
          name={data.label}
          size={16}
        />
        <p className="truncate text-xs font-semibold" title={data.label}>
          {data.label}
        </p>
      </div>
      <div className="flex min-w-0 items-center gap-1.5">
        {data.exposedPort != null && (
          <span className="shrink-0 text-[10px] text-slate-500">
            :{data.exposedPort}
          </span>
        )}
        <Projects projects={data.projects} />
      </div>
    </div>
  );
}

export function VirtualHostNode({ data }: { data: GraphNodeData }) {
  return (
    <div
      className={`graph-node graph-node-vhost${
        data.external ? " graph-node-vhost-external" : ""
      }`}
      title={data.label}
    >
      <Anchors source target />
      <GlobeAltIcon width={14} height={14} className="shrink-0" />
      <span className="min-w-0 truncate">{data.label}</span>
    </div>
  );
}

export const nodeTypes = {
  VirtualHostNode,
  ProviderNode,
  EnvironmentNode,
  ServerNode,
  ApplicationNode,
};
