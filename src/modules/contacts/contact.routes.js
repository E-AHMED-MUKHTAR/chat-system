const { Router } = require('express');
const { z } = require('zod');
const handle = require('express-async-handler');
const { validate } = require('../../middlewares/validate');
const { publicUser } = require('../users/user.dto');

const discoverSchema = z.object({ phones: z.array(z.string().max(40)).min(1).max(5000) });
const searchSchema = z.object({ phone: z.string().trim().min(4).max(40) });

function contactRoutes({ auth, contactService, limiter }) {
  const router = Router();
  const lookupLimit = limiter('lookup', 60e3, 20, (req) => String(req.user._id));

  router.get('/contacts', auth.requireApi, handle(async (req, res) => {
    res.json({ contacts: await contactService.list(req.user) });
  }));
  router.post('/contacts/consent', auth.requireApi, handle(async (req, res) => {
    await contactService.grantConsent(req.user);
    res.status(204).end();
  }));
  router.delete('/contacts/consent', auth.requireApi, handle(async (req, res) => {
    await contactService.revokeConsent(req.user);
    res.status(204).end();
  }));
  router.post('/contacts/discover', auth.requireApi, lookupLimit, validate(discoverSchema), handle(async (req, res) => {
    res.json({ matches: await contactService.discover(req.user, req.valid.body.phones) });
  }));
  router.post('/users/search', auth.requireApi, lookupLimit, validate(searchSchema), handle(async (req, res) => {
    res.json({ user: publicUser(await contactService.search(req.user, req.valid.body.phone)) });
  }));
  return router;
}

module.exports = { contactRoutes };
