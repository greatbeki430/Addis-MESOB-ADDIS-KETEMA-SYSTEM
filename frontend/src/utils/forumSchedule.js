import api from "../services/api";

export const forumScheduleAPI = {
  get: () => api.get("/forum-schedule"),
  save: (data) => api.put("/forum-schedule", data),
};

export const WEEK_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const DAY = 86400000;
const mondayOf = (value) => {
  const d = new Date(`${value}T00:00:00Z`);
  return d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY;
};

// Agenda number (0-based) depends only on the week, never on the forum day.
export const agendaIndexFor = (date, startDate, count = 7) => {
  const weeks = Math.round((mondayOf(date) - mondayOf(startDate)) / (7 * DAY));
  return ((weeks % count) + count) % count;
};

export const forumDateFor = (date, meetingDay) =>
  new Date(mondayOf(date) + ((meetingDay + 6) % 7) * DAY)
    .toISOString()
    .slice(0, 10);
