// Pure economy / police rules (unit tested). All prices are fictional, in Algerian dinars.
import type { Profile } from "../save";
import { VEHICLES, vehicleById } from "../sim/vehicleSpecs";

export type VenueType = "grocery" | "cafe" | "restaurant" | "clothing" | "electronics" | "furniture" | "dealership" | "garage" | "fuel" | "house" | "apartment";
export interface Offer { id: string; label: string; price: number; note?: string }

export const VENUE_LABEL: Record<VenueType, string> = {
  grocery: "Grocery (Alimentation)", cafe: "Café", restaurant: "Restaurant", clothing: "Clothing store", electronics: "Electronics",
  furniture: "Furniture shop", dealership: "Car dealership", garage: "Garage", fuel: "Fuel station", house: "House", apartment: "Apartment",
};
export const PROPERTY_PRICE = { house: 4_500_000, apartment: 1_800_000 };
export const FUEL_PRICE = 47;
export const PAINTS = [0xc8362f, 0xf2f2f0, 0x20242b, 0x1d4e89, 0x2f6f4f, 0xd9a441, 0x8a8f96, 0x6d2f8c];
export const FURNITURE: Record<string, { label: string; model: string; price: number }> = {
  sofa: { label: "Sofa", model: "sofa", price: 30000 }, table: { label: "Table and chairs", model: "table_set", price: 18000 },
  chair: { label: "Plastic chair", model: "chair", price: 1500 }, tv: { label: "Television", model: "tv", price: 35000 },
  shelves: { label: "Shelves", model: "shelves", price: 12000 },
};
const OUTFITS = ["Casual_Male", "Casual_Female", "Casual2_Male", "Casual2_Female", "Casual3_Male", "Casual3_Female", "Suit_Male", "Worker_Male", "OldClassy_Female"];

export function offers(type: VenueType, p: Profile): Offer[] {
  switch (type) {
    case "grocery": return [{ id: "food:water", label: "Water bottle", price: 40, note: "+25 stamina" }, { id: "food:bread", label: "Khobz", price: 30, note: "+30 stamina" }, { id: "food:dates", label: "Deglet Nour dates", price: 350, note: "+100 stamina" }];
    case "cafe": return [{ id: "food:coffee", label: "Qahwa", price: 60, note: "+40 stamina" }, { id: "food:tea", label: "Mint tea", price: 80, note: "+40 stamina" }];
    case "restaurant": return [{ id: "food:chorba", label: "Chorba", price: 350, note: "+70 stamina" }, { id: "food:couscous", label: "Couscous", price: 650, note: "+100 stamina" }];
    case "clothing": return OUTFITS.filter((o) => o !== p.outfit).map((o) => ({ id: "outfit:" + o, label: o.replace(/_/g, " "), price: 4500, note: "change character" }));
    case "electronics": return [
      ...(p.inventory.camera ? [] : [{ id: "item:camera", label: "Camera lens", price: 25000, note: "doubles photo rewards" }]),
      ...(p.inventory.gps ? [] : [{ id: "item:gps", label: "GPS unit", price: 15000, note: "shows landmarks on map" }])];
    case "furniture": return Object.entries(FURNITURE).map(([k, f]) => ({ id: "furn:" + k, label: f.label, price: f.price, note: `owned: ${p.inventory["furn_" + k] ?? 0}` }));
    case "dealership": return VEHICLES.filter((v) => !p.cars.some((c) => c.id === v.id)).map((v) => ({ id: "car:" + v.id, label: `${v.name} (${v.classLabel}, ${v.drive})`, price: v.price }));
    case "garage": {
      const car = p.cars[p.activeCar];
      const wear = 4 - car.engine - car.suspension - car.body - (1 - car.tyreWear);
      return [
        ...(wear > 0.005 ? [{ id: "repair", label: "Full service and repair", price: Math.round(2000 + wear * 60000) }] : []),
        ...PAINTS.filter((c) => c !== car.color).map((c) => ({ id: "paint:" + c, label: "Respray #" + c.toString(16).padStart(6, "0"), price: 12000 })),
        ...p.cars.map((c, i) => ({ id: "use:" + i, label: "Take " + vehicleById(c.id).name, price: 0 })).filter((_, i) => i !== p.activeCar),
      ];
    }
    case "fuel": {
      const car = p.cars[p.activeCar], tank = vehicleById(car.id).tank, litres = Math.max(0, tank - car.fuel);
      return litres > 0.5 ? [{ id: "fuel", label: `Fill up ${litres.toFixed(1)} L`, price: Math.round(litres * FUEL_PRICE) }] : [];
    }
    case "house": case "apartment": return [];
  }
}

/** Apply a purchase. Returns an error message, or null on success. */
export function buy(p: Profile, type: VenueType, offerId: string): string | null {
  const o = offers(type, p).find((x) => x.id === offerId);
  if (!o) return "Not available";
  if (p.money < o.price) return "Not enough dinars";
  const [kind, arg] = o.id.split(":");
  p.money -= o.price;
  const car = p.cars[p.activeCar];
  if (kind === "outfit") p.outfit = arg;
  else if (kind === "item") p.inventory[arg] = 1;
  else if (kind === "furn") p.inventory["furn_" + arg] = (p.inventory["furn_" + arg] ?? 0) + 1;
  else if (kind === "car") { p.cars.push({ id: arg, color: PAINTS[p.cars.length % PAINTS.length], engine: 1, suspension: 1, tyreWear: 0, body: 1, fuel: vehicleById(arg).tank }); p.activeCar = p.cars.length - 1; }
  else if (kind === "repair") { car.engine = car.suspension = car.body = 1; car.tyreWear = 0; }
  else if (kind === "paint") car.color = Number(arg);
  else if (kind === "use") p.activeCar = Number(arg);
  else if (kind === "fuel") car.fuel = vehicleById(car.id).tank;
  return null;
}

export function buyProperty(p: Profile, key: string, type: "house" | "apartment"): string | null {
  if (p.homes.includes(key)) return "Already yours";
  if (p.money < PROPERTY_PRICE[type]) return "Not enough dinars";
  p.money -= PROPERTY_PRICE[type];
  p.homes.push(key);
  return null;
}

/** Fictional arcade wanted system. */
export class Wanted {
  level = 0;
  private escape = 0;
  private bust = 0;
  private cooldown = 0;

  offence(witnessed: boolean): boolean {
    if (!witnessed || this.cooldown > 0 || this.level >= 3) return false;
    this.level++;
    this.cooldown = 4;
    this.escape = 0;
    return true;
  }
  /** nearest = distance to closest police car (Infinity when none yet). */
  update(dt: number, nearest: number, speed: number): "busted" | "escaped" | null {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.level) return null;
    this.escape = nearest > 110 ? this.escape + dt : 0;
    this.bust = nearest < 7 && Math.abs(speed) < 1.5 ? this.bust + dt : 0;
    if (this.bust > 3) { this.level = 0; this.bust = 0; return "busted"; }
    if (this.escape > 14) { this.level = 0; this.escape = 0; return "escaped"; }
    return null;
  }
}
