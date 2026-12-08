export {
  FuelService,
  fuelService,
  reduceEffectiveDailyFuel,
  type FuelServiceDeps,
  type FuelEntryDto,
  type DailyEffectiveFuel,
  type FuelOverviewDto,
} from "./fuel.service";
export {
  recordFuelSchema,
  fuelHistoryQuerySchema,
  revertFuelSchema,
  type RecordFuelInput,
  type FuelHistoryQuery,
  type RevertFuelInput,
} from "./fuel.schemas";
