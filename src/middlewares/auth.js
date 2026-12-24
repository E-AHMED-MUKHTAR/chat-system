const { unauthorized } = require('../exceptions/AppError');

/** Loads the signed-in user once per request. */
function createAuth(userRepository) {
  async function load(req) {
    const id = req.session.userId;
    return id ? userRepository.findById(id) : null;
  }

  return {
    requireApi: async (req, res, next) => {
      try {
        req.user = await load(req);
        next(req.user ? undefined : unauthorized());
      } catch (error) { next(error); }
    },
    requirePage: async (req, res, next) => {
      try {
        req.user = await load(req);
        if (!req.user) {
          delete req.session.userId; // the account may be gone; avoid a redirect loop
          return res.redirect('/login');
        }
        next();
      } catch (error) { next(error); }
    },
    guestOnly: (req, res, next) => (req.session.userId ? res.redirect('/home') : next()),
  };
}

module.exports = { createAuth };
