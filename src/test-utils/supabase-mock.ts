/**
 * Pembangun hasil query Supabase palsu untuk test. Semua metode query (`select`, `eq`,
 * `single`, ...) mengembalikan objek yang sama, dan `await` menghasilkan `result`.
 */
export function queryResult<T extends Record<string, unknown>>(result: T) {
  const chain: unknown = new Proxy(function () {}, {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (value: T) => unknown) => resolve(result);
      }
      return () => chain;
    },
  });
  return chain;
}

export const ROOM = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  slug: "bukber-tim-abc123def456",
  title: "Bukber",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export const OTHER_ROOM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const PAYER_ID = "11111111-1111-4111-8111-111111111111";
export const FILE_UUID = "22222222-2222-4222-8222-222222222222";
