/**
 * Anti-spam field that people never see. Form-filling bots fill it; the server
 * then saves the submission marked as spam and does not send an alert
 * (artifacts/api-server/src/routes/form-leads.ts, HONEYPOT_FIELD).
 * Hidden off-screen, not display:none, because some bots skip hidden inputs.
 */
export const HONEYPOT_FIELD = "mrv_hp";

export function HoneypotField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
      <label htmlFor="mrv-hp-field">Leave this field empty</label>
      <input
        id="mrv-hp-field"
        name={HONEYPOT_FIELD}
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
