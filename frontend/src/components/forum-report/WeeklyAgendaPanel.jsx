// frontend/src/components/forum-report/WeeklyAgendaPanel.jsx
import { useState } from "react";
import { C, F, radius, SPACING } from "../../styles/theme";
import {
  STANDING_AGENDAS_AM,
  getWeeklyAgenda,
  getForumDate,
  loadForumDay,
  saveForumDay,
} from "../../utils/agendaRotation";

const LABELS = {
  am: {
    title: "የዚህ ሳምንት አጀንዳ",
    forumDay: "የአቻ ፎረም ቀን",
    days: ["እሑድ", "ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ"],
    extra: "ተጨማሪ አጀንዳ ካለ ከታች በውይይት ርዕሶች ውስጥ ይጨምሩ።",
  },
  en: {
    title: "This week's agenda",
    forumDay: "Peer Forum day",
    days: [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ],
    extra:
      "To discuss something else too, add it under discussion topics below.",
  },
};

export default function WeeklyAgendaPanel({ date, lang, canChangeDay }) {
  const [forumDay, setForumDay] = useState(loadForumDay);
  const L = LABELS[lang] || LABELS.en;
  const agenda = getWeeklyAgenda(date);
  if (!agenda) return null;

  const changeDay = (e) => {
    const day = Number(e.target.value);
    setForumDay(day);
    saveForumDay(day);
  };

  return (
    <section
      style={{
        border: `1.5px solid ${C.border}`,
        borderLeft: `5px solid ${C.primary}`,
        borderRadius: radius.lg,
        background: C.white,
        padding: "16px 20px",
        marginBottom: SPACING.lg,
        fontFamily: F.sans,
        color: C.dark,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 10,
          fontSize: 13,
          color: C.muted,
        }}
      >
        <strong>
          {L.title} ({agenda.index + 1}/{STANDING_AGENDAS_AM.length})
        </strong>
        <label>
          {L.forumDay}:{" "}
          {canChangeDay ? (
            <select value={forumDay} onChange={changeDay}>
              {L.days.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            L.days[forumDay]
          )}{" "}
          {getForumDate(date, forumDay)}
        </label>
      </div>

      <p
        style={{
          fontSize: 20,
          fontWeight: 700,
          margin: "12px 0 8px",
          lineHeight: 1.6,
        }}
      >
        {agenda.text}
      </p>
      <p style={{ fontSize: 13, color: C.muted, margin: 0 }}>{L.extra}</p>
    </section>
  );
}
