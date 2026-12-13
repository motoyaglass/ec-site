"use client";

import { useEffect, useMemo, useState } from "react";
import type { ProductMaster } from "@/lib/db";
import { formatFinishedSize } from "@/lib/productSize";
import { downloadPdf } from "./BookkeepingPanel";

// 商品マスタ(名前・価格・サイズの台帳)をタイル表示で管理する。
// ここに登録した商品が、ECへの出品(商品タブ)と請求書・納品書の品目のもとになる。

const yen = (n: number) => "¥" + Math.round(n || 0).toLocaleString("ja-JP");

type Form = {
  name: string; price: string;
  finished_height: string; finished_diameter: string; mold_height: string; mold_diameter: string;
};
const emptyForm: Form = {
  name: "", price: "", finished_height: "", finished_diameter: "", mold_height: "", mold_diameter: "",
};
const s = (n: number | null) => (n != null ? String(n) : "");

export default function MasterPanel({
  masters, onChanged,
}: { masters: ProductMaster[]; onChanged: () => void }) {
  const [form, setForm] = useState<Form>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [bulk, setBulk] = useState("");
  const [showBulk, setShowBulk] = useState(false);
  const [busy, setBusy] = useState(false);

  // 価格表(PDF)用: 取引先(掛け率)と発行者情報
  const [vendors, setVendors] = useState<{ id: string; name: string; rate: number }[]>([]);
  const [issuer, setIssuer] = useState("");
  const [vendorId, setVendorId] = useState(""); // ""=定価
  useEffect(() => {
    fetch("/api/bookkeeping/vendors").then((r) => r.json()).then((d) => setVendors(d.vendors ?? [])).catch(() => {});
    fetch("/api/bookkeeping/profile").then((r) => r.json()).then((d) => setIssuer(d.profile?.["s-name"] ?? "")).catch(() => {});
  }, []);
  const vendor = vendors.find((v) => v.id === vendorId);
  const rate = vendor?.rate ?? 100;
  const [taxMode, setTaxMode] = useState<"incl" | "excl">("incl");
  // 登録価格は税込。税抜表示は 税込 − 消費税(10%・切り捨て) で、請求書の内訳と同じ計算
  const listPrice = (price: number) => {
    const incl = Math.round((price * rate) / 100);
    return taxMode === "incl" ? incl : incl - Math.floor((incl * 10) / 110);
  };

  async function downloadPriceList() {
    const el = document.getElementById("price-list-sheet");
    if (!el) return;
    setBusy(true);
    try {
      const d = new Date().toISOString().slice(0, 10);
      await downloadPdf(el, `価格表_${vendor ? vendor.name + "_" : ""}${taxMode === "incl" ? "税込" : "税抜"}_${d}.pdf`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "PDFの作成に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(
    () => masters.filter((m) => !q.trim() || m.name.includes(q.trim())),
    [masters, q]
  );

  async function call(url: string, init: RequestInit) {
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "失敗しました");
    return data;
  }

  async function save() {
    setBusy(true);
    try {
      const body = JSON.stringify({ ...form, price: Number(form.price) || 0 });
      if (editingId) await call(`/api/masters/${editingId}`, { method: "PUT", body });
      else await call("/api/masters", { method: "POST", body });
      setForm(emptyForm);
      setEditingId(null);
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : "失敗しました");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editingId || !confirm("このマスタを削除しますか?(出品済みの商品や書類の履歴は消えません)")) return;
    try {
      await call(`/api/masters/${editingId}`, { method: "DELETE" });
      setForm(emptyForm);
      setEditingId(null);
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : "失敗しました");
    }
  }

  async function addBulk() {
    try {
      const d = await call("/api/masters", { method: "POST", body: JSON.stringify({ lines: bulk }) });
      alert(`${d.added} 件登録しました。`);
      setBulk("");
      setShowBulk(false);
      onChanged();
    } catch (e) {
      alert(e instanceof Error ? e.message : "失敗しました");
    }
  }

  function pick(m: ProductMaster) {
    setEditingId(m.id);
    setForm({
      name: m.name, price: String(m.price),
      finished_height: s(m.finished_height), finished_diameter: s(m.finished_diameter),
      mold_height: s(m.mold_height), mold_diameter: s(m.mold_diameter),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="admin-section">
      <h2>{editingId ? "マスタを編集" : "商品マスタ"}</h2>

      <div className="bk-row2">
        <div className="field"><label>商品名</label><input value={form.name} onChange={set("name")} placeholder="例：花入れ　小" /></div>
        <div className="field"><label>単価(税込)</label><input type="number" min={0} value={form.price} onChange={set("price")} placeholder="2200" /></div>
      </div>
      <div className="bk-row2">
        <div className="field">
          <label>仕上がりサイズ(cm)</label>
          <div className="bk-row2">
            <input type="number" min={0} step="0.1" placeholder="高さ" value={form.finished_height} onChange={set("finished_height")} />
            <input type="number" min={0} step="0.1" placeholder="径" value={form.finished_diameter} onChange={set("finished_diameter")} />
          </div>
        </div>
        <div className="field">
          <label>型のサイズ(cm・制作用)</label>
          <div className="bk-row2">
            <input type="number" min={0} step="0.1" placeholder="高さ" value={form.mold_height} onChange={set("mold_height")} />
            <input type="number" min={0} step="0.1" placeholder="径" value={form.mold_diameter} onChange={set("mold_diameter")} />
          </div>
        </div>
      </div>
      <div className="row">
        <button className="btn btn-primary" disabled={busy} onClick={save}>{editingId ? "更新する" : "＋ 登録"}</button>
        {editingId && (
          <>
            <button className="btn btn-secondary" onClick={() => { setEditingId(null); setForm(emptyForm); }}>キャンセル</button>
            <button className="btn btn-danger" onClick={remove}>削除</button>
          </>
        )}
        {!editingId && (
          <button className="btn btn-secondary" onClick={() => setShowBulk((v) => !v)}>まとめて登録</button>
        )}
      </div>

      {showBulk && !editingId && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>1行に「商品名 価格」(カンマ・タブ・スペース区切り)</label>
          <textarea rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"花入れ　小 2200\nミルクピッチャー 2750"} />
          <button className="btn btn-primary" style={{ marginTop: 8 }} onClick={addBulk}>この内容で登録</button>
        </div>
      )}

      <div className="field" style={{ marginTop: 16 }}>
        <label>商品名で検索</label>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="登録済みの商品を検索..." />
      </div>

      <div className="master-tiles">
        {filtered.map((m) => (
          <button
            type="button" key={m.id}
            className={`master-tile ${editingId === m.id ? "active" : ""}`}
            onClick={() => pick(m)}
          >
            <span className="master-tile-name">{m.name}</span>
            <span className="master-tile-price">{yen(m.price)}</span>
          </button>
        ))}
        {filtered.length === 0 && <p className="hint">該当する商品がありません。</p>}
      </div>
      <div className="field" style={{ marginTop: 24 }}>
        <label>価格表(PDF)</label>
        <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
          <option value="">定価</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>{v.name}(掛け率 {v.rate}%)</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>価格の表示</label>
        <select value={taxMode} onChange={(e) => setTaxMode(e.target.value as "incl" | "excl")}>
          <option value="incl">税込</option>
          <option value="excl">税抜</option>
        </select>
      </div>
      <button className="btn btn-secondary" disabled={busy || masters.length === 0} onClick={downloadPriceList}>
        価格表をダウンロード
      </button>

      {/* PDF出力用の価格表(画面外に配置) */}
      <div style={{ position: "absolute", left: -10000, top: 0, width: 720 }} aria-hidden>
        <div id="price-list-sheet" className="bk-doc-sheet" style={{ margin: 0 }}>
          <div className="bk-inv-header">
            <div className="bk-inv-title">価格表</div>
            <div className="bk-inv-meta">{new Date().toISOString().slice(0, 10)} 現在</div>
          </div>
          {vendor && <div className="bk-inv-to">{vendor.name} 御中</div>}
          <table className="bk-inv-items">
            <thead><tr><th>商品名</th><th>サイズ</th><th>価格({taxMode === "incl" ? "税込" : "税抜"})</th></tr></thead>
            <tbody>
              {masters.map((m) => (
                <tr key={m.id} style={{ pageBreakInside: "avoid" }}>
                  <td>{m.name}</td>
                  <td>{formatFinishedSize(m)}</td>
                  <td>{yen(listPrice(m.price))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="bk-inv-note">{taxMode === "incl" ? "表示価格はすべて税込です。" : "表示価格はすべて税抜です(別途消費税10%)。"}</div>
          {issuer && <div className="bk-inv-footer"><div>{issuer}</div></div>}
        </div>
      </div>

      <p className="hint">タイルをタップすると編集・削除できます。出品は「商品」タブで、ここから選んで写真と詳細を入力します。</p>
    </div>
  );
}
