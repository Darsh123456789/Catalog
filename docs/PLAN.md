# Catalog: plan

A social network for keeping real friends in the loop. Friendships are mutual.
Posting stays simple: Post, add something, share. Everything else lives in the
profile and settings.

## Passes

1. **Foundation (built).** Mutual friends, posts with up to 10 photos, text and
   polls, likes, comments, catalogs, profiles, blocking and reporting, Explore New
   Friends, Instagram import, layouts for phone, iPad and laptop.
2. **Catalogs (built).** Shared catalogs with contributors, sealed catalogs that open at a
   set time, notifications.
3. **Daily habits (built).** Streaks in three tiers: 1, 3 (default) or 5 posts a day. Pass
   the Camera: take a photo, hand the turn to a friend, who has 24 hours.
   **Design A and audiences (built).** The card-catalog design, light and dark modes,
   pistachio or yellow, and choosing who sees each card.
4. **Signature (built).** Missing Pages: friends fill 12 pages in a monthly catalog about
   you, with no prompts; a page opens when you fill one for a friend. The monthly
   issue: a recap on the 1st.
5. **Friendship (built).** Friendship pages, polls that resolve, polish.

Also built: log in, sign up and password reset, with a login animation that follows the
chosen look.

6. **The Booth (built).** Chat for friends: two people or a group of up to 12, with
   photos, photo strips, voice notes, replies, reactions, shared cards, slips carved into
   the table, and voice calls between two people. Also ten reactions beyond the nod,
   photos in notes, phone notifications, vibration, the three-dot menus, reports and a
   page for answering them, and the logo.

Later: video, group calls.

## Rules every feature must keep

- Access is decided in the database (row level security), never only in the app.
- Adults can't find, see posts from, or send requests to anyone under 18 unless the
  younger person asks first. One adult friend does not lift this for other adults.
- Explore is between adults only, in both directions, because ages are self-reported.
- Explore shows 1 photo of every 5 from a person's latest photo post, never private
  catalogs, and people can turn it off.
- An adult and someone under 18 can only be in the same shared catalog if they are friends.
- While a catalog is sealed, each person sees only what they added, the owner included.
  Who can see a catalog and when it opens can't be changed later.
- People left out of a card can't see it, aren't notified, and can't tell they were left
  out. Cards with a chosen audience never appear in Explore.
- A sealed Missing Page gives away nothing but who filled it. Only the person it is about
  can show it to others, and either person can remove it.
- Only friends share a booth for two. Adding someone to a group follows the shared catalog
  rule, and they see only what's said after they joined.
- Live channels carry ids, never content. Only the database can write to a person's channel.
- Phone notifications are fetched with a single-use token, so the site holds no key that
  can read the database.
- Someone who is reported, quieted, hidden or left out is never told.
- Birth dates are visible only to their owner and can't be changed in the app.
- Photos are stored privately and re-encoded on upload, which removes location data.

- Whatever the app checks, the database checks too. Someone can always skip the app.
- Pages may only load from and talk to this site and our Supabase project (next.config.ts).
- Logging in happens in the browser, so Supabase can limit guesses per address.
- Nothing here is end-to-end encrypted except the sound of a call. Don't claim otherwise.

## Database changes

SQL files are in `supabase/migrations`, in order. `/api/health` on the live site shows which
ones have been run. Run each one in the Supabase SQL
Editor before deploying the code that needs it.

## Words

Drawer: the feed. Card: a post. Regulars: friends. Nod: a like. Note: a comment.
The Booth: chat. Slip: a message. Carved: pinned. Keep: save for later. Quiet: mute a person.
Show of hands: a poll. Buttons that involve strangers still say "friend", because
newcomers meet them first.

## Settings in Vercel

Beyond the two Supabase values, both optional:

- `VAPID_PRIVATE_KEY` turns on phone notifications. Make one with
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
  Changing it later signs every phone out of notifications.
- `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` let calls through strict networks.

The database sends notifications to the address in `private.push_target`. Update that row if
the site moves. People in `private.moderators` can open `/reports`.
