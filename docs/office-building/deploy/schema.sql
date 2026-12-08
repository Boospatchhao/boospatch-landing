-- ============================================================================
-- 오피스/건물 지도 — Supabase Postgres + PostGIS 스키마 (다음 작업 [4], 계획 단계. 아직 적용하지 않음)
--
-- 원칙
--   · 스키마 하나(기본 office)에 모은다. 화면은 Next 서버(route handler)에서 service role 로만 읽는다.
--     모든 표에 RLS 를 켜고 anon/authenticated 정책은 만들지 않는다 (브라우저에서 직접 읽지 않음)
--   · 지도 범위 조회는 PostGIS GIST 인덱스로 (SQLite 의 rtree, s/w/n/e 열을 대신한다)
--   · 계속 쌓이는 생활인구는 시각 24개를 배열 한 행으로 (SQLite 는 시각마다 한 행). 행 수가 1/24 로 준다
--   · 좌표계는 모두 EPSG:4326 (경도, 위도)
-- ============================================================================
-- 스키마 이름은 {{schema}} 자리에 들어간다 (환경변수 OFFICE_DB_SCHEMA, 기본 office. scripts/office/deploy/_config.py)
-- public 등 기존 스키마는 건드리지 않는다: PostGIS 는 Supabase 의 extensions 스키마에 두고, 표는 모두 {{schema}} 안에 만든다
create extension if not exists postgis with schema extensions;
create schema if not exists {{schema}};
set search_path = {{schema}}, extensions;

-- ── 메타·수집 기록 ──────────────────────────────────────────────────────
create table meta (key text primary key, value jsonb);
create table ingest_log (dataset text not null, period text not null, rows int not null, source_total int,
  fetched_at timestamptz not null default now(), primary key (dataset, period));
create table run_log (id bigserial primary key, started timestamptz not null, finished timestamptz, ok boolean, steps jsonb);

-- ── 실거래와 건물 ───────────────────────────────────────────────────────
create table building (
  id int primary key, pnu text not null unique, jibun text not null, jibun_addr text not null, road_addr text, name text,
  gu_code text not null, dong_code text not null, dong_name text not null,
  kind text not null check (kind in ('nls','office','mixed','land','other')),
  land_area real, total_area real, zoning text, main_use text, floors_up smallint, floors_down smallint, approved_date date,
  bcr real, far real, far_limit real, parking int, elevators int, road_side text, road_class text, violation boolean,
  pt geometry(Point, 4326) not null,              -- 핀 위치
  parcel geometry(Polygon, 4326),                 -- 필지 도형
  photo_url text, photo_date date, land_price int,
  last_deal_amount bigint, last_deal_ym int, last_deal_date date, last_deal_ppy bigint, has_rent boolean not null default false);
create index building_pt_gix on building using gist (pt);
create index building_recent_ix on building (last_deal_date desc, id desc);

create table deal (
  id int primary key, src text not null, src_key text not null unique, building_id int references building(id),
  match_note text, match_cands jsonb,              -- 매칭 불확실일 때 후보 필지들
  gu_code text not null, dong_code text, dong_name text not null, jibun_mask text, bld_type text, use_name text, land_use text,
  deal_ym int not null, deal_date date not null, amount bigint not null, land_area real, bld_area real, build_year smallint,
  floor text, deal_kind text, is_share boolean not null default false, cancelled boolean not null default false, cancel_date date, land_ppy bigint);
create index deal_building_ix on deal (building_id, deal_date desc);
create index deal_match_ix on deal (gu_code, src, match_note);

create table building_floor (building_id int not null references building(id) on delete cascade, floor_gb text not null, floor_no smallint not null,
  floor_label text, area real, use_name text);
create index building_floor_b_ix on building_floor (building_id);
create table building_estimate (building_id int primary key references building(id) on delete cascade, estimate bigint, low bigint, high bigint,
  land_part bigint, bld_part bigint, base_date date, error_rate real, sample_n int);
create table building_tenant (building_id int not null references building(id) on delete cascade, floor text, category text, name text);

-- ── 지역 집계 ───────────────────────────────────────────────────────────
create table area_stat (code text primary key, level text not null, name text not null, gu_code text not null, center geometry(Point, 4326),
  land_ppy bigint, deal_n int not null default 0, rent1f_ppy int, rent1f_public_ppy int, survey_n int not null default 0,
  vacancy real, vacancy_quarter text, base_date date not null, boundary geometry(MultiPolygon, 4326));
create index area_stat_boundary_gix on area_stat using gist (boundary);

-- ── 임대료 (현장조사, 공공 통계) ─────────────────────────────────────────
create table rent_survey (id bigserial primary key, building_id int not null references building(id), floor_band text not null,
  area real, deposit bigint, rent bigint, fee bigint, rent_ppy int, basis text not null, survey_date date not null, method text, contract_ym text);
create table public_rent (region text not null, full_name text not null, band text not null, rent_ppy int not null, quarter text not null, src text not null,
  primary key (full_name, band));
create table public_rent_region (full_name text primary key, region text not null, center geometry(Point, 4326));

