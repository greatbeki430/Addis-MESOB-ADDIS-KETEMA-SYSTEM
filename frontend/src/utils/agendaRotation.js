// frontend/src/utils/agendaRotation.js
// One Standing Agenda per week. The agenda depends on the WEEK (Monday to
// Sunday), not the weekday, so changing the Peer Forum day never changes it.

export const STANDING_AGENDAS_AM = [
  "በተቋሙ መልካም አስተዳደር ማስፈን በተመለከተ",
  "በተቋሙ ብልሹ አሰራር ከመታገል አንጻር",
  "መደበኛ አገልግሎት አሰጣጥን ከማሳለጥ አንጻር",
  "QMS ስታንዳርድ በመስራት",
  "ሳምንታዊ አብነታዊ ስራዎች",
  "ያጋጠሙ ችግሮች",
  "የተፈታበት አግባብ",
];

// The week containing this date discusses agenda 1.
export const ROTATION_START = "2026-12-21";

export const DEFAULT_FORUM_DAY = 5; // 0 = Sunday ... 5 = Friday
const DAY_KEY = "peer_forum_day";
const DAY_MS = 86400000;

// Whole days since 1970-01-01 for a "YYYY-MM-DD" string (no timezone drift).
const toDayNumber = (iso) => {
  const [y, m, d] = String(iso || "")
    .split("-")
    .map(Number);
  return y && m && d ? Date.UTC(y, m - 1, d) / DAY_MS : null;
};

// 1970-01-01 was a Thursday, so +3 makes each week start on Monday.
const weekNumber = (day) => Math.floor((day + 3) / 7);

export const getWeeklyAgenda = (date) => {
  const day = toDayNumber(date);
  if (day === null) return null;
  const count = STANDING_AGENDAS_AM.length;
  const diff = weekNumber(day) - weekNumber(toDayNumber(ROTATION_START));
  const index = ((diff % count) + count) % count;
  return { index, text: STANDING_AGENDAS_AM[index] };
};

// Topics as saved/exported: the weekly agenda first, then the team's own.
export const withWeeklyAgenda = (topics = [], date) => {
  const agenda = getWeeklyAgenda(date)?.text;
  const extra = topics.filter((x) => x && x.trim() && x.trim() !== agenda);
  return agenda ? [agenda, ...extra] : extra;
};

// Topics as edited in the form: only the team's own agendas.
export const stripWeeklyAgenda = (topics = [], date) => {
  const agenda = getWeeklyAgenda(date)?.text;
  return topics.filter((x) => x && x.trim() !== agenda);
};

// The date of the Peer Forum inside the same week as `date`.
export const getForumDate = (date, forumDay) => {
  const day = toDayNumber(date);
  if (day === null) return "";
  const monday = weekNumber(day) * 7 - 3;
  return new Date((monday + ((forumDay + 6) % 7)) * DAY_MS)
    .toISOString()
    .split("T")[0];
};

// NOTE: stored in this browser only until the backend setting is added.
export const loadForumDay = () => {
  try {
    const saved = localStorage.getItem(DAY_KEY);
    return saved === null ? DEFAULT_FORUM_DAY : Number(saved);
  } catch {
    return DEFAULT_FORUM_DAY;
  }
};

export const saveForumDay = (day) => {
  try {
    localStorage.setItem(DAY_KEY, String(day));
  } catch {
    /* storage disabled */
  }
};
