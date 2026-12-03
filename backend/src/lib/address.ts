export const NIGERIAN_STATES = [
  "Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta",
  "Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi",
  "Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers",
  "Sokoto","Taraba","Yobe","Zamfara",
] as const;

export type ShippingAddress = {
  recipientName: string;
  phone: string;
  state: string;
  city: string;
  area?: string;
  streetAddress: string;
  nearestBusStop?: string;
  country: "Nigeria";
};

export type AddressErrors = Partial<Record<keyof ShippingAddress, string>>;

// Nigerian mobile numbers: 0803..., 0703..., +234803..., 234803...
const PHONE = /^(?:\+?234|0)[789][01]\d{8}$/;

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

export function parseAddress(
  input: unknown,
): { ok: true; address: ShippingAddress } | { ok: false; errors: AddressErrors } {
  const b = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: AddressErrors = {};

  const recipientName = text(b.recipientName, 120);
  if (recipientName.length < 2) errors.recipientName = "Enter the recipient's full name.";

  const phone = text(b.phone, 20).replace(/[\s-]/g, "");
  if (!PHONE.test(phone)) errors.phone = "Enter a valid Nigerian phone number, e.g. 08031234567.";

  const state = text(b.state, 40);
  if (!(NIGERIAN_STATES as readonly string[]).includes(state)) errors.state = "Choose a state.";

  const city = text(b.city, 80);
  if (city.length < 2) errors.city = "Enter the city or town.";

  const streetAddress = text(b.streetAddress, 200);
  if (streetAddress.length < 5) errors.streetAddress = "Enter the street address, with a house number or landmark.";

  if (Object.keys(errors).length) return { ok: false, errors };

  const area = text(b.area, 80);
  const nearestBusStop = text(b.nearestBusStop, 120);
  return {
    ok: true,
    address: {
      recipientName, phone, state, city, streetAddress, country: "Nigeria",
      ...(area ? { area } : {}),
      ...(nearestBusStop ? { nearestBusStop } : {}),
    },
  };
}
