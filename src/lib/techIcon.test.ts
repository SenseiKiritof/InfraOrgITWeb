import { CircleStackIcon, CubeIcon } from "@heroicons/react/24/outline";
import { describe, expect, it } from "vitest";
import { techIcon } from "./techIcon";

describe("techIcon", () => {
  it("prefers the name keyword over the type", () => {
    expect(techIcon("MySql", "MariaDB")).toMatchObject({ title: "MariaDB" });
    expect(techIcon("Backend", "acme-apm-server")).toMatchObject({
      title: "Elastic",
    });
  });

  it("maps the type to a brand icon", () => {
    expect(techIcon("MySql", "MySQL")).toMatchObject({ title: "MySQL" });
    expect(techIcon("Kafka", "Kafka")).toMatchObject({ title: "Apache Kafka" });
  });

  it("falls back to a Heroicon", () => {
    expect(techIcon("Oracle", "Oracle")).toBe(CircleStackIcon);
    expect(techIcon("Whatever", "acme-tool")).toBe(CubeIcon);
    expect(techIcon("constructor", "x")).toBe(CubeIcon);
  });
});
