/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as files from "../files.js";
import type * as health from "../health.js";
import type * as inventory from "../inventory.js";
import type * as medications from "../medications.js";
import type * as notificationPrefs from "../notificationPrefs.js";
import type * as pets from "../pets.js";
import type * as pilot from "../pilot.js";
import type * as reminders from "../reminders.js";
import type * as seed from "../seed.js";
import type * as timeUtils from "../timeUtils.js";
import type * as users from "../users.js";
import type * as whatsapp from "../whatsapp.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  files: typeof files;
  health: typeof health;
  inventory: typeof inventory;
  medications: typeof medications;
  notificationPrefs: typeof notificationPrefs;
  pets: typeof pets;
  pilot: typeof pilot;
  reminders: typeof reminders;
  seed: typeof seed;
  timeUtils: typeof timeUtils;
  users: typeof users;
  whatsapp: typeof whatsapp;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
