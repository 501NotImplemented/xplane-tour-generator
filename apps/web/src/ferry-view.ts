/** The ferry plan for the map and as the briefing's Markdown. */
import type { TFunction } from 'i18next';
import { FuelUnit, ferryBriefingMarkdown, type FerryPlanView } from '@xtour/core';
import type { DrawnRoute } from './map/route-layers';

/** Departure, stops and destination in order, each leg with its alternates. */
export function ferryRoute(plan: FerryPlanView): DrawnRoute {
  return {
    airports: [plan.departure, ...plan.stops, plan.destination].map((airport) => ({
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
    })),
    legs: plan.legs.map((leg) => ({ alternates: leg.alternates })),
    key: `ferry:${plan.departure.ident}:${plan.destination.ident}`,
  };
}

/** The Ferry Flight Briefing in the language of `t`. */
export function ferryMarkdown(plan: FerryPlanView, t: TFunction): string {
  const unit = plan.profile.fuelUnit === FuelUnit.gallons ? 'gal' : 'lbs';
  return ferryBriefingMarkdown(plan, plan.briefing, (key, values) => t(key, { ...values }), unit);
}
