import type { Edge, Node } from "@xyflow/react";
import { MarkerType } from "@xyflow/react";
import type {
  DiagramEdge,
  DiagramNode,
  DiagramNodeType,
  Topology,
  TopologyApplication,
  TopologyDependency,
  TopologyEnvironment,
  TopologyProject,
  TopologyProvider,
  TopologyProxyConnection,
  TopologyServer,
  TopologyVirtualHost,
} from "./diagrams";

export interface GraphNodeData extends Record<string, unknown> {
  label: string;
  nodeType: DiagramNodeType;
  entityId: number;
  // Host for VirtualHost nodes, "" otherwise.
  entityKey: string;
  environmentId: number;
  projects: TopologyProject[];
  // VirtualHost without entry proxy servers.
  external?: boolean;
  exposedPort?: number;
  applicationType?: string;
  runtime?: string | null;
}

export interface GraphEdgeData extends Record<string, unknown> {
  proxyConnectionId: number;
  targetNodeType: DiagramNodeType;
  targetEntityId: number;
  sourceHandle: string | null;
  targetHandle: string | null;
  bendX: number | null;
  bendY: number | null;
  // Only "proxy" edges are persisted.
  kind?: "proxy" | "virtualHost" | "dependency" | "haproxy";
  // haproxy edges: id del binding che li ha generati.
  bindingId?: number;
  // dependency edges: node id of the resolved target application.
  targetAppNodeId?: string;
  // dependency edges: edges shown together with it (vhost entry + proxy hops).
  chainEdgeIds?: string[];
}

const APP_W = 200;
const APP_H = 56;
const PAD = 16;
const GAP = 12;
const VHOST_W = 200;
const VHOST_H = 28;
const MIN_CONTAINER_W = 160;

// Non-entrance servers without applications: packed in rows below the columns.
const EMPTY_GROUP = "empty";

type ContainerType = "Provider" | "ProviderEnvironment" | "Server";

// Keep in sync with the .graph-header-* heights in index.css.
const HEADER: Record<ContainerType, number> = {
  Provider: 72,
  ProviderEnvironment: 60,
  Server: 28,
};

export function nodeKey(
  nodeType: DiagramNodeType,
  entityId: number,
  entityKey = "",
): string {
  return nodeType === "VirtualHost"
    ? `VirtualHost:${entityId}:${entityKey}`
    : `${nodeType}:${entityId}`;
}

export function edgeKey(
  proxyConnectionId: number,
  targetNodeType: DiagramNodeType,
  targetEntityId: number,
): string {
  return `${proxyConnectionId}:${targetNodeType}:${targetEntityId}`;
}

interface Layout {
  rfNode: Node<GraphNodeData>;
  w: number;
  h: number;
  descendants: Node<GraphNodeData>[];
  // Columns never mix groups (entrance depth, "rest" or EMPTY_GROUP).
  group?: string;
  // Virtual host column: entry side (left) or external (right).
  side?: "left" | "right";
}

interface Box {
  layout: Layout;
  x: number;
  y: number;
}

interface SavedBox {
  x: number;
  y: number;
  width: number | null;
  height: number | null;
}

function indexSaved(savedNodes: DiagramNode[]): Map<string, SavedBox> {
  return new Map(
    savedNodes.map((node) => [
      nodeKey(node.nodeType, node.entityId, node.entityKey ?? ""),
      node,
    ]),
  );
}

function packRows(
  children: Box[],
  maxRowW: number,
  header: number,
  pad = PAD,
): { w: number; h: number } {
  let rowX = pad;
  let rowY = header + pad;
  let rowH = 0;
  let contentW = pad;

  for (const child of children) {
    if (rowX > pad && rowX + child.layout.w > pad + maxRowW) {
      rowY += rowH + GAP;
      rowX = pad;
      rowH = 0;
    }
    child.x = rowX;
    child.y = rowY;
    rowX += child.layout.w + GAP;
    rowH = Math.max(rowH, child.layout.h);
    contentW = Math.max(contentW, rowX - GAP);
  }

  return { w: contentW + pad, h: rowY + rowH + pad };
}

function packColumns(
  children: Box[],
  maxColH: number,
  header: number,
): { w: number; h: number } {
  const start = header + PAD;
  let colX = PAD;
  let colY = start;
  let colW = 0;
  let contentH = start;
  let group: string | undefined;

  for (const child of children) {
    const full = colY + child.layout.h > start + maxColH;
    if (colY > start && (full || child.layout.group !== group)) {
      colX += colW + GAP;
      colY = start;
      colW = 0;
    }
    group = child.layout.group;
    child.x = colX;
    child.y = colY;
    colY += child.layout.h + GAP;
    colW = Math.max(colW, child.layout.w);
    contentH = Math.max(contentH, colY - GAP);
  }

  return { w: colX + colW + PAD, h: contentH + PAD };
}

