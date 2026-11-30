import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

const TABLES: Record<string, string> = {
  vendors: "bk_vendors",
  documents: "bk_documents",
  expenses: "bk_expenses",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 取引先の掛け率(%)の更新
export async function PUT(
  req: NextRequest,
  { params }: { params: { resource: string; id: string } }
) {
  if (params.resource !== "vendors") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.rate);
  if (!Number.isFinite(n) || n <= 0 || n > 1000) {
    return NextResponse.json({ error: "掛け率は0より大きく1000以下の数値で入力してください" }, { status: 400 });
  }
  try {
    await query("update bk_vendors set rate = $1 where id = $2", [Math.round(n * 10) / 10, params.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { resource: string; id: string } }
) {
  const table = TABLES[params.resource]; // 許可したテーブル名のみ(SQLに埋め込むのはこの固定値だけ)
  if (!table) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  try {
    await query(`delete from ${table} where id = $1`, [params.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
