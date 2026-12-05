#!/usr/bin/env bash
# End-to-end test: fake Meta events -> webhook -> fake Claude, all local, nothing sent.
set -u
cd "$(dirname "$0")/.."
rm -f data/test.sqlite* data/test-requests.jsonl data/bot.log
php -S 127.0.0.1:8091 tests/fake_anthropic.php >/dev/null 2>&1 & A=$!
BOT_ROOT=$PWD BOT_CONFIG=$PWD/tests/config.test.php php -S 127.0.0.1:8090 -t public_html >/dev/null 2>&1 & W=$!
trap 'kill $A $W' EXIT
sleep 1
fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (got '$2', want '$3')"; fail=1; fi; }
U=http://127.0.0.1:8090/whatsapp/webhook.php
check "verify ok" "$(curl -s "$U?hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=12345")" "12345"
check "verify wrong token" "$(curl -s -o /dev/null -w '%{http_code}' "$U?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1")" "403"
send() { # $1 msg id, $2 text
  body=$(printf '{"object":"whatsapp_business_account","entry":[{"id":"1","changes":[{"field":"messages","value":{"messaging_product":"whatsapp","metadata":{"phone_number_id":"1589688110886431"},"contacts":[{"wa_id":"260970000001","profile":{"name":"Test Customer"}}],"messages":[{"from":"260970000001","id":"%s","timestamp":"1","type":"text","text":{"body":"%s"}}]}}]}]}' "$1" "$2")
  sig=$(printf '%s' "$body" | openssl dgst -sha256 -hmac test-secret | sed 's/^.* //')
  curl -s -o /dev/null -w '%{http_code}' -H "X-Hub-Signature-256: sha256=$sig" -H 'Content-Type: application/json' --data-binary "$body" "$U"
}
check "bad signature" "$(curl -s -o /dev/null -w '%{http_code}' -H 'X-Hub-Signature-256: sha256=bad' --data '{}' "$U")" "401"
check "question" "$(send wamid.1 'Do you sell filter paper?')" "200"; sleep 1
check "duplicate" "$(send wamid.1 'Do you sell filter paper?')" "200"; sleep 1
check "rfq confirm" "$(send wamid.2 'Yes confirm, 10 boxes Whatman 42')" "200"; sleep 1
check "person" "$(send wamid.3 'I want a person')" "200"; sleep 1
check "silent after handover" "$(send wamid.4 'hello?')" "200"; sleep 1
echo "--- bot.log"; cat data/bot.log
echo "--- claude requests: $(wc -l < data/test-requests.jsonl) (want 5)"
check "claude calls" "$(wc -l < data/test-requests.jsonl | tr -d ' ')" "5"
check "duplicate ignored" "$(grep -c 'Duplicate delivery' data/bot.log)" "1"
check "rfq emailed" "$(grep -c 'RFQ from 260970000001 emailed' data/bot.log)" "1"
check "bot silent" "$(grep -c 'is with a human, bot silent' data/bot.log)" "1"
exit $fail
