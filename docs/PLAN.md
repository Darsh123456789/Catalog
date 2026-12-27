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

Later: video, phone push notifications, a page for reviewing reports.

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
- Birth dates are visible only to their owner and can't be changed in the app.
- Photos are stored privately and re-encoded on upload, which removes location data.

## Database changes

SQL files are in `supabase/migrations`, in order. `/api/health` on the live site shows which
ones have been run. Run each one in the Supabase SQL
Editor before deploying the code that needs it.

## Words

Drawer: the feed. Card: a post. Regulars: friends. Nod: a like. Note: a comment.
Show of hands: a poll. Buttons that involve strangers still say "friend", because
newcomers meet them first.
