const { promisify } = require('util');

/** A fresh session id on every sign-in prevents session fixation. */
async function signIn(req, user) {
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.userId = String(user._id);
  await promisify(req.session.save.bind(req.session))();
}

const signOut = (req) => promisify(req.session.destroy.bind(req.session))();

module.exports = { signIn, signOut };
