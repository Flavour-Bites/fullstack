import { Request, Response } from 'express';
import { ordersService } from '../../modules/orders/orders.service';
import { asyncHandler } from '../../platform/middleware/asyncHandler';

export const ordersController = {
  findAll: asyncHandler(async (req: Request, res: Response) => {
    const includeDeleted = req.query.includeDeleted === 'true' && req.user!.role !== 'customer';
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const offset = req.query.offset ? Number(req.query.offset) : undefined;
    const requests = await ordersService.findAll({
      includeDeleted,
      userId: req.user!.userId,
      role: req.user!.role,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
    });
    res.json({ success: true, requests });
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const order = await ordersService.create(req.body, req.user!.userId);
    res.json({ success: true, request: order });
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const updated = await ordersService.update(req.params.id, req.body, {
      userId: req.user!.userId,
      source: req.user!.role === 'admin' ? 'admin_api' : 'staff_api',
    });
    res.json({ success: true, request: updated });
  }),

  acceptPrice: asyncHandler(async (req: Request, res: Response) => {
    const updated = await ordersService.acceptPrice(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    res.json({ success: true, request: updated });
  }),

  submitDepositProof: asyncHandler(async (req: Request, res: Response) => {
    const updated = await ordersService.submitDepositProof(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    res.json({ success: true, request: updated });
  }),

  confirmDeposit: asyncHandler(async (req: Request, res: Response) => {
    const updated = await ordersService.confirmDeposit(req.params.id, {
      userId: req.user!.userId,
      source: req.user!.role === 'admin' ? 'admin_api' : 'staff_api',
    });
    res.json({ success: true, request: updated });
  }),

  rejectDeposit: asyncHandler(async (req: Request, res: Response) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const updated = await ordersService.rejectDeposit(
      req.params.id,
      {
        userId: req.user!.userId,
        source: req.user!.role === 'admin' ? 'admin_api' : 'staff_api',
      },
      reason,
    );
    res.json({ success: true, request: updated });
  }),

  softDelete: asyncHandler(async (req: Request, res: Response) => {
    const order = await ordersService.findById(req.params.id);
    if (!order || order.deletedAt) {
      res.status(404).json({ success: false, error: 'Order not found.' });
      return;
    }
    const isStaffOrAdmin = req.user?.role === 'admin' || req.user?.role === 'staff';
    const isOwner = req.user?.userId && order.userId === req.user.userId;
    if (!isStaffOrAdmin && !isOwner) {
      res.status(403).json({ success: false, error: 'You are not authorized to cancel this order.' });
      return;
    }
    await ordersService.softDelete(req.params.id);
    res.json({ success: true });
  }),

  restore: asyncHandler(async (req: Request, res: Response) => {
    const order = await ordersService.findById(req.params.id, { includeDeleted: true });
    if (!order) {
      res.status(404).json({ success: false, error: 'Order not found.' });
      return;
    }
    const restored = await ordersService.restore(req.params.id);
    res.json({ success: true, request: restored });
  }),

  timeline: asyncHandler(async (req: Request, res: Response) => {
    const order = await ordersService.findById(req.params.id);
    if (!order || (req.user!.role === 'customer' && order.userId !== req.user!.userId)) {
      res.status(404).json({ success: false, error: 'Order not found.' });
      return;
    }
    const events = await ordersService.getTimeline(req.params.id);
    res.json({ success: true, events });
  }),
};
