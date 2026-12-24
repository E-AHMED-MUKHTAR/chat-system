const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;
const user = { type: ObjectId, ref: 'personal_iformation' };

// Same collection and field names as before; everything new is optional.
const messageSchema = new mongoose.Schema({
  sender_id: user,
  receiver_id: user,
  message: { type: String, default: '' },
  conversation: { type: ObjectId, ref: 'Conversation' },
  clientId: String,
  attachment: { key: String, name: String, mime: String, size: Number },
  reactions: [{ _id: false, user, emoji: String }],
  deliveredAt: Date,
  readAt: Date,
  deletedAt: Date,
  deletedFor: [user],
}, { timestamps: true });

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index({ sender_id: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });
messageSchema.index({ receiver_id: 1, readAt: 1, conversation: 1 });
messageSchema.index({ receiver_id: 1, deliveredAt: 1 });

module.exports = mongoose.models.chat_data || mongoose.model('chat_data', messageSchema);
