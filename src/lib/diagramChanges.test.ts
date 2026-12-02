import type { Node } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import type { GraphNodeData } from "./buildGraph";
import {
  addedDiagramNodes,
  addedSummary,
  addedTypeLabel,
} from "./diagramChanges";

const node = (
  nodeType: GraphNodeData["nodeType"],
  entityId: number,
  label: string,
  entityKey = "",
): Node<GraphNodeData> => ({
  id: `${nodeType}:${entityId}:${entityKey}`,
  data: {
    label,
    nodeType,
    entityId,
    entityKey,
    environmentId: 1,
    projects: [],
  },
  position: { x: 0, y: 0 },
});

describe("diagramChanges", () => {
  it("elenca solo i nodi non ancora salvati", () => {
    const built = [
      node("Provider", 1, "Provider A"),
      node("Server", 7, "ws1 (10.0.0.1)"),
      node("ServerApplication", 9, "app 1.0"),
    ];
    const saved = [
      {
        nodeType: "Provider" as const,
        entityId: 1,
        x: 0,
        y: 0,
        width: null,
        height: null,
        collapsed: false,
      },
    ];

    expect(addedDiagramNodes(built, saved)).toEqual([
      {
        nodeType: "Server",
        entityId: 7,
        entityKey: "",
        label: "ws1 (10.0.0.1)",
      },
      {
        nodeType: "ServerApplication",
        entityId: 9,
        entityKey: "",
        label: "app 1.0",
      },
    ]);
  });

  it("riassume server e applicazioni aggiunti", () => {
    expect(
      addedSummary([
        { nodeType: "Server", entityId: 1, entityKey: "", label: "a" },
        { nodeType: "Server", entityId: 2, entityKey: "", label: "b" },
        {
          nodeType: "ServerApplication",
          entityId: 3,
          entityKey: "",
          label: "app",
        },
      ]),
    ).toBe("Added 2 new servers and 1 new application to the diagram.");

    expect(
      addedSummary([
        { nodeType: "Provider", entityId: 1, entityKey: "", label: "p" },
      ]),
    ).toBe("Added 1 node to the diagram.");
  });

  it("distingue gli host virtuali per chiave", () => {
    const built = [
      node("VirtualHost", 10, "a.example.test", "a.example.test"),
      node("VirtualHost", 10, "b.example.test", "b.example.test"),
    ];
    const saved = [
      {
        nodeType: "VirtualHost" as const,
        entityId: 10,
        entityKey: "a.example.test",
        x: 0,
        y: 0,
        width: null,
        height: null,
        collapsed: false,
      },
    ];
    const added = addedDiagramNodes(built, saved);
    expect(added.map((n) => n.label)).toEqual(["b.example.test"]);
    expect(addedSummary(added)).toBe(
      "Added 1 new virtual host to the diagram.",
    );
    expect(addedTypeLabel("VirtualHost")).toBe("Virtual host");
  });

  it("etichetta i tipi di nodo", () => {
    expect(addedTypeLabel("Server")).toBe("Server");
    expect(addedTypeLabel("ServerApplication")).toBe("Application");
    expect(addedTypeLabel("ProviderEnvironment")).toBe("Environment");
  });
});
