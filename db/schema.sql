-- Railway PostgreSQLに接続して実行してください。
-- 例: psql "$DATABASE_URL" -f db/schema.sql
-- または Railwayダッシュボードの Postgres サービス → Data タブ → Query から貼り付けて実行できます。

create extension if not exists pgcrypto;

-- 商品テーブル
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price integer not null,              -- 日本円(税込・整数、例: 1500)
  description text not null default '',
  image_url text,
  is_active boolean not null default true,
  stock_quantity integer not null default 1,  -- 在庫数。0になると一覧に表示したままSOLD OUT表示になる
  available_at timestamptz,                   -- 販売開始日時。NULLなら即時販売可
  category text,                              -- 商品カテゴリ(任意の自由入力。絞り込み表示に使用)
  created_at timestamptz not null default now()
);

-- 既存のproductsテーブルに stock_quantity 列がまだない場合に追加(初回作成時は無視されます)
alter table products add column if not exists stock_quantity integer not null default 1;

-- 販売開始日時(NULLなら即時販売可)。指定時刻より前は購入不可として扱う。
alter table products add column if not exists available_at timestamptz;

-- 商品カテゴリ(任意)
alter table products add column if not exists category text;

-- 商品サイズ(cm、小数可)。仕上がりサイズはショップ・請求書・納品書に表示し、
-- 制作途中の型のサイズ(mold_*)は管理画面でのみ扱う(公開APIには含めない)。
alter table products add column if not exists finished_height double precision;
alter table products add column if not exists finished_diameter double precision;
alter table products add column if not exists mold_height double precision;
alter table products add column if not exists mold_diameter double precision;

-- 予約販売(受注生産)。trueの場合、商品一覧・詳細に「予約販売」バッジと発送目安を表示する。
alter table products add column if not exists is_preorder boolean not null default false;
-- 発送目安を伝える自由入力メッセージ(例: 「受注生産のため発送まで3〜4週間」)
alter table products add column if not exists preorder_note text;
-- 発送予定日(任意)。指定すると商品ページに自動表示される。
alter table products add column if not exists preorder_ship_date date;

-- 注文テーブル(Stripe Webhookから記録)
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,
  customer_email text,
  shipping_name text,
  shipping_address jsonb,
  items jsonb not null default '[]'::jsonb,  -- [{"id":"...","name":"...","price":1500,"quantity":2}]
  amount_total integer not null default 0,
  status text not null default '処理中',       -- '処理中' | '発送済み'。購入者向け注文状況確認ページに表示
  created_at timestamptz not null default now()
);

-- 既存環境向け(テーブルが既にある場合に列を追加)
alter table orders add column if not exists status text not null default '処理中';

-- 決済完了時に在庫を安全に減算するための関数(0未満にはならない)
create or replace function decrement_stock(p_id uuid, qty integer)
returns void as $$
begin
  update products
  set stock_quantity = greatest(stock_quantity - qty, 0)
  where id = p_id;
end;
$$ language plpgsql;

-- ブログ記事テーブル
create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null default '',    -- リッチテキストエディタが生成するHTML
  cover_image_url text,
  is_published boolean not null default true,
  is_free boolean not null default false,  -- true: 誰でも閲覧可, false: サイト購入者限定
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 既存環境向け(テーブルが既にある場合に列を追加)
alter table posts add column if not exists is_free boolean not null default false;

-- アクセス状況(ページビュー)テーブル。/api/track から匿名で記録されます。
create table if not exists page_views (
  id bigserial primary key,
  path text not null,
  referrer text,
  device text,
  created_at timestamptz not null default now()
);

-- 既存環境向け(テーブルが既にある場合に列を追加)
alter table page_views add column if not exists referrer text;
alter table page_views add column if not exists device text;

create index if not exists page_views_created_at_idx on page_views (created_at);

-- 取引先(取扱店)テーブル
create table if not exists partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 既存環境向け(テーブルが既にある場合に列を追加)
alter table partners add column if not exists address text;

-- 商品マスタ(名前・価格・サイズの台帳)。ECへの出品(products)と請求書・納品書の品目のもとになる。
-- 型のサイズ(mold_*)は制作用の内部情報で、管理画面でのみ扱う。サイズはcm。
create table if not exists product_masters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price integer not null default 0,        -- 税込
  finished_height double precision,
  finished_diameter double precision,
  mold_height double precision,
  mold_diameter double precision,
  created_at timestamptz not null default now()
);

-- 出品(products)がどのマスタから作られたか(任意)
alter table products add column if not exists master_id uuid references product_masters(id) on delete set null;

-- ===== 書類作成・確定申告(管理画面の「書類・確定申告」タブ) =====
-- 発行者情報(工房名・住所・振込先など)。key/value形式。
create table if not exists bk_settings (
  key text primary key,
  value text not null default ''
);

-- (書類の品目は商品マスタ product_masters を使う)

-- 取引先(業者)マスタ
create table if not exists bk_vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text not null default '',
  rate double precision not null default 100,  -- 掛け率(%)。100=定価どおり、60=定価の6掛け
  created_at timestamptz not null default now()
);
alter table bk_vendors add column if not exists rate double precision not null default 100;

-- 請求書・納品書の発行履歴
create table if not exists bk_documents (
  id uuid primary key default gen_random_uuid(),
  type text not null,                 -- 'invoice' | 'delivery'
  doc_no text not null default '',
  to_name text not null default '',
  doc_date text not null default '',  -- YYYY-MM-DD
  due_date text not null default '',
  note text not null default '',
  items jsonb not null default '[]'::jsonb,  -- [{"name":"...","qty":1,"price":4500}]
  sub integer not null default 0,
  tax integer not null default 0,
  total integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists bk_documents_type_idx on bk_documents (type, doc_date);

-- 経費
create table if not exists bk_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date text not null,         -- YYYY-MM-DD
  category text not null,
  vendor text not null default '',
  memo text not null default '',
  amount integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists bk_expenses_date_idx on bk_expenses (expense_date);

-- 商品クリック数(「買物籠に入れる」ボタン押下)を記録するテーブル。
-- どの商品が一番クリックされているかを管理画面で確認するために使う。
create table if not exists product_clicks (
  id bigserial primary key,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists product_clicks_product_id_idx on product_clicks (product_id);
