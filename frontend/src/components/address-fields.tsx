import { NIGERIAN_STATES, type AddressErrors, type AddressForm } from "@/lib/address";

type Props = {
  value: AddressForm;
  errors: AddressErrors;
  onChange: (next: AddressForm) => void;
};

const input = "mt-1 min-h-12 w-full rounded-2xl border bg-white px-4 py-3 focus:outline-none";

export function AddressFields({ value, errors, onChange }: Props) {
  const set = (k: keyof AddressForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...value, [k]: e.target.value });

  const field = (k: keyof AddressForm, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, optional = false) => (
    <label className="block text-sm font-medium">
      {label}{optional && <span className="font-normal text-ink/60"> (optional)</span>}
      <input
        name={k}
        value={value[k]}
        onChange={set(k)}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `${k}-err` : undefined}
        className={`${input} ${errors[k] ? "border-zobo" : "border-lagoon/20 focus:border-lagoon"}`}
        {...extra}
      />
      {errors[k] && <span id={`${k}-err`} role="alert" className="mt-1 block text-sm font-medium text-zobo-700">{errors[k]}</span>}
    </label>
  );

  return (
    <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
      <legend className="sr-only">Delivery address</legend>
      <div className="sm:col-span-2">{field("recipientName", "Recipient's full name", { autoComplete: "name" })}</div>
      <div className="sm:col-span-2">{field("phone", "Phone number", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "08031234567" })}</div>
      <label className="block text-sm font-medium">
        State
        <select
          name="state"
          value={value.state}
          onChange={set("state")}
          aria-invalid={!!errors.state}
          aria-describedby={errors.state ? "state-err" : undefined}
          autoComplete="address-level1"
          className={`${input} ${errors.state ? "border-zobo" : "border-lagoon/20 focus:border-lagoon"}`}
        >
          <option value="">Choose a state</option>
          {NIGERIAN_STATES.map((s) => <option key={s} value={s}>{s === "FCT" ? "FCT (Abuja)" : s}</option>)}
        </select>
        {errors.state && <span id="state-err" role="alert" className="mt-1 block text-sm font-medium text-zobo-700">{errors.state}</span>}
      </label>
      {field("city", "City or town", { autoComplete: "address-level2" })}
      <div className="sm:col-span-2">{field("streetAddress", "Street address", { autoComplete: "street-address", placeholder: "House number, street, landmark" })}</div>
      {field("area", "Area or neighbourhood", {}, true)}
      {field("nearestBusStop", "Nearest bus stop", { autoComplete: "off", placeholder: "Bus stop or nearby landmark" }, true)}
    </fieldset>
  );
}
