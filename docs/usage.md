# How much the site is used

What the site counts of its own use, where it is kept, and what the numbers can't tell you. Written on 24 December 2026.

## In short

- **Page views** are counted by Vercel Web Analytics (`src/lib/analytics.ts`), which has them from 21 December 2026. It shows each page's views and visitors, with countries, browsers and where people came from. It can't tell a member from a visitor, knows nothing of what is written in the rooms, and shows only so far back: 12 months on Vercel's Pro plan, as its pricing page read in December 2026.
- **Visits and writing, by room and day**, are counted by the site itself and kept for good in the consumer's Supabase project. `site_visits` has how often each room was opened, by members and by everyone else, and by about how many browsers. `site_writes` has how much was written in each room, and of what sort.
- **Only totals are kept.** Nothing says who opened or wrote anything, and neither table can be read with the public key: only from the project itself, in the Supabase dashboard or with the service role key. No page of the site shows them yet.

What the cluster does on Bluesky is another matter, and [consumer.md](consumer.md) has it.

## Visits

A visit is counted when a tab comes to a room, once it is known whether whoever is there is a member. Moving about inside a room is still the one visit, and a room's inner pages count as the room. Home is `home`, and any page that isn't a room, such as About or Settings, is `elsewhere`. Each time the site is loaded also counts one visit to `site`, which is the site as a whole. The page a sign-in comes back to isn't counted.

The browser sends the place, `member` or `visitor`, and two yeses or noes: whether this is its first visit there that day, and that month. To know that, it keeps where it has been counted today and this month (`simcluster:counted` in `localStorage`), and that list is never sent. So `site_visits` has, for each day, place and sort of person:

| Column         | What it is                                                                                |
| -------------- | ----------------------------------------------------------------------------------------- |
| `opens`        | times it was opened                                                                       |
| `day_firsts`   | how many of those were a browser's first there that day: about how many people came       |
| `month_firsts` | how many were a browser's first there that month: add up a month for its number of people |

Days and months are UTC. Adding up `day_firsts` over several days counts someone who came on each of them each time, which is what `month_firsts` is for.

Only the live site counts (`VERCEL_ENV` is `production` when it is built). A preview doesn't, nor does the site run locally, nor a browser that says a program is driving it.

## What is written

When a member writes something, their browser already passes on to the consumer which room it was in and what sort of thing it was, for people who asked to be told ([push.md](push.md#the-rooms)). The consumer checks that it came from the member it says it did, and adds one to the day's total for that room and sort. For the chat, the sort is the channel. Elsewhere it is a poll, a comment, an answer, a reply, a drawing, a note, a score, an album or an ask (`NEWS_THINGS` in `src/lib/push/config.ts`).

## Reading it

In Supabase's SQL editor. People a month, and how often they came:

```sql
select date_trunc('month', day)::date as month, who, sum(month_firsts) as browsers, sum(opens) as visits
from simcluster.site_visits where place = 'site'
group by 1, 2 order by 1, 2;
```

The rooms, over the last four weeks, with what was written in them:

```sql
select v.place, v.browsers_a_day, v.visits, coalesce(w.written, 0) as written
from (
	select place, round(sum(day_firsts) / 28.0, 1) as browsers_a_day, sum(opens) as visits
	from simcluster.site_visits where day > current_date - 28 group by place
) v
left join (
	select room, sum(n) as written from simcluster.site_writes where day > current_date - 28 group by room
) w on w.room = v.place
order by v.visits desc;
```

In that one, everything said in any room's channel counts for the chat. `what` has the channel, for counting it with its room instead.

## What it can't tell you

- **Browsers aren't people.** Someone on a phone and a laptop is two. Someone who clears their browser's storage, or uses a private window, is new again. A browser that keeps nothing has its visits counted and is never a first.
- **Someone can be both.** A member who opens the site signed out and then signs in is a visitor and a member that day.
- **Visits are taken on trust.** The key the site calls with is public, so anyone could add to `site_visits` by hand. They can't read it, take anything away or add rows for made-up places, but a day that jumps for no reason may be somebody playing, or a crawler that runs scripts and doesn't say it is one. What is written is checked, so it is the firmer number.
- **Some visits are missed.** Someone who leaves before the group's host has said whether they are a member isn't counted, nor is someone whose browser blocks requests to Supabase.
- **Not everything written is counted.** Votes, reactions, posts on redth.at, tapes in Create and the comments under an ask or an album aren't passed on to the consumer, so they aren't here. Nor is anything by a member whose sign-in doesn't let the site pass things on, or passed on while the consumer was down for more than ten minutes. Something deleted later still counts.
- **Small numbers can give someone away.** On a quiet day "one line in the Polls channel" may be easy to put a name to for anyone who was there. That is the reason the tables aren't public, and something to think about before a page shows them.

## Setting it up

Run `consumer/sql/013_site_usage.sql` in the Supabase SQL editor, before the site and the consumer that use it go live. Then run `014_pairwise_room.sql`, which adds the Pairwise room to the places a visit can be to: until it is in, visits to that room are passed over. Without either nothing breaks: the first visit is answered with a 404 and the page doesn't ask again until it is next loaded, and the consumer goes on with its pushes.

A new room has to be added to `site_places()` in a new migration, or its visits are passed over. `src/lib/usage/usage.test.ts` fails until the list has it.

To take it out:

```sql
drop table simcluster.site_visits, simcluster.site_writes;
drop function simcluster.site_opened(jsonb), simcluster.site_wrote(jsonb), simcluster.site_places();
```

and remove `src/lib/usage/` and what the layout does with it.

## What was and wasn't tried

On 24 December 2026:

- Unit tests: `src/lib/usage/usage.test.ts` (what a visit counts as, over days, months and tabs, what is sent, and a database without the tables) and `consumer/lib/push/push.test.ts` (that only checked writes are counted, and that a failure stops no push).
- The SQL on a local Postgres 16, with `consumer/sql/test_site_usage.sql`.
- A production build in Chromium, signed out, with Supabase stood in for: the first visit, going between Home, the Map, About and the chat, moving about inside the Map, loading the page again, a browser driven by a program, and a database without the tables.
- The real database, once the SQL was in, with the public key: neither table could be read, `site_wrote()` was refused, and `site_opened()` answered, for a place that isn't one, without counting it.

Not tried: a member signed in with a real account, a real relay from the rooms, Safari, Firefox, or a phone.
