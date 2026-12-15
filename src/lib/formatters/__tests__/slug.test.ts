import { describe, expect, it } from "vitest";
import { generateRoomSlug } from "../slug";

describe("generateRoomSlug", () => {
  it("menghasilkan slug URL-safe 12 karakter saat tanpa judul", () => {
    const slug = generateRoomSlug();
    expect(slug).toMatch(/^[a-hj-km-np-z2-9]{12}$/);
  });

  it("menyertakan prefix kebab-case maksimal 24 karakter dari judul", () => {
    const slug = generateRoomSlug("Bukber Tim Produk & Engineering Jakarta Selatan");
    expect(slug).toMatch(/^[a-z0-9-]+-[a-hj-km-np-z2-9]{12}$/);
    const prefix = slug.slice(0, slug.length - 13);
    expect(prefix.length).toBeLessThanOrEqual(24);
    expect(prefix.startsWith("bukber-tim-produk")).toBe(true);
  });

  it("tetap aman saat judul hanya berisi simbol atau emoji", () => {
    const slug = generateRoomSlug("🎉🍜!!!");
    expect(slug).toMatch(/^[a-hj-km-np-z2-9]{12}$/);
  });

  it("menghasilkan slug unik pada pemanggilan berulang", () => {
    const slugs = new Set(Array.from({ length: 50 }, () => generateRoomSlug("Ngopi")));
    expect(slugs.size).toBe(50);
  });
});
