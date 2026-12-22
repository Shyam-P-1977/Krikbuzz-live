import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    gameId: { type: String, required: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: { type: String, required: true },
    userRole: { type: String, enum: ["fan", "admin"], default: "fan" },
    text: { type: String, required: true, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

export default ChatMessage;
