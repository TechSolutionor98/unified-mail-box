import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { HostingerMailboxService } from './hostinger-mailbox.service';

type Handler = (req: Request, res: Response) => Promise<void>;

const wrap = (fn: Handler): RequestHandler => (req, res, next: NextFunction) => {
  fn(req, res).catch(next);
};

const uid = (req: Request) => req.user!.id;

export class HostingerMailboxController {
  public static overview = wrap(async (req, res) => {
    const data = await HostingerMailboxService.getOverview(uid(req), req.params.id);
    res.status(200).json({ success: true, data });
  });

  public static connectionInfo = wrap(async (req, res) => {
    const data = await HostingerMailboxService.getConnectionInfo(uid(req), req.params.id);
    res.status(200).json({ success: true, data });
  });

  public static changePassword = wrap(async (req, res) => {
    const result = await HostingerMailboxService.changePassword(uid(req), req.params.id, req.body?.password);
    res.status(200).json(result);
  });

  public static savePassword = wrap(async (req, res) => {
    const result = await HostingerMailboxService.savePassword(uid(req), req.params.id, req.body?.password);
    res.status(200).json(result);
  });

  public static createAlias = wrap(async (req, res) => {
    const alias = await HostingerMailboxService.createAlias(uid(req), req.params.id, req.body?.localPart);
    res.status(201).json({ success: true, message: `Alias ${alias.address} created`, data: alias });
  });

  public static deleteAlias = wrap(async (req, res) => {
    await HostingerMailboxService.deleteAlias(uid(req), req.params.id, req.params.aliasId);
    res.status(200).json({ success: true, message: 'Alias deleted' });
  });

  public static createForwarder = wrap(async (req, res) => {
    const forwarder = await HostingerMailboxService.createForwarder(
      uid(req),
      req.params.id,
      req.body?.destination,
      Boolean(req.body?.keepCopy)
    );
    res.status(201).json({
      success: true,
      message: forwarder.is_confirmed
        ? `Forwarding to ${forwarder.destination} is active`
        : `Forwarder created. ${forwarder.destination} must confirm it from the email Hostinger sent.`,
      data: forwarder
    });
  });

  public static deleteForwarder = wrap(async (req, res) => {
    await HostingerMailboxService.deleteForwarder(uid(req), req.params.id, req.params.forwarderId);
    res.status(200).json({ success: true, message: 'Forwarder deleted' });
  });

  public static setForwarderKeepCopy = wrap(async (req, res) => {
    await HostingerMailboxService.setForwarderKeepCopy(uid(req), req.params.id, req.params.forwarderId, Boolean(req.body?.enabled));
    res.status(200).json({ success: true, message: 'Forwarder updated' });
  });

  public static resendForwarderConfirmation = wrap(async (req, res) => {
    const result = await HostingerMailboxService.resendForwarderConfirmation(uid(req), req.params.id, req.params.forwarderId);
    res.status(200).json({ success: true, ...result });
  });

  public static createAutoreply = wrap(async (req, res) => {
    const reply = await HostingerMailboxService.createAutoreply(uid(req), req.params.id, req.body || {});
    res.status(201).json({ success: true, message: 'Auto-reply enabled', data: reply });
  });

  public static updateAutoreply = wrap(async (req, res) => {
    const reply = await HostingerMailboxService.updateAutoreply(uid(req), req.params.id, req.params.autoreplyId, req.body || {});
    res.status(200).json({ success: true, message: 'Auto-reply updated', data: reply });
  });

  public static deleteAutoreply = wrap(async (req, res) => {
    await HostingerMailboxService.deleteAutoreply(uid(req), req.params.id, req.params.autoreplyId);
    res.status(200).json({ success: true, message: 'Auto-reply removed' });
  });
}
