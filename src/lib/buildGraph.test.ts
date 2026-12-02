import { describe, expect, it } from "vitest";
import { buildGraph, edgeKey, nodeKey } from "./buildGraph";
import type { Topology } from "./diagrams";

const topology: Topology = {
  providers: [
    {
      id: 1,
      name: "Provider A",
      projects: [],
      environments: [
        {
          id: 10,
          environmentId: 100,
          environmentName: "PROD",
          projects: [],
          servers: [
            {
              id: 20,
              name: "srv-1",
              ipAddress: "10.0.0.1",
              hostname: "srv-1.local",
              projects: [],
              applications: [
                {
                  id: 30,
                  applicationVersionId: 300,
                  applicationName: "App",
                  versionNumber: "1.0.0",
                  exposedPort: 8080,
                  type: "Backend",
                  runtime: null,
                  projects: [],
                },
              ],
            },
            {
              id: 21,
              name: "srv-2",
              ipAddress: "10.0.0.2",
              hostname: "srv-2.local",
              projects: [],
              applications: [],
            },
          ],
        },
      ],
    },
  ],
  proxyConnections: [
    {
      id: 40,
      sourceServerId: 20,
      targetServerId: 21,
      direction: "Outgoing",
      projects: [],
      routes: [
        {
          id: 50,
          route: "/api",
          mappedTo: "/mapped",
          targetServerApplicationId: 30,
          virtualHost: null,
          listenPort: null,
        },
        {
          id: 51,
          route: "/health",
          mappedTo: null,
          targetServerApplicationId: null,
          virtualHost: null,
          listenPort: null,
        },
      ],
    },
  ],
};

describe("buildGraph", () => {
  it("crea la gerarchia e instrada le route sul target corretto", () => {
    const graph = buildGraph(topology);

    expect(graph.nodes.map((node) => node.id)).toEqual([
      nodeKey("Provider", 1),
      nodeKey("ProviderEnvironment", 10),
      nodeKey("Server", 20),
      nodeKey("ServerApplication", 30),
      nodeKey("Server", 21),
    ]);

    expect(graph.edges.map((edge) => edge.id)).toEqual([
      edgeKey(40, "ServerApplication", 30),
      edgeKey(40, "Server", 21),
    ]);
    expect(
      graph.edges.every((edge) => edge.source === nodeKey("Server", 20)),
    ).toBe(true);
    expect(graph.edges[0].label).toBe("/api → /mapped");
    expect(graph.edges[1].label).toBe("/health");
  });

  it("mostra host e porta nella label della route", () => {
    const [connection] = topology.proxyConnections;
    const graph = buildGraph({
      ...topology,
      proxyConnections: [
        {
          ...connection,
          routes: [
            {
              ...connection.routes[0],
              virtualHost: "shop.acme.example",
              listenPort: 443,
            },
          ],
        },
      ],
    });
    expect(graph.edges[0].label).toBe("shop.acme.example:443/api → /mapped");
  });

  it("rispetta il layout salvato annidato", () => {
    const graph = buildGraph(topology, [
      {
        nodeType: "Provider",
        entityId: 1,
        x: 0,
        y: 0,
        width: 420,
        height: 340,
        collapsed: false,
      },
      {
        nodeType: "ProviderEnvironment",
        entityId: 10,
        x: 16,
        y: 44,
        width: 360,
        height: 260,
        collapsed: false,
      },
      {
        nodeType: "Server",
        entityId: 20,
        x: 16,
        y: 44,
        width: 220,
        height: 90,
        collapsed: false,
      },
      {
        nodeType: "Server",
        entityId: 21,
        x: 16,
        y: 148,
        width: 220,
        height: 60,
        collapsed: false,
      },
      {
        nodeType: "ServerApplication",
        entityId: 30,
        x: 16,
        y: 44,
        width: 170,
        height: 70,
        collapsed: false,
      },
    ]);

    const provider = graph.nodes.find(
      (node) => node.id === nodeKey("Provider", 1),
    );
    const environment = graph.nodes.find(
      (node) => node.id === nodeKey("ProviderEnvironment", 10),
    );
    const server = graph.nodes.find(
      (node) => node.id === nodeKey("Server", 20),
    );
    const application = graph.nodes.find(
      (node) => node.id === nodeKey("ServerApplication", 30),
    );

    expect(provider?.position).toEqual({ x: 0, y: 0 });
    expect(environment?.position).toEqual({ x: 16, y: 44 });
    expect(environment?.parentId).toBe(nodeKey("Provider", 1));
    expect(server?.position).toEqual({ x: 16, y: 44 });
    expect(server?.parentId).toBe(nodeKey("ProviderEnvironment", 10));
    expect(application?.parentId).toBe(nodeKey("Server", 20));
  });

  it("crea contenitori annidati quando non c'è layout salvato", () => {
    const graph = buildGraph(topology);

    const environment = graph.nodes.find(
      (node) => node.id === nodeKey("ProviderEnvironment", 10),
    );
    const server = graph.nodes.find(
      (node) => node.id === nodeKey("Server", 20),
    );
    const application = graph.nodes.find(
      (node) => node.id === nodeKey("ServerApplication", 30),
    );

    expect(environment?.parentId).toBe(nodeKey("Provider", 1));
    expect(server?.parentId).toBe(nodeKey("ProviderEnvironment", 10));
    expect(application?.parentId).toBe(nodeKey("Server", 20));
    expect(environment?.style?.width).toBeGreaterThan(0);
    expect(server?.style?.width).toBeGreaterThan(0);
  });

  it("regge 500 nodi", () => {
    const servers = Array.from({ length: 125 }, (_, index) => ({
      id: 1000 + index,
      name: `srv-${index}`,
      ipAddress: `10.1.0.${index}`,
      hostname: `srv-${index}.local`,
      projects: [],
      applications: Array.from({ length: 3 }, (_, appIndex) => ({
        id: 5000 + index * 3 + appIndex,
        applicationVersionId: 9000 + index,
        applicationName: `App ${index}`,
        versionNumber: "1.0.0",
        exposedPort: 8080,
        type: "Backend",
        runtime: null,
        projects: [],
      })),
    }));

    const big: Topology = {
      providers: [
        {
          id: 1,
          name: "Big",
          projects: [],
          environments: [
            {
              id: 10,
              environmentId: 100,
              environmentName: "PROD",
              projects: [],
              servers,
            },
          ],
        },
      ],
      proxyConnections: [],
    };

    const graph = buildGraph(big);
    expect(graph.nodes).toHaveLength(2 + 125 + 375);
  });
});

