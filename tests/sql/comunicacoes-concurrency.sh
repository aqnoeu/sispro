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
