export const NIGERIAN_STATES = [
  "Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta",
  "Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi",
  "Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers",
  "Sokoto","Taraba","Yobe","Zamfara",
];

export type AddressForm = {
  recipientName: string; phone: string; state: string; city: string;
  area: string; streetAddress: string; nearestBusStop: string;
};
export type AddressErrors = Partial<Record<keyof AddressForm, string>>;

export const emptyAddress = (name = ""): AddressForm => ({
  recipientName: name, phone: "", state: "", city: "", area: "", streetAddress: "", nearestBusStop: "",
});

const PHONE = /^(?:\+?234|0)[789][01]\d{8}$/;

// Same rules as the API, so people see mistakes before any request is made.
export function validateAddress(a: AddressForm): AddressErrors {
  const e: AddressErrors = {};
  if (a.recipientName.trim().length < 2) e.recipientName = "Enter the recipient's full name.";
  if (!PHONE.test(a.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid Nigerian phone number, e.g. 08031234567.";
  if (!NIGERIAN_STATES.includes(a.state)) e.state = "Choose a state.";
  if (a.city.trim().length < 2) e.city = "Enter the city or town.";
  if (a.streetAddress.trim().length < 5) e.streetAddress = "Enter the street address, with a house number or landmark.";
  return e;
}

const KEY = "markethub-address-v1";
export const loadAddress = (): AddressForm | null => {
  try {
    const r = localStorage.getItem(KEY);
    if (!r) return null;
    const saved = JSON.parse(r);
    if (saved && typeof saved === "object") delete saved.postalCode;
    return { ...emptyAddress(), ...saved };
  } catch { return null; }
};
export const saveAddress = (a: AddressForm) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };
export const clearAddress = () => { try { localStorage.removeItem(KEY); } catch {} };
