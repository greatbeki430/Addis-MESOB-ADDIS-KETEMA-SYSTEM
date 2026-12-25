// Admin: choose the Peer Forum day and when the rotation starts.
import { useEffect, useState } from "react";
import { forumScheduleAPI, WEEK_DAYS } from "../../utils/forumSchedule";
import { useToast } from "../../hooks/useToast";

export default function ForumScheduleSettings() {
  const { showToast } = useToast();
  const [value, setValue] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    forumScheduleAPI
      .get()
      .then((res) => setValue(res.data))
      .catch(() => setFailed(true));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await forumScheduleAPI.save({
        meetingDay: value.meetingDay,
        startDate: value.startDate,
      });
      showToast("Peer Forum schedule saved", "success");
    } catch (e) {
      showToast(e?.response?.data?.message || "Failed to save", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="s-panel">
      <h3>Peer Forum schedule</h3>
      {failed && <p>Could not load the schedule. Reload to try again.</p>}
      {value && (
        <>
          <div className="s-field">
            <label className="s-field-label">Peer Forum day</label>
            <select
              className="s-input"
              value={value.meetingDay}
              onChange={(e) =>
                setValue({ ...value, meetingDay: Number(e.target.value) })
              }
            >
              {WEEK_DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="s-field">
            <label className="s-field-label">
              Rotation starts (the week of this date discusses agenda 1)
            </label>
            <input
              type="date"
              className="s-input"
              value={value.startDate}
              onChange={(e) =>
                setValue({ ...value, startDate: e.target.value })
              }
            />
          </div>
          <button
            className="s-btn s-btn-primary"
            onClick={save}
            disabled={saving || !value.startDate}
          >
            {saving ? "Saving…" : "Save schedule"}
          </button>
        </>
      )}
    </section>
  );
}
