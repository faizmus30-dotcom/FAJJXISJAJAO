# OnlineStory classic cover provenance hold

Date: 2026-12-06

## Decision

The 37 classic cover images listed below are retained in `public/book-covers/` as source assets, but the application no longer renders them. The ZIP contains no creator credits, source URLs, licences, permissions, or reliable generation records for these files. Their visual appearance is not sufficient evidence that they are AI-generated, original, or licensed.

Until provenance is documented, the app renders its built-in typographic `ONLINESTORY EDITION` covers instead. This is a precautionary display change, not a legal finding that the files infringe copyright.

## Files held from display

- `public/book-covers/a-christmas-carol.webp`\n- `public/book-covers/adventures-of-huckleberry-finn.webp`\n- `public/book-covers/alices-adventures-in-wonderland.webp`\n- `public/book-covers/anandamath.webp`\n- `public/book-covers/anna-karenina.webp`\n- `public/book-covers/around-the-world-in-eighty-days.webp`\n- `public/book-covers/crime-and-punishment.webp`\n- `public/book-covers/don-quixote.webp`\n- `public/book-covers/dracula.webp`\n- `public/book-covers/frankenstein.webp`\n- `public/book-covers/gitanjali.webp`\n- `public/book-covers/great-expectations.webp`\n- `public/book-covers/jane-eyre.webp`\n- `public/book-covers/les-miserables.webp`\n- `public/book-covers/little-women.webp`\n- `public/book-covers/moby-dick.webp`\n- `public/book-covers/oliver-twist.webp`\n- `public/book-covers/pride-and-prejudice.webp`\n- `public/book-covers/the-adventures-of-sherlock-holmes.webp`\n- `public/book-covers/the-adventures-of-tom-sawyer.webp`\n- `public/book-covers/the-brothers-karamazov.webp`\n- `public/book-covers/the-call-of-the-wild.webp`\n- `public/book-covers/the-count-of-monte-cristo.webp`\n- `public/book-covers/the-great-gatsby.webp`\n- `public/book-covers/the-home-and-the-world.webp`\n- `public/book-covers/the-iliad.webp`\n- `public/book-covers/the-jungle-book.webp`\n- `public/book-covers/the-odyssey.webp`\n- `public/book-covers/the-picture-of-dorian-gray.webp`\n- `public/book-covers/the-scarlet-letter.webp`\n- `public/book-covers/the-secret-garden.webp`\n- `public/book-covers/the-strange-case-of-dr-jekyll-and-mr-hyde.webp`\n- `public/book-covers/the-time-machine.webp`\n- `public/book-covers/the-wonderful-wizard-of-oz.webp`\n- `public/book-covers/treasure-island.webp`\n- `public/book-covers/twenty-thousand-leagues-under-the-seas.webp`\n- `public/book-covers/wuthering-heights.webp`

## How to restore a cover

For each file, add a documented record containing:
- Creator / artist or generation process and responsible account
- Creation date and original source file or prompt record, if applicable
- Licence / assignment / permission and permitted territories
- Any third-party source material used

Only remove that title from `UNVERIFIED_CLASSIC_COVER_SLUGS` in `src/onlinestory/App.tsx` after the record is checked. Do not infer provenance from the image itself.

## Don Quixote reader repair

The live database has 186 chapter rows. Positions 1–60 are discontinuous legacy excerpts. Positions 61–112 are Part I, chapters I–LII, and positions 113–186 are Part II, chapters I–LXXIV. The application now displays only positions 61–186 for the public reader and book-detail chapter list. The 60 legacy records remain in Supabase unchanged for recovery and later comparison.
