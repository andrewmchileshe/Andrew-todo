# LabMall WhatsApp bot

WhatsApp Cloud API webhook for LabMall Scientific, hosted on Hostinger (PHP 8.1+).
Customer messages go to Claude (Haiku), which answers from `knowledge/labmall.md`,
captures RFQs (emailed to sales@ via Resend), or hands the chat to a person.

## How it fits on the server

```
domains/labmallscientific.com/
├── whatsapp-bot/            code, secrets, database (NOT web-readable)
│   ├── config.php           your secrets (copy of config.example.php)
│   ├── knowledge/labmall.md what the bot knows: edit freely
│   └── data/                bot.log and bot.sqlite
└── public_html/whatsapp/webhook.php   the only public file
```

Webhook URL: `https://labmallscientific.com/whatsapp/webhook.php`

## Deploy

1. Run `./build.sh` to make `dist/labmall-whatsapp-bot.zip`.
2. Hostinger File Manager: open `domains/labmallscientific.com` (the folder that
   contains `public_html`), upload the zip, extract it with folder name `.`,
   then delete the zip.
3. In `whatsapp-bot/`, copy `config.example.php` to `config.php` and fill it in.
4. Meta app > WhatsApp > Configuration: callback URL above, verify token from
   config.php, then subscribe to the `messages` field.

## Behaviour

- Never quotes prices; offers an RFQ instead.
- Handover: emails sales@ and stays silent in that chat for `handover_hours`.
- Images, documents and voice notes are handed to a person.
- Duplicate webhook deliveries are ignored; max `max_msgs_per_hour` per chat.
- Every webhook is checked against the Meta app secret.

## Test locally

`tests/run.sh` runs fake Meta events against a fake Claude. Nothing is sent.
