"use client";

export function ToggleSwitch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Required for real use - a switch with no visible text content has no accessible name without one (WCAG 4.1.2). Every real call site already has an adjacent visible label; pass that same text through rather than inventing new copy. */
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`box-border h-[26px] w-11 flex-none appearance-none rounded-full border-none p-[3px] transition-colors disabled:opacity-60 ${
        checked ? "bg-brand" : "bg-border"
      }`}
    >
      {/* Plain flow child, not absolutely positioned - the button's own
          padding above creates the inset, and translateX slides it within
          that fixed content box, so it can never render outside the track
          regardless of any UA default button padding. */}
      <span
        className={`block h-5 w-5 rounded-full bg-on-brand shadow transition-transform duration-200 ${
          checked ? "translate-x-[18px]" : "translate-x-0"
        }`}
      />
    </button>
  );
}
