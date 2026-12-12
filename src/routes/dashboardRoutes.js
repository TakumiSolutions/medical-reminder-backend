import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import * as dashboardService from '../services/dashboardService.js';

export const dashboardRoutes = Router();

// Needs the Dashboard page; its sections follow the user's other pages and branches.
dashboardRoutes.get('/', authenticate, requirePermission(PERMISSIONS.DASHBOARD_READ), async (req, res) => {
  res.json(await dashboardService.getDashboard(req.auth));
});
