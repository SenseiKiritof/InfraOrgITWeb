import { describe, expect, it } from "vitest";
import { buildGraph } from "./buildGraph";
import type { Topology, TopologyHaproxyEdge } from "./diagrams";

/**
 * Gli archi HAProxy sono derivati dai soli binding Confirmed e non devono mai
 * finire nel salvataggio: `DiagramPage` persiste solo `kind === "proxy"`.
 */
const topology: Topology = {
  providers: [
    {
      id: 1,
      name: "Provider",
      projects: [],
      environments: [
        {
          id: 10,
          environmentId: 1,
          environmentName: "PROD",
          projects: [],
          servers: [
            {
              id: 20,
              name: "proxy-1",
              ipAddress: "10.0.0.1",
              hostname: "proxy-1.local",
              projects: [],
              applications: [],
            },
            {
              id: 21,
              name: "app-1",
              ipAddress: "10.0.0.2",
              hostname: "app-1.local",
              projects: [],
              applications: [
                {
                  id: 30,
                  applicationVersionId: 1,
                  applicationName: "api",
                  versionNumber: "1.0.0",
                  exposedPort: 8080,
                  type: "Backend",
                  runtime: null,
                  projects: [],
                },
              ],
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
          mappedTo: null,
          targetServerApplicationId: 30,
          virtualHost: "api.example.test",
          listenPort: 443,
        },
      ],
    },
  ],
};

const binding = (
  overrides: Partial<TopologyHaproxyEdge> = {},
): TopologyHaproxyEdge => ({
  bindingId: 900,
  sourceServerId: 20,
  sourceServerApplicationId: null,
  proxyRouteId: 50,
  proxyConnectionId: 40,
  host: "api.example.test",
  route: "/api",
  ...overrides,
});

function edgesWith(haproxyEdges: TopologyHaproxyEdge[]) {
  return buildGraph({ ...topology, haproxyEdges }, [], []).edges.filter(
    (edge) => edge.data?.kind === "haproxy",
  );
}

describe("buildGraph haproxy edges", () => {
  it("draws an edge from the instance server to the connection target", () => {
    const edges = edgesWith([binding()]);

    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("Server:20");
    expect(edges[0].target).toBe("ServerApplication:30");
    expect(edges[0].label).toBe("api.example.test/api");
    expect(edges[0].data?.bindingId).toBe(900);
  });

  it("starts from the deployment when the instance has one", () => {
    const edges = edgesWith([binding({ sourceServerApplicationId: 30 })]);

    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe("ServerApplication:30");
  });

  it("ignores a binding whose origin is outside the diagram scope", () => {
    const edges = edgesWith([binding({ sourceServerId: 999 })]);

    expect(edges).toHaveLength(0);
  });

  it("ignores a binding whose target is outside the diagram scope", () => {
    const edges = edgesWith([binding({ proxyConnectionId: 999 })]);

    expect(edges).toHaveLength(0);
  });

  it("never marks a haproxy edge as a persisted proxy edge", () => {
    // DiagramPage salva solo kind === "proxy": questo è il contratto.
    const edges = buildGraph(
      { ...topology, haproxyEdges: [binding()] },
      [],
      [],
    ).edges;
    const persisted = edges.filter(
      (edge) => (edge.data?.kind ?? "proxy") === "proxy",
    );

    expect(persisted.every((edge) => edge.data?.kind !== "haproxy")).toBe(true);
  });
});
