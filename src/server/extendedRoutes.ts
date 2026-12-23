/**
 * Extended API routes orchestrator for SM3 Flow.
 * Registers project mutations, task core, task detail, and delivery routes.
 */
import type { Express, RequestHandler } from 'express';
import type { RealtimeEvent } from '../types/domain.ts';
import { registerProjectMutationRoutes } from './projectMutationRoutes.ts';
import { registerTaskCoreRoutes } from './taskCoreRoutes.ts';
import { registerTaskDetailRoutes } from './taskDetailRoutes.ts';
import { registerDeliveryRoutes } from './deliveryRoutes.ts';

export type RouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerExtendedRoutes(app: Express, deps: RouteDeps): void {
  registerProjectMutationRoutes(app, deps);
  registerTaskCoreRoutes(app, deps);
  registerTaskDetailRoutes(app, deps);
  registerDeliveryRoutes(app, deps);
}
