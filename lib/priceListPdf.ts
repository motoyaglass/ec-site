// 価格表PDFを、画面のキャプチャを使わずCanvasに直接描いて作る(レイアウトのずれ・見切れを避けるため)。
// PDF化には jsPDF を cdnjs から読み込む(CSPで cdnjs.cloudflare.com は許可済み)。

export type PriceRow = { name: string; size: string; price: string };

type JsPdfCtor = new (o: { unit: string; format: string; orientation: string }) => {
  addPage: () => void;
  addImage: (data: string, fmt: string, x: number, y: number, w: number, h: number) => void;
  save: (name: string) => void;
};

function loadJsPdf(): Promise<JsPdfCtor> {
  const w = window as unknown as { jspdf?: { jsPDF: JsPdfCtor } };
  if (w.jspdf) return Promise.resolve(w.jspdf.jsPDF);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
    s.onload = () => (w.jspdf ? resolve(w.jspdf.jsPDF) : reject(new Error("PDFライブラリの読み込みに失敗しました")));
    s.onerror = () => reject(new Error("PDFライブラリの読み込みに失敗しました"));
    document.head.appendChild(s);
  });
}

const W = 1240; // A4 @150dpi
const H = 1754;
const M = 90;
const FONT = "'Hiragino Sans', 'Yu Gothic', 'Noto Sans JP', sans-serif";
const ROW_H = 62;

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

export async function downloadPriceListPdf(opts: {
  rows: PriceRow[];
  priceLabel: string; // 例: 価格(税込)
  dateText: string;
  recipient?: string; // 例: 〇〇 御中
  note: string;
  issuer?: string;
  filename: string;
}) {
  const JsPDF = await loadJsPdf();
  const pages: HTMLCanvasElement[] = [];

  const newPage = (first: boolean) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    pages.push(c);
    let y = 110;
    if (first) {
      ctx.fillStyle = "#26313a";
      ctx.font = `700 54px ${FONT}`;
      ctx.textAlign = "left";
      ctx.fillText("価 格 表", M, y);
      ctx.fillStyle = "#555555";
      ctx.font = `400 26px ${FONT}`;
      ctx.textAlign = "right";
      ctx.fillText(opts.dateText, W - M, y);
      y += 40;
      if (opts.recipient) {
        y += 40;
        ctx.fillStyle = "#26313a";
        ctx.font = `700 34px ${FONT}`;
        ctx.textAlign = "left";
        ctx.fillText(opts.recipient, M, y);
        const tw = ctx.measureText(opts.recipient).width;
        ctx.fillRect(M, y + 10, tw, 3);
        y += 30;
      }
      y += 30;
    }
    // 表の見出し
    ctx.fillStyle = "#26313a";
    ctx.fillRect(M, y, W - M * 2, 58);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 26px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText("商品名", M + 16, y + 38);
    ctx.fillText("サイズ", 700, y + 38);
    ctx.textAlign = "right";
    ctx.fillText(opts.priceLabel, W - M - 16, y + 38);
    return { ctx, y: y + 58 };
  };

  let { ctx, y } = newPage(true);
  for (const r of opts.rows) {
    if (y + ROW_H > H - 110) ({ ctx, y } = newPage(false));
    ctx.fillStyle = "#26313a";
    ctx.font = `400 28px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(fit(ctx, r.name, 560), M + 16, y + 40);
    ctx.fillStyle = "#555555";
    ctx.font = `400 24px ${FONT}`;
    ctx.fillText(fit(ctx, r.size, 280), 700, y + 40);
    ctx.fillStyle = "#26313a";
    ctx.font = `400 28px ${FONT}`;
    ctx.textAlign = "right";
    ctx.fillText(r.price, W - M - 16, y + 40);
    ctx.fillStyle = "#dde2e7";
    ctx.fillRect(M, y + ROW_H - 1, W - M * 2, 1);
    y += ROW_H;
  }

  if (y + 140 > H - 80) ({ ctx, y } = newPage(false));
  ctx.fillStyle = "#666666";
  ctx.font = `400 24px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(opts.note, M, y + 50);
  if (opts.issuer) {
    ctx.fillStyle = "#26313a";
    ctx.font = `400 26px ${FONT}`;
    ctx.fillText(opts.issuer, M, y + 100);
  }

  const pdf = new JsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  pages.forEach((c, i) => {
    if (i > 0) pdf.addPage();
    pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 210, 297);
  });
  pdf.save(opts.filename);
}