-- ── 주변 상권 (12장) ────────────────────────────────────────────────────
create table trade_area (code text primary key, name text not null, kind text, center geometry(Point, 4326) not null, area_m2 real, radius_m real,
  gu_code text, adong_code text, adong_name text,
  boundary geometry(MultiPolygon, 4326),          -- 상권 영역 SHP (간소화)
  label geometry(Point, 4326));                   -- 라벨 위치
create index trade_area_boundary_gix on trade_area using gist (boundary);
create table trade_area_store (code text not null, quarter text not null, ind_code text not null, ind_name text, stores int, open_n int, close_n int,
  primary key (code, quarter, ind_code));
create table trade_area_sales (code text not null, quarter text not null, ind_code text not null, ind_name text, amount bigint, cnt int,
  weekday bigint, weekend bigint, t00 bigint, t06 bigint, t11 bigint, t14 bigint, t17 bigint, t21 bigint, male bigint, female bigint,
  a10 bigint, a20 bigint, a30 bigint, a40 bigint, a50 bigint, a60 bigint, primary key (code, quarter, ind_code));
create table trade_area_pop (code text not null, quarter text not null, flpop bigint, flpop_json jsonb, workers int, workers_json jsonb, income int,
  change_ix text, change_name text, primary key (code, quarter));
create table area_percentile (target text not null, key text not null, metric text not null, period text, value real, top_pct real,
  primary key (target, key, metric));
create table building_area_link (building_id int primary key references building(id) on delete cascade, trade_code text, trade_basis text,
  trade_dist_m real, cell text, cells jsonb, adong_code text, stations jsonb);
create table building_trade (building_id int primary key references building(id) on delete cascade, code text not null);
create index building_trade_code_ix on building_trade (code);

-- ── 생활인구 (계속 쌓이는 표: 시각 24개를 배열 한 행으로) ────────────────
create table grid_cell (cell text primary key, adong_code text, sq geometry(Polygon, 4326) not null);   -- 250m 격자 도형
create index grid_cell_sq_gix on grid_cell using gist (sq);
create table living_grid_w (cell text not null, week date not null,          -- 주(월요일)별 합계. 최근 9주만 둔다
  wd real[] not null, we real[] not null,                                    -- 시각 0~23 인구 합계
  wd_days smallint not null default 0, we_days smallint not null default 0, primary key (cell, week));
create table living_dong_w (adong_code text not null, week date not null, wd real[] not null, we real[] not null,
  wd_days smallint not null default 0, we_days smallint not null default 0, ages jsonb, primary key (adong_code, week));
create table living_cell (cell text primary key,                             -- 최근 4주 하루 평균 (build_living)
  wd real[] not null, we real[] not null, wd9 real[], we9 real[]);
create table living_ref (scope text not null, daytype text not null, avg real[] not null, n int[] not null, quantiles jsonb,
  primary key (scope, daytype));
create table commercial_cell (cell text primary key, src text not null);
create table trade_cell_w (code text not null, cell text not null, frac real not null, primary key (code, cell));
create table trade_living (code text not null, daytype text not null,      -- 상권 1ha당 인구, 배수, 상위 % (시각 0~23)
  per_ha real[] not null, multiple real[], top_pct real[], primary key (code, daytype));

-- ── 지하철 ──────────────────────────────────────────────────────────────
create table subway_station (name text primary key, lines jsonb not null, pt geometry(Point, 4326) not null);
create index subway_station_pt_gix on subway_station using gist (pt);
create table subway_daily (name text not null, ymd date not null, ride int not null, alight int not null, primary key (name, ymd));
create table subway_hourly (name text not null, ym text not null, hour smallint not null, ride int not null, alight int not null, primary key (name, ym, hour));
create table subway_stat (name text primary key, period text, daily_avg real, weekday_avg real, weekend_avg real, am_ride real, am_alight real,
  pm_ride real, pm_alight real, hourly_ym text, monthly jsonb, yoy real);

-- ── 사용자 제보·관리자 (지금 office_user.db) ─────────────────────────────
create table rent_report (id bigserial primary key, building_id int not null, floor_band text not null, deposit bigint, rent bigint not null, fee bigint,
  contract_ym text, status text not null default 'pending' check (status in ('pending','applied','rejected')),
  created_at timestamptz not null default now(), device_id text not null);
create index rent_report_status_ix on rent_report (status, created_at);
create table survey_request (id bigserial primary key, dong_code text not null, requested_on date not null, device_id text not null,
  unique (dong_code, requested_on, device_id));
create table building_photo (id bigserial primary key, building_id int not null,
  storage_path text not null,                     -- Supabase Storage 버킷 office-photos 안 경로 (원본, 160, 840 세 파일의 공통 접두)
  shot_date date, source text not null check (source in ('field','map_service')), source_note text,
  is_front boolean not null default false, is_primary boolean not null default false, uploader text not null, created_at timestamptz not null default now());
create unique index building_photo_primary_uq on building_photo (building_id) where is_primary;

-- ── RLS: 켜고 정책은 만들지 않는다 (service role 만 접근) ────────────────
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = '{{schema}}' loop
    execute format('alter table {{schema}}.%I enable row level security', t);
  end loop;
end $$;