describe("buildGraph automatic layout", () => {
  const TYPES = [
    "Backend",
    "Frontend",
    "Redis",
    "MySql",
    "Kafka",
    "PostgreSql",
    "Sftp",
    "MongoDb",
  ];
  const HEADERS: Record<string, number> = {
    Provider: 72,
    ProviderEnvironment: 60,
    Server: 28,
  };
  const PROXY_SERVER_ID = 105;
  const APP_ONLY_ID = 9001;
  const DB_ONLY_ID = 9000;
  let nextAppId = 100000;

  const makeApp = (type: string, project: string, index: number) => ({
    id: nextAppId++,
    applicationVersionId: 1,
    applicationName: `${type}-${index}`,
    versionNumber: "1.0.0",
    exposedPort: 8000 + index,
    type,
    runtime: index % 2 === 0 ? "Container" : null,
    projects: [{ id: 1, name: project }],
  });

  const makeServer = (id: number, apps: ReturnType<typeof makeApp>[]) => ({
    id,
    name: `app-${String(id).padStart(2, "0")}`,
    ipAddress: `10.0.0.${id % 250}`,
    hostname: `app-${id}.acme.example`,
    projects: [],
    applications: apps,
  });

  const generated = (base: number, count: number) =>
    Array.from({ length: count }, (_, i) =>
      makeServer(
        base + i,
        Array.from({ length: i % 9 }, (_, k) =>
          makeApp(TYPES[(i + k) % TYPES.length], i % 2 ? "Beta" : "Gamma", k),
        ),
      ),
    );

  const environment = (
    id: number,
    environmentName: string,
    servers: ReturnType<typeof makeServer>[],
  ) => ({
    id,
    environmentId: id,
    environmentName,
    projects: [],
    servers,
  });

  const prodServers = [
    makeServer(DB_ONLY_ID, [makeApp("MySql", "Alpha", 1)]),
    makeServer(APP_ONLY_ID, [
      makeApp("Backend", "Alpha", 1),
      makeApp("Frontend", "Alpha", 2),
    ]),
    ...generated(100, 22),
  ];

  const fixture: Topology = {
    providers: [
      {
        id: 1,
        name: "Acme Cloud",
        projects: [],
        environments: [
          environment(10, "PROD", prodServers),
          environment(11, "INT", generated(200, 27)),
          environment(12, "EMPTY", []),
        ],
      },
      {
        id: 2,
        name: "Acme Lab",
        projects: [],
        environments: [environment(20, "A", []), environment(21, "B", [])],
      },
    ],
    proxyConnections: [
      {
        id: 1,
        sourceServerId: PROXY_SERVER_ID,
        targetServerId: 101,
        direction: "Outgoing",
        projects: [],
        routes: [],
      },
    ],
  };

  const { nodes } = buildGraph(fixture);
  const size = (node: (typeof nodes)[number]) => ({
    w: Number(node.style?.width),
    h: Number(node.style?.height),
  });
  const childrenOf = (id: string) =>
    nodes.filter((node) => node.parentId === id);

  it("never overlaps siblings", () => {
    const groups = new Map<string | undefined, typeof nodes>();
    for (const node of nodes) {
      groups.set(node.parentId, [...(groups.get(node.parentId) ?? []), node]);
    }
    for (const siblings of groups.values()) {
      for (const [i, a] of siblings.entries()) {
        for (const b of siblings.slice(i + 1)) {
          const { w: aw, h: ah } = size(a);
          const { w: bw, h: bh } = size(b);
          const apart =
            a.position.x + aw <= b.position.x ||
            b.position.x + bw <= a.position.x ||
            a.position.y + ah <= b.position.y ||
            b.position.y + bh <= a.position.y;
          expect(apart, `${a.id} overlaps ${b.id}`).toBe(true);
        }
      }
    }
  });

  it("keeps every child inside its parent below the header", () => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const node of nodes) {
      const parent = node.parentId ? byId.get(node.parentId) : undefined;
      if (!parent) continue;
      const { w, h } = size(node);
      const { w: pw, h: ph } = size(parent);
      expect(node.position.x).toBeGreaterThanOrEqual(0);
      expect(node.position.y).toBeGreaterThanOrEqual(
        HEADERS[parent.data.nodeType],
      );
      expect(node.position.x + w).toBeLessThanOrEqual(pw);
      expect(node.position.y + h).toBeLessThanOrEqual(ph);
    }
  });

  it("orders servers: entrance, applications by project, empty last", () => {
    const servers = childrenOf(nodeKey("ProviderEnvironment", 10));
    const ids = servers.map((node) => node.data.entityId);
    expect(ids[0]).toBe(PROXY_SERVER_ID);

    const hasApps = (id: number) =>
      prodServers.find((server) => server.id === id)?.applications.length;
    const firstEmpty = ids.findIndex((id) => !hasApps(id));
    expect(ids.slice(firstEmpty).every((id) => !hasApps(id))).toBe(true);

    expect(ids.indexOf(DB_ONLY_ID)).toBeGreaterThan(ids.indexOf(APP_ONLY_ID));
  });

  it("puts the empty environment last with a compact box", () => {
    const environments = childrenOf(nodeKey("Provider", 1));
    expect(environments.map((node) => node.data.entityId)).toEqual([
      10, 11, 12,
    ]);
    expect(size(environments[2]).h).toBe(60 + 16);
  });

  it("gives the large provider a roughly 16:9 aspect", () => {
    const provider = nodes.find((node) => node.id === nodeKey("Provider", 1));
    if (!provider) throw new Error("provider missing");
    const { w, h } = size(provider);
    expect(w / h).toBeGreaterThanOrEqual(1.3);
    expect(w / h).toBeLessThanOrEqual(2.3);
  });

  it("packs servers without applications in rows below the columns", () => {
    const servers = childrenOf(nodeKey("ProviderEnvironment", 11));
    const intServers = fixture.providers[0].environments[1].servers;
    const hasApps = (node: (typeof nodes)[number]) =>
      intServers.some(
        (server) =>
          server.id === node.data.entityId && server.applications.length > 0,
      );
    const withApps = servers.filter(hasApps);
    const empty = servers.filter((node) => !hasApps(node));
    expect(empty.length).toBeGreaterThan(1);

    const columnsBottom = Math.max(
      ...withApps.map((node) => node.position.y + size(node).h),
    );
    for (const node of empty) {
      expect(node.position.y).toBeGreaterThanOrEqual(columnsBottom);
    }
    const rowYs = new Set(empty.map((node) => node.position.y));
    expect(rowYs.size).toBeLessThan(empty.length);
    const firstRowY = Math.min(...rowYs);
    expect(
      empty.filter((node) => node.position.y === firstRowY).length,
    ).toBeGreaterThanOrEqual(Math.min(3, empty.length));
  });

  it("orders applications in a server by type rank", () => {
    const server = nodes.find((node) => node.id === nodeKey("Server", 108));
    const rank = (type?: string) =>
      ["Frontend", "Backend", "Redis", "MySql"].findIndex(
        (group) =>
          group === type ||
          (group === "Redis" && ["Kafka", "Sftp"].includes(type ?? "")) ||
          (group === "MySql" && ["PostgreSql", "MongoDb"].includes(type ?? "")),
      );
    const ranks = childrenOf(server?.id ?? "").map((node) =>
      rank(node.data.applicationType),
    );
    expect(ranks.length).toBeGreaterThan(1);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe("buildGraph entrance columns and application edges", () => {
  const app = (id: number, type: string, port: number) => ({
    id,
    applicationVersionId: 1,
    applicationName: `${type}-${id}`,
    versionNumber: "1.0.0",
    exposedPort: port,
    type,
    runtime: null,
    projects: [],
  });
  const server = (id: number, name: string, applications: TopologyApp[]) => ({
    id,
    name,
    ipAddress: `10.0.0.${id}`,
    hostname: `${name}.acme.example`,
    projects: [],
    applications,
  });
  type TopologyApp = ReturnType<typeof app>;
  const route = (
    id: number,
    mappedTo: string | null,
    targetServerApplicationId: number | null,
    listenPort: number | null = null,
  ) => ({
    id,
    route: `/r${id}`,
    mappedTo,
    targetServerApplicationId,
    virtualHost: null,
    listenPort,
  });
  const connection = (
    id: number,
    sourceServerId: number,
    targetServerId: number,
    routes: ReturnType<typeof route>[],
  ) => ({
    id,
    sourceServerId,
    targetServerId,
    direction: "Incoming" as const,
    projects: [],
    routes,
  });

  const manyApps = Array.from({ length: 14 }, (_, i) =>
    app(500 + i, "Backend", 9000 + i),
  );
  const topology: Topology = {
    providers: [
      {
        id: 1,
        name: "Acme Cloud",
        projects: [],
        environments: [
          {
            id: 10,
            environmentId: 10,
            environmentName: "PROD",
            projects: [],
            servers: [
              server(6, "app-06", manyApps),
              server(5, "app-05", [
                app(50, "Backend", 8080),
                app(51, "Backend", 8443),
              ]),
              server(4, "edge-04", [app(40, "Nginx", 443)]),
              server(3, "edge-03", [
                app(30, "HAProxy", 8443),
                app(31, "Nginx", 443),
                app(32, "Backend", 8000),
              ]),
              server(2, "gateway-01", []),
              server(1, "waf-01", []),
            ],
          },
        ],
      },
    ],
    proxyConnections: [
      connection(1, 1, 3, []),
      connection(2, 2, 3, []),
      connection(3, 3, 5, [
        route(1, null, 50, 443),
        route(2, "8443", null, 443),
        route(3, "backend.acme.example:8080", null),
        route(4, "9999", null),
      ]),
      connection(4, 4, 5, [route(5, null, 51)]),
    ],
  };
  const graph = buildGraph(topology);
  const node = (type: "Server" | "ServerApplication", id: number) =>
    graph.nodes.find((n) => n.id === nodeKey(type, id));
  const edge = (id: string) => graph.edges.find((e) => e.id === id);

  it("places entrance servers in columns left of the application servers", () => {
    const x = (id: number) => node("Server", id)?.position.x ?? Number.NaN;
    expect(x(1)).toBe(x(2));
    expect(x(1)).toBeLessThan(x(3));
    expect(x(3)).toBeLessThan(x(5));
    expect(x(3)).toBeLessThan(x(6));
  });

  it("starts edges from the nginx application of the source server", () => {
    expect(edge(edgeKey(3, "ServerApplication", 50))?.source).toBe(
      nodeKey("ServerApplication", 31),
    );
    expect(edge(edgeKey(4, "ServerApplication", 51))?.source).toBe(
      nodeKey("ServerApplication", 40),
    );
  });

  it("starts edges from the server when it has no proxy application", () => {
    expect(edge(edgeKey(1, "Server", 3))?.source).toBe(nodeKey("Server", 1));
  });

  it("infers the target application from the mapped port", () => {
    expect(edge(edgeKey(3, "ServerApplication", 51))).toBeDefined();
    expect(edge(edgeKey(3, "ServerApplication", 50))?.label).toContain("/r1");
    expect(edge(edgeKey(3, "ServerApplication", 50))?.label).toContain("/r3");
  });

  it("falls back to the server node when no application matches", () => {
    expect(edge(edgeKey(3, "Server", 5))?.label).toBe("/r4 → 9999");
  });

  it("lays out 14 applications on three columns inside the server", () => {
    const parent = node("Server", 6);
    const children = graph.nodes.filter((n) => n.parentId === parent?.id);
    expect(new Set(children.map((n) => n.position.x)).size).toBe(3);
    const width = Number(parent?.style?.width);
    for (const child of children) {
      expect(child.position.x + Number(child.style?.width)).toBeLessThanOrEqual(
        width,
      );
    }
  });
});

describe("virtual hosts and dependencies", () => {
  const entryKey = nodeKey("VirtualHost", 10, "app.example.test");
  const externalKey = nodeKey("VirtualHost", 10, "ext.example.test");
  const base = topology.providers[0].environments[0];
  const withVhosts: Topology = {
    ...topology,
    providers: [
      {
        ...topology.providers[0],
        environments: [
          {
            ...base,
            servers: [
              base.servers[0],
              {
                ...base.servers[1],
                applications: [
                  {
                    ...base.servers[0].applications[0],
                    id: 31,
                    applicationName: "Other",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    virtualHosts: [
      { environmentId: 10, host: "ext.example.test", entryServerIds: [] },
      { environmentId: 10, host: "zeta.example.test", entryServerIds: [20] },
      { environmentId: 10, host: "app.example.test", entryServerIds: [20] },
    ],
    dependencies: [
      {
        id: 1,
        sourceServerApplicationId: 31,
        url: "https://app.example.test/api/items",
        description: "items",
        host: "app.example.test",
        hostEnvironmentId: 10,
        targetServerApplicationId: 30,
        proxyRouteIds: [50],
      },
      {
        id: 2,
        sourceServerApplicationId: 30,
        url: "http://other.example.test:9000/x",
        description: null,
        host: null,
        hostEnvironmentId: null,
        targetServerApplicationId: 31,
        proxyRouteIds: [],
      },
      {
        id: 3,
        sourceServerApplicationId: 30,
        url: "https://ext.example.test/",
        description: null,
        host: "ext.example.test",
        hostEnvironmentId: 10,
        targetServerApplicationId: null,
        proxyRouteIds: [],
      },
      {
        id: 4,
        sourceServerApplicationId: 999,
        url: "https://app.example.test/",
        description: null,
        host: "app.example.test",
        hostEnvironmentId: 10,
        targetServerApplicationId: null,
        proxyRouteIds: [],
      },
      {
        id: 5,
        sourceServerApplicationId: 30,
        url: "https://unknown.example.test/",
        description: null,
        host: null,
        hostEnvironmentId: null,
        targetServerApplicationId: null,
        proxyRouteIds: [],
      },
    ],
  };
  const graph = buildGraph(withVhosts);
  const find = (id: string) => graph.nodes.find((n) => n.id === id);
  const edge = (id: string) => graph.edges.find((e) => e.id === id);

  it("places entry hosts left and external hosts right inside the environment", () => {
    const environment = find(nodeKey("ProviderEnvironment", 10));
    const servers = [20, 21].map((id) => find(nodeKey("Server", id)));
    const entry = find(entryKey);
    const external = find(externalKey);
    expect(entry?.parentId).toBe(environment?.id);
    for (const server of servers) {
      expect(entry?.position.x).toBeLessThan(server?.position.x ?? 0);
      expect(external?.position.x ?? 0).toBeGreaterThanOrEqual(
        (server?.position.x ?? 0) + Number(server?.style?.width),
      );
    }
    expect(
      (external?.position.x ?? 0) + Number(external?.style?.width),
    ).toBeLessThanOrEqual(Number(environment?.style?.width));
    expect(entry?.data.external).toBe(false);
    expect(external?.data.external).toBe(true);
    expect(entry?.data.entityKey).toBe("app.example.test");
  });

  it("sorts hosts and does not overlap them", () => {
    const column = graph.nodes
      .filter((n) => n.data.nodeType === "VirtualHost" && !n.data.external)
      .sort((a, b) => a.position.y - b.position.y);
    expect(column.map((n) => n.data.label)).toEqual([
      "app.example.test",
      "zeta.example.test",
    ]);
    const [first, second] = column;
    expect(second.position.y).toBeGreaterThanOrEqual(
      first.position.y + Number(first.style?.height),
    );
  });

  it("restores saved vhost positions by host", () => {
    const saved = graph.nodes.map((n) => ({
      nodeType: n.data.nodeType,
      entityId: n.data.entityId,
      entityKey: n.data.entityKey,
      x: n.position.x + (n.id === entryKey ? 5 : 0),
      y: n.position.y,
      width: null,
      height: null,
      collapsed: false,
    }));
    const restored = buildGraph(withVhosts, saved);
    const before = find(entryKey)?.position.x ?? 0;
    expect(restored.nodes.find((n) => n.id === entryKey)?.position.x).toBe(
      before + 5,
    );
  });

  it("links each vhost to the proxy of its entry servers", () => {
    const link = edge("vh:10:app.example.test:20");
    expect(link?.source).toBe(entryKey);
    expect(link?.target).toBe(nodeKey("Server", 20));
    expect(edge("vh:10:zeta.example.test:20")).toBeDefined();
    expect(graph.edges.some((e) => e.id.startsWith("vh:10:ext"))).toBe(false);
  });

  it("builds dependency edges via vhost with their chain", () => {
    const dep = edge("dep:1");
    expect(dep?.source).toBe(nodeKey("ServerApplication", 31));
    expect(dep?.target).toBe(entryKey);
    expect(dep?.data?.kind).toBe("dependency");
    expect(dep?.label).toBe("/api/items — items");
    expect(dep?.data?.targetAppNodeId).toBe(nodeKey("ServerApplication", 30));
    expect(dep?.data?.chainEdgeIds).toEqual([
      "vh:10:app.example.test:20",
      edgeKey(40, "ServerApplication", 30),
    ]);
    expect(edge(edgeKey(40, "ServerApplication", 30))).toBeDefined();
  });

  it("builds direct dependency edges to the resolved application", () => {
    const dep = edge("dep:2");
    expect(dep?.target).toBe(nodeKey("ServerApplication", 31));
    expect(dep?.data?.chainEdgeIds).toEqual([]);
    expect(edge("dep:3")?.target).toBe(externalKey);
  });

  it("skips dependencies whose nodes are not in the graph", () => {
    expect(edge("dep:4")).toBeUndefined();
    expect(edge("dep:5")).toBeUndefined();
  });

  it("works with topologies without the new arrays", () => {
    const kinds = buildGraph(topology).edges.map((e) => e.data?.kind);
    expect(kinds.every((kind) => kind === "proxy")).toBe(true);
  });
});
