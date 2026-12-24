const { Router } = require('express');
const { z } = require('zod');
const handle = require('express-async-handler');
const { validate } = require('../../middlewares/validate');
const { avatarUpload } = require('../../middlewares/upload');

const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  about: z.string().trim().max(160).optional(),
  discoverable: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(),
});

function userRoutes({ auth, userService }) {
  const router = Router();
  router.get('/me', auth.requireApi, (req, res) => res.json(userService.me(req.user)));
  router.patch('/me', auth.requireApi, avatarUpload, validate(profileSchema), handle(async (req, res) => {
    res.json({ user: await userService.updateProfile(req.user._id, req.valid.body, req.file) });
  }));
  router.get('/users/directory', auth.requireApi, handle(async (req, res) => {
    res.json({ users: await userService.directory(req.user._id) });
  }));
  return router;
}

module.exports = { userRoutes };
