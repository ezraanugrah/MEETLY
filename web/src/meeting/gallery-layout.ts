// Gallery layout of docs/DESIGN_SYSTEM.md §6: 1, 2, 2 × 2, 2 × 3, then pages of 6.

export const TILES_PER_PAGE = 6;

export interface GalleryPage {
  /** Grid columns and rows on a wide screen (the CSS stacks them on narrow ones). */
  columns: number;
  rows: number;
  pages: number;
  /** The page shown, clamped to the pages that exist (people leave while a page is open). */
  page: number;
  /** Tiles `start` (inclusive) to `end` (exclusive) are on this page. */
  start: number;
  end: number;
}

export function galleryPage(count: number, requestedPage = 0): GalleryPage {
  const pages = Math.max(1, Math.ceil(count / TILES_PER_PAGE));
  const page = Math.min(Math.max(0, requestedPage), pages - 1);
  const start = page * TILES_PER_PAGE;
  const end = Math.min(count, start + TILES_PER_PAGE);
  const onPage = end - start;
  const [columns, rows] =
    onPage <= 1 ? [1, 1] : onPage === 2 ? [2, 1] : onPage <= 4 ? [2, 2] : [3, 2];
  return { columns, rows, pages, page, start, end };
}
