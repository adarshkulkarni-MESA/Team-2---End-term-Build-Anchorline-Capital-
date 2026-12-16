-- Anchorline Capital pilot: schema (Neon Postgres). Idempotent.

create table if not exists app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists sources (
  id text primary key,
  name text not null,
  kind text not null,                       -- filing | wire | newsroom | macro
  base_trust numeric(5,4) not null,
  alpha numeric(8,3) not null,
  beta numeric(8,3) not null,
  trust numeric(5,4) not null,
  trades int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  total_pnl numeric(14,2) not null default 0,
  items_seen int not null default 0,
  last_item_at timestamptz,
  last_fetch_at timestamptz,
  last_fetch_ok boolean,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists source_trust_history (
  id bigserial primary key,
  source_id text not null references sources(id),
  trust numeric(5,4) not null,
  delta numeric(6,4) not null default 0,
  trade_id bigint,
  outcome text,
  note text,
  at timestamptz not null default now()
);
create index if not exists idx_sth_source on source_trust_history(source_id, at);

create table if not exists news_items (
  id bigserial primary key,
  source_id text not null references sources(id),
  external_id text not null,
  url text not null,
  title text not null,
  summary text,
  body text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  symbols text[] not null default '{}',
  content_hash text not null,
  status text not null default 'new',       -- new | analyzed | skipped | error
  skip_reason text,
  analysis jsonb,
  analysis_engine text,
  analyzed_at timestamptz,
  attempts int not null default 0,
  unique (source_id, external_id)
);
create index if not exists idx_news_status on news_items(status, fetched_at);
create index if not exists idx_news_hash on news_items(content_hash);
create index if not exists idx_news_pub on news_items(published_at desc);

create table if not exists signals (
  id bigserial primary key,
  news_id bigint not null references news_items(id),
  symbol text not null,
  direction text not null,
  event_type text,
  magnitude numeric(5,4),
  confidence numeric(5,4),
  credibility numeric(5,4),
  priced_in numeric(5,4),
  freshness numeric(5,4),
  score numeric(6,4),
  sector text,
  thesis text,
  evidence_quote text,
  status text not null default 'pending',   -- pending | executed | rejected | expired
  decision_code text,
  decision_reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists idx_signals_status on signals(status, created_at);
create index if not exists idx_signals_symbol on signals(symbol, created_at);

create table if not exists trades (
  id bigserial primary key,
  symbol text not null,
  side text not null default 'long',
  status text not null default 'pending',   -- pending | open | closed | cancelled
  signal_id bigint references signals(id),
  news_id bigint references news_items(id),
  source_id text references sources(id),
  news_url text not null,
  headline text not null,
  explanation text not null,
  sector text,
  qty numeric(14,4) not null,
  limit_price numeric(14,4),
  entry_order_id text,
  entry_price numeric(14,4),
  entry_at timestamptz,
  entry_trading_date date,
  deadline_date date,
  stop_price numeric(14,4),
  target_price numeric(14,4),
  equity_at_entry numeric(14,2),
  weight_at_entry numeric(6,4),
  exit_order_id text,
  exit_price numeric(14,4),
  exit_at timestamptz,
  exit_reason text,
  pnl numeric(14,2),
  pnl_pct numeric(8,4),
  spy_return_pct numeric(8,4),
  outcome text,                             -- win | loss | flat
  learned boolean not null default false,
  exit_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trades_status on trades(status);
create index if not exists idx_trades_symbol on trades(symbol, created_at);

create table if not exists order_log (
  id bigserial primary key,
  trade_id bigint,
  alpaca_order_id text,
  action text not null,
  request jsonb,
  response jsonb,
  ok boolean not null default true,
  ts timestamptz not null default now()
);

create table if not exists portfolio_snapshots (
  id bigserial primary key,
  ts timestamptz not null default now(),
  equity numeric(14,2) not null,
  cash numeric(14,2) not null,
  positions_value numeric(14,2) not null,
  last_equity numeric(14,2),
  spy_price numeric(12,4),
  open_positions int not null default 0
);
create index if not exists idx_snap_ts on portfolio_snapshots(ts);

create table if not exists emails (
  id bigserial primary key,
  direction text not null,                  -- in | out
  message_id text,
  in_reply_to text,
  from_addr text,
  to_addr text,
  subject text,
  body text,
  received_at timestamptz,
  authenticated boolean,
  auth_detail text,
  kind text,                                -- rule_change | command | question | noise | report | ack | unauthorized
  status text not null default 'new',       -- new | processed | ignored | error | sent | failed
  parsed jsonb,
  error text,
  created_at timestamptz not null default now(),
  unique (message_id, direction)
);

create table if not exists rule_changes (
  id bigserial primary key,
  email_id bigint references emails(id),
  param text not null,
  old_value jsonb,
  new_value jsonb,
  status text not null,                     -- applied | rejected
  reason text,
  effective_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  ts timestamptz not null default now(),
  level text not null default 'info',
  kind text not null,
  message text not null,
  data jsonb
);
create index if not exists idx_audit_ts on audit_log(ts desc);

create table if not exists cost_log (
  id bigserial primary key,
  ts timestamptz not null default now(),
  day date not null,
  provider text not null,
  model text,
  purpose text,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  usd numeric(10,6) not null default 0
);
create index if not exists idx_cost_day on cost_log(day);

create table if not exists job_state (
  name text primary key,
  last_started timestamptz,
  last_finished timestamptz,
  last_ok boolean,
  last_error text,
  lease_until timestamptz,
  runs bigint not null default 0,
  meta jsonb not null default '{}'::jsonb
);

create table if not exists reports (
  trading_date date primary key,
  sent_at timestamptz,
  subject text,
  html text,
  text_body text,
  status text not null default 'pending',
  error text
);

create table if not exists families (
  id int primary key,
  code text not null unique,
  name text not null,
  contact text not null,
  share_pct numeric(6,3) not null
);
