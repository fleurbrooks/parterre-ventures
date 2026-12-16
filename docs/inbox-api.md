# Studio Inbox link (for work sessions outside the app)

Work sessions that run outside the app (the daily morning update, the venture threads in Claude)
post to Fleur's Inbox and collect her answers through `https://parterreventures.com/api/inbox`.

Every call sends `Authorization: Bearer $PARTERRE_INBOX_KEY`. Fleur makes the key in
Studio Settings → Inbox key; it belongs in the environment's secrets, never in a chat or a file.

## Post something

```sh
curl -sS https://parterreventures.com/api/inbox \
  -H "Authorization: Bearer $PARTERRE_INBOX_KEY" -H "Content-Type: application/json" \
  -d '{"kind":"decision","venture":"Face oil","title":"Order three carrier-oil samples on Amazon?",
       "body":"Short context in markdown.","options":["Yes","No"],"recommended":0,
       "why":"Cheapest way to test texture before any bigger order.","cost_aud":38,
       "source_ref":"face-oil-thread","external_key":"face-oil/samples-1"}'
```

- `kind`: `decision` (needs Fleur), `update` (progress), `morning` (the daily update), `build` (app changes; shown under Settings → Build log).
- `venture`: the venture's id or name (GET lists them). Leave it out for Studio-wide posts.
- `options`: 2 to 4 short answers (default Yes / No); `recommended`: index of the one you recommend; `why`: one sentence.
- `external_key`: your own id for the post. Posting again with the same key updates an open decision instead of adding a second; if Fleur already answered, the answer comes back instead.
- `source_ref`: who asked, so answers can be collected by that session.

## Collect answers

```sh
curl -sS "https://parterreventures.com/api/inbox?source_ref=face-oil-thread" -H "Authorization: Bearer $PARTERRE_INBOX_KEY"
```

Returns `ventures`, `answers` (decisions Fleur answered that nobody has collected yet: `answer`, `answer_note`) and `open` (still waiting).
After acting on answers, mark them collected so the Inbox shows "The team has picked this up":

```sh
curl -sS https://parterreventures.com/api/inbox -H "Authorization: Bearer $PARTERRE_INBOX_KEY" \
  -H "Content-Type: application/json" -d '{"action":"picked_up","ids":["<id>","<id>"]}'
```

Take back a decision that no longer matters: `{"action":"withdraw","external_key":"face-oil/samples-1"}`.
