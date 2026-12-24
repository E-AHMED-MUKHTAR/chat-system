const path = require('path');
const { EventEmitter } = require('events');
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');

const { securityMiddleware, createLimiterFactory } = require('./middlewares/security');
const { createAuth } = require('./middlewares/auth');
const { errorHandler } = require('./middlewares/errors');
const { createSmsProvider } = require('./infrastructure/sms');
const { createFileStorage } = require('./infrastructure/storage/fileStorage');
const { SESSION_TTL_MS } = require('./constants');

const users = require('./modules/users/user.repository');
const otps = require('./modules/auth/otp.repository');
const contacts = require('./modules/contacts/contact.repository');
const conversations = require('./modules/conversations/conversation.repository');
const messages = require('./modules/messages/message.repository');
const { createUserService } = require('./modules/users/user.service');
const { createOtpService } = require('./modules/auth/otp.service');
const { createAuthService } = require('./modules/auth/auth.service');
const { createContactService } = require('./modules/contacts/contact.service');
const { createConversationService } = require('./modules/conversations/conversation.service');
const { createMessageService } = require('./modules/messages/message.service');
const { userRoutes } = require('./modules/users/user.routes');
const { authRoutes } = require('./modules/auth/auth.routes');
const { contactRoutes } = require('./modules/contacts/contact.routes');
const { messagingRoutes } = require('./modules/messages/message.routes');

// The package does not export its browser bundle, so locate it next to package.json.
const phoneBundle = path.join(path.dirname(require.resolve('libphonenumber-js/package.json')), 'bundle', 'libphonenumber-max.js');

/** Composition root: the only place that wires concrete implementations together. */
function createApp(config, { sms = createSmsProvider(config.sms), redisClient } = {}) {
  const bus = new EventEmitter();
  const fileStorage = createFileStorage(config);
  const limiter = createLimiterFactory(redisClient);
  const auth = createAuth(users);

  const userService = createUserService({ users, fileStorage, config });
  const otpService = createOtpService({ otps, sms, secret: config.otpSecret });
  const authService = createAuthService({ users, otpService, fileStorage, config });
  const contactService = createContactService({ contacts, users, config });
  const conversationService = createConversationService({ conversations, messages, users, contacts, contactService, config });
  const messageService = createMessageService({ messages, conversations, conversationService, fileStorage, bus });

  const sessionMiddleware = session({
    name: 'sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({ client: mongoose.connection.getClient(), ttl: SESSION_TTL_MS / 1000 }),
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: SESSION_TTL_MS },
  });

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('query parser', 'simple');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(securityMiddleware(config));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.get('/vendor/libphonenumber.js', (req, res) =>
    res.sendFile(phoneBundle));
  // Profile photos keep their old URLs; only images are served from this folder.
  const serveUploads = express.static(config.uploadsDir, { index: false });
  app.use((req, res, next) => (/\.(png|jpe?g|gif|webp)$/i.test(req.path) ? serveUploads(req, res, next) : next()));

  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(sessionMiddleware);
  app.use('/api', limiter('api', 60e3, config.limits.apiPerMinute));

  app.use(authRoutes({ auth, authService, limiter, config, bus }));
  app.use('/api', userRoutes({ auth, userService }));
  app.use('/api', contactRoutes({ auth, contactService, limiter }));
  app.use(messagingRoutes({ auth, conversationService, messageService, limiter, config }));
  app.get('/home', auth.requirePage, (req, res) => res.render('app'));

  app.use((req, res) => (req.path.startsWith('/api/')
    ? res.status(404).json({ error: { code: 'not_found', message: 'Not found' } })
    : res.status(404).render('error')));
  app.use(errorHandler);

  return { app, socketDeps: { config, sessionMiddleware, users, contacts, conversations, conversationService, messageService, bus } };
}

module.exports = { createApp };
