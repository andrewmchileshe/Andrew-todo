#!/usr/bin/env bash
# Builds dist/labmall-whatsapp-bot.zip. Extract it in the folder that CONTAINS
# public_html (domains/labmallscientific.com on Hostinger).
set -euo pipefail
cd "$(dirname "$0")"
composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction -q
rm -rf dist && mkdir -p dist/stage/whatsapp-bot/data dist/stage/public_html
cp -r bootstrap.php composer.json config.example.php .htaccess src knowledge vendor dist/stage/whatsapp-bot/
cp data/.htaccess dist/stage/whatsapp-bot/data/
cp -r public_html/whatsapp public_html/privacy-policy.html dist/stage/public_html/
find dist/stage -name .git -type d -prune -exec rm -rf {} +
find dist/stage/whatsapp-bot/vendor -type d \( -name tests -o -name Tests -o -name docs -o -name examples \) -prune -exec rm -rf {} +
(cd dist/stage && zip -qr ../labmall-whatsapp-bot.zip .)
rm -rf dist/stage
ls -lh dist/labmall-whatsapp-bot.zip
