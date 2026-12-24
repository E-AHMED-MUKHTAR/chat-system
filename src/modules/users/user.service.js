const { publicUser, selfUser } = require('./user.dto');

function createUserService({ users, fileStorage, config }) {
  return {
    me: (user) => ({ user: selfUser(user), publicDirectory: config.publicDirectory }),

    async updateProfile(userId, { name, about, discoverable }, file) {
      const changes = {};
      if (name !== undefined) changes.name = name;
      if (about !== undefined) changes.about = about;
      if (discoverable !== undefined) changes.discoverable = discoverable;
      if (file) changes.image = await fileStorage.saveAvatar(file);
      return selfUser(await users.update(userId, changes));
    },

    /** The old "everyone" listing, available only when PUBLIC_DIRECTORY=true. */
    async directory(userId) {
      return config.publicDirectory ? (await users.listDirectory(userId)).map(publicUser) : [];
    },
  };
}

module.exports = { createUserService };
