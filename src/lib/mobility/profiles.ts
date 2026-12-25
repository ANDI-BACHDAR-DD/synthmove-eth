import type { City } from "../network/types";
import type { Mode, PopulationParams } from "./types";

/** What can be chosen for a day. A car becomes an electric one with the probability evShare. */
export const CHOICES = ["TRANSIT", "CAR", "MOTORBIKE", "BIKE", "WALK"] as const;
export type Choice = (typeof CHOICES)[number];

export type CityProfile = {
  /** Shares of the main modes the population is calibrated to. */
  target: Partial<Record<Choice, number>>;
  /** Constants of the mode choice, fitted to the target with `npm run calibrate`. */
  constants: Partial<Record<Choice, number>>;
  /** Average wait for public transport, in minutes. */
  transitWait: number;
  transitRoadKmh: number;
  studentShare: number;
  homeChargerShare: number;
  /** Kilograms of CO2 per kWh from the socket. */
  gridKgPerKwh: number;
  /** Grams of CO2 per kilometre: per vehicle for cars and motorcycles, whose drivers are the agents, per passenger for transit. Electric cars follow from their energy. */
  gramsPerKm: Record<Exclude<Mode, "EV">, number>;
  /** A rough outline of the lake, where nobody lives. */
  water: readonly (readonly [number, number])[];
  defaults: Omit<PopulationParams, "city">;
};

export const PROFILES: Record<City, CityProfile> = {
  ZRH: {
    // City of Zurich, Swiss microcensus 2021.
    target: { CAR: 0.285, TRANSIT: 0.33, BIKE: 0.09, WALK: 0.295 },
    constants: { TRANSIT: 0, CAR: -0.48, BIKE: -1.14, WALK: 2.01 },
    transitWait: 4, transitRoadKmh: 17, studentShare: 0.24, homeChargerShare: 0.4,
    // Swiss consumer mix 2020 to 2022, Federal Office of Energy. Cars: mean of new cars in 2019. Rail: mobitool.
    gridKgPerKwh: 0.11, gramsPerKm: { CAR: 138, MOTORBIKE: 0, TRANSIT: 7.1, BIKE: 0, WALK: 0 },
    water: [[8.5412, 47.3661], [8.5452, 47.3664], [8.5476, 47.363], [8.551, 47.3565], [8.556, 47.351], [8.56, 47.346], [8.534, 47.346], [8.5355, 47.356], [8.5372, 47.363]],
    defaults: { seed: "zurich-2026", agents: 1500, rho: 0.6, gamma: 0.21, evShare: 0.4, visitorShare: 0.15 },
  },
  JOG: {
    // Persons counted at four crossings (Risdiyanto et al., 2021), with 12% on foot, more buses and more bicycles assumed.
    target: { MOTORBIKE: 0.65, CAR: 0.17, TRANSIT: 0.05, BIKE: 0.02, WALK: 0.11 },
    constants: { TRANSIT: 0, CAR: -0.48, MOTORBIKE: 0.83, BIKE: -2, WALK: 2.67 },
    transitWait: 8, transitRoadKmh: 15, studentShare: 0.45, homeChargerShare: 0.55,
    // Java-Madura-Bali grid, factor of the Joint Crediting Mechanism. Fuel: WRI Indonesia (2020), with 9.8, 28 and 4 km per litre.
    gridKgPerKwh: 0.87, gramsPerKm: { CAR: 246, MOTORBIKE: 86, TRANSIT: 130, BIKE: 0, WALK: 0 },
    water: [],
    defaults: { seed: "yogyakarta-2026", agents: 1500, rho: 0.6, gamma: 0.21, evShare: 0.25, visitorShare: 0.22 },
  },
};
