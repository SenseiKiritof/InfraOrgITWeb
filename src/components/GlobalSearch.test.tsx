import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";
import { searchAll } from "../lib/search";
import { GlobalSearch } from "./GlobalSearch";

vi.mock("../lib/search", () => ({
  searchAll: vi.fn(),
}));

const mockedSearch = vi.mocked(searchAll);

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="path">{location.pathname}</span>;
}

function renderSearch() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider initialLanguage="it">
        <MemoryRouter initialEntries={["/"]}>
          <GlobalSearch />
          <LocationProbe />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mockedSearch.mockResolvedValue([
    {
      type: "provider",
      id: 1,
      name: "Test Alpha",
      detail: null,
      href: "/providers/1",
    },
  ]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

describe("GlobalSearch", () => {
  it("scorre i risultati con le frecce e tiene visibile la selezione", async () => {
    mockedSearch.mockResolvedValue([
      {
        type: "provider",
        id: 1,
        name: "Test Alpha",
        detail: null,
        href: "/providers/1",
      },
      {
        type: "provider",
        id: 2,
        name: "Test Beta",
        detail: null,
        href: "/providers/2",
      },
      {
        type: "provider",
        id: 3,
        name: "Test Gamma",
        detail: null,
        href: "/providers/3",
      },
    ]);
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderSearch();

    const input = screen.getByRole("combobox", { name: "Cerca" });
    fireEvent.change(input, { target: { value: "test" } });
    await screen.findByRole("option", { name: /Test Alpha/ });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    const second = screen.getByRole("option", { name: /Test Beta/ });
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveClass("listbox-option-active");
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getByRole("option", { name: /Test Alpha/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(screen.getByTestId("path")).toHaveTextContent("/providers/1"),
    );
  });

  it("mostra la tipologia e apre la schermata del risultato", async () => {
    renderSearch();

    fireEvent.change(screen.getByRole("combobox", { name: "Cerca" }), {
      target: { value: "test" },
    });

    await waitFor(() => expect(mockedSearch).toHaveBeenCalledWith("test"));
    const option = await screen.findByRole("option", { name: /Test Alpha/ });
    expect(option).toHaveTextContent("Provider");

    fireEvent.click(option);

    expect(screen.getByTestId("path")).toHaveTextContent("/providers/1");
  });
});
