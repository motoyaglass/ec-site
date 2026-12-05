// 短時間だけ結果を使い回す簡易キャッシュ(サーバーのメモリ内)。
// 公開ページ・sitemap・クローラーからのアクセスでDBを毎回叩かないために使う。
// 失敗(例外)した結果はキャッシュしない。
const store = new Map<string, { at: number; value: unknown }>();

export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  store.set(key, { at: Date.now(), value });
  return value;
}
