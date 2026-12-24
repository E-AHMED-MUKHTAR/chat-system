const { Router } = require('express');
const handle = require('express-async-handler');
const { validate } = require('../../middlewares/validate');
const { avatarUpload } = require('../../middlewares/upload');
const { selfUser } = require('../users/user.dto');
const { badRequest } = require('../../exceptions/AppError');
const schemas = require('./auth.validation');
const { signIn, signOut } = require('./session');

function authRoutes({ auth, authService, limiter, config, bus }) {
  const router = Router();
  const authLimit = limiter('auth', 15 * 60e3, config.limits.authPer15Min);
  const smsLimit = limiter('otp', 60 * 60e3, config.limits.otpPerHour);

  const page = (req, res) => {
    const { success: message = '' } = req.session;
    delete req.session.success;
    res.render('auth', { mode: req.path === '/registration' ? 'register' : 'login', message });
  };
  router.get('/', (req, res) => res.redirect(req.session.userId ? '/home' : '/login'));
  router.get('/login', auth.guestOnly, page);
  router.get('/registration', auth.guestOnly, page);

  // Original form endpoints.
  router.post('/sign_in', authLimit, (req, res, next) => {
    const parsed = schemas.emailSignIn.safeParse(req.body);
    if (!parsed.success) return next(badRequest('please,enter your data !'));
    req.valid = { body: parsed.data };
    next();
  }, handle(async (req, res) => {
    await signIn(req, await authService.loginWithEmail(req.valid.body));
    res.redirect('/home');
  }));

  router.post('/signup', authLimit, avatarUpload, validate(schemas.emailSignUp), handle(async (req, res) => {
    await authService.registerWithEmail(req.valid.body, req.file);
    req.session.success = 'user added successfully please login';
    res.redirect('/login');
  }));

  router.get('/logout', handle(async (req, res) => {
    const sessionId = req.sessionID;
    await signOut(req);
    bus.emit('session:ended', { sessionId });
    res.clearCookie('sid').redirect('/login');
  }));

  // Phone sign-in and registration.
  router.post('/api/auth/otp/request', smsLimit, validate(schemas.requestCode), handle(async (req, res) => {
    res.json(await authService.requestLoginCode(req.valid.body));
  }));

  router.post('/api/auth/otp/verify', authLimit, validate(schemas.verifyCode), handle(async (req, res) => {
    const { phone, user } = await authService.verifyLoginCode(req.valid.body);
    if (user) {
      await signIn(req, user);
      return res.json({ needsProfile: false });
    }
    req.session.pendingPhone = { phone, verifiedAt: Date.now() };
    res.json({ needsProfile: true });
  }));

  router.post('/api/auth/register', authLimit, avatarUpload, validate(schemas.completeProfile), handle(async (req, res) => {
    const user = await authService.registerWithPhone(req.session.pendingPhone, req.valid.body, req.file);
    await signIn(req, user);
    res.status(201).json({ user: selfUser(user) });
  }));

  // Verifying a number on an existing account.
  router.post('/api/me/phone/request', auth.requireApi, smsLimit, validate(schemas.requestCode), handle(async (req, res) => {
    res.json(await authService.requestLinkCode(req.user._id, req.valid.body));
  }));

  router.post('/api/me/phone/verify', auth.requireApi, authLimit, validate(schemas.verifyCode), handle(async (req, res) => {
    res.json({ user: selfUser(await authService.verifyLinkCode(req.user._id, req.valid.body)) });
  }));

  return router;
}

module.exports = { authRoutes };
