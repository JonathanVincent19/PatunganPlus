import { describe, expect, it } from "vitest";
import { isDeclaredBodyTooLarge, MAX_UPLOAD_BODY_BYTES } from "../request-size";

describe("isDeclaredBodyTooLarge", () => {
  it("menolak Content-Length di atas batas", () => {
    const headers = new Headers({ "content-length": String(MAX_UPLOAD_BODY_BYTES + 1) });
    expect(isDeclaredBodyTooLarge(headers)).toBe(true);
  });

  it("menerima Content-Length di batas atau tanpa header", () => {
    expect(
      isDeclaredBodyTooLarge(new Headers({ "content-length": String(MAX_UPLOAD_BODY_BYTES) })),
    ).toBe(false);
    expect(isDeclaredBodyTooLarge(new Headers())).toBe(false);
    expect(isDeclaredBodyTooLarge(new Headers({ "content-length": "abc" }))).toBe(false);
  });
});
