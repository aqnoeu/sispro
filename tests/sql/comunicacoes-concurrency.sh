#!/usr/bin/env bash
# Isolated CI database only; never point to an existing environment.
set -euo pipefail
psql=(psql -X -Atq -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres)
case_id=30000000-0000-4000-8000-000000000001
recipient=00000000-0000-4000-8000-000000000002
distributor=00000000-0000-4000-8000-000000000001
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Reuse only the fixture seed; the functional test previously rolled it back.
sed -n '2,/^set local role authenticated;/{ /^set local role authenticated;/!p; }' tests/sql/comunicacoes-regression.sql | "${psql[@]}"
"${psql[@]}" <<SQL >/dev/null
set role authenticated;
select set_config('request.jwt.claim.sub','$distributor',false);
select public.sispro_communication('assign',jsonb_build_object('id','$case_id','revision',0,'assignee','$recipient'));
SQL
receive() {
 "${psql[@]}" <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','$recipient',true);
select public.sispro_communication('receive',jsonb_build_object('id','$case_id','revision',1))->>'deadlineId';
select pg_sleep($1);
commit;
SQL
}
receive 1 >"$work/first" & first=$!
receive 0 >"$work/second" & second=$!
wait "$first";wait "$second"
grep -Fx "communication-$case_id" "$work/first"
grep -Fx "communication-$case_id" "$work/second"
result=$("${psql[@]}" -c "select revision || ':' || (select count(*) from jsonb_object_keys(data->'prazos')) from public.sispro_workspaces where user_id='$recipient'")
test "$result" = '2:2'
register() {
 "${psql[@]}" <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','$distributor',true);
select (r->>'id') || ':' || (r->>'created') from (select public.sispro_communication('register','{"institution":"10000000-0000-4000-8000-000000000001","origin":"oficio","reference":"DUP/2026","process":"000001/2026","type":"Ofício","subject":"Concorrência","due":"2026-12-23"}') r) f;
select pg_sleep($1);
commit;
SQL
}
register 1 >"$work/reg1" & first=$!
register 0 >"$work/reg2" & second=$!
wait "$first";wait "$second"
test "$(sed -n 's/^\([0-9a-f-]\{36\}\):\(true\|false\)$/\1/p' "$work/reg1" "$work/reg2" | sort -u | wc -l)" = '1'
test "$(grep -hc ':true$' "$work/reg1" "$work/reg2" | awk '{s+=$1} END {print s}')" = '1'
test "$(grep -hc ':false$' "$work/reg1" "$work/reg2" | awk '{s+=$1} END {print s}')" = '1'
test "$("${psql[@]}" -c "select count(*) from sispro_private.comms_items where source='oficio' and reference='dup/2026'")" = '1'