function positionSaved(
  children: Layout[],
  saved: Map<string, SavedBox>,
): boolean {
  if (!children.every((child) => saved.has(child.rfNode.id))) return false;
  for (const child of children) {
    const box = saved.get(child.rfNode.id);
    if (!box) return false;
    child.rfNode.position = { x: box.x, y: box.y };
  }
  return true;
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

const TYPE_RANK = new Map([
  ["Frontend", 0],
  ["Nginx", 1],
  ["HAProxy", 1],
  ["Sftp", 3],
  ["RabbitMq", 3],
  ["Kafka", 3],
  ["Elastic", 3],
  ["Kibana", 3],
  ["Redis", 3],
  ["MySql", 4],
  ["MongoDb", 4],
  ["PostgreSql", 4],
  ["SqlServer", 4],
  ["Oracle", 4],
]);

// Backend and unknown types sit between the proxies and the data services.
const appRank = (application: TopologyApplication) =>
  TYPE_RANK.get(application.type) ?? 2;

const isProxy = (application: TopologyApplication) =>
  application.type === "Nginx" || application.type === "HAProxy";

function sortApplications(
  applications: TopologyApplication[],
): TopologyApplication[] {
  return [...applications].sort(
    (a, b) =>
      appRank(a) - appRank(b) ||
      a.exposedPort - b.exposedPort ||
      byName(a.applicationName, b.applicationName),
  );
}

function mainProject(server: TopologyServer): string {
  const counts = new Map<string, number>();
  for (const application of server.applications) {
    for (const project of application.projects) {
      counts.set(project.name, (counts.get(project.name) ?? 0) + 1);
    }
  }
  let best = "";
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount || (count === bestCount && byName(name, best) < 0)) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

// Entrance servers sit in the left columns, ordered by how many entrance
// hops precede them (WAF/gateway first, then proxies).
function entranceDepths(
  servers: TopologyServer[],
  connections: TopologyProxyConnection[],
): Map<number, number> {
  const sourceIds = new Set(connections.map((c) => c.sourceServerId));
  const depths = new Map(
    servers
      .filter((s) => sourceIds.has(s.id) || s.applications.some(isProxy))
      .map((s) => [s.id, 0]),
  );
  const links = connections.filter(
    (c) =>
      c.sourceServerId !== c.targetServerId &&
      depths.has(c.sourceServerId) &&
      depths.has(c.targetServerId),
  );
  // Bounded relaxation: cycles stop growing after one pass per server.
  for (let pass = 0; pass < servers.length; pass++) {
    let changed = false;
    for (const link of links) {
      const next = (depths.get(link.sourceServerId) ?? 0) + 1;
      if (next > (depths.get(link.targetServerId) ?? 0)) {
        depths.set(link.targetServerId, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return depths;
}

function orderServers(
  servers: TopologyServer[],
  connections: TopologyProxyConnection[],
): { server: TopologyServer; group: string }[] {
  const depths = entranceDepths(servers, connections);
  const info = new Map(
    servers.map((server) => [
      server,
      {
        depth: depths.get(server.id),
        tier: depths.has(server.id)
          ? 0
          : server.applications.length > 0
            ? 1
            : 2,
        project: mainProject(server),
        rank: Math.min(...server.applications.map(appRank)),
      },
    ]),
  );
  const sorted = [...servers].sort((a, b) => {
    const left = info.get(a);
    const right = info.get(b);
    if (!left || !right) return 0;
    if (left.tier !== right.tier) return left.tier - right.tier;
    if (left.tier === 0 && left.depth !== right.depth) {
      return (left.depth ?? 0) - (right.depth ?? 0);
    }
    if (left.tier === 1) {
      if (left.project !== right.project) {
        if (left.project === "") return 1;
        if (right.project === "") return -1;
        return byName(left.project, right.project);
      }
      if (left.rank !== right.rank) return left.rank - right.rank;
    }
    return byName(a.name, b.name);
  });
  return sorted.map((server) => ({
    server,
    group: depths.has(server.id)
      ? `entrance-${depths.get(server.id)}`
      : server.applications.length > 0
        ? "rest"
        : EMPTY_GROUP,
  }));
}

interface ContainerSpec {
  id: string;
  label: string;
  type: string;
  nodeType: ContainerType;
  entityId: number;
  environmentId: number;
  projects: TopologyProject[];
  minW: number;
  arrange: (boxes: Box[], header: number) => void;
}

function layoutContainer(
  spec: ContainerSpec,
  children: Layout[],
  saved: Map<string, SavedBox>,
): Layout {
  const { id, nodeType } = spec;
  const header = HEADER[nodeType];
  const savedNode = saved.get(id);

  if (!positionSaved(children, saved)) {
    const boxes = children.map((layout) => ({ layout, x: 0, y: 0 }));
    spec.arrange(boxes, header);
    for (const box of boxes) {
      box.layout.rfNode.position = { x: box.x, y: box.y };
    }
  }

  const contentW = children.reduce(
    (max, child) => Math.max(max, child.rfNode.position.x + child.w + PAD),
    savedNode ? MIN_CONTAINER_W : spec.minW,
  );
  const contentH = children.reduce(
    (max, child) => Math.max(max, child.rfNode.position.y + child.h + PAD),
    header + PAD,
  );
  const width = Math.max(savedNode?.width ?? 0, contentW);
  const height = Math.max(savedNode?.height ?? 0, contentH);

  const rfNode: Node<GraphNodeData> = {
    id,
    type: spec.type,
    data: {
      label: spec.label,
      nodeType,
      entityId: spec.entityId,
      entityKey: "",
      environmentId: spec.environmentId,
      projects: spec.projects,
    },
    position: savedNode ? { x: savedNode.x, y: savedNode.y } : { x: 0, y: 0 },
    style: { width, height, zIndex: 0 },
  };

  for (const child of children) {
    child.rfNode.parentId = id;
  }

  return {
    rfNode,
    w: width,
    h: height,
    descendants: children.flatMap((child) => [
      child.rfNode,
      ...child.descendants,
    ]),
  };
}

function layoutApplication(
  application: TopologyApplication,
  environmentId: number,
  saved: Map<string, SavedBox>,
): Layout {
  const id = nodeKey("ServerApplication", application.id);
  const box = saved.get(id);
  const width = box?.width ?? APP_W;
  const height = box?.height ?? APP_H;
  const rfNode: Node<GraphNodeData> = {
    id,
    type: "ApplicationNode",
    data: {
      label:
        `${application.applicationName} ${application.versionNumber}`.trim(),
      nodeType: "ServerApplication",
      entityId: application.id,
      entityKey: "",
      environmentId,
      projects: application.projects,
      exposedPort: application.exposedPort,
      applicationType: application.type,
      runtime: application.runtime,
    },
    position: box ? { x: box.x, y: box.y } : { x: 0, y: 0 },
    style: { width, height, zIndex: 1 },
  };
  return { rfNode, w: width, h: height, descendants: [] };
}

function layoutVirtualHost(
  vhost: TopologyVirtualHost,
  saved: Map<string, SavedBox>,
): Layout {
  const id = nodeKey("VirtualHost", vhost.environmentId, vhost.host);
  const box = saved.get(id);
  const width = box?.width ?? VHOST_W;
  const height = box?.height ?? VHOST_H;
  const external = vhost.entryServerIds.length === 0;
  const rfNode: Node<GraphNodeData> = {
    id,
    type: "VirtualHostNode",
    data: {
      label: vhost.host,
      nodeType: "VirtualHost",
      entityId: vhost.environmentId,
      entityKey: vhost.host,
      environmentId: vhost.environmentId,
      projects: [],
      external,
    },
    position: box ? { x: box.x, y: box.y } : { x: 0, y: 0 },
    style: { width, height, zIndex: 1 },
  };
  return {
    rfNode,
    w: width,
    h: height,
    descendants: [],
    side: external ? "right" : "left",
  };
}

function layoutServer(
  server: TopologyServer,
  environmentId: number,
  saved: Map<string, SavedBox>,
  group: string,
): Layout {
  const applications = sortApplications(server.applications).map(
    (application) => layoutApplication(application, environmentId, saved),
  );
  // Wide servers keep the diagram from growing too tall.
  const cols = Math.max(1, Math.min(3, Math.ceil(applications.length / 6)));
  const innerW = cols * APP_W + (cols - 1) * GAP;
  const layout = layoutContainer(
    {
      id: nodeKey("Server", server.id),
      label: `${server.name} (${server.ipAddress})`,
      type: "ServerNode",
      nodeType: "Server",
      entityId: server.id,
      environmentId,
      projects: server.projects,
      minW: innerW + PAD * 2,
      arrange: (boxes, header) => packRows(boxes, innerW, header),
    },
    applications,
    saved,
  );
  return { ...layout, group };
}

// Rough bold-title width, about 0.55em per character at the CSS font size.
const PROVIDER_CHAR_W = 24;
const ENVIRONMENT_CHAR_W = 20;
const titleWidth = (label: string, charW: number) =>
  Math.max(MIN_CONTAINER_W, label.length * charW + PAD * 2);

// Virtual hosts: entry ones in a column left of the servers, external ones right.
function arrangeEnvironment(
  boxes: Box[],
  header: number,
  maxColH: number,
): { w: number; h: number } {
  const left = boxes.filter((box) => box.layout.side === "left");
  const right = boxes.filter((box) => box.layout.side === "right");
  const body = boxes.filter((box) => !box.layout.side);
  const size = arrangeServers(body, header, maxColH);
  if (left.length === 0 && right.length === 0) return size;

  const column = (items: Box[]) => {
    let y = header + PAD;
    for (const box of items) {
      box.y = y;
      y += box.layout.h + GAP;
    }
    return {
      w: Math.max(0, ...items.map((box) => box.layout.w)),
      h: items.length > 0 ? y - GAP + PAD : 0,
    };
  };
  const leftSize = column(left);
  const rightSize = column(right);
  const bodyW = body.length > 0 ? size.w - PAD * 2 : 0;

  let x = PAD;
  for (const box of left) box.x = x;
  if (left.length > 0) x += leftSize.w + GAP;
  for (const box of body) box.x += x - PAD;
  if (body.length > 0) x += bodyW + GAP;
  for (const box of right) box.x = x;
  if (right.length > 0) x += rightSize.w + GAP;
  return {
    w: x - GAP + PAD,
    h: Math.max(size.h, leftSize.h, rightSize.h),
  };
}

function arrangeServers(
  boxes: Box[],
  header: number,
  maxColH: number,
): { w: number; h: number } {
  const columned = boxes.filter((box) => box.layout.group !== EMPTY_GROUP);
  const rows = boxes.filter((box) => box.layout.group === EMPTY_GROUP);
  const size = packColumns(columned, maxColH, header);
  if (rows.length === 0) return size;

  const minRowW =
    rows.slice(0, 3).reduce((sum, box) => sum + box.layout.w, 0) + GAP * 2;
  const rowW = Math.max(size.w - PAD * 2, minRowW);
  const packed = packRows(rows, rowW, header);
  // packRows starts right under the header; move the rows below the columns.
  const offset = columned.length > 0 ? size.h - PAD + GAP - (header + PAD) : 0;
  for (const box of rows) box.y += offset;
  return { w: Math.max(size.w, packed.w), h: packed.h + offset };
}

function layoutEnvironment(
  environment: TopologyEnvironment,
  servers: Layout[],
  maxColH: number,
  saved: Map<string, SavedBox>,
): Layout {
  return layoutContainer(
    {
      id: nodeKey("ProviderEnvironment", environment.id),
      label: environment.environmentName,
      type: "EnvironmentNode",
      nodeType: "ProviderEnvironment",
      entityId: environment.id,
      environmentId: environment.id,
      projects: environment.projects,
      minW: titleWidth(environment.environmentName, ENVIRONMENT_CHAR_W),
      arrange: (boxes, header) => arrangeEnvironment(boxes, header, maxColH),
    },
    servers,
    saved,
  );
}

function layoutProvider(
  provider: TopologyProvider,
  saved: Map<string, SavedBox>,
  connections: TopologyProxyConnection[],
  virtualHosts: TopologyVirtualHost[],
): Layout {
  const withServers = provider.environments.map((environment) => ({
    environment,
    servers: orderServers(environment.servers, connections).map(
      ({ server, group }) => layoutServer(server, environment.id, saved, group),
    ),
    vhosts: virtualHosts
      .filter((vhost) => vhost.environmentId === environment.id)
      .sort((a, b) => byName(a.host, b.host))
      .map((vhost) => layoutVirtualHost(vhost, saved)),
  }));
  const servers = withServers.flatMap((entry) => entry.servers);
  // Aim for a roughly 16:9 provider box with the environments side by side:
  // simulate the real arrangement for growing column heights, keep the best.
  const aspectAt = (colH: number) => {
    let width = PAD * 2;
    let height = 0;
    for (const entry of withServers) {
      const boxes = [...entry.vhosts, ...entry.servers].map((layout) => ({
        layout,
        x: 0,
        y: 0,
      }));
      const size = arrangeEnvironment(boxes, HEADER.ProviderEnvironment, colH);
      width += size.w + GAP;
      height = Math.max(height, size.h);
    }
    return (width - GAP) / (HEADER.Provider + height + PAD);
  };
  const columned = servers.filter((server) => server.group !== EMPTY_GROUP);
  const tallest = Math.max(0, ...columned.map((server) => server.h));
  const totalH = columned.reduce((sum, server) => sum + server.h, 0);
  let maxColH = tallest;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let k = 0; k < 80; k++) {
    const candidate = tallest * 1.05 ** k;
    const score = Math.abs(Math.log(aspectAt(candidate) / (16 / 9)));
    if (score < bestScore) {
      bestScore = score;
      maxColH = candidate;
    }
    if (candidate > totalH) break;
  }
  const ordered = [
    ...withServers.filter((entry) => entry.servers.length > 0),
    ...withServers.filter((entry) => entry.servers.length === 0),
  ];
  const environments = ordered.map((entry) =>
    layoutEnvironment(
      entry.environment,
      [...entry.vhosts, ...entry.servers],
      maxColH,
      saved,
    ),
  );
  return layoutContainer(
    {
      id: nodeKey("Provider", provider.id),
      label: provider.name,
      type: "ProviderNode",
      nodeType: "Provider",
      entityId: provider.id,
      environmentId: 0,
      projects: provider.projects,
      minW: titleWidth(provider.name, PROVIDER_CHAR_W),
      arrange: (boxes, header) =>
        packRows(boxes, Number.POSITIVE_INFINITY, header),
    },
    environments,
    saved,
  );
}

function absoluteCenter(
  node: Node<GraphNodeData>,
  byId: Map<string, Node<GraphNodeData>>,
): { cx: number; cy: number } {
  let x = node.position.x;
  let y = node.position.y;
  let parent = node.parentId ? byId.get(node.parentId) : undefined;
  while (parent) {
    x += parent.position.x;
    y += parent.position.y;
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  const width = typeof node.style?.width === "number" ? node.style.width : 0;
  const height = typeof node.style?.height === "number" ? node.style.height : 0;
  return { cx: x + width / 2, cy: y + height / 2 };
}

function nearestSides(
  source: { cx: number; cy: number },
  target: { cx: number; cy: number },
): { source: string; target: string } {
  const dx = target.cx - source.cx;
  const dy = target.cy - source.cy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { source: "right", target: "left" }
      : { source: "left", target: "right" };
  }
  return dy >= 0
    ? { source: "bottom", target: "top" }
    : { source: "top", target: "bottom" };
}

const SOURCE_HANDLE = /^s-(top|right|bottom|left)$/;
const TARGET_HANDLE = /^t-(top|right|bottom|left)$/;

interface Endpoint {
  nodeType: DiagramNodeType;
  entityId: number;
}

// Edges leave from the proxy application; WAF/gateway servers have none.
function sourceEndpoint(
  server: TopologyServer | undefined,
  connection: Pick<TopologyProxyConnection, "sourceServerId" | "routes">,
): Endpoint {
  const fallback: Endpoint = {
    nodeType: "Server",
    entityId: connection.sourceServerId,
  };
  const proxies = server?.applications.filter(isProxy) ?? [];
  if (proxies.length === 0) return fallback;
  let chosen = proxies[0];
  if (proxies.length > 1) {
    const listenPort = connection.routes.find(
      (route) => route.listenPort !== null,
    )?.listenPort;
    chosen =
      proxies.find((app) => app.exposedPort === listenPort) ??
      proxies.find((app) => app.type === "Nginx") ??
      proxies[0];
  }
  return { nodeType: "ServerApplication", entityId: chosen.id };
}

// Routes without an application id may map to a bare port ("8443" or "host:8443").
function mappedPort(mappedTo: string | null): number | null {
  const tail = mappedTo?.split(":").pop() ?? "";
  return /^\d+$/.test(tail) ? Number(tail) : null;
}

type NodeIndex = Map<string, Node<GraphNodeData>>;

// Derived edge (not persisted): handles come from the node positions.
function derivedEdge(
  id: string,
  sourceId: string,
  targetId: string,
  byId: NodeIndex,
  kind: "virtualHost" | "dependency",
  extra: { label?: string; data?: Partial<GraphEdgeData> } = {},
): Edge<GraphEdgeData> | null {
  const sourceNode = byId.get(sourceId);
  const targetNode = byId.get(targetId);
  if (!sourceNode || !targetNode) return null;
  const sides = nearestSides(
    absoluteCenter(sourceNode, byId),
    absoluteCenter(targetNode, byId),
  );
  const stroke =
    kind === "dependency"
      ? "var(--edge-dependency, #7c3aed)"
      : "var(--edge-vhost, #0d9488)";
  const [targetType, targetEntityId] = targetId.split(":");
  const { data, ...rest } = extra;
  return {
    id,
    source: sourceId,
    target: targetId,
    type: "proxy",
    zIndex: 1500,
    markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
    sourceHandle: `s-${sides.source}`,
    targetHandle: `t-${sides.target}`,
    style: {
      stroke,
      strokeDasharray: kind === "dependency" ? "2 4" : undefined,
    },
    ...rest,
    data: {
      kind,
      proxyConnectionId: 0,
      targetNodeType: targetType as DiagramNodeType,
      targetEntityId: Number(targetEntityId),
      sourceHandle: null,
      targetHandle: null,
      bendX: null,
      bendY: null,
      ...data,
    },
  };
}

const vhostEdgeId = (environmentId: number, host: string, serverId: number) =>
  `vh:${environmentId}:${host}:${serverId}`;

function virtualHostEdges(
  topology: Topology,
  byId: NodeIndex,
  serversById: Map<number, TopologyServer>,
): Edge<GraphEdgeData>[] {
  const edges: Edge<GraphEdgeData>[] = [];
  for (const vhost of topology.virtualHosts ?? []) {
    for (const serverId of vhost.entryServerIds) {
      const routes = topology.proxyConnections
        .filter((connection) => connection.sourceServerId === serverId)
        .flatMap((connection) =>
          connection.routes.filter((route) => route.virtualHost === vhost.host),
        );
      const target = sourceEndpoint(serversById.get(serverId), {
        sourceServerId: serverId,
        routes,
      });
      const edge = derivedEdge(
        vhostEdgeId(vhost.environmentId, vhost.host, serverId),
        nodeKey("VirtualHost", vhost.environmentId, vhost.host),
        nodeKey(target.nodeType, target.entityId),
        byId,
        "virtualHost",
      );
      if (edge) edges.push(edge);
    }
  }
  return edges;
}

function dependencyLabel(dependency: TopologyDependency): string {
  let path = dependency.url;
  try {
    path = new URL(dependency.url).pathname;
  } catch {
    // Keep the raw URL when it does not parse.
  }
  return dependency.description ? `${path} — ${dependency.description}` : path;
}

function dependencyEdge(
  dependency: TopologyDependency,
  context: {
    byId: NodeIndex;
    proxyEdgeIds: Set<string>;
    vhostEdgeIds: Set<string>;
    routeEdge: Map<number, string>;
    routeServer: Map<number, number>;
  },
): Edge<GraphEdgeData> | null {
  const { byId, proxyEdgeIds, vhostEdgeIds, routeEdge, routeServer } = context;
  const targetAppNodeId =
    dependency.targetServerApplicationId === null
      ? undefined
      : nodeKey("ServerApplication", dependency.targetServerApplicationId);
  const targetId =
    dependency.host !== null && dependency.hostEnvironmentId !== null
      ? nodeKey("VirtualHost", dependency.hostEnvironmentId, dependency.host)
      : targetAppNodeId;
  if (!targetId) return null;

  const chainEdgeIds: string[] = [];
  const firstServer = routeServer.get(dependency.proxyRouteIds[0] ?? 0);
  if (
    dependency.host !== null &&
    dependency.hostEnvironmentId !== null &&
    firstServer !== undefined
  ) {
    const id = vhostEdgeId(
      dependency.hostEnvironmentId,
      dependency.host,
      firstServer,
    );
    if (vhostEdgeIds.has(id)) chainEdgeIds.push(id);
  }
  for (const routeId of dependency.proxyRouteIds) {
    const id = routeEdge.get(routeId);
    if (id && proxyEdgeIds.has(id) && !chainEdgeIds.includes(id)) {
      chainEdgeIds.push(id);
    }
  }

  return derivedEdge(
    `dep:${dependency.id}`,
    nodeKey("ServerApplication", dependency.sourceServerApplicationId),
    targetId,
    byId,
    "dependency",
    {
      label: dependencyLabel(dependency),
      data: { targetAppNodeId, chainEdgeIds },
    },
  );
}

export function buildGraph(
  topology: Topology,
  savedNodes: DiagramNode[] = [],
  savedEdges: DiagramEdge[] = [],
): { nodes: Node<GraphNodeData>[]; edges: Edge<GraphEdgeData>[] } {
  const saved = indexSaved(savedNodes);
  const providerLayouts = topology.providers
    .map((provider) =>
      layoutProvider(
        provider,
        saved,
        topology.proxyConnections,
        topology.virtualHosts ?? [],
      ),
    )
    .sort((a, b) => b.w * b.h - a.w * a.h);

  if (!positionSaved(providerLayouts, saved)) {
    const boxes = providerLayouts.map((layout) => ({ layout, x: 0, y: 0 }));
    const widest = Math.max(...providerLayouts.map((layout) => layout.w));
    packRows(boxes, widest, 0, 0);
    for (const box of boxes) {
      box.layout.rfNode.position = { x: box.x, y: box.y };
    }
  }

  const nodes = providerLayouts.flatMap((provider) => [
    provider.rfNode,
    ...provider.descendants,
  ]);

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const savedEdgeByKey = new Map(
    savedEdges.map((edge) => [
      edgeKey(edge.proxyConnectionId, edge.targetNodeType, edge.targetEntityId),
      edge,
    ]),
  );

  const groups = new Map<
    string,
    {
      connectionId: number;
      source: Endpoint;
      direction: "Outgoing" | "Incoming";
      targetNodeType: DiagramNodeType;
      targetEntityId: number;
      labels: string[];
    }
  >();

  const serversById = new Map(
    topology.providers.flatMap((provider) =>
      provider.environments.flatMap((environment) =>
        environment.servers.map((server) => [server.id, server] as const),
      ),
    ),
  );

  // Route id -> proxy edge showing it / server where its connection starts.
  const routeEdge = new Map<number, string>();
  const routeServer = new Map<number, number>();
  for (const connection of topology.proxyConnections) {
    for (const route of connection.routes) {
      routeServer.set(route.id, connection.sourceServerId);
    }
  }

  for (const connection of topology.proxyConnections) {
    if (!byId.has(nodeKey("Server", connection.sourceServerId))) continue;
    const source = sourceEndpoint(
      serversById.get(connection.sourceServerId),
      connection,
    );
    const targetServer = serversById.get(connection.targetServerId);

    const routes =
      connection.routes.length > 0
        ? connection.routes
        : [
            {
              id: 0,
              route: "",
              mappedTo: null,
              targetServerApplicationId: null,
              virtualHost: null,
              listenPort: null,
            },
          ];

    for (const route of routes) {
      const port = mappedPort(route.mappedTo);
      const targetApplicationId =
        route.targetServerApplicationId ??
        (port === null
          ? undefined
          : targetServer?.applications.find((app) => app.exposedPort === port)
              ?.id);
      const targetNodeType: DiagramNodeType = targetApplicationId
        ? "ServerApplication"
        : "Server";
      const targetEntityId = targetApplicationId ?? connection.targetServerId;
      if (!byId.has(nodeKey(targetNodeType, targetEntityId))) continue;

      const key = edgeKey(connection.id, targetNodeType, targetEntityId);
      if (route.id !== 0) routeEdge.set(route.id, key);
      const current = groups.get(key) ?? {
        connectionId: connection.id,
        source,
        direction: connection.direction,
        targetNodeType,
        targetEntityId,
        labels: [],
      };
      if (route.route) {
        const address = `${route.virtualHost ?? ""}${
          route.listenPort === null ? "" : `:${route.listenPort}`
        }`;
        const label = `${address}${route.route}`;
        current.labels.push(
          route.mappedTo ? `${label} → ${route.mappedTo}` : label,
        );
      }
      groups.set(key, current);
    }
  }

  const edges: Edge<GraphEdgeData>[] = [...groups.entries()]
    .map(([key, group]): Edge<GraphEdgeData> | null => {
      const sourceId = nodeKey(group.source.nodeType, group.source.entityId);
      const targetId = nodeKey(group.targetNodeType, group.targetEntityId);
      const sourceNode = byId.get(sourceId);
      const targetNode = byId.get(targetId);
      if (!sourceNode || !targetNode) return null;
      const sides = nearestSides(
        absoluteCenter(sourceNode, byId),
        absoluteCenter(targetNode, byId),
      );
      const savedEdge = savedEdgeByKey.get(key);
      const savedSource = savedEdge?.sourceHandle;
      const savedTarget = savedEdge?.targetHandle;
      const sourceHandle =
        savedSource && SOURCE_HANDLE.test(savedSource)
          ? savedSource
          : `s-${sides.source}`;
      const targetHandle =
        savedTarget && TARGET_HANDLE.test(savedTarget)
          ? savedTarget
          : `t-${sides.target}`;
      const stroke =
        group.direction === "Incoming"
          ? "var(--edge-incoming)"
          : "var(--edge-outgoing)";
      const shown = group.labels.slice(0, 3);
      const extra = group.labels.length - shown.length;
      const label =
        `${shown.join(", ")}${extra > 0 ? ` +${extra}` : ""}` ||
        group.direction;

      return {
        id: key,
        source: sourceId,
        target: targetId,
        type: "proxy",
        zIndex: 1500,
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        label,
        sourceHandle,
        targetHandle,
        style: {
          stroke,
          strokeDasharray: group.direction === "Incoming" ? "6 4" : undefined,
        },
        data: {
          kind: "proxy",
          proxyConnectionId: group.connectionId,
          targetNodeType: group.targetNodeType,
          targetEntityId: group.targetEntityId,
          sourceHandle: savedEdge?.sourceHandle ?? null,
          targetHandle: savedEdge?.targetHandle ?? null,
          bendX: savedEdge?.bendX ?? null,
          bendY: savedEdge?.bendY ?? null,
        },
      };
    })
    .filter((edge): edge is Edge<GraphEdgeData> => edge !== null);

  // Archi HAProxy: solo dai binding Confirmed, mai persistiti come i
  // virtualHost/dependency, e solo se entrambi gli estremi sono nello scope.
  const haproxyEdges: Edge<GraphEdgeData>[] = [];
  for (const binding of topology.haproxyEdges ?? []) {
    const sourceType: DiagramNodeType =
      binding.sourceServerApplicationId !== null
        ? "ServerApplication"
        : "Server";
    const sourceEntityId =
      binding.sourceServerApplicationId ?? binding.sourceServerId;
    const sourceId = nodeKey(sourceType, sourceEntityId);
    const routeServerId = routeServer.get(binding.proxyRouteId);
    if (routeServerId === undefined) continue;
    const link = topology.proxyConnections.find(
      (connection) => connection.id === binding.proxyConnectionId,
    );
    if (!link) continue;
    const targetServer = serversById.get(link.targetServerId);
    const mappedTo = link.routes.find(
      (route) => route.id === binding.proxyRouteId,
    )?.mappedTo;
    const port = mappedPort(mappedTo ?? null);
    const targetApplicationId =
      link.routes.find((route) => route.id === binding.proxyRouteId)
        ?.targetServerApplicationId ??
      (port === null
        ? undefined
        : targetServer?.applications.find((app) => app.exposedPort === port)
            ?.id);
    const targetNodeType: DiagramNodeType = targetApplicationId
      ? "ServerApplication"
      : "Server";
    const targetId = nodeKey(
      targetNodeType,
      targetApplicationId ?? link.targetServerId,
    );
    const sourceNode = byId.get(sourceId);
    const targetNode = byId.get(targetId);
    if (!sourceNode || !targetNode) continue;
    const sides = nearestSides(
      absoluteCenter(sourceNode, byId),
      absoluteCenter(targetNode, byId),
    );
    haproxyEdges.push({
      id: `haproxy:${binding.bindingId}:${targetId}`,
      source: sourceId,
      target: targetId,
      type: "proxy",
      zIndex: 1400,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: "var(--edge-haproxy)",
      },
      label: `${binding.host}${binding.route}`,
      sourceHandle: `s-${sides.source}`,
      targetHandle: `t-${sides.target}`,
      style: {
        stroke: "var(--edge-haproxy)",
        strokeDasharray: "2 3",
      },
      data: {
        kind: "haproxy",
        bindingId: binding.bindingId,
        proxyConnectionId: binding.proxyConnectionId,
        targetNodeType,
        targetEntityId: targetApplicationId ?? link.targetServerId,
        sourceHandle: null,
        targetHandle: null,
        bendX: null,
        bendY: null,
      },
    });
  }

  const proxyEdgeIds = new Set(edges.map((edge) => edge.id));
  const vhostEdges = virtualHostEdges(topology, byId, serversById);
  const vhostEdgeIds = new Set(vhostEdges.map((edge) => edge.id));
  const dependencyEdges = (topology.dependencies ?? [])
    .map((dependency) =>
      dependencyEdge(dependency, {
        byId,
        proxyEdgeIds,
        vhostEdgeIds,
        routeEdge,
        routeServer,
      }),
    )
    .filter((edge): edge is Edge<GraphEdgeData> => edge !== null);

  return {
    nodes,
    edges: [...edges, ...vhostEdges, ...dependencyEdges, ...haproxyEdges],
  };
}
