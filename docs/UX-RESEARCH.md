# UX research: first screen and flat picking

**Question:** what should the first screen do so that a flat buyer, or a salesperson standing next to one, gets
from "what is this?" to "I want to visit this flat"?

**Status: secondary research only.** Nobody has been interviewed or observed yet. The numbers below come from
published surveys and usability guidelines, mostly outside India and none of them about V Park. Treat them as good
reasons to start here, not as proof. The test plan at the end is how to get real evidence.

## What was wrong with the old first screen

- Panels on the left and the right covered most of the building, which is what the demo is selling.
- It asked for tower, then floor, then flat. Buyers think "2 BHK, high floor", not "Tower B, floor 12".
- No picture of a home and no way into the 360° tour until a flat had been picked.
- Status was shown by colour alone, and a booked flat was a dead end.

## What the sources say, and what we did with it

| Finding | Source | In the demo |
|---|---|---|
| Home buyers online found these "very useful": photos 81%, detailed property information 77%, floor plans 57%, virtual tours 38% (US) | [NAR 2025, reported by NowBam](https://nowbam.com/88-of-home-buyers-still-rely-on-agents-nar-2025-report-finds) | Pictures of both homes with size and count on the first screen; photo, facts and plan, in that order, on the flat card; the tour is one click from the start |
| 88% still bought through an agent (US) | [NAR 2025](https://www.nar.realtor/news/economists-outlook/top-10-takeaways-from-nars-2025-profile-of-home-buyers-and-sellers) | The goal is a booked site visit, not an online sale: one gold button, always visible on an available flat. The sales console stays one click away |
| 70% used a phone or tablet in their search (US) | NAR 2025, as above | On phones the panel is a bottom sheet, so the building stays visible above it |
| 65% of Indian buyers are concerned about price rises | [Anarock H1 2026, reported by The Federal](https://thefederal.com/category/business/india-real-estate-homes-anarock-consumer-sentiment-survey-256872) | We have no prices, so the card says "On request" openly. **Getting a price range from the builder is the most useful missing data** |
| Only 19% of Indian buyers prefer newly launched projects | [Colliers 2026, reported by PropNewsTime](https://propnewstime.com/latestnewsstories/MzcwMDY=/only-19-per-cent-buyers-favour-newly-launched-housing-projects) | Trust cues stay on screen: RERA number, "sample data", and "indicative" notes in the tour |
| Show the number of matches next to each filter option | [Baymard guideline 467](https://baymard.com/guidelines/467-indicating-the-number-of-matches-for-filtering-options) | Every filter button has a live count |
| Don't rely on colour alone; 4.5:1 text contrast; 44 px touch targets; visible focus | WCAG 2.2 and common platform guidance | Floor chart uses strike-through and stripes as well as colour; darker text colours; larger buttons; focus rings; reduced-motion support |

We found no Indian data on how buyers use RERA numbers or virtual tours.

## The flow now

1. **Start:** the three towers, labelled with homes available. Two choices, 2 BHK or 1 RK, each with a picture.
2. **Homes:** filter by type, tower and floor band. Matching flats light up on the building. List or floor chart.
3. **One flat:** picture, facts, balcony view, plan, book a visit. If it is booked or on hold: three similar homes.
4. **Inside:** 360° tour of that type, with "Book a site visit" in reach throughout.

Only one panel is open at a time, and the camera re-centres the building in the space that is left.

**Left out on purpose:** a "facing" filter. North is still our assumption, and facing matters too much to Indian buyers to
guess at.

## Test it: five buyers and three salespeople, about 25 minutes each

Five to eight people are enough to find the biggest problems in one flow. Recruit people looking for a flat in Jaipur
under the same budget, at least two over 50, and most on their own phone.

Say: "This is an early demo. We are testing the demo, not you. Please think aloud."

| # | Task | Success | Watch for |
|---|---|---|---|
| 1 | (No task, 10 seconds on the first screen) "What is this, and what can you do here?" | Names flats for sale and one action | Do they see the two home types? |
| 2 | "Find a 2 BHK on a high floor that you could buy." | Opens an available flat on 13–18 in under 60 s | List, chart or building: which do they use? |
| 3 | "What would you see from its balcony?" | Opens the balcony view unaided | |
| 4 | "Look around inside. Could your family live here?" | Reaches three rooms | Do they find the floor circles? |
| 5 | "You like B-1710. What now?" (it is booked) | Picks a similar home | Do they notice that it is booked? |
| 6 | "You want to see it for real." | Submits the form | Any worry about giving a phone number |
| Sales | "A buyer just paid for B-1716. Update the system." | Marked Booked in under 30 s | |

Afterwards ask: what was missing, what they did not trust, and how easy it was from 1 to 7.

**Fix first** anything that stops two or more people. **Measure later**, once hosted: share of visitors who open a flat,
start the tour and submit the form.
