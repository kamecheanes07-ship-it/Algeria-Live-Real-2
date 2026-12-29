import type { Region } from "@/lib/geo/types";

export type WeatherId = "clear" | "cloudy" | "overcast" | "lightRain" | "heavyRain" | "storm" | "fog" | "windy" | "dust" | "snow";

export interface WeatherValues { rain: number; cloud: number; fog: number; wind: number; dust: number; snow: number }

export const WEATHER: Record<WeatherId, WeatherValues & { label: string }> = {
  clear:     { label: "Clear",        rain: 0,    cloud: 0.05, fog: 0,    wind: 2,  dust: 0,   snow: 0 },
  cloudy:    { label: "Cloudy",       rain: 0,    cloud: 0.45, fog: 0,    wind: 4,  dust: 0,   snow: 0 },
  overcast:  { label: "Overcast",     rain: 0,    cloud: 0.9,  fog: 0.08, wind: 5,  dust: 0,   snow: 0 },
  lightRain: { label: "Light rain",   rain: 0.35, cloud: 0.85, fog: 0.12, wind: 5,  dust: 0,   snow: 0 },
  heavyRain: { label: "Heavy rain",   rain: 0.85, cloud: 1,    fog: 0.3,  wind: 9,  dust: 0,   snow: 0 },
  storm:     { label: "Thunderstorm", rain: 1,    cloud: 1,    fog: 0.35, wind: 17, dust: 0,   snow: 0 },
  fog:       { label: "Fog",          rain: 0,    cloud: 0.6,  fog: 1,    wind: 1,  dust: 0,   snow: 0 },
  windy:     { label: "Windy",        rain: 0,    cloud: 0.3,  fog: 0,    wind: 18, dust: 0.2, snow: 0 },
  dust:      { label: "Sand wind",    rain: 0,    cloud: 0.35, fog: 0.1,  wind: 15, dust: 1,   snow: 0 },
  snow:      { label: "Snow",         rain: 0,    cloud: 0.95, fog: 0.35, wind: 6,  dust: 0,   snow: 1 },
};

export function allowedWeather(climate: Region["climate"]): WeatherId[] {
  const common: WeatherId[] = ["clear", "cloudy", "overcast", "lightRain", "heavyRain", "storm", "fog", "windy"];
  if (climate === "desert") return ["clear", "cloudy", "windy", "dust", "lightRain", "storm"];
  if (climate === "mountain") return [...common, "snow"];
  return common;
}

/** Smoothly evolving weather plus accumulated road wetness and snow cover. */
export class Weather {
  id: WeatherId = "clear";
  v: WeatherValues = { ...WEATHER.clear };
  wetness = 0;
  snowCover = 0;
  windDir = 0.8;
  time = 0;

  set(id: WeatherId, instant = false) {
    this.id = id;
    if (instant) {
      this.v = { ...WEATHER[id] };
      this.wetness = Math.min(1, WEATHER[id].rain * 1.15);
      this.snowCover = WEATHER[id].snow;
    }
  }

  step(dt: number) {
    this.time += dt;
    const t = WEATHER[this.id], k = 1 - Math.exp(-dt / 6);
    for (const key of ["rain", "cloud", "fog", "wind", "dust", "snow"] as const) this.v[key] += (t[key] - this.v[key]) * k;
    // Wetting is proportional to rain; drying is slower and helped by wind and clear skies.
    if (this.v.rain > 0.02) this.wetness = Math.min(Math.min(1, this.v.rain * 1.15), this.wetness + this.v.rain * dt / 40);
    if (this.wetness > this.v.rain * 1.15) this.wetness = Math.max(0, this.wetness - dt * (1 + this.v.wind / 10) * (1.2 - this.v.cloud) / 260);
    this.snowCover = Math.max(0, Math.min(1, this.snowCover + (this.v.snow > 0.3 ? dt / 45 : -dt / 120)));
    this.windDir += Math.sin(this.time * 0.05) * dt * 0.02;
  }

  windVector(): { x: number; z: number } {
    const gust = 1 + 0.35 * Math.sin(this.time * 0.9) * Math.sin(this.time * 0.37);
    return { x: Math.sin(this.windDir) * this.v.wind * gust, z: Math.cos(this.windDir) * this.v.wind * gust };
  }
}
