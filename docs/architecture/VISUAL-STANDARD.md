# Visual standard (v2)

Status: Accepted (2027-01-01)
Owner: sammatuba
Applies to: every page of `apps/web`. `@lunas/maps` takes these values through
CSS variables and must not name an app colour.

## Who this is for

Someone who is sick, frightened or in a hurry. Someone who reads slowly, reads
Filipino first, has a small cracked phone and little load. Someone who does not
know that PhilHealth covers them. If a page works for them, it works for
everybody.

The model is a hospital corridor: one sign and one colour lead from the
entrance to the right door, and people follow them without reading much.

## Rules

1. **Action before words.** The first phone screen (320 × 640) shows 911, the
   search field, a way to say where you are, and the first needs. No page opens
   with an explanation. A result card offers Call, Directions and Details.
2. **Two questions at most.** What do you need, and where are you. Everything
   else (government or private, size, order) is optional and comes after the
   list.
3. **One need, one sign, one colour.** `packages/care-guides` gives each need a
   pictogram and a hue. A tile, its results, its guide and its cards all use
   them (`data-hue`, `bg-need`, `text-need-ink`, `bg-need-soft`). A sign always
   has its name beside it; colour alone never carries meaning.
4. **Red is for emergencies.** 911, danger signs, a guide's "do this first" and
   errors. Nothing else. A search that describes an emergency leads with 911.
5. **Plain words, both languages.** Every sentence for the public is written
   with `<T en fil />`, in short sentences a Grade 5 reader can follow. Say
   "place", "bring", "free"; not "facility type", "modality", "entitlement".
   Acronyms get their meaning first. Text for developers and reviewers
   (`/mcp-server`, the policies) may stay in English under a bilingual lead.
6. **Say what we do not know.** No opening hours, no promise that a benefit is
   still active, no guess for a missing number. Where the record is silent, tell
   people what to do instead: "Call before you go."
7. **Tokens only.** Colours come from `globals.css`. No raw palette utilities,
   hex or oklch in components. White on a `bg-need` or `bg-primary` surface is
   part of the system.
8. **Contrast.** Text at least 4.5:1, white on a need colour at least 5:1,
   control borders at least 3:1, in both themes. `tests/int/design.int.spec.ts`
   checks every hue.
9. **Type.** Atkinson Hyperlegible Next, made for people with low vision. Body
   text is 17 px or more, guides and choices 18 px or more; 14 px is only for
   map credits and the labels of the bottom bar. Lines stay under 75
   characters.
10. **Touch.** Every control is at least 44 px high; main actions 52 px or more.
    The bottom bar holds the three places people need: Find care, Free help,
    Emergency.
11. **States.** Hover, a 3 px focus ring, disabled, loading, empty and error.
    An error says what happened and what to do, and repeats 911 when there is no
    connection. Changing text sits in a live region.
12. **Light on data.** One system of drawings in one sprite, no photos. A phone
    downloads the map only when someone asks for it. Budgets go up only by a
    decision written in `docs/ROADMAP.md`.
13. **Registry values render verbatim.** Names, addresses and recorded fields
    appear exactly as captured: no change of case, punctuation or spelling.
    Where that gives a wall of capitals, answer with size, weight and space.
    Labels we write ourselves, such as the name of a city in the picker, may be
    tidy. This rule outranks the others; the browser tests pin it.
14. **It works when things fail.** Without scripts, a need leads to a list and
    the guides are readable. Without a signal, 911, the danger signs and the
    guides still open. Without permission for the location, a city is enough.
    An old link or an empty search shows the main needs, never a dead end.
15. **Calm.** No pop-ups, no carousel, no decoration that moves. Motion under
    300 ms, and none with `prefers-reduced-motion`.

## Checking a change

- `mise run verify` covers width, target size, both languages, no scripts, no
  signal and the budgets.
- Then look at it: 360 px and desktop, light and dark, English and Filipino.
  Read it once as someone with a bleeding hand and once as someone who has
  never used a search field.
- New or changed Filipino copy needs a native reader. New or changed first-aid
  or danger-sign wording needs a clinician.
