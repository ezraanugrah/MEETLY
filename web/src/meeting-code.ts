// Meeting IDs: 10 digits, never starting with 0 (docs/DATABASE.md §6). People type them with
// spaces or dashes, or paste an invite link (`https://…/j/1234567890`).

const MEETING_CODE = /^[1-9][0-9]{9}$/;
const INVITE_PATH = /\/j\/([0-9][0-9\s-]*)\/?$/;

/** `123 456 7890`, `123-456-7890`, `1234567890` or an invite link → `1234567890`; else null. */
export function parseMeetingInput(input: string): string | null {
  let text = input.trim();
  const link = INVITE_PATH.exec(stripQuery(text));
  if (link?.[1]) text = link[1];
  const digits = text.replace(/[\s-]/g, '');
  return MEETING_CODE.test(digits) ? digits : null;
}

/** `1234567890` → `123 456 7890`, as the Android app shows it. */
export function formatMeetingCode(code: string): string {
  return MEETING_CODE.test(code)
    ? `${code.slice(0, 3)} ${code.slice(3, 6)} ${code.slice(6)}`
    : code;
}

/** The link that opens the join page of a meeting on this site. */
export function inviteLink(code: string, origin: string = window.location.origin): string {
  return `${origin}/j/${code}`;
}

function stripQuery(text: string): string {
  const end = text.search(/[?#]/);
  return end === -1 ? text : text.slice(0, end);
}
