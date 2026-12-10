import { describe, expect, it } from "vitest";
import { ApiError } from "../../lib/api";
import { certificateErrorMessage } from "./HaproxyPage";

/**
 * The HAProxy certificate upload and replace surface two failure modes with
 * their own copy: a PEM without a private key and a certificate shared with an
 * environment the caller does not administer.
 */
describe("certificateErrorMessage", () => {
  // The real keys live in i18n; here the stub returns them verbatim so the test
  // checks the mapping and not the translation copy.
  const t = (key: string) => key;

  it("explains a missing private key", () => {
    expect(
      certificateErrorMessage(
        new ApiError(400, "private_key_required", "raw api text"),
        t,
      ),
    ).toBe("haproxy.certificateKeyRequired");
  });

  it("explains a certificate shared with another environment", () => {
    expect(
      certificateErrorMessage(
        new ApiError(403, "forbidden", "raw api text"),
        t,
      ),
    ).toBe("haproxy.certificateForbidden");
  });

  it("keeps the API message for anything else", () => {
    expect(
      certificateErrorMessage(
        new ApiError(502, "deploy_failed", "Errore della Data Plane API."),
        t,
      ),
    ).toBe("Errore della Data Plane API.");
  });
});
