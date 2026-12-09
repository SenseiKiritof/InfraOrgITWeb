import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyServerActionSelect } from "./HaproxyServerActionSelect";

function renderSelect(
  props: Partial<Parameters<typeof HaproxyServerActionSelect>[0]> = {},
) {
  const onAction = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyServerActionSelect
        backend="be_app"
        server="srv-1"
        statsAvailable
        canOperate
        busy={false}
        onAction={onAction}
        {...props}
      />
    </LanguageProvider>,
  );
  return { onAction };
}

const option = (name: string) =>
  screen.getByRole("option", { name }) as HTMLOptionElement;

describe("HaproxyServerActionSelect", () => {
  afterEach(() => {
    cleanup();
  });

  it("disables stats-only actions when stats are unavailable", () => {
    renderSelect({ statsAvailable: false });

    expect(option("check-on").disabled).toBe(true);
    expect(option("check-off").disabled).toBe(true);
    expect(option("force-up").disabled).toBe(true);
    expect(option("force-nolb").disabled).toBe(true);
    expect(option("force-down").disabled).toBe(true);
    expect(option("shutdown").disabled).toBe(true);
    expect(option("ready").disabled).toBe(false);
    expect(option("drain").disabled).toBe(false);
    expect(option("maint").disabled).toBe(false);
  });

  it("disables the select with a title when the user cannot operate", () => {
    renderSelect({ canOperate: false });

    const select = screen.getByRole("combobox");
    expect((select as HTMLSelectElement).disabled).toBe(true);
    expect(select.getAttribute("title")).toBe(
      "ServerOperator or ServerAdmin on the environment is required.",
    );
  });

  it("calls onAction with backend, server and the chosen action", () => {
    const { onAction } = renderSelect();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "drain" },
    });

    expect(onAction).toHaveBeenCalledWith("be_app", "srv-1", "drain");
  });
});
