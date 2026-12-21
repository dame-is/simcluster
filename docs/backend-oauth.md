# Signing in through the site's own server

The site can sign people in two ways. The browser client is how it has always worked: the OAuth library runs in the page and keeps the session in the browser (see [Signing in](atproto.md#signing-in)). The second way puts a small server of ours in between. The site's server holds the tokens, the page holds only a cookie, and every request to the person's server goes through ours.

The second way is built and switched off. A deployment without the settings below signs people in exactly as before. This page says how it works, how to switch it on, and how to switch it off again. Aturi (aturi.to) runs the same design, and most of this code started there.

## Why

The reference PDS treats the two kinds of client differently (I read `@atproto/oauth-provider` 0.30.1 for [How long a sign-in lasts](atproto.md#how-long-a-sign-in-lasts)). A public client's sign-in lasts two weeks at most, and its refresh token stops working after two weeks unused. A confidential client, one whose server signs its token requests with a private key, gets two years and three months. That difference is the reason to do this. People would sign in again far less often.

Two more things change, both small:

- Each member's consent screen names the site by its bare address, simcluster.net, instead of the full URL of a metadata document (below).
- The tokens are no longer in the browser. A script that got into the page could still act through the site's proxy while the page is open, but it could not carry the tokens away.

Two things do not change:

- **The permission screen still shows at every sign-in.** The server always asks for it (`prompt=consent`), as the browser client's sign-ins do. A confidential client may skip it when the person is already signed in at their server and has granted the same things before, and then a sign-in started by another site could finish with nothing shown. Always asking costs one click and closes that.
- **Bluesky parts, notifications and the rest are still asked for one at a time,** the same way as now.

What it costs is a server in the middle of every request a signed-in person makes. The site has avoided that until now. "Limits and costs" below has what that means.

## How it works

### Two clients, one switch

| Address                               | What it is                                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `/oauth-client-metadata.json`         | The confidential client's document. Answered only when the server's settings are in place; 404 otherwise. |
| `/oauth/jwks.json`                    | The public half of its signing keys. 404 without the settings.                                            |
| `/oauth/browser-client-metadata.json` | The browser client's document, built with the site as before.                                             |
| `/api/oauth/login`                    | Where the sign-in box sends someone to start.                                                             |
| `/api/oauth/callback`                 | Where their server sends them back to.                                                                    |
| `/api/oauth/session`                  | Who is signed in here, asked as a page loads.                                                             |
| `/api/oauth/logout`                   | Signing out.                                                                                              |
| `/api/oauth/xrpc/<method>`            | The proxy: a request to their server, made by ours.                                                       |

`PUBLIC_AUTH_MODE=bff`, set when the site is built, sends new sign-ins from the sign-in box through the server. Without it the box uses the browser client as before. Either way, a page that finds a sign-in made through the server keeps using it, so switching back does not sign anyone out (see "Rolling back").

**The browser client's document moved.** It used to be at `/oauth-client-metadata.json`. A PDS shows a client by its bare host only when the client id is exactly `https://<host>/oauth-client-metadata.json` (`conventionalOAuthClientIdSchema` in `@atproto/oauth-types`); any other path is shown as the whole URL. So that address now belongs to the confidential client.

A client id is the address of its document, and a PDS refuses to refresh a session for any client but the one that started it. So the release that moves the document ends every browser-client sign-in on the site once: each person can keep using the site until their access token next needs refreshing, within the hour, and is then told their sign-in has run out. That happens at the merge, whether or not the server is ever switched on. Nobody is signed out by it again, since switching the server on or off moves neither document. The other way to do it is to leave the browser client where it is and give the confidential client another address, at the price of the long URL on every consent screen. Browser sign-ins last two weeks at most anyway, so I chose the move. It is easy to undo before merging: put the browser client's route back at the old path and point `METADATA_PATH` in `src/lib/atproto/client-metadata.ts` somewhere else.

### What the site keeps, and where

Everything is in the shared Supabase project, in a schema of its own, `simcluster_oauth`, which only the service role can read (`sql/oauth/001_backend_oauth.sql`). It is never in `simcluster`, which anyone with the site's public key can read.

- **Grants** (`oauth_sessions`): one row per account, with their tokens sealed with AES-256-GCM under `SIMCLUSTER_SESSION_ENC_KEY`. That key lives with the site, not with the database, so a dump, a backup or a leaked database key gives ciphertext. Beside the sealed tokens, in the clear: the scope they granted, their PDS and its authorization server. A grant nobody has used for 90 days is deleted.
- **Sign-ins under way** (`oauth_state`): ten minutes each, sealed the same way.
- **Browser sessions** (`app_sessions`): the cookie is 32 random bytes; only its SHA-256 is stored, so a copy of the table can't be used to sign in as anyone. A session lasts 30 days from when it was last used (`SIMCLUSTER_SESSION_TTL_DAYS`), renewed at most once an hour.
- **The refresh lock** (`oauth_locks`) and **rate limits** (`rate_limits`), described below.

A pg_cron job, `simcluster-oauth-sweep`, clears out what has expired every 15 minutes (`sql/oauth/002_sweep.sql`).

The page gets two cookies. `__Host-simcluster_sid` is the session: HttpOnly, Secure, SameSite=Lax, for this host only. `simcluster_signed_in` holds nothing but says someone is, so a page knows to ask `/api/oauth/session` as it loads. A page also remembers in local storage that the sign-in was made through the server (`via: 'server'` in `simcluster:account`). If Safari clears local storage, the hint cookie still sends the page to ask.

### Starting a sign-in

`/api/oauth/login` takes the handle, the page to come back to and the Bluesky parts the person ticked, by name (`PART_SCOPES` in `src/lib/atproto/backend.ts`). The scope is built on the server from those names. An unknown name is refused, and nothing else in the address reaches the OAuth library. It also refuses:

- a sign-in that didn't start on one of the site's pages (by `Sec-Fetch-Site`, or `Referer` from a browser that doesn't send it). Otherwise another site could send a visitor here with an account of its choosing, and a visitor who agreed would be signed in to that account;
- a server address that isn't public https, since our server would fetch from it;
- making an account anywhere but the hosts the sign-in box offers;
- more than 20 starts from one address in five minutes.

A short-lived cookie ties the sign-in to the browser that started it, and the callback checks it before the code is traded for tokens. A sign-in that fails, at either end, comes back to the page it started from with the reason in `oauth_error`, which the page shows and removes from the address.

### The proxy

Once signed in, the page talks to the person's server through `/api/oauth/xrpc/<method>`, which adds their tokens and sends the request on. `src/lib/atproto/backend-session.ts` does that for the rest of the site: it gives `account.session` the same shape the browser client's session has (`src/lib/atproto/session.ts`), so nothing else had to change.

It is a list, not a pipe. `src/lib/server/oauth/proxy.ts` names each method the site uses, each with the HTTP method it must come with:

- reading and writing records in the person's own repository, and uploading a blob;
- the space methods the rooms, Rainshare and the settings space use (`com.atproto.space.*`);
- `getServiceAuth`, only for the group host's methods the site calls and for filing a Tangled issue with a bare DID as the audience;
- `getDelegationToken`, only for the rooms space, the Rainshare board, and the person's own settings space;
- `createSpace`, only for the settings space;
- the Bluesky AppView methods the Feed and notifications use, only with Bluesky's AppView named in `atproto-proxy`.

Anything else is refused with 404. A method that's needed later has to be added there, with a test.

Bodies are read whole, up to 4 MB, and sent on. Statuses and bodies come back as their server sent them, with only the headers the site reads: content type, rate limits, `atproto-*` and the request signature headers. The site checks a space's MAC on its own reads (`@atproto/lex-space`), so `accept-signature`, `signature`, `signature-input`, `atproto-space-commit` and `atproto-space-record` pass through untouched. A session may make 600 requests a minute through the proxy.

### Refreshing, and when a sign-in ends

Access tokens last about an hour. The library refreshes them on our server when a request needs it. A refresh token can be used once, and every serverless instance could try at the same moment, so refreshing is behind two locks: one in the instance, and one in the database (`acquire_oauth_lock`, which takes the lock and says whether it did in one statement). If the database lock can't be reached, the refresh goes ahead without it rather than waiting.

A grant is deleted only when it is over for certain, which is what the browser client does too:

- their server refused the refresh token, or the library found the grant revoked, gone or unusable (`isExpectedSessionError` in `@atproto/oauth-client`, wrapped as `isGrantOver` in `src/lib/server/oauth/upstream.ts`);
- it was made with a signing key the site no longer has (below);
- their server answered a request with `invalid_token` in its `WWW-Authenticate`, after the library had already tried a refresh;
- or they signed out.

Then the page is told `GRANT_MISSING` or `SESSION_INVALID` (401), forgets them, and says "Your sign-in has run out". Anything that may pass, such as their server or our database not answering, is a 503 `SESSION_TRANSIENT`, and the page keeps them signed in. When the page is starting up it tries again on the browser client's schedule (2, 5, 15, 30, 60 and 120 seconds, then every 5 minutes); a request that fails that way fails like any other request that didn't get through.

The library asks the store to delete a grant on some failures that may pass, so the store ignores the library's deletes and the routes delete for it once the failure is certain (`SealedSessionStore` in `src/lib/server/oauth/stores.ts`). Aturi's proxy signed people out after three failed tries for any reason; this one doesn't.

Signing out deletes this browser's session and, if it was the last one for that account on the site, revokes the grant at their server and deletes it.

### What stays with the browser client

- **Signing in as the group** for moderation. It is a second session beside the person's own, and it stays in the browser.
- **The dev server** (`127.0.0.1`), which signs in as a loopback client.
- **Previews.** The settings are for Production only, so previews have no server sign-in and use the browser client at their own address.

## Limits and costs

- **Every request a signed-in person makes now runs a function.** Reads of public data (the Directory, the Map, profiles from the public AppView) still go straight from the browser. Each proxied call also makes two database requests on a cold instance (the rate limit, then the session), and one on a warm instance, which keeps sessions for a minute. I have not measured the site's traffic, so I can't say what that costs on Vercel.
- **404s run a function too.** With the static adapter Vercel answered unknown paths itself. With the Vercel adapter they reach the site's catch-all function. Bots asking for `/wp-login.php` cost a little now.
- **Vercel's documented body limit for a function is 4.5 MB,** each way. The proxy refuses bodies over 4 MB. A `getRepo` of a very large space could pass that coming back; I don't know of one near it.
- **Signing out can take up to a minute to reach every instance,** because each keeps sessions it has seen for a minute.
- **Changing `SIMCLUSTER_SESSION_ENC_KEY` makes every stored grant unreadable.** The site doesn't take that as a sign-out, since a mistyped setting would then delete every grant; it keeps trying. So change it only together with the SQL under "Rolling back", which ends everyone's sign-in cleanly. Keep it somewhere you won't lose it.
- **The proxy adds a hop.** The functions run in `iad1` (Washington, D.C.), so a member far from there, with a PDS far from there, pays for both legs.

## Turning it on

Nothing here can be tried on a preview, since the settings are for Production. Step 7 tries it on simcluster.net before anyone else is sent through it.

### 0. Merge this branch

What changes for visitors at the merge, with nothing else set:

- The site is built with `@sveltejs/adapter-vercel`. Every page is still prerendered as before; only the routes under `/api/oauth`, the confidential client's document and `/oauth/jwks.json` run as functions.
- Browser-client sign-ins end once, within the hour (above).

Then, from a checkout:

```sh
node scripts/check-backend-oauth.mjs https://simcluster.net
```

At this point the browser document and the 401 should pass, and the confidential document and the keys should fail with 404: deployed, and not configured, which is right for now.

### 1. Make the schema

Supabase, project `atpota.to` → SQL Editor → New query → paste all of `sql/oauth/001_backend_oauth.sql` → Run. Then the same with `sql/oauth/002_sweep.sql`. The first only creates things; nothing else in the database refers to it. The second adds a cron job beside the ones already there.

Check:

```sql
select count(*) from information_schema.tables where table_schema = 'simcluster_oauth';
-- 5
select jobname, schedule, active from cron.job where jobname = 'simcluster-oauth-sweep';
-- one row, active
```

### 2. Let the Data API see it

The server reaches the database through PostgREST, which serves only the schemas on its list. Without this, every table answers 404 and the code looks right.

Supabase → Project Settings → Data API → Exposed schemas → add `simcluster_oauth` → Save. Leave the others on the list as they are.

This does not open the tables to the public key: the migration revokes everything from `anon` and `authenticated`, and turns on row level security with no policies.

### 3. Make the keys

Two keys, for two jobs. They must be different.

The signing key:

```sh
node scripts/generate-oauth-key.mjs
```

It prints one line to stdout, an ES256 (P-256) private JWK with a `kid` like `simcluster-2026-12-21-1a2b3c`, and some notes to stderr. It never writes a file. This repository is mirrored publicly, so a key in the working tree is one `git add` from being published. Copy the line straight into Vercel. What `/oauth/jwks.json` publishes is the same key without `d`.

The encryption key:

```sh
openssl rand -hex 32
```

64 hex characters, or base64 for 32 bytes. `openssl rand -hex 16` is the usual slip, and it is refused.

### 4. Check the settings before they go in

Put them in a file git ignores (any `.env.*`), say `.env.production.local`:

```sh
SIMCLUSTER_OAUTH_JWK_ACTIVE={"kty":"EC",...}
SIMCLUSTER_SESSION_ENC_KEY=...
SIMCLUSTER_DB_URL=https://zdzjtziydmwkxbzlkwxv.supabase.co
SIMCLUSTER_DB_SERVICE_KEY=sb_secret_...
```

Then:

```sh
node --env-file=.env.production.local --experimental-transform-types --no-warnings \
  scripts/check-oauth-config.mjs
```

It runs the site's own loaders, prints no secrets, and exits non-zero if anything fails. It checks that the key loads and would be published without its private half, that the encryption key round-trips, that each table is reachable, and that the lock lets only one holder in at a time. A lock that doesn't hold shows no error anywhere; it shows as people signed out at random. It reads no one's rows, and deletes the lock and rate-limit rows it makes. Delete the file afterwards.

### 5. Put them in Vercel

Vercel → `simcluster` → Settings → Environment Variables. For each: tick **Production** only, and mark the secrets Sensitive. Never a Preview variable without a branch: that hands the signing key to every pull request's preview.

| Variable                      | Value                                      |                                                                                                                                         |
| ----------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `SIMCLUSTER_OAUTH_JWK_ACTIVE` | the line from step 3                       | Secret. Paste as it is, braces and all.                                                                                                 |
| `SIMCLUSTER_SESSION_ENC_KEY`  | the 64 hex characters                      | Secret. Not the database key.                                                                                                           |
| `SIMCLUSTER_DB_URL`           | `https://zdzjtziydmwkxbzlkwxv.supabase.co` | No `/rest/v1`.                                                                                                                          |
| `SIMCLUSTER_DB_SERVICE_KEY`   | the secret key                             | Secret. Supabase → Project Settings → API Keys: an `sb_secret_…` key, or the legacy `service_role` one. The publishable key is refused. |
| `PUBLIC_AUTH_MODE`            | leave unset for now                        | Step 8.                                                                                                                                 |

With defaults, so usually left unset: `SIMCLUSTER_DB_SCHEMA` (`simcluster_oauth`; `simcluster` and `public` are refused), `SIMCLUSTER_SESSION_TTL_DAYS` (30, from 1 to 365), and `SIMCLUSTER_OAUTH_JWK_RETIRED` (only while rotating a key).

The build refuses a `PUBLIC_` variable whose name looks like a secret (`vite.config.ts`), since anything named `PUBLIC_` can end up in the pages.

### 6. Redeploy, and check from outside

Variables reach new deployments only: Deployments → the latest Production one → Redeploy. Then:

```sh
node scripts/check-backend-oauth.mjs https://simcluster.net
```

Everything should pass now. The confidential client exists, and nobody is using it yet.

### 7. Try it yourself first

Sign out of the site. Then, on any page of simcluster.net, open the browser's console and run:

```js
location.assign('/api/oauth/login?handle=you.example&return=/');
```

with your handle. The address bar can't be used for this: a sign-in typed in there is refused, since it didn't start on one of the site's pages. You should see your server's consent screen showing simcluster.net, and come back signed in. Check with `await (await fetch('/api/oauth/session')).json()`, then use the site for a while: post, open the rooms, save a setting, read notifications. Sign out and in again to be sure signing out works.

### 8. Switch it on

Add `PUBLIC_AUTH_MODE` = `bff`, Production only, and redeploy. It is read when the site is built, so it needs the redeploy. From then on the sign-in box sends people through the server. People signed in with the browser client stay so until their sign-in ends or they sign out, and their next sign-in goes through the server.

## Rolling back

**To stop new sign-ins going through the server,** remove `PUBLIC_AUTH_MODE` and redeploy. New sign-ins use the browser client again. People signed in through the server stay signed in, since their pages still ask the server. Leave the other settings in place: without them the server can't answer those pages, and they keep trying instead of signing out.

**To end every sign-in through the server,** after that:

```sql
delete from simcluster_oauth.app_sessions;
delete from simcluster_oauth.oauth_sessions;
```

Each page is told its sign-in has run out the next time it asks the server (within a minute of the delete, since instances keep sessions they've seen for a minute). Their grants are not revoked at their servers, but nothing holds the tokens any more, and the refresh tokens lapse unused. Only then is it safe to remove the settings.

**If the signing key leaks:** make a new one and set it as the active key, with no retired key, and redeploy. Every grant made with the old key ends the next time it needs a refresh, within the hour, and those people are asked to sign in again (below). PDSes keep a client's published keys for ten minutes, so the old key is useless to anyone else within about ten minutes of the redeploy. If the database may have leaked as well, end every sign-in as above; if `SIMCLUSTER_SESSION_ENC_KEY` may have, change it at the same time.

## Changing the signing key

Two facts decide how. The reference PDS ties each grant to the key it was made with, and refuses a refresh signed with any other, deleting the grant (`compareClientAuth` in `@atproto/oauth-provider` 0.30.1, which says "The session was initiated with a different key than the client assertion currently used"). And the OAuth library remembers which key each grant was made with and signs its refreshes with that one, as long as the keyset still has it (`createClientCredentialsFactory` in `@atproto/oauth-client` 0.11.1). New sign-ins use the first key.

So the retired key isn't idle: it keeps every grant made with it alive. Removing it ends them all at their next refresh.

1. Make a new key (step 3), with a new `kid`.
2. Move the current one to `SIMCLUSTER_OAUTH_JWK_RETIRED`, and put the new one in `SIMCLUSTER_OAUTH_JWK_ACTIVE`. Redeploy. Both are published. New sign-ins use the new key; grants made before keep using the old one.
3. Wait ten minutes or so before relying on it: PDSes keep a client's keys for ten minutes (`clientJwksCache` in `@atproto/oauth-provider`), and `/oauth/jwks.json` is cached for one minute on top. A sign-in in that window may fail at a PDS that hasn't seen the new key; trying again later works.
4. Keep the retired key until you're happy for whoever still holds a grant made with it to sign in again. The sweep deletes grants unused for 90 days, so after 90 days only people who have used the site since are left on it. Then remove `SIMCLUSTER_OAUTH_JWK_RETIRED` and redeploy.

## Not known yet

- What the functions cost at the site's traffic. Vercel's usage page will say within a day or two of switching on.
- How other server software than the reference PDS treats a confidential client. The longer sign-ins are what the reference PDS does; others may differ.
- Whether it works end to end. The parts have unit tests, the client was built with real keys in a test, the SQL was run in a local Postgres and the config check against a stand-in for Supabase. Nobody has signed in through it against a real PDS yet. Step 7 is the first time.
