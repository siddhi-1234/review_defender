/* It adds the four invitation routes:
Accept is public and signs the new person in.
Create, list and cancel are for owners only.
The owner-only check is written once for everything after /accept. */

import { Router } from 'express';
import { acceptInviteSchema, createInviteSchema, idParamSchema } from '@rd/shared';
import { authenticate, getAuth } from '../middleware/authenticate.js';
import { tokenLimiter } from '../middleware/rateLimit.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import * as inviteService from '../services/invite.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requestMeta, sendSession } from './auth.js';

// The invitation routes. They only pass data in and out; the real work is in invite.service.ts.
export const invitesRouter = Router();

// POST /api/v1/invites/accept : the invited person opens the link from the email, chooses a name
// and a password, and is signed in. This is the ONE public route here: the person has no account
// yet, so it is placed BEFORE the sign-in check below. The secret token in the body is what proves
// they were invited, and tokenLimiter slows down anyone who tries to guess tokens.
// The answer is the same as sign-up: cookies for the website, tokens in the body for the mobile app.
invitesRouter.post(
  '/accept',
  tokenLimiter,
  validate({ body: acceptInviteSchema }),
  asyncHandler(async (req, res) => {
    sendSession(req, res, 201, await inviteService.acceptInvite(req.body, requestMeta(req)));
  }),
);

// Every route below needs a signed-in OWNER. Declaring it once here means a route added later
// cannot be reached by managers, staff or visitors by accident.
invitesRouter.use(authenticate, requireRole('owner'));

// POST /api/v1/invites : invite someone by email, with a role and the locations they will work at.
invitesRouter.post(
  '/',
  validate({ body: createInviteSchema }),
  asyncHandler(async (req, res) => {
    const invite = await inviteService.createInvite(getAuth(req), req.body);
    res.status(201).json({ invite });
  }),
);

// GET /api/v1/invites : every invitation of this business, newest first.
invitesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ invites: await inviteService.listInvites(getAuth(req)) });
  }),
);

// DELETE /api/v1/invites/:id : cancel an invitation that has not been used yet. Answers 204.
invitesRouter.delete(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await inviteService.revokeInvite(getAuth(req), req.params.id);
    res.status(204).end();
  }),
);
