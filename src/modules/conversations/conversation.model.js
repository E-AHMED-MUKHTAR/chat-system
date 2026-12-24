const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

const conversationSchema = new mongoose.Schema({
  pairKey: { type: String, required: true, unique: true },
  participants: [{ type: ObjectId, ref: 'personal_iformation' }],
  lastMessage: { text: String, sender: ObjectId, messageId: ObjectId },
  lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true });
conversationSchema.index({ participants: 1, lastMessageAt: -1 });

module.exports = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
