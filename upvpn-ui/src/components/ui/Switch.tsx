type Props = {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  // says what a click does, as a tooltip and to a screen reader
  label: string;
};

function Switch({ checked, disabled = false, onChange, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${
        checked ? "bg-accent" : "bg-[var(--switch-off)]"
      }`}
    >
      <span
        className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow-knob transition-[left] duration-200 ${
          checked ? "left-[25px]" : "left-[3px]"
        }`}
      />
    </button>
  );
}

export default Switch;
