#!/usr/bin/env bash
# Supabase 연동 점검 (2634infection) — 키 값은 출력하지 않음
# 실행: bash execution/verify_supabase.sh   (2634infection 폴더에서)
# 동작: 테이블 조회 → 임시 학생 저장/완료 → 스토리지 업로드 → 삭제
# ※ secure_lockdown.sql 실행 후에는 anon 접근이 차단되므로 "0행/401·403" 이 정상(=보안 적용됨)입니다.
set -u; cd "$(dirname "$0")/.."; set -a; source .env; set +a
H=(-H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" -H "Content-Type: application/json")
U="$VITE_SUPABASE_URL/rest/v1"; S="$VITE_SUPABASE_URL/storage/v1/object"
for t in inf_students inf_submissions inf_session_progress inf_media_uploads; do
  printf "%-22s " $t; curl -s --max-time 15 "${H[@]}" -H "Prefer: count=exact" -H "Range: 0-0" -o /dev/null -D - "$U/$t?select=id" | grep -i content-range | tr -d '\r'
done
ID=$(curl -s --max-time 15 "${H[@]}" -H "Prefer: return=representation" -d '{"grade":3,"class":20,"number":50,"name":"__연동점검__"}' "$U/inf_students" | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])')
curl -s -o /dev/null -w "제출 저장  HTTP %{http_code}\n" --max-time 15 "${H[@]}" -H "Prefer: resolution=merge-duplicates" -d "{\"student_id\":\"$ID\",\"session_number\":1,\"activity_id\":\"probe\",\"content\":{\"text\":\"ping\"}}" "$U/inf_submissions?on_conflict=student_id,session_number,activity_id"
curl -s -o /dev/null -w "차시 완료  HTTP %{http_code}\n" --max-time 15 "${H[@]}" -H "Prefer: resolution=merge-duplicates" -d "{\"student_id\":\"$ID\",\"session_number\":1}" "$U/inf_session_progress?on_conflict=student_id,session_number"
P="infection/$ID/1/probe.png"
printf '\x89PNG\r\n\x1a\n' > /tmp/inf_probe.png
curl -s -w "  ← 스토리지 업로드 HTTP %{http_code}\n" --max-time 15 -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" -H "Content-Type: image/png" -H "x-upsert: true" --data-binary @/tmp/inf_probe.png "$S/2634infection/$P"
curl -s -o /dev/null -w "공개 URL   HTTP %{http_code}\n" --max-time 15 "$S/public/2634infection/$P"
curl -s -o /dev/null -w "정리(삭제) HTTP %{http_code}\n" --max-time 15 "${H[@]}" -X DELETE "$U/inf_students?id=eq.$ID"
rm -f /tmp/inf_probe.png
