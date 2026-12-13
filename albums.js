// ═══════════════════════════════════════════════════════════════
//  BRIDALTECH PORTFOLIO — ALBUMS DATA FILE
//  Adhir, this is the only file you need to edit to manage albums.
//
//  TO ADD A NEW ALBUM:
//  1. Copy the block below (from the opening { to the },)
//  2. Paste it at the top of the list (inside the [ brackets )
//  3. Fill in the details — leave a field as "" if you don't want it shown
//  4. Save the file
//
//  FIELDS
//    title      Couple's names, as they're happy to be shown
//    venue      e.g. "Brahman Hills, KZN Midlands"  (optional)
//    year       e.g. "2025"
//    category   "Hindu" | "Tamil" | "Muslim" | "Gujarati" | "Engagement"
//    note       Short line under the venue, e.g. "280 guests"  (optional)
//    thumbnail  A photo file in the site folder (e.g. "DSC_9895.jpg")
//               or a full https:// image link (e.g. from Cloudinary)
//    link       The couple's Pixieset gallery (shown as "See the full gallery")
//
//  Each album gets its own page at /portfolio/<couple-names>/,
//  e.g. "Brita & Prenasen" -> /portfolio/brita-and-prenasen/
//
//  PHOTOS ON AN ALBUM PAGE (Cloudinary)
//    Tag the photos in Cloudinary with  album-<page name>
//    e.g.  album-brita-and-prenasen
//    The "Moments" section on the portfolio page uses the tag  portfolio
//    New tags show up on the site at the next rebuild (daily, or press
//    "Trigger deploy" in Netlify to see them straight away).
//
//  HELPING GOOGLE FIND THE PHOTOS
//    - Before uploading, name files for what's in them, e.g.
//      hindu-wedding-<venue>-durban-01.jpg  (not DSC_1234.jpg)
//    - In Cloudinary, fill in "Alt text" (or a caption) for each photo,
//      e.g. "Bride's mehndi at a Hindu wedding, <venue>, Durban".
//      Photos without one get a general description.
//
//  Only real weddings, with the couple's OK to show their names.
// ═══════════════════════════════════════════════════════════════

const albums = [

  {
    title: "Brita & Prenasen",
    venue: "",
    year: "2025",
    category: "Hindu",
    note: "",
    thumbnail: "DSC_9895.jpg",
    link: "https://bridaltechphotography.pixieset.com/britaprenasen/"
  }

];
